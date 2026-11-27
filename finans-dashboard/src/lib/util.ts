// Ortak yardımcılar: Türkiye saati, tarih aritmetiği, kur çevirimi, CSV.

/** Türkiye saati (UTC+3, yaz saati uygulaması yok) ile bugünün tarihi: YYYY-MM-DD */
export function todayTR(): string {
  return new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);
}

export function addDays(date: string, days: number): string {
  const d = new Date(date + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function diffDays(from: string, to: string): number {
  return Math.round((Date.parse(to + "T00:00:00Z") - Date.parse(from + "T00:00:00Z")) / 86_400_000);
}

/** 0 = Pazar, 6 = Cumartesi */
export function weekday(date: string): number {
  return new Date(date + "T00:00:00Z").getUTCDay();
}

export function monthStart(date: string): string {
  return date.slice(0, 8) + "01";
}

export function monthEnd(date: string): string {
  const d = new Date(date.slice(0, 8) + "01T00:00:00Z");
  d.setUTCMonth(d.getUTCMonth() + 1);
  d.setUTCDate(0);
  return d.toISOString().slice(0, 10);
}

export const round2 = (n: number) => Math.round(n * 100) / 100;

export type Rates = Record<string, number>;

export async function loadRates(db: D1Database): Promise<Rates> {
  const { results } = await db.prepare("SELECT currency, rate FROM exchange_rates").all<{ currency: string; rate: number }>();
  const rates: Rates = { TRY: 1 };
  for (const r of results) rates[r.currency] = r.rate;
  return rates;
}

/** Tutarı TL'ye çevirir; kur bilinmiyorsa 1 kabul eder (uyarı raporlarda görünür). */
export function toTRY(amount: number, currency: string | null | undefined, rates: Rates): number {
  return amount * (rates[currency || "TRY"] ?? 1);
}

/** Excel'in Türkçe ayarlarıyla doğrudan açtığı CSV (noktalı virgül + UTF-8 BOM). */
export function toCSV(headers: string[], rows: (string | number | null | undefined)[][]): string {
  const esc = (v: unknown) => {
    if (v === null || v === undefined) return "";
    if (typeof v === "number") return String(v).replace(".", ",");
    const s = String(v);
    return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return "﻿" + [headers, ...rows].map((r) => r.map(esc).join(";")).join("\r\n");
}

/** Basit CSV ayrıştırıcı: ; veya , ayraç, tırnaklı alan desteği. */
export function parseCSV(text: string): string[][] {
  const clean = text.replace(/^﻿/, "");
  const firstLine = clean.split(/\r?\n/, 1)[0] ?? "";
  const sep = (firstLine.match(/;/g)?.length ?? 0) >= (firstLine.match(/,/g)?.length ?? 0) ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (quoted) {
      if (ch === '"' && clean[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === sep) { row.push(field.trim()); field = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && clean[i + 1] === "\n") i++;
      row.push(field.trim()); field = "";
      if (row.some((c) => c !== "")) rows.push(row);
      row = [];
    } else field += ch;
  }
  row.push(field.trim());
  if (row.some((c) => c !== "")) rows.push(row);
  return rows;
}

/** "1.234,56" / "1,234.56" / "-1234.5" gibi Türk ve uluslararası biçimleri sayıya çevirir. */
export function parseAmount(raw: string): number {
  let s = (raw || "").replace(/[^\d,.\-]/g, "");
  if (s.includes(",") && s.includes(".")) {
    s = s.lastIndexOf(",") > s.lastIndexOf(".") ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  } else if (s.includes(",")) {
    s = s.replace(",", ".");
  }
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : 0;
}

/** "31.12.2026", "31/12/2026", "2026-12-31" → "2026-12-31" */
export function parseDate(raw: string): string | null {
  const s = (raw || "").trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})/);
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return null;
}
