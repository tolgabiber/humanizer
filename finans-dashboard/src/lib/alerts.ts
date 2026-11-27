// ═══════════════════════════════════════════════════════════════════
// Otomatik uyarılar
// computeAlerts(): Anlık hesaplanır (dashboard ve uyarı ekranı).
// persistAndNotify(): Cron tarafından her sabah çalıştırılır; uyarıları
//   kaydeder ve yöneticilere SMS / e-posta / WhatsApp özetini kuyruğa atar.
// ═══════════════════════════════════════════════════════════════════
import type { Env } from "../types";
import { addDays, diffDays, loadRates, round2, todayTR, toTRY } from "./util";
import { NOT_INTERNAL_TRANSFER, buildProjection, fmt, loadAccountBalances, loadSettings } from "./finance";
import { taxDeadlines } from "./tax";
import { dispatchNotification } from "./notify";

export interface Alert {
  seviye: "KRITIK" | "UYARI" | "BILGI";
  kod: string;
  baslik: string;
  mesaj: string;
  tarih?: string;
  tutar?: number;
}

// Kategori → uyarı türü eşlemesi
const CATEGORY_ALERT: Record<string, { kod: string; baslik: string }> = {
  MAAS: { kod: "MAAS_GUNU", baslik: "Maaş günü yaklaşıyor" },
  SGK: { kod: "VERGI_GUNU", baslik: "SGK ödeme günü" },
  KDV: { kod: "VERGI_GUNU", baslik: "KDV ödeme günü" },
  MUHTASAR: { kod: "VERGI_GUNU", baslik: "Muhtasar ödeme günü" },
  KURUMLAR: { kod: "VERGI_GUNU", baslik: "Kurumlar/geçici vergi günü" },
  KREDI_TAKSIT: { kod: "KREDI_TAKSITI", baslik: "Kredi taksiti geliyor" },
  FAIZ: { kod: "KREDI_TAKSITI", baslik: "Kredi faizi ödemesi" },
  LEASING: { kod: "KREDI_TAKSITI", baslik: "Leasing taksiti geliyor" },
  ELEKTRIK: { kod: "FATURA", baslik: "Elektrik faturası" },
  SU: { kod: "FATURA", baslik: "Su faturası" },
  DOGALGAZ: { kod: "FATURA", baslik: "Doğalgaz faturası" },
  KK_ODEME: { kod: "KREDI_KARTI", baslik: "Kredi kartı ekstresi" },
};

const dmy = (d: string) => d.split("-").reverse().join(".");

function levelByDays(days: number): Alert["seviye"] {
  return days <= 1 ? "KRITIK" : days <= 3 ? "UYARI" : "BILGI";
}

