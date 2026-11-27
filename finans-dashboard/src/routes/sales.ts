// /api/satis — satış analizi (dönem, ürün, müşteri, bölge, temsilci, şube)
// Brüt kâr  = net satış (KDV hariç) − satılan malın maliyeti
// Net kâr   = brüt kâr − aynı dönemdeki işletme giderleri (kategori.opex = 1)
import { Hono } from "hono";
import type { AppContext } from "../types";
import { requirePerm } from "../lib/auth";
import { audit } from "../lib/audit";
import { buildWhere, resolveRange } from "../lib/filters";
import { body, changed, insertSQL, pick } from "../lib/http";
import { addDays, round2, todayTR } from "../lib/util";

const r = new Hono<AppContext>();

const GROUPS: Record<string, { key: string; label: string; join?: string }> = {
  gun:      { key: "s.date", label: "s.date" },
  hafta:    { key: "strftime('%Y-%W', s.date)", label: "strftime('%Y', s.date) || ' / ' || strftime('%W', s.date) || '. hafta'" },
  ay:       { key: "strftime('%Y-%m', s.date)", label: "strftime('%Y-%m', s.date)" },
  yil:      { key: "strftime('%Y', s.date)", label: "strftime('%Y', s.date)" },
  urun:     { key: "s.product_id", label: "p.name" },
  musteri:  { key: "s.contact_id", label: "c.name" },
  bolge:    { key: "COALESCE(c.region, 'Tanımsız')", label: "COALESCE(c.region, 'Tanımsız')" },
  temsilci: { key: "s.employee_id", label: "COALESCE(e.name, 'Tanımsız')" },
  sube:     { key: "s.branch_id", label: "COALESCE(b.name, 'Tanımsız')" },
};

const JOINS = `LEFT JOIN products p ON p.id = s.product_id
  LEFT JOIN contacts c ON c.id = s.contact_id
  LEFT JOIN employees e ON e.id = s.employee_id
  LEFT JOIN branches b ON b.id = s.branch_id`;

async function totals(db: D1Database, bas: string, bit: string) {
  const s = await db.prepare("SELECT COALESCE(SUM(amount),0) AS ciro, COALESCE(SUM(cost),0) AS maliyet FROM sales WHERE date BETWEEN ? AND ?")
    .bind(bas, bit).first<{ ciro: number; maliyet: number }>();
  return { ciro: round2(s?.ciro ?? 0), brutKar: round2((s?.ciro ?? 0) - (s?.maliyet ?? 0)) };
}

