// Türkiye vergi takvimi: tax_calendar kurallarından somut son ödeme
// günlerini üretir. Son gün hafta sonu/resmi tatile denk gelirse bir
// sonraki iş gününe kayar (VUK m.18).
import { addDays, monthEnd } from "./util";
import { loadHolidays, nextBusinessDay } from "./holidays";

export interface TaxDeadline {
  tarih: string;          // Kaydırılmış son gün
  asilTarih: string;      // Kuraldaki gün
  ad: string;
  kategori: string | null;
  not: string | null;
  kaydirildi: boolean;
}

export async function taxDeadlines(db: D1Database, from: string, to: string): Promise<TaxDeadline[]> {
  const { results: rules } = await db
    .prepare("SELECT name, day_of_month, months, category_code, note FROM tax_calendar")
    .all<{ name: string; day_of_month: number; months: string; category_code: string | null; note: string | null }>();
  const holidays = await loadHolidays(db, from, addDays(to, 20));
  const out: TaxDeadline[] = [];
  let cursor = from.slice(0, 7) + "-01";
  while (cursor <= to) {
    const month = +cursor.slice(5, 7);
    const last = monthEnd(cursor);
    for (const r of rules) {
      if (r.months !== "*" && !r.months.split(",").map(Number).includes(month)) continue;
      const day = Math.min(r.day_of_month, +last.slice(8, 10));
      const original = `${cursor.slice(0, 8)}${String(day).padStart(2, "0")}`;
      const shifted = nextBusinessDay(original, holidays);
      if (shifted < from || shifted > to) continue;
      out.push({ tarih: shifted, asilTarih: original, ad: r.name, kategori: r.category_code, not: r.note, kaydirildi: shifted !== original });
    }
    cursor = addDays(last, 1);
  }
  return out.sort((a, b) => a.tarih.localeCompare(b.tarih));
}