export async function computeAlerts(env: Env): Promise<Alert[]> {
  const db = env.FINDB;
  const today = todayTR();
  const settings = await loadSettings(db);
  const horizon = +(settings.uyari_gun_once ?? 7);
  const lowCash = +(settings.dusuk_kasa_esigi ?? 250000);
  const bigDelay = +(settings.buyuk_gecikme_tutari ?? 50000);
  const until = addDays(today, horizon);
  const rates = await loadRates(db);
  const alerts: Alert[] = [];

  // 1) Yaklaşan ödemeler (kategoriye göre özel başlık)
  const { results: pay } = await db
    .prepare(
      `SELECT t.date, t.amount, t.currency, t.description, cat.code, cat.name AS cat_name, c.name AS contact
       FROM transactions t
       LEFT JOIN accounts a ON a.id = t.account_id
       LEFT JOIN categories cat ON cat.id = t.category_id
       LEFT JOIN contacts c ON c.id = t.contact_id
       WHERE t.direction = 'GIDER' AND t.status = 'BEKLIYOR' AND t.date <= ?
         AND (a.type IS NULL OR a.type <> 'KREDI_KARTI') AND ${NOT_INTERNAL_TRANSFER}
       ORDER BY t.date`
    ).bind(until)
    .all<{ date: string; amount: number; currency: string; description: string | null; code: string | null; cat_name: string | null; contact: string | null }>();
  for (const p of pay) {
    const days = diffDays(today, p.date);
    const meta = CATEGORY_ALERT[p.code ?? ""] ?? { kod: "ODEME_GUNU", baslik: "Ödeme günü yaklaşıyor" };
    const tutar = round2(toTRY(p.amount, p.currency, rates));
    alerts.push({
      seviye: days < 0 ? "KRITIK" : levelByDays(days),
      kod: days < 0 ? "GECIKMIS_ODEME" : meta.kod,
      baslik: days < 0 ? "Gecikmiş ödeme" : meta.baslik,
      mesaj: `${p.contact ?? p.cat_name ?? ""} — ${fmt(tutar)} ${days < 0 ? `(${-days} gün gecikti)` : days === 0 ? "(bugün)" : `(${days} gün sonra, ${dmy(p.date)})`}`,
      tarih: p.date,
      tutar,
    });
  }

  // 2) Çek / senet vadeleri, vadesi geçenler, karşılıksızlar
  const { results: cq } = await db
    .prepare(
      `SELECT q.kind, q.type, q.amount, q.currency, q.due_date, q.status, q.serial_no, c.name AS contact
       FROM cheques q LEFT JOIN contacts c ON c.id = q.contact_id
       WHERE (q.status IN ('PORTFOYDE','BANKADA_TAHSILDE') AND q.due_date <= ?)
          OR q.status IN ('KARSILIKSIZ','PROTESTOLU')
       ORDER BY q.due_date`
    ).bind(until)
    .all<{ kind: string; type: string; amount: number; currency: string; due_date: string; status: string; serial_no: string | null; contact: string | null }>();
  for (const q of cq) {
    const kind = q.kind === "SENET" ? "Senet" : "Çek";
    const tutar = round2(toTRY(q.amount, q.currency, rates));
    const days = diffDays(today, q.due_date);
    if (q.status === "KARSILIKSIZ" || q.status === "PROTESTOLU") {
      alerts.push({ seviye: "KRITIK", kod: "KARSILIKSIZ", baslik: `${q.status === "KARSILIKSIZ" ? "Karşılıksız" : "Protestolu"} ${kind.toLowerCase()}`, mesaj: `${q.contact ?? ""} · ${q.serial_no ?? ""} — ${fmt(tutar)}. Hukuki takip başlatılmalı.`, tarih: q.due_date, tutar });
    } else if (days < 0) {
      alerts.push({ seviye: "KRITIK", kod: "VADESI_GECMIS_CEK", baslik: `Vadesi geçmiş ${q.type === "ALINAN" ? "alınan" : "verilen"} ${kind.toLowerCase()}`, mesaj: `${q.contact ?? ""} · ${q.serial_no ?? ""} — ${fmt(tutar)} (${-days} gün geçti)`, tarih: q.due_date, tutar });
    } else {
      alerts.push({
        seviye: q.type === "VERILEN" ? levelByDays(days) : "BILGI",
        kod: q.kind === "SENET" ? "SENET_VADESI" : "CEK_VADESI",
        baslik: `${kind} vadesi geliyor (${q.type === "ALINAN" ? "tahsilat" : "ödeme"})`,
        mesaj: `${q.contact ?? ""} · ${q.serial_no ?? ""} — ${fmt(tutar)} · ${days === 0 ? "bugün" : `${days} gün sonra (${dmy(q.due_date)})`}`,
        tarih: q.due_date,
        tutar,
      });
    }
  }

  // 3) Vergi takvimi (beyanname günleri)
  for (const t of await taxDeadlines(db, today, until)) {
    const days = diffDays(today, t.tarih);
    alerts.push({ seviye: levelByDays(days), kod: "VERGI_GUNU", baslik: "Vergi günü yaklaşıyor", mesaj: `${t.ad} — son gün ${dmy(t.tarih)}${t.kaydirildi ? ` (asıl tarih ${dmy(t.asilTarih)} hafta sonu/tatil olduğu için kaydırıldı)` : ""}`, tarih: t.tarih });
  }

  // 4) Düşük kasa ve negatif nakit günü
  const accounts = await loadAccountBalances(db, rates);
  const cash = accounts.filter((a) => ["KASA", "BANKA", "POS"].includes(a.type)).reduce((s, a) => s + a.balanceTRY, 0);
  if (cash < lowCash) {
    alerts.push({ seviye: cash < 0 ? "KRITIK" : "UYARI", kod: "DUSUK_KASA", baslik: "Düşük nakit bakiyesi", mesaj: `Toplam nakit ${fmt(cash)}; güvenlik eşiği ${fmt(lowCash)}.`, tutar: round2(cash) });
  }
  for (const a of accounts.filter((x) => x.type === "BANKA" && x.balance < 0)) {
    alerts.push({ seviye: "UYARI", kod: "KMH_KULLANIMI", baslik: "Banka hesabı eksi bakiyede (KMH)", mesaj: `${a.name}: ${fmt(a.balanceTRY)} — KMH faizi işliyor.`, tutar: a.balanceTRY });
  }
  const p90 = await buildProjection(db, 90);
  if (p90.firstNegativeDate) {
    const days = diffDays(today, p90.firstNegativeDate);
    alerts.push({ seviye: days <= 30 ? "KRITIK" : "UYARI", kod: "NEGATIF_NAKIT", baslik: "Negatif nakit oluşacak gün", mesaj: `${dmy(p90.firstNegativeDate)} tarihinde (${days} gün sonra) nakit eksiye düşüyor. En düşük: ${fmt(p90.minBalance)}.`, tarih: p90.firstNegativeDate, tutar: p90.minBalance });
  }

  // 5) Büyük tahsilat gecikmeleri
  const { results: late } = await db
    .prepare(
      `SELECT c.name, SUM(t.amount * COALESCE(r.rate,1)) AS total, MIN(t.date) AS oldest
       FROM transactions t JOIN contacts c ON c.id = t.contact_id
       LEFT JOIN exchange_rates r ON r.currency = t.currency
       WHERE t.direction = 'GELIR' AND t.status = 'BEKLIYOR' AND t.date < ?
       GROUP BY c.id HAVING total >= ? ORDER BY total DESC`
    ).bind(today, bigDelay)
    .all<{ name: string; total: number; oldest: string }>();
  for (const l of late) {
    const days = diffDays(l.oldest, today);
    alerts.push({ seviye: days > 30 ? "KRITIK" : "UYARI", kod: "BUYUK_GECIKME", baslik: "Büyük tahsilat gecikmesi", mesaj: `${l.name}: ${fmt(l.total)} (${days} gündür gecikiyor)`, tutar: round2(l.total) });
  }

  const rank = { KRITIK: 0, UYARI: 1, BILGI: 2 };
  return alerts.sort((a, b) => rank[a.seviye] - rank[b.seviye] || (a.tarih ?? "").localeCompare(b.tarih ?? ""));
}