r.get("/analiz", requirePerm("read:sales"), async (c) => {
  const q = c.req.query();
  const grup = GROUPS[q.grup ?? "ay"] ?? GROUPS.ay;
  const range = resolveRange({ ...q, donem: q.donem }, 365);
  const { where, binds } = buildWhere({ ...q, bas: range.bas, bit: range.bit }, "s", ["cari", "proje", "sube", "personel", "urun"]);
  const db = c.env.FINDB;

  const { results } = await db
    .prepare(
      `SELECT ${grup.key} AS anahtar, ${grup.label} AS etiket,
              SUM(s.qty) AS miktar, SUM(s.amount) AS ciro, SUM(s.cost) AS maliyet,
              SUM(s.amount * s.vat_rate / 100.0) AS kdv, COUNT(*) AS adet
       FROM sales s ${JOINS} ${where}
       GROUP BY anahtar ORDER BY ${["gun", "hafta", "ay", "yil"].includes(q.grup ?? "ay") ? "anahtar" : "ciro DESC"}`
    ).bind(...binds)
    .all<{ anahtar: string; etiket: string; miktar: number; ciro: number; maliyet: number; kdv: number; adet: number }>();
  const rows = results.map((x) => ({
    ...x,
    ciro: round2(x.ciro),
    maliyet: round2(x.maliyet),
    kdv: round2(x.kdv),
    brutKar: round2(x.ciro - x.maliyet),
    karMarji: x.ciro ? round2(((x.ciro - x.maliyet) / x.ciro) * 100) : 0,
  }));

  const ciro = rows.reduce((s, x) => s + x.ciro, 0);
  const brut = rows.reduce((s, x) => s + x.brutKar, 0);
  // Dönem işletme giderleri (net kâr için)
  const opex = await db
    .prepare(
      `SELECT COALESCE(SUM(CASE WHEN cat.has_vat = 1
                                THEN t.amount * COALESCE(r.rate,1) / (1 + t.vat_rate / 100.0)
                                ELSE t.amount * COALESCE(r.rate,1) END), 0) AS s FROM transactions t
       JOIN categories cat ON cat.id = t.category_id AND cat.opex = 1
       LEFT JOIN exchange_rates r ON r.currency = t.currency
       WHERE t.direction = 'GIDER' AND t.status = 'GERCEKLESTI' AND t.date BETWEEN ? AND ?
         ${q.sube ? "AND t.branch_id = " + +q.sube : ""} ${q.proje ? "AND t.project_id = " + +q.proje : ""}`
    ).bind(range.bas, range.bit).first<{ s: number }>();
  // KDV'li giderlerde KDV ayrıştırılmış net tutar (KDV gider değil, indirim konusu)
  const opexNet = opex?.s ?? 0;

  const today = todayTR();
  const wd = (new Date(today + "T00:00:00Z").getUTCDay() + 6) % 7;
  const [gunluk, haftalik, aylik, yillik] = await Promise.all([
    totals(db, today, today),
    totals(db, addDays(today, -wd), today),
    totals(db, today.slice(0, 8) + "01", today),
    totals(db, today.slice(0, 4) + "-01-01", today),
  ]);

  // 12 aylık trend
  const trend = await db
    .prepare(
      `SELECT strftime('%Y-%m', date) AS ay, SUM(amount) AS ciro, SUM(amount - cost) AS brut
       FROM sales WHERE date > date(?, 'start of month', '-11 months') GROUP BY ay ORDER BY ay`
    ).bind(today).all<{ ay: string; ciro: number; brut: number }>();

  return c.json({
    aralik: range,
    grup: q.grup ?? "ay",
    satirlar: rows,
    ozet: {
      ciro: round2(ciro),
      brutKar: round2(brut),
      brutMarj: ciro ? round2((brut / ciro) * 100) : 0,
      isletmeGideri: round2(opexNet),
      netKar: round2(brut - opexNet),
      netMarj: ciro ? round2(((brut - opexNet) / ciro) * 100) : 0,
    },
    donemler: { gunluk, haftalik, aylik, yillik },
    trend: trend.results.map((t) => ({ ay: t.ay, ciro: round2(t.ciro), brutKar: round2(t.brut), marj: t.ciro ? round2((t.brut / t.ciro) * 100) : 0 })),
  });
});

r.get("/", requirePerm("read:sales"), async (c) => {
  const q = c.req.query();
  const { where, binds } = buildWhere(q, "s", ["cari", "proje", "sube", "personel", "urun"]);
  const { results } = await c.env.FINDB
    .prepare(`SELECT s.*, p.name AS urun, c.name AS cari, c.region AS bolge, e.name AS temsilci, b.name AS sube FROM sales s ${JOINS} ${where} ORDER BY s.date DESC LIMIT 500`)
    .bind(...binds).all();
  return c.json(results);
});

r.post("/", requirePerm("write:sales"), async (c) => {
  const FIELDS = ["date", "invoice_no", "contact_id", "product_id", "branch_id", "project_id", "employee_id", "qty", "amount", "cost", "vat_rate", "currency"];
  const data = pick(await body(c), FIELDS, ["contact_id", "product_id", "branch_id", "project_id", "employee_id", "qty", "amount", "cost", "vat_rate"]);
  if (!(Number(data.amount) > 0)) return c.json({ hata: "Tutar sıfırdan büyük olmalı." }, 400);
  data.date ??= todayTR();
  const { sql, binds } = insertSQL("sales", data);
  const row = await c.env.FINDB.prepare(sql).bind(...binds).first<{ id: number }>();
  await audit(c, "OLUSTUR", "sale", row?.id, data);
  changed(c, "satis");
  return c.json(row, 201);
});

export default r;
