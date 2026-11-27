// ═══════════════════════════════════════════════════════════════════
// Yapay Zeka Finans Analizi
//
// Tespitler iki katmanlıdır:
//  1) Kural motoru (deterministik): CFO/FP&A metrikleriyle hesaplanır,
//     her sonuç gerekçesiyle birlikte gelir ve denetlenebilir.
//  2) Workers AI (opsiyonel): kural motorunun bulgularını okuyup yönetime
//     sade Türkçe bir özet ve öneri listesi yazar. Bağlantı yoksa atlanır.
//
// Sonuç KV'de 30 dk önbelleğe alınır; veri değişince önbellek silinir.
// ═══════════════════════════════════════════════════════════════════
import type { Env } from "../types";
import { addDays, diffDays, loadRates, round2, todayTR, toTRY } from "./util";
import { NOT_INTERNAL_TRANSFER, buildProjection, fmt, loadAccountBalances, loadSettings } from "./finance";

export type Level = "KRITIK" | "UYARI" | "BILGI" | "IYI";

export interface Finding {
  kod: string;
  baslik: string;
  seviye: Level;
  aciklama: string;
  oneri?: string;
  deger?: number;
}

export interface PartyScore {
  id: number;
  ad: string;
  puan: number;           // 0 (güvenli) – 100 (çok riskli)
  seviye: "DUSUK" | "ORTA" | "YUKSEK";
  gerekce: string[];
  acikTutar: number;
  gecikenTutar: number;
}

const CACHE_KEY = "analiz:v1";

export async function invalidateAnalysis(env: Env) {
  await env.SESSIONS.delete(CACHE_KEY);
}