/** Cron: uyarıları kaydeder, KRİTİK/UYARI olanları ilgili kullanıcılara bildirir. */
export async function persistAndNotify(env: Env) {
  const db = env.FINDB;
  const alerts = await computeAlerts(env);
  await db.prepare("DELETE FROM alerts WHERE is_read = 0 AND date(created_at) < date('now', '-30 day')").run();
  const stmts = alerts.map((a) =>
    db.prepare("INSERT INTO alerts (level, code, message, due_date) VALUES (?, ?, ?, ?)").bind(a.seviye, a.kod, `${a.baslik}: ${a.mesaj}`, a.tarih ?? null)
  );
  if (stmts.length) await db.batch(stmts);

  const important = alerts.filter((a) => a.seviye !== "BILGI");
  if (!important.length) return { uyari: alerts.length, bildirim: 0 };

  const sirket = env.SIRKET_ADI ?? "Finans Dashboard";
  const body =
    `${sirket} — ${dmy(todayTR())} finans uyarıları\n\n` +
    important.slice(0, 15).map((a) => `${a.seviye === "KRITIK" ? "🔴" : "🟠"} ${a.baslik}: ${a.mesaj}`).join("\n") +
    (important.length > 15 ? `\n… ve ${important.length - 15} uyarı daha` : "");

  const { results: users } = await db
    .prepare("SELECT email, phone, notify_email, notify_sms, notify_whatsapp FROM users WHERE active = 1 AND role IN ('YONETICI', 'FINANS')")
    .all<{ email: string | null; phone: string | null; notify_email: number; notify_sms: number; notify_whatsapp: number }>();
  let count = 0;
  for (const u of users) {
    const targets: [string, string | null, number][] = [
      ["EMAIL", u.email, u.notify_email],
      ["SMS", u.phone, u.notify_sms],
      ["WHATSAPP", u.phone, u.notify_whatsapp],
    ];
    for (const [channel, recipient, enabled] of targets) {
      if (!enabled || !recipient) continue;
      const row = await db
        .prepare("INSERT INTO notifications (channel, recipient, subject, body) VALUES (?, ?, ?, ?) RETURNING id")
        .bind(channel, recipient, `${sirket}: ${important.length} finans uyarısı`, body)
        .first<{ id: number }>();
      if (!row) continue;
      count++;
      if (env.NOTIFY_QUEUE) await env.NOTIFY_QUEUE.send({ notificationId: row.id });
      else await dispatchNotification(env, row.id);
    }
  }
  return { uyari: alerts.length, bildirim: count };
}
