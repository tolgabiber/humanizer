// ═══════════════════════════════════════════════════════════════════
// Finans motoru: bakiyeler, dashboard göstergeleri, nakit projeksiyonu,
// günlük nakit akış takvimi.
//
// Temel tanımlar (CFO yaklaşımı):
//  * Nakit hesapları: KASA + BANKA + POS. Kredi kartı bir borç hesabıdır.
//  * Kesinleşmiş (forecast=0) bekleyen kayıtlar borç/alacak toplamlarına,
//    bütçe tahminleri (forecast=1) yalnızca projeksiyona girer.
//  * Projeksiyon temkinlidir: vadesi geçmiş alacaklar ve vadesi geçmiş
//    alınan çekler "tahsil edilecek" sayılmaz; vadesi geçmiş borçlar
//    bugün ödenecek kabul edilir.
//  * Banka/çek/vergi vadeleri hafta sonu ve resmi tatilde bir sonraki
//    iş gününe kayar.
// ═══════════════════════════════════════════════════════════════════
import { addDays, loadRates, monthEnd, monthStart, round2, todayTR, toTRY, type Rates } from "./util";
import { loadHolidays, nextBusinessDay, type HolidayMap } from "./holidays";

export interface AccountBalance {
  id: number;
  name: string;
  type: string;
  bank_name: string | null;
  iban: string | null;
  currency: string;
  balance: number;       // Hesabın kendi para biriminde
  balanceTRY: number;
  credit_limit: number;
  availableCredit: number;
}

const CASH_TYPES = new Set(["KASA", "BANKA", "POS"]);

/**
 * Nakit hesapları arası virman (kasa→banka, POS→banka) toplam nakdi
 * değiştirmez; nakit akışı hesaplarında hariç tutulur. Kredi kartı
 * borcu ödemesi ise gerçek nakit çıkışıdır ve dahil edilir.
 */
export const NOT_INTERNAL_TRANSFER =
  "(t.counter_account_id IS NULL OR t.counter_account_id NOT IN (SELECT id FROM accounts WHERE type IN ('KASA','BANKA','POS')))";

export async function loadAccountBalances(db: D1Database, rates: Rates): Promise<AccountBalance[]> {
  const { results } = await db
    .prepare(
      `SELECT a.id, a.name, a.type, a.bank_name, a.iban, a.currency, a.credit_limit,
         a.opening_balance
         + COALESCE((SELECT SUM(CASE WHEN t.direction = 'GELIR' THEN t.amount ELSE -t.amount END)
                     FROM transactions t WHERE t.account_id = a.id AND t.status = 'GERCEKLESTI'), 0)
         + COALESCE((SELECT SUM(t.amount) FROM transactions t
                     WHERE t.counter_account_id = a.id AND t.status = 'GERCEKLESTI'), 0) AS balance
       FROM accounts a WHERE a.active = 1 ORDER BY a.type, a.id`
    )
    .all<Omit<AccountBalance, "balanceTRY" | "availableCredit">>();
  return results.map((a) => {
    const balanceTRY = round2(toTRY(a.balance, a.currency, rates));
    // KMH / kredi kartı: limit - kullanılan (negatif bakiye)
    const used = Math.max(0, -a.balance);
    const availableCredit = Math.max(0, a.credit_limit - used) * (rates[a.currency] ?? 1);
    return { ...a, balance: round2(a.balance), balanceTRY, availableCredit: round2(availableCredit) };
  });
}

// ── Nakit projeksiyonu ───────────────────────────────────────────
export interface FlowItem {
  date: string;
  originalDate: string;
  direction: "GELIR" | "GIDER";
  amount: number;          // TL
  label: string;
  source: "ISLEM" | "CEK" | "SENET" | "SIPARIS";
  forecast: boolean;
  shifted: boolean;        // Tatil/hafta sonu nedeniyle kaydırıldı mı
}

export interface ProjectionDay {
  date: string;
  inflow: number;
  outflow: number;
  balance: number;
  holiday?: string;
  weekend: boolean;
  items: FlowItem[];
}

export interface Projection {
  today: string;
  days: number;
  startBalance: number;
  endBalance: number;
  minBalance: number;
  minDate: string;
  firstNegativeDate: string | null;
  availableCredit: number;
  financingNeed: number;       // Kredi limitleri de bitiyorsa ek finansman
  creditUseNeeded: boolean;    // Nakit eksiye düşüyor ama limit yetiyor
  totalIn: number;
  totalOut: number;
  excludedOverdueReceivables: number;
  series: ProjectionDay[];
}