export async function runAnalysis(env: Env, force = false) {
  if (!force) {
    const cached = await env.SESSIONS.get(CACHE_KEY, "json");
    if (cached) return cached;
  }
  const db = env.FINDB;
  const today = todayTR();
  const rates = await loadRates(db);
  const settings = await loadSettings(db);
  const lowCash = +(settings.dusuk_kasa_esigi ?? 250000);
  const bigDelay = +(settings.buyuk_gecikme_tutari ?? 50000);
  const accounts = await loadAccountBalances(db, rates);
  const cash = accounts.filter((a) => ["KASA", "BANKA", "POS"].includes(a.type)).reduce((s, a) => s + a.balanceTRY, 0);
  const cardDebt = accounts.filter((a) => a.type === "KREDI_KARTI").reduce((s, a) => s + Math.max(0, -a.balanceTRY), 0);
  const p365 = await buildProjection(db, 365);
  const findings: Finding[] = [];

  // ── 1) Nakit sıkışıklığı ve nakit açığı tarihi ──────────────────
  const p30 = p365.series.slice(0, 31);
  const min30 = Math.min(...p30.map((d) => d.balance));
  if (p365.firstNegativeDate) {
    findings.push({
      kod: "NAKIT_ACIGI",
      baslik: "Nakit açığı oluşacak tarih",
      seviye: diffDays(today, p365.firstNegativeDate) <= 30 ? "KRITIK" : "UYARI",
      aciklama: `Mevcut tahsilat ve ödeme planına göre nakit ${formatDate(p365.firstNegativeDate)} tarihinde eksiye düşüyor (${diffDays(today, p365.firstNegativeDate)} gün sonra). En düşük bakiye ${fmt(p365.minBalance)} (${formatDate(p365.minDate)}).`,
      oneri: "Bu tarihten en az 2 hafta önce tahsilat hızlandırma veya kredi kullanımını planlayın.",
      deger: p365.minBalance,
    });
  } else {
    findings.push({ kod: "NAKIT_ACIGI", baslik: "Nakit açığı öngörülmüyor", seviye: "IYI", aciklama: "Önümüzdeki 365 günde planlanan hareketlere göre nakit eksiye düşmüyor." });
  }
  if (min30 < lowCash) {
    findings.push({
      kod: "NAKIT_SIKISIKLIGI",
      baslik: "Nakit sıkışıklığı",
      seviye: min30 < 0 ? "KRITIK" : "UYARI",
      aciklama: `30 gün içinde nakit ${fmt(min30)} seviyesine iniyor; güvenlik eşiği ${fmt(lowCash)}.`,
      oneri: "Ertelenebilir ödemeleri (yatırım, stok alımı) kaydırın; vadesi gelen alacaklar için müşterileri arayın.",
      deger: min30,
    });
  }

  // ── 2) Finansman ihtiyacı ve kredi kullanılması gereken dönemler ─
  const negativePeriods: { bas: string; bit: string; enDusuk: number }[] = [];
  let cur: { bas: string; bit: string; enDusuk: number } | null = null;
  for (const d of p365.series) {
    if (d.balance < 0) {
      if (!cur) cur = { bas: d.date, bit: d.date, enDusuk: d.balance };
      cur.bit = d.date;
      cur.enDusuk = Math.min(cur.enDusuk, d.balance);
    } else if (cur) { negativePeriods.push(cur); cur = null; }
  }
  if (cur) negativePeriods.push(cur);
  if (negativePeriods.length) {
    const need = -p365.minBalance;
    findings.push({
      kod: "FINANSMAN_IHTIYACI",
      baslik: "Finansman ihtiyacı",
      seviye: p365.financingNeed > 0 ? "KRITIK" : "UYARI",
      aciklama: `En yüksek finansman ihtiyacı ${fmt(need)}. Kullanılabilir kredi limiti ${fmt(p365.availableCredit)}${p365.financingNeed > 0 ? `; limitler yetmiyor, ek ${fmt(p365.financingNeed)} finansman gerekli.` : "; mevcut limitler açığı karşılıyor."}`,
      oneri: p365.financingNeed > 0
        ? "Bankalarla limit artışı veya rotatif kredi görüşmesini şimdiden başlatın; çek iskontosu/faktoring seçeneklerini değerlendirin."
        : "Açık dönemde KMH yerine maliyeti daha düşük rotatif/spot kredi kullanmayı tercih edin.",
      deger: need,
    });
    findings.push({
      kod: "KREDI_DONEMI",
      baslik: "Kredi kullanılması gereken dönem",
      seviye: "UYARI",
      aciklama: negativePeriods
        .slice(0, 4)
        .map((p) => `${formatDate(p.bas)} – ${formatDate(p.bit)} (en düşük ${fmt(p.enDusuk)})`)
        .join("; "),
      oneri: "Kredi çekiliş tarihini dönemin başlangıcından 2-3 iş günü önceye planlayın.",
    });
  }

  // ── 3) Yaklaşan ödeme riski (7 gün) ─────────────────────────────
  const next7 = p365.series.slice(0, 8);
  const out7 = next7.reduce((s, d) => s + d.outflow, 0);
  const in7 = next7.reduce((s, d) => s + d.inflow, 0);
  if (out7 > cash + in7) {
    findings.push({ kod: "ODEME_RISKI", baslik: "Yaklaşan ödeme riski", seviye: "KRITIK", aciklama: `7 gün içindeki ödemeler (${fmt(out7)}) mevcut nakit ve beklenen tahsilatların (${fmt(cash + in7)}) üzerinde.`, oneri: "Ödemeleri önceliklendirin: maaş, SGK, vergi ve çek ödemeleri ertelenemez; tedarikçilerle vade görüşün.", deger: out7 });
  } else if (out7 > cash * 0.5) {
    findings.push({ kod: "ODEME_RISKI", baslik: "Yoğun ödeme haftası", seviye: "UYARI", aciklama: `7 gün içinde ${fmt(out7)} ödeme var (mevcut nakde oranı %${Math.round((out7 / Math.max(cash, 1)) * 100)}).`, deger: out7 });
  }

  // ── 4) Borç yoğunlaşması (8 haftalık dağılım) ───────────────────
  const weeks: number[] = Array(8).fill(0);
  for (const d of p365.series.slice(0, 56)) weeks[Math.floor(diffDays(today, d.date) / 7)] += d.outflow;
  const total8 = weeks.reduce((s, x) => s + x, 0);
  const peak = Math.max(...weeks);
  const peakIdx = weeks.indexOf(peak);
  if (total8 > 0 && peak / total8 > 0.25) {
    findings.push({
      kod: "BORC_YOGUNLASMASI",
      baslik: "Borç yoğunlaşması",
      seviye: peak / total8 > 0.35 ? "UYARI" : "BILGI",
      aciklama: `${formatDate(addDays(today, peakIdx * 7))} haftasında ${fmt(peak)} ödeme var; önümüzdeki 8 haftalık ödemelerin %${Math.round((peak / total8) * 100)} kadarı bu haftada toplanıyor.`,
      oneri: "Bu haftadaki tedarikçi ödemelerinin bir kısmını sonraki haftalara yaymak için vade görüşmesi yapın.",
      deger: peak,
    });
  }

  // ── 5) Müşteri risk puanları ve tahsilat gecikmesi ──────────────
  const custRows = await db
    .prepare(
      `SELECT c.id, c.name, c.credit_limit, c.payment_term,
              COALESCE(SUM(t.amount * COALESCE(r.rate,1)), 0) AS open_amt,
              COALESCE(SUM(CASE WHEN t.date < ?1 THEN t.amount * COALESCE(r.rate,1) END), 0) AS overdue_amt,
              MIN(CASE WHEN t.date < ?1 THEN t.date END) AS oldest_overdue
       FROM contacts c
       LEFT JOIN transactions t ON t.contact_id = c.id AND t.direction = 'GELIR' AND t.status = 'BEKLIYOR' AND t.forecast = 0
       LEFT JOIN exchange_rates r ON r.currency = t.currency
       WHERE c.kind IN ('MUSTERI', 'HER_IKISI') AND c.active = 1
       GROUP BY c.id`
    )
    .bind(today)
    .all<{ id: number; name: string; credit_limit: number; payment_term: number; open_amt: number; overdue_amt: number; oldest_overdue: string | null }>();
  const chqRows = await db
    .prepare(
      `SELECT contact_id,
              SUM(CASE WHEN status IN ('PORTFOYDE','BANKADA_TAHSILDE') THEN amount ELSE 0 END) AS portfolio,
              SUM(CASE WHEN status IN ('PORTFOYDE','BANKADA_TAHSILDE') AND due_date < ?1 THEN amount ELSE 0 END) AS overdue,
              SUM(CASE WHEN status IN ('KARSILIKSIZ','PROTESTOLU') THEN 1 ELSE 0 END) AS bounced,
              SUM(CASE WHEN status IN ('KARSILIKSIZ','PROTESTOLU') THEN amount ELSE 0 END) AS bounced_amt
       FROM cheques WHERE type = 'ALINAN' GROUP BY contact_id`
    )
    .bind(today)
    .all<{ contact_id: number; portfolio: number; overdue: number; bounced: number; bounced_amt: number }>();
  const chqMap = new Map(chqRows.results.map((r) => [r.contact_id, r]));

  const customers: PartyScore[] = custRows.results.map((c) => {
    const q = chqMap.get(c.id);
    const exposure = c.open_amt + (q?.portfolio ?? 0) + (q?.bounced_amt ?? 0);
    const overdue = c.overdue_amt + (q?.overdue ?? 0) + (q?.bounced_amt ?? 0);
    const daysLate = c.oldest_overdue ? diffDays(c.oldest_overdue, today) : 0;
    const reasons: string[] = [];
    let score = 0;
    if (daysLate > 0) { score += Math.min(40, daysLate); reasons.push(`${daysLate} gündür geciken ödeme`); }
    if (exposure > 0 && overdue > 0) { score += Math.min(30, (overdue / exposure) * 60); reasons.push(`gecikme oranı %${Math.round((overdue / exposure) * 100)}`); }
    if (q?.bounced) { score += Math.min(30, q.bounced * 25); reasons.push(`${q.bounced} adet karşılıksız/protestolu çek-senet`); }
    if (c.credit_limit > 0 && exposure > c.credit_limit) { score += 10; reasons.push(`risk limiti (${fmt(c.credit_limit)}) aşıldı`); }
    score = Math.round(Math.min(100, score));
    if (!reasons.length) reasons.push("Ödemeler zamanında");
    return {
      id: c.id, ad: c.name, puan: score,
      seviye: riskLevel(score),
      gerekce: reasons, acikTutar: round2(exposure), gecikenTutar: round2(overdue),
    };
  }).sort((a, b) => b.puan - a.puan);

  const totalOverdue = customers.reduce((s, c) => s + c.gecikenTutar, 0);
  if (totalOverdue > 0) {
    const late = customers.filter((c) => c.gecikenTutar > 0);
    findings.push({
      kod: "TAHSILAT_GECIKMESI",
      baslik: "Tahsilat gecikmesi",
      seviye: totalOverdue > bigDelay * 3 ? "KRITIK" : "UYARI",
      aciklama: `${late.length} müşteride toplam ${fmt(totalOverdue)} gecikmiş alacak var: ${late.slice(0, 3).map((c) => `${c.ad} (${fmt(c.gecikenTutar)})`).join(", ")}.`,
      oneri: "Gecikmeler 30 günü geçen müşterilere yeni sevkiyatı peşin/teminatlı yapın; ihtarname sürecini avukatla değerlendirin.",
      deger: totalOverdue,
    });
  }

  // DSO: Alacak devir süresi (gün) = alacak / son 90 gün günlük ortalama satış (KDV dahil)
  const sales90 = await db
    .prepare("SELECT COALESCE(SUM(amount * (1 + vat_rate/100.0)), 0) AS s FROM sales WHERE date > date(?, '-90 day')")
    .bind(today).first<{ s: number }>();
  const receivables = customers.reduce((s, c) => s + c.acikTutar, 0);
  const dso = sales90?.s ? Math.round(receivables / (sales90.s / 90)) : 0;

  // ── 6) Tahsilatı hızlandırılması gereken müşteriler ─────────────
  const collectionTargets = customers
    .filter((c) => c.gecikenTutar > 0 || (c.puan >= 30 && c.acikTutar > 0))
    .slice(0, 5)
    .map((c) => ({
      ...c,
      oneri: c.gecikenTutar > bigDelay
        ? "Yöneticinin bizzat araması, yazılı ihtar ve yeni siparişleri durdurma"
        : c.puan >= 30
          ? "Erken ödeme iskontosu (%1-2) teklif edin veya çeklerini faktoringe verin"
          : "Vade hatırlatma mesajı gönderin",
    }));

  // ── 7) Tedarikçi risk puanları (bağımlılık + ödeme baskısı) ────
  const supRows = await db
    .prepare(
      `SELECT c.id, c.name,
              COALESCE(SUM(CASE WHEN t.status='GERCEKLESTI' AND t.date > date(?1,'-365 day') THEN t.amount END), 0) AS paid12,
              COALESCE(SUM(CASE WHEN t.status='BEKLIYOR' AND t.forecast = 0 THEN t.amount END), 0) AS open_amt,
              COALESCE(SUM(CASE WHEN t.status='BEKLIYOR' AND t.date < ?1 THEN t.amount END), 0) AS overdue_amt,
              COALESCE(SUM(CASE WHEN t.status='BEKLIYOR' AND t.date BETWEEN ?1 AND date(?1,'+15 day') THEN t.amount END), 0) AS due15
       FROM contacts c
       LEFT JOIN transactions t ON t.contact_id = c.id AND t.direction = 'GIDER'
       WHERE c.kind IN ('TEDARIKCI', 'HER_IKISI') AND c.active = 1
       GROUP BY c.id`
    )
    .bind(today)
    .all<{ id: number; name: string; paid12: number; open_amt: number; overdue_amt: number; due15: number }>();
  const totalPaid12 = supRows.results.reduce((s, r) => s + r.paid12, 0) || 1;
  const suppliers: PartyScore[] = supRows.results.map((s) => {
    const share = s.paid12 / totalPaid12;
    const reasons: string[] = [];
    let score = 0;
    if (share > 0.2) { score += Math.min(50, share * 100); reasons.push(`alımlardaki payı %${Math.round(share * 100)} (tedarikçi bağımlılığı)`); }
    if (s.overdue_amt > 0) { score += 30; reasons.push(`${fmt(s.overdue_amt)} gecikmiş ödememiz var (tedarik kesintisi riski)`); }
    if (s.due15 > cash * 0.3) { score += 20; reasons.push(`15 gün içinde ${fmt(s.due15)} ödeme`); }
    score = Math.round(Math.min(100, score));
    if (!reasons.length) reasons.push("Dengeli çalışma");
    return { id: s.id, ad: s.name, puan: score, seviye: riskLevel(score), gerekce: reasons, acikTutar: round2(s.open_amt), gecikenTutar: round2(s.overdue_amt) };
  }).sort((a, b) => b.puan - a.puan);
  const topSupplier = suppliers[0];
  if (topSupplier && topSupplier.puan >= 30) {
    findings.push({ kod: "TEDARIKCI_RISKI", baslik: "Tedarikçi riski", seviye: topSupplier.puan >= 60 ? "UYARI" : "BILGI", aciklama: `${topSupplier.ad}: ${topSupplier.gerekce.join(", ")}.`, oneri: "Kritik hammaddeler için en az bir alternatif tedarikçi onaylayın.", deger: topSupplier.puan });
  }

  // ── 8) Likidite oranları ────────────────────────────────────────
  const shortDebt = await db
    .prepare(
      `SELECT COALESCE(SUM(t.amount * COALESCE(r.rate,1)), 0) AS s FROM transactions t
       LEFT JOIN accounts a ON a.id = t.account_id
       LEFT JOIN exchange_rates r ON r.currency = t.currency
       WHERE t.direction = 'GIDER' AND t.status = 'BEKLIYOR' AND t.forecast = 0
         AND (a.type IS NULL OR a.type <> 'KREDI_KARTI') AND ${NOT_INTERNAL_TRANSFER}`
    ).first<{ s: number }>();
  const givenCheques = await db
    .prepare("SELECT COALESCE(SUM(amount),0) AS s FROM cheques WHERE type='VERILEN' AND status='PORTFOYDE'").first<{ s: number }>();
  const currentLiabilities = (shortDebt?.s ?? 0) + (givenCheques?.s ?? 0) + cardDebt;
  const currentRatio = currentLiabilities ? (Math.max(cash, 0) + receivables) / currentLiabilities : 99;
  const cashRatio = currentLiabilities ? Math.max(cash, 0) / currentLiabilities : 99;
  findings.push({
    kod: "LIKIDITE",
    baslik: "Likidite riski",
    seviye: currentRatio < 1 ? "KRITIK" : currentRatio < 1.5 ? "UYARI" : "IYI",
    aciklama: `Cari oran ${currentRatio.toFixed(2).replace(".", ",")} (hedef ≥ 1,5), nakit oranı ${cashRatio.toFixed(2).replace(".", ",")} (hedef ≥ 0,2). Kısa vadeli yükümlülükler ${fmt(currentLiabilities)}.`,
    oneri: currentRatio < 1.5 ? "Kısa vadeli borçların bir kısmını uzun vadeli krediye çevirmeyi (yapılandırma) değerlendirin." : undefined,
    deger: round2(currentRatio),
  });

  // ── 9) Aşırı stok riski ─────────────────────────────────────────
  const stock = await db
    .prepare(
      `SELECT p.id, p.name, p.stock_qty, p.cost, p.unit,
              COALESCE((SELECT SUM(s.qty) FROM sales s WHERE s.product_id = p.id AND s.date > date(?, '-90 day')), 0) / 3.0 AS monthly
       FROM products p WHERE p.active = 1 AND p.stock_qty > 0`
    ).bind(today)
    .all<{ id: number; name: string; stock_qty: number; cost: number; unit: string; monthly: number }>();
  const overstock = stock.results
    .map((p) => ({ ...p, months: p.monthly > 0 ? p.stock_qty / p.monthly : Infinity }))
    .filter((p) => p.months > 6);
  if (overstock.length) {
    const tied = overstock.reduce((s, p) => s + p.stock_qty * p.cost, 0);
    findings.push({
      kod: "ASIRI_STOK",
      baslik: "Aşırı stok riski",
      seviye: tied > cash * 0.2 ? "UYARI" : "BILGI",
      aciklama: `${overstock.map((p) => `${p.name}: ${p.months === Infinity ? "son 3 ayda satış yok" : `${p.months.toFixed(1)} aylık stok`}`).join("; ")}. Stokta bağlı nakit ${fmt(tied)}.`,
      oneri: "Bu ürünlerde yeni alımı durdurun; kampanya veya toplu satış ile stoğu nakde çevirin.",
      deger: tied,
    });
  }

  // ── 10) Kârlılık düşüşü (son 3 ay vs önceki 3 ay brüt marj) ─────
  const margin = await db
    .prepare(
      `SELECT CASE WHEN date > date(?1, '-90 day') THEN 'son' ELSE 'onceki' END AS donem,
              SUM(amount) AS ciro, SUM(cost) AS maliyet
       FROM sales WHERE date > date(?1, '-180 day') GROUP BY donem`
    ).bind(today)
    .all<{ donem: string; ciro: number; maliyet: number }>();
  const mNow = margin.results.find((m) => m.donem === "son");
  const mPrev = margin.results.find((m) => m.donem === "onceki");
  if (mNow?.ciro && mPrev?.ciro) {
    const gmNow = (mNow.ciro - mNow.maliyet) / mNow.ciro;
    const gmPrev = (mPrev.ciro - mPrev.maliyet) / mPrev.ciro;
    const drop = (gmPrev - gmNow) * 100;
    findings.push({
      kod: "KARLILIK",
      baslik: drop > 2 ? "Kârlılık düşüşü" : "Kârlılık",
      seviye: drop > 5 ? "KRITIK" : drop > 2 ? "UYARI" : "IYI",
      aciklama: `Brüt kâr marjı son 3 ayda %${(gmNow * 100).toFixed(1)}, önceki 3 ayda %${(gmPrev * 100).toFixed(1)}${drop > 0 ? ` (${drop.toFixed(1)} puan düşüş)` : ""}.`,
      oneri: drop > 2 ? "Maliyet artışını fiyatlara yansıtın; düşük marjlı müşteri/ürün kombinasyonlarını satış raporundan inceleyin." : undefined,
      deger: round2(gmNow * 100),
    });
  }

  // ── 11) Masraf azaltılabilecek kalemler ─────────────────────────
  const costs = await db
    .prepare(
      `SELECT cat.code, cat.name,
              SUM(CASE WHEN t.date > date(?1, '-90 day') THEN t.amount ELSE 0 END) / 3.0 AS son3,
              SUM(CASE WHEN t.date <= date(?1, '-90 day') THEN t.amount ELSE 0 END) / 9.0 AS onceki9
       FROM transactions t JOIN categories cat ON cat.id = t.category_id
       WHERE t.direction = 'GIDER' AND t.status = 'GERCEKLESTI' AND cat.opex = 1
         AND cat.code NOT IN ('MAAS', 'SGK', 'MUHTASAR', 'KIRA', 'FAIZ')
         AND t.date > date(?1, '-365 day')
       GROUP BY cat.id ORDER BY son3 DESC`
    ).bind(today)
    .all<{ code: string; name: string; son3: number; onceki9: number }>();
  const costCuts = costs.results
    .map((c) => ({
      kategori: c.name,
      aylikOrtalama: round2(c.son3),
      artis: c.onceki9 ? round2(((c.son3 - c.onceki9) / c.onceki9) * 100) : 0,
      tasarrufPotansiyeli: round2(c.son3 * 0.15 * 12), // %15 tasarruf → yıllık
    }))
    .filter((c) => c.artis > 5 || c.aylikOrtalama > 25000)
    .slice(0, 6);
  if (costCuts.length) {
    findings.push({
      kod: "MASRAF",
      baslik: "Masraf azaltılabilecek kalemler",
      seviye: "BILGI",
      aciklama: costCuts.slice(0, 3).map((c) => `${c.kategori} (aylık ${fmt(c.aylikOrtalama)}${c.artis > 5 ? `, %${c.artis} artış` : ""})`).join("; "),
      oneri: `Bu kalemlerde %15 tasarruf yıllık ${fmt(costCuts.reduce((s, c) => s + c.tasarrufPotansiyeli, 0))} nakit sağlar.`,
    });
  }

  const order: Record<Level, number> = { KRITIK: 0, UYARI: 1, BILGI: 2, IYI: 3 };
  findings.sort((a, b) => order[a.seviye] - order[b.seviye]);

  const result = {
    olusturma: new Date().toISOString(),
    metrikler: {
      nakit: round2(cash),
      dso,
      cariOran: round2(currentRatio),
      nakitOrani: round2(cashRatio),
      kisaVadeliBorc: round2(currentLiabilities),
      nakitAcigiTarihi: p365.firstNegativeDate,
      enDusukBakiye: p365.minBalance,
      enDusukTarih: p365.minDate,
      finansmanIhtiyaci: round2(Math.max(0, -p365.minBalance)),
      ekFinansman: p365.financingNeed,
      kullanilabilirKredi: p365.availableCredit,
    },
    bulgular: findings,
    krediDonemleri: negativePeriods,
    musteriRisk: customers,
    tedarikciRisk: suppliers,
    tahsilatHedefleri: collectionTargets,
    masrafOnerileri: costCuts,
    aiOzet: await aiSummary(env, findings),
  };
  await env.SESSIONS.put(CACHE_KEY, JSON.stringify(result), { expirationTtl: 1800 });
  return result;
}

