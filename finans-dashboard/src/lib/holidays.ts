// Türkiye iş günü hesabı.
// Vadesi hafta sonuna veya resmi tatile denk gelen banka işlemleri, çek
// tahsilatları ve vergi ödemeleri bir sonraki iş gününe kayar (VUK m.18,
// TTK çek hükümleri, bankacılık uygulaması). Projeksiyon bunu dikkate alır.
import { addDays, weekday } from "./util";

export type HolidayMap = Map<string, { name: string; halfDay: boolean }>;

/** Sabit tarihli resmi tatiller — holidays tablosunda olmayan yıllar için yedek. */
const FIXED: [string, string][] = [
  ["01-01", "Yılbaşı"],
  ["04-23", "Ulusal Egemenlik ve Çocuk Bayramı"],
  ["05-01", "Emek ve Dayanışma Günü"],
  ["05-19", "Atatürk'ü Anma, Gençlik ve Spor Bayramı"],
  ["07-15", "Demokrasi ve Milli Birlik Günü"],
  ["08-30", "Zafer Bayramı"],
  ["10-29", "Cumhuriyet Bayramı"],
];

export async function loadHolidays(db: D1Database, from: string, to: string): Promise<HolidayMap> {
  const map: HolidayMap = new Map();
  const { results } = await db
    .prepare("SELECT date, name, half_day FROM holidays WHERE date BETWEEN ? AND ?")
    .bind(from, to)
    .all<{ date: string; name: string; half_day: number }>();
  for (const h of results) map.set(h.date, { name: h.name, halfDay: !!h.half_day });
  // Tabloda kaydı olmayan yıllar için sabit tatilleri ekle (dini bayramlar elle girilmeli)
  for (let y = +from.slice(0, 4); y <= +to.slice(0, 4); y++) {
    for (const [md, name] of FIXED) {
      const d = `${y}-${md}`;
      if (!map.has(d)) map.set(d, { name, halfDay: false });
    }
  }
  return map;
}

export function isBusinessDay(date: string, holidays: HolidayMap): boolean {
  const wd = weekday(date);
  if (wd === 0 || wd === 6) return false;
  const h = holidays.get(date);
  return !h || h.halfDay; // Arife günleri yarım gün çalışılır
}

/** Tarih iş günü değilse bir sonraki iş gününe kaydırır. */
export function nextBusinessDay(date: string, holidays: HolidayMap): string {
  let d = date;
  for (let i = 0; i < 15 && !isBusinessDay(d, holidays); i++) d = addDays(d, 1);
  return d;
}