interface ProjectionOptions {
  includeOverdueReceivables?: boolean;
  includeOrders?: boolean;
  includeForecast?: boolean;
}

/** Bekleyen tüm nakit hareketlerini (işlem, çek/senet, sipariş) tarihe göre toplar. */
export async function collectFlows(
  db: D1Database,
  rates: Rates,
  holidays: HolidayMap,
  today: string,
  end: string,
  opts: ProjectionOptions = {}
): Promise<{ items: FlowItem[]; excludedOverdue: number }> {
  const items: FlowItem[] = [];
  let excludedOverdue = 0;
  const includeForecast = opts.includeForecast !== false;

  const place = (
    direction: "GELIR" | "GIDER",
    date: string,
    amount: number,
    label: string,
    source: FlowItem["source"],
    forecast: boolean,
    shiftable: boolean
  ) => {
    let d = date;
    if (d < today) {
      if (direction === "GELIR" && !opts.includeOverdueReceivables) {
        excludedOverdue += amount;
        return;
      }
      d = today;
    }
    const shiftedDate = shiftable ? nextBusinessDay(d, holidays) : d;
    if (shiftedDate > end) return;
    items.push({ date: shiftedDate, originalDate: date, direction, amount: round2(amount), label, source, forecast, shifted: shiftedDate !== d });
  };

  // 1) Bekleyen işlemler (kredi kartı harcamaları hariç: onlar ekstre ödemesiyle nakde döner)
  const tx = await db
    .prepare(
      `SELECT t.direction, t.date, t.amount, t.currency, t.method, t.forecast, t.description,
              c.name AS contact, cat.name AS category
       FROM transactions t
       LEFT JOIN accounts a ON a.id = t.account_id
       LEFT JOIN contacts c ON c.id = t.contact_id
       LEFT JOIN categories cat ON cat.id = t.category_id
       WHERE t.status = 'BEKLIYOR' AND t.date <= ?
         AND (a.type IS NULL OR a.type <> 'KREDI_KARTI')
         AND ${NOT_INTERNAL_TRANSFER}
         ${includeForecast ? "" : "AND t.forecast = 0"}`
    )
    .bind(end)
    .all<{ direction: "GELIR" | "GIDER"; date: string; amount: number; currency: string; method: string; forecast: number; description: string | null; contact: string | null; category: string | null }>();
  for (const t of tx.results) {
    const label = [t.contact, t.category, t.description].filter(Boolean).join(" · ");
    place(t.direction, t.date, toTRY(t.amount, t.currency, rates), label, "ISLEM", !!t.forecast, !["NAKIT", "POS"].includes(t.method));
  }

  // 2) Portföydeki çek ve senetler
  const cq = await db
    .prepare(
      `SELECT q.kind, q.type, q.amount, q.currency, q.due_date, q.serial_no, c.name AS contact
       FROM cheques q LEFT JOIN contacts c ON c.id = q.contact_id
       WHERE q.status IN ('PORTFOYDE', 'BANKADA_TAHSILDE') AND q.due_date <= ?`
    )
    .bind(end)
    .all<{ kind: string; type: string; amount: number; currency: string; due_date: string; serial_no: string | null; contact: string | null }>();
  for (const q of cq.results) {
    const kind = q.kind === "SENET" ? "Senet" : "Çek";
    place(
      q.type === "ALINAN" ? "GELIR" : "GIDER",
      q.due_date,
      toTRY(q.amount, q.currency, rates),
      `${q.type === "ALINAN" ? "Alınan" : "Verilen"} ${kind} ${q.serial_no ?? ""} · ${q.contact ?? ""}`.trim(),
      q.kind === "SENET" ? "SENET" : "CEK",
      false,
      true
    );
  }

  // 3) Henüz faturalanmamış siparişlerin tahmini tahsilat/ödemesi
  if (opts.includeOrders !== false) {
    const or = await db
      .prepare(
        `SELECT o.type, o.amount, o.currency, o.expected_cash_date, o.order_no, c.name AS contact
         FROM orders o LEFT JOIN contacts c ON c.id = o.contact_id
         WHERE o.status IN ('ACIK', 'TESLIM_BEKLIYOR', 'TESLIM_EDILDI', 'FATURALANACAK')
           AND o.expected_cash_date IS NOT NULL AND o.expected_cash_date <= ?`
      )
      .bind(end)
      .all<{ type: string; amount: number; currency: string; expected_cash_date: string; order_no: string | null; contact: string | null }>();
    for (const o of or.results) {
      place(
        o.type === "ALINAN" ? "GELIR" : "GIDER",
        o.expected_cash_date,
        toTRY(o.amount, o.currency, rates),
        `Sipariş ${o.order_no ?? ""} · ${o.contact ?? ""}`.trim(),
        "SIPARIS",
        true,
        true
      );
    }
  }

  items.sort((a, b) => a.date.localeCompare(b.date));
  return { items, excludedOverdue: round2(excludedOverdue) };
}