/** Workers AI ile yönetici özeti. AI bağlı değilse kural tabanlı özet döner. */
async function aiSummary(env: Env, findings: Finding[]): Promise<{ kaynak: string; metin: string }> {
  const important = findings.filter((f) => f.seviye === "KRITIK" || f.seviye === "UYARI");
  const fallback = important.length
    ? `Dikkat gerektiren ${important.length} konu var. Öncelik: ${important.slice(0, 3).map((f) => f.baslik.toLowerCase()).join(", ")}. ${important[0].oneri ?? ""}`
    : "Finansal göstergeler dengeli; kritik risk tespit edilmedi.";
  if (!env.AI) return { kaynak: "kural-motoru", metin: fallback };
  try {
    const prompt = findings.map((f) => `- [${f.seviye}] ${f.baslik}: ${f.aciklama}${f.oneri ? " Öneri: " + f.oneri : ""}`).join("\n");
    const res = (await env.AI.run("@cf/meta/llama-3.1-8b-instruct" as keyof AiModels, {
      messages: [
        { role: "system", content: "Sen deneyimli bir Türk CFO'sun. Şirket yönetimine kısa, net, Türkçe ve uygulanabilir öneriler yazarsın. Rakam uydurmazsın, sadece verilen bulguları kullanırsın." },
        { role: "user", content: `Aşağıdaki finansal bulgulara göre yönetime en fazla 6 cümlelik bir özet ve öncelik sırasına göre 3 aksiyon önerisi yaz:\n${prompt}` },
      ],
      max_tokens: 400,
    } as never)) as { response?: string };
    return res.response ? { kaynak: "workers-ai", metin: res.response.trim() } : { kaynak: "kural-motoru", metin: fallback };
  } catch {
    return { kaynak: "kural-motoru", metin: fallback };
  }
}

function riskLevel(score: number): PartyScore["seviye"] {
  return score >= 60 ? "YUKSEK" : score >= 30 ? "ORTA" : "DUSUK";
}

function formatDate(d: string): string {
  const [y, m, day] = d.split("-");
  return `${day}.${m}.${y}`;
}
