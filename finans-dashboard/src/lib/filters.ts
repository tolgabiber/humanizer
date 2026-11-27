// Ortak filtreleme: tüm liste/rapor uç noktaları aynı sorgu parametrelerini
// kabul eder → arayüzdeki filtre çubuğu her ekranda aynı çalışır.
//
// donem   : gun | hafta | ay | yil   (veya bas / bit ile özel aralık)
// cari    : contact_id      banka : account_id     proje : project_id
// sube    : branch_id       personel : employee_id urun  : product_id
// kategori: category_id     yon   : GELIR|GIDER    durum : status
import { addDays, monthEnd, todayTR, weekday } from "./util";

export interface Range { bas: string; bit: string }

export function resolveRange(q: Record<string, string | undefined>, fallbackDays = 30): Range {
  const today = todayTR();
  switch (q.donem) {
    case "gun": return { bas: today, bit: today };
    case "hafta": {
      const wd = (weekday(today) + 6) % 7; // Pazartesi = 0
      const bas = addDays(today, -wd);
      return { bas, bit: addDays(bas, 6) };
    }
    case "ay": return { bas: today.slice(0, 8) + "01", bit: monthEnd(today) };
    case "yil": return { bas: today.slice(0, 4) + "-01-01", bit: today.slice(0, 4) + "-12-31" };
  }
  return { bas: q.bas || addDays(today, -fallbackDays), bit: q.bit || today };
}

const FIELD_MAP: Record<string, string> = {
  cari: "contact_id",
  banka: "account_id",
  proje: "project_id",
  sube: "branch_id",
  personel: "employee_id",
  urun: "product_id",
  kategori: "category_id",
  yon: "direction",
  durum: "status",
  yontem: "method",
};

/**
 * Sorgu parametrelerinden WHERE parçaları üretir.
 * allowed: tablonun desteklediği filtre anahtarları (ör. sales tablosunda "banka" yok).
 */
export function buildWhere(
  q: Record<string, string | undefined>,
  alias: string,
  allowed: string[],
  dateCol = "date"
): { where: string; binds: (string | number)[] } {
  const parts: string[] = [];
  const binds: (string | number)[] = [];
  const r = resolveRange(q, 3650);
  if (q.donem || q.bas || q.bit) {
    parts.push(`${alias}.${dateCol} BETWEEN ? AND ?`);
    binds.push(r.bas, r.bit);
  }
  for (const key of allowed) {
    const v = q[key];
    if (v === undefined || v === "") continue;
    const col = FIELD_MAP[key];
    if (!col) continue;
    parts.push(`${alias}.${col} = ?`);
    binds.push(/^\d+$/.test(v) ? +v : v);
  }
  if (q.ara) {
    parts.push(`(${alias}.description LIKE ? )`);
    binds.push(`%${q.ara}%`);
  }
  return { where: parts.length ? "WHERE " + parts.join(" AND ") : "", binds };
}