export async function buildProjection(db: D1Database, days: number, opts: ProjectionOptions = {}): Promise<Projection> {
  const today = todayTR();
  const end = addDays(today, days);
  const rates = await loadRates(db);
  const [accounts, holidays] = await Promise.all([
    loadAccountBalances(db, rates),
    loadHolidays(db, today, addDays(end, 15)),
  ]);
  const cashAccounts = accounts.filter((a) => CASH_TYPES.has(a.type));
  const startBalance = round2(cashAccounts.reduce((s, a) => s + a.balanceTRY, 0));
  const availableCredit = round2(accounts.reduce((s, a) => s + a.availableCredit, 0));

  const { items, excludedOverdue } = await collectFlows(db, rates, holidays, today, end, opts);
  const byDate = new Map<string, FlowItem[]>();
  for (const it of items) {
    const arr = byDate.get(it.date) ?? [];
    arr.push(it);
    byDate.set(it.date, arr);
  }

  const series: ProjectionDay[] = [];
  let balance = startBalance;
  let minBalance = startBalance;
  let minDate = today;
  let firstNegativeDate: string | null = null;
  let totalIn = 0;
  let totalOut = 0;
  for (let i = 0; i <= days; i++) {
    const date = addDays(today, i);
    const dayItems = byDate.get(date) ?? [];
    const inflow = dayItems.filter((x) => x.direction === "GELIR").reduce((s, x) => s + x.amount, 0);
    const outflow = dayItems.filter((x) => x.direction === "GIDER").reduce((s, x) => s + x.amount, 0);
    balance += inflow - outflow;
    totalIn += inflow;
    totalOut += outflow;
    if (balance < minBalance) { minBalance = balance; minDate = date; }
    if (balance < 0 && !firstNegativeDate) firstNegativeDate = date;
    const wd = new Date(date + "T00:00:00Z").getUTCDay();
    series.push({
      date,
      inflow: round2(inflow),
      outflow: round2(outflow),
      balance: round2(balance),
      holiday: holidays.get(date)?.name,
      weekend: wd === 0 || wd === 6,
      items: dayItems,
    });
  }

  const gap = Math.max(0, -minBalance);
  return {
    today,
    days,
    startBalance,
    endBalance: round2(balance),
    minBalance: round2(minBalance),
    minDate,
    firstNegativeDate,
    availableCredit,
    financingNeed: round2(Math.max(0, gap - availableCredit)),
    creditUseNeeded: gap > 0,
    totalIn: round2(totalIn),
    totalOut: round2(totalOut),
    excludedOverdueReceivables: excludedOverdue,
    series,
  };
}

// ── Ana dashboard ────────────────────────────────────────────────
export type RiskLevel = "YESIL" | "SARI" | "KIRMIZI";

export async function buildDashboard(db: D1Database) {
  const today = todayTR();
  const rates = await loadRates(db);
  const accounts = await loadAccountBalances(db, rates);
  const settings = await loadSettings(db);
  const lowCash = +(settings.dusuk_kasa_esigi ?? 250000);

  const kasa = accounts.filter((a) => a.type === "KASA").reduce((s, a) => s + a.balanceTRY, 0);
  const banka = accounts.filter((a) => a.type === "BANKA" || a.type === "POS").reduce((s, a) => s + a.balanceTRY, 0);
  const toplamNakit = kasa + banka;
  const krediKartiBorcu = accounts
    .filter((a) => a.type === "KREDI_KARTI")
    .reduce((s, a) => s + Math.max(0, -a.balanceTRY), 0);
  const kullanilabilirKredi = accounts.reduce((s, a) => s + a.availableCredit, 0);

  // Bugünkü gerçekleşen nakit hareketleri (kredi kartı hesabı hariç)
  const todayFlows = await db
    .prepare(
      `SELECT t.direction, SUM(t.amount * COALESCE(r.rate, 1)) AS total
       FROM transactions t
       JOIN accounts a ON a.id = t.account_id AND a.type <> 'KREDI_KARTI'
       LEFT JOIN exchange_rates r ON r.currency = t.currency
       WHERE t.status = 'GERCEKLESTI' AND t.date = ? AND ${NOT_INTERNAL_TRANSFER}
       GROUP BY t.direction`
    )
    .bind(today)
    .all<{ direction: string; total: number }>();
  const bugunTahsilat = todayFlows.results.find((r) => r.direction === "GELIR")?.total ?? 0;
  const bugunOdeme = todayFlows.results.find((r) => r.direction === "GIDER")?.total ?? 0;

  // Kesinleşmiş bekleyen alacak / borç (çek-senet dahil)
  const pending = await db
    .prepare(
      `SELECT t.direction,
              SUM(t.amount * COALESCE(r.rate, 1)) AS total,
              SUM(CASE WHEN t.date < ?1 THEN t.amount * COALESCE(r.rate, 1) ELSE 0 END) AS overdue,
              SUM(CASE WHEN t.date <= date(?1, '+30 day') THEN t.amount * COALESCE(r.rate, 1) ELSE 0 END) AS next30
       FROM transactions t
       LEFT JOIN accounts a ON a.id = t.account_id
       LEFT JOIN exchange_rates r ON r.currency = t.currency
       WHERE t.status = 'BEKLIYOR' AND t.forecast = 0
         AND (a.type IS NULL OR a.type <> 'KREDI_KARTI')
         AND ${NOT_INTERNAL_TRANSFER}
       GROUP BY t.direction`
    )
    .bind(today)
    .all<{ direction: string; total: number; overdue: number; next30: number }>();
  const pIn = pending.results.find((r) => r.direction === "GELIR");
  const pOut = pending.results.find((r) => r.direction === "GIDER");

  const cheq = await db
    .prepare(
      `SELECT q.type,
              SUM(q.amount * COALESCE(r.rate, 1)) AS total,
              SUM(CASE WHEN q.due_date <= date(?1, '+30 day') THEN q.amount * COALESCE(r.rate, 1) ELSE 0 END) AS next30,
              SUM(CASE WHEN q.due_date < ?1 THEN q.amount * COALESCE(r.rate, 1) ELSE 0 END) AS overdue
       FROM cheques q LEFT JOIN exchange_rates r ON r.currency = q.currency
       WHERE q.status IN ('PORTFOYDE', 'BANKADA_TAHSILDE')
       GROUP BY q.type`
    )
    .bind(today)
    .all<{ type: string; total: number; next30: number; overdue: number }>();
  const cIn = cheq.results.find((r) => r.type === "ALINAN");
  const cOut = cheq.results.find((r) => r.type === "VERILEN");

  const toplamAlacak = (pIn?.total ?? 0) + (cIn?.total ?? 0);
  const toplamBorc = (pOut?.total ?? 0) + (cOut?.total ?? 0) + krediKartiBorcu;

  // Projeksiyonlar
  const p90 = await buildProjection(db, 90);
  const at = (d: number) => p90.series[Math.min(d, p90.series.length - 1)];
  const minWithin = (d: number) => Math.min(...p90.series.slice(0, d + 1).map((s) => s.balance));
  const window = (d: number) => {
    const s = p90.series.slice(1, d + 1);
    const daySum = (k: "inflow" | "outflow") => p90.series[0][k] + s.reduce((x, y) => x + y[k], 0);
    return {
      gun: d,
      tahsilat: round2(daySum("inflow")),
      odeme: round2(daySum("outflow")),
      bakiye: at(d).balance,
      enDusuk: round2(minWithin(d)),
    };
  };

  // Risk seviyesi
  const min30 = minWithin(30);
  const min90 = p90.minBalance;
  let risk: RiskLevel = "YESIL";
  const riskNedenleri: string[] = [];
  if (min30 < 0) {
    risk = "KIRMIZI";
    riskNedenleri.push(`30 gün içinde nakit eksiye düşüyor (en düşük ${fmt(min30)}).`);
  }
  if (min90 < 0 && -min90 > kullanilabilirKredi) {
    risk = "KIRMIZI";
    riskNedenleri.push("90 günlük nakit açığı mevcut kredi limitlerini aşıyor.");
  }
  if (risk !== "KIRMIZI") {
    if (min90 < 0) { risk = "SARI"; riskNedenleri.push(`90 gün içinde nakit açığı oluşuyor (${p90.firstNegativeDate}).`); }
    if (min30 < lowCash) { risk = "SARI"; riskNedenleri.push(`30 gün içinde nakit güvenlik eşiğinin (${fmt(lowCash)}) altına iniyor.`); }
    if ((pIn?.overdue ?? 0) + (cIn?.overdue ?? 0) > toplamNakit * 0.25) {
      risk = "SARI";
      riskNedenleri.push("Gecikmiş alacaklar nakit varlığın %25'ini aşıyor.");
    }
  }
  if (!riskNedenleri.length) riskNedenleri.push("Önümüzdeki 90 günde nakit dengesi güvenli görünüyor.");

  return {
    tarih: today,
    sirket: settings.sirket_adi ?? "",
    kartlar: {
      bugunkuKasa: round2(kasa),
      bankaBakiyesi: round2(banka),
      toplamNakit: round2(toplamNakit),
      bugunkuTahsilat: round2(bugunTahsilat),
      bugunkuOdeme: round2(bugunOdeme),
      // "Bekleyen" = vadesi gelmiş + 30 gün içinde vadesi gelecek (gecikenler dahil)
      bekleyenTahsilat: round2((pIn?.next30 ?? 0) + (cIn?.next30 ?? 0)),
      bekleyenTahsilatGeciken: round2((pIn?.overdue ?? 0) + (cIn?.overdue ?? 0)),
      bekleyenOdeme: round2((pOut?.next30 ?? 0) + (cOut?.next30 ?? 0)),
      bekleyenOdemeGeciken: round2((pOut?.overdue ?? 0) + (cOut?.overdue ?? 0)),
      nakit7: window(7),
      nakit30: window(30),
      nakit90: window(90),
      risk,
      riskNedenleri,
      kullanilabilirKredi: round2(kullanilabilirKredi),
      toplamBorc: round2(toplamBorc),
      toplamAlacak: round2(toplamAlacak),
      krediKartiBorcu: round2(krediKartiBorcu),
      netIsletmeSermayesi: round2(toplamNakit + toplamAlacak - toplamBorc),
    },
    hesaplar: accounts,
    kurlar: rates,
    nakitAcigiTarihi: p90.firstNegativeDate,
    projeksiyon90: p90.series.map((s) => ({ date: s.date, balance: s.balance, inflow: s.inflow, outflow: s.outflow })),
  };
}

// ── Günlük nakit akış takvimi ────────────────────────────────────
// Tahsilat türleri kullanıcının istediği ayrımla gruplanır.
export const INFLOW_TYPES: Record<string, string> = {
  CEK: "Çek Tahsilatı",
  SENET: "Senet Tahsilatı",
  EFT: "EFT",
  FAST: "FAST",
  HAVALE: "Havale",
  POS: "POS Tahsilatı",
  KREDI_KARTI: "Kredi Kartı Tahsilatı",
  NAKIT: "Nakit Tahsilat",
  CARI: "Cari Tahsilat",
  VERGI_IADESI: "Vergi İadesi",
  DIGER: "Diğer Gelirler",
};

function inflowType(method: string, categoryCode: string | null): string {
  if (categoryCode === "VERGI_IADESI") return "VERGI_IADESI";
  if (categoryCode === "CARI_TAHSILAT") return "CARI";
  if (method in INFLOW_TYPES) return method;
  return "DIGER";
}

export async function buildCalendar(db: D1Database, month: string) {
  const from = monthStart(month + "-01");
  const to = monthEnd(from);
  const today = todayTR();
  const rates = await loadRates(db);
  const holidays = await loadHolidays(db, from, to);

  const { results: tx } = await db
    .prepare(
      `SELECT t.id, t.direction, t.status, t.date, t.amount, t.currency, t.method, t.description,
              cat.code AS cat_code, cat.name AS cat_name, c.name AS contact
       FROM transactions t
       LEFT JOIN accounts a ON a.id = t.account_id
       LEFT JOIN categories cat ON cat.id = t.category_id
       LEFT JOIN contacts c ON c.id = t.contact_id
       WHERE t.date BETWEEN ? AND ? AND t.status <> 'IPTAL'
         AND (a.type IS NULL OR a.type <> 'KREDI_KARTI')
         AND ${NOT_INTERNAL_TRANSFER}
       ORDER BY t.date`
    )
    .bind(from, to)
    .all<{ id: number; direction: string; status: string; date: string; amount: number; currency: string; method: string; description: string | null; cat_code: string | null; cat_name: string | null; contact: string | null }>();

  const { results: cq } = await db
    .prepare(
      `SELECT q.id, q.kind, q.type, q.amount, q.currency, q.due_date, q.status, q.serial_no, c.name AS contact
       FROM cheques q LEFT JOIN contacts c ON c.id = q.contact_id
       WHERE q.due_date BETWEEN ? AND ? AND q.status NOT IN ('IADE', 'CIRO_EDILDI')`
    )
    .bind(from, to)
    .all<{ id: number; kind: string; type: string; amount: number; currency: string; due_date: string; status: string; serial_no: string | null; contact: string | null }>();

  type Day = {
    date: string;
    holiday?: string;
    weekend: boolean;
    gelir: Record<string, number>;
    gider: Record<string, number>;
    gelirToplam: number;
    giderToplam: number;
    kalemler: { yon: string; tur: string; tutar: number; aciklama: string; durum: string }[];
  };
  const days = new Map<string, Day>();
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const wd = new Date(d + "T00:00:00Z").getUTCDay();
    days.set(d, { date: d, holiday: holidays.get(d)?.name, weekend: wd === 0 || wd === 6, gelir: {}, gider: {}, gelirToplam: 0, giderToplam: 0, kalemler: [] });
  }

  for (const t of tx) {
    const day = days.get(t.date);
    if (!day) continue;
    const amt = round2(toTRY(t.amount, t.currency, rates));
    const durum = t.status === "GERCEKLESTI" ? "Gerçekleşti" : t.date < today ? "Gecikti" : "Bekliyor";
    if (t.direction === "GELIR") {
      const k = inflowType(t.method, t.cat_code);
      day.gelir[k] = round2((day.gelir[k] ?? 0) + amt);
      day.gelirToplam = round2(day.gelirToplam + amt);
      day.kalemler.push({ yon: "GELIR", tur: INFLOW_TYPES[k], tutar: amt, aciklama: [t.contact, t.description].filter(Boolean).join(" · "), durum });
    } else {
      const k = t.cat_code ?? "DIGER_GIDER";
      day.gider[k] = round2((day.gider[k] ?? 0) + amt);
      day.giderToplam = round2(day.giderToplam + amt);
      day.kalemler.push({ yon: "GIDER", tur: t.cat_name ?? "Diğer", tutar: amt, aciklama: [t.contact, t.description].filter(Boolean).join(" · "), durum });
    }
  }
  for (const q of cq) {
    const day = days.get(q.due_date);
    if (!day) continue;
    const amt = round2(toTRY(q.amount, q.currency, rates));
    const durum = ["TAHSIL_EDILDI", "ODENDI"].includes(q.status) ? "Gerçekleşti"
      : ["KARSILIKSIZ", "PROTESTOLU"].includes(q.status) ? "Karşılıksız/Protestolu"
      : q.due_date < today ? "Vadesi geçti" : "Bekliyor";
    const kind = q.kind === "SENET" ? "SENET" : "CEK";
    if (q.type === "ALINAN") {
      day.gelir[kind] = round2((day.gelir[kind] ?? 0) + amt);
      day.gelirToplam = round2(day.gelirToplam + amt);
      day.kalemler.push({ yon: "GELIR", tur: INFLOW_TYPES[kind], tutar: amt, aciklama: `${q.serial_no ?? ""} · ${q.contact ?? ""}`, durum });
    } else {
      const k = kind === "SENET" ? "SENET_ODEME" : "CEK_ODEME";
      day.gider[k] = round2((day.gider[k] ?? 0) + amt);
      day.giderToplam = round2(day.giderToplam + amt);
      day.kalemler.push({ yon: "GIDER", tur: kind === "SENET" ? "Senet Ödemesi" : "Çek Ödemesi", tutar: amt, aciklama: `${q.serial_no ?? ""} · ${q.contact ?? ""}`, durum });
    }
  }

  const list = [...days.values()];
  return {
    ay: month,
    bugun: today,
    gelirTurleri: INFLOW_TYPES,
    toplamGelir: round2(list.reduce((s, d) => s + d.gelirToplam, 0)),
    toplamGider: round2(list.reduce((s, d) => s + d.giderToplam, 0)),
    gunler: list,
  };
}

// ── Ayarlar ──────────────────────────────────────────────────────
export async function loadSettings(db: D1Database): Promise<Record<string, string>> {
  const { results } = await db.prepare("SELECT key, value FROM settings").all<{ key: string; value: string }>();
  return Object.fromEntries(results.map((r) => [r.key, r.value]));
}

export function fmt(n: number): string {
  return new Intl.NumberFormat("tr-TR", { style: "currency", currency: "TRY", maximumFractionDigits: 0 }).format(n);
}
