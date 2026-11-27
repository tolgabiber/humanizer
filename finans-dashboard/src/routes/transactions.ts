// /api/islemler — gelir/gider/tahsilat/ödeme hareketleri
import { Hono } from "hono";
import type { AppContext } from "../types";
import { requirePerm } from "../lib/auth";
import { audit } from "../lib/audit";
import { buildWhere } from "../lib/filters";
import { VALID_DIRECTIONS, VALID_METHODS, VALID_TX_STATUS, body, changed, insertSQL, pick, updateSQL } from "../lib/http";
import { todayTR } from "../lib/util";

const r = new Hono<AppContext>();

const FIELDS = ["direction", "status", "date", "amount", "currency", "vat_rate", "method", "account_id", "counter_account_id", "contact_id", "category_id", "project_id", "branch_id", "employee_id", "document_no", "description", "forecast"];
const NUMERIC = ["amount", "vat_rate", "account_id", "counter_account_id", "contact_id", "category_id", "project_id", "branch_id", "employee_id", "forecast"];

function validate(d: Record<string, unknown>, partial = false): string | null {
  if (!partial || "direction" in d) if (!VALID_DIRECTIONS.includes(String(d.direction))) return "Yön GELIR veya GIDER olmalı.";
  if (!partial || "amount" in d) if (!(Number(d.amount) > 0)) return "Tutar sıfırdan büyük olmalı.";
  if (!partial || "date" in d) if (!/^\d{4}-\d{2}-\d{2}$/.test(String(d.date))) return "Tarih YYYY-AA-GG biçiminde olmalı.";
  if (d.method && !VALID_METHODS.includes(String(d.method))) return "Geçersiz ödeme yöntemi.";
  if (d.status && !VALID_TX_STATUS.includes(String(d.status))) return "Geçersiz durum.";
  return null;
}

r.get("/", requirePerm("read:finance"), async (c) => {
  const q = c.req.query();
  const { where, binds } = buildWhere(q, "t", ["cari", "banka", "proje", "sube", "personel", "kategori", "yon", "durum", "yontem"]);
  const limit = Math.min(1000, +(q.limit ?? 200));
  const offset = +(q.offset ?? 0);
  const rows = await c.env.FINDB
    .prepare(
      `SELECT t.*, a.name AS hesap, c.name AS cari, cat.name AS kategori, p.name AS proje, b.name AS sube, e.name AS personel
       FROM transactions t
       LEFT JOIN accounts a ON a.id = t.account_id
       LEFT JOIN contacts c ON c.id = t.contact_id
       LEFT JOIN categories cat ON cat.id = t.category_id
       LEFT JOIN projects p ON p.id = t.project_id
       LEFT JOIN branches b ON b.id = t.branch_id
       LEFT JOIN employees e ON e.id = t.employee_id
       ${where}
       ORDER BY t.date ${q.sira === "artan" ? "ASC" : "DESC"}, t.id DESC LIMIT ? OFFSET ?`
    ).bind(...binds, limit, offset).all();
  const sum = await c.env.FINDB
    .prepare(
      `SELECT COUNT(*) AS adet,
              COALESCE(SUM(CASE WHEN t.direction='GELIR' THEN t.amount * COALESCE(r.rate,1) END),0) AS gelir,
              COALESCE(SUM(CASE WHEN t.direction='GIDER' THEN t.amount * COALESCE(r.rate,1) END),0) AS gider
       FROM transactions t LEFT JOIN exchange_rates r ON r.currency = t.currency ${where}`
    ).bind(...binds).first();
  return c.json({ satirlar: rows.results, ozet: sum });
});

r.get("/:id", requirePerm("read:finance"), async (c) => {
  const row = await c.env.FINDB.prepare("SELECT * FROM transactions WHERE id = ?").bind(Number(c.req.param("id"))).first();
  return row ? c.json(row) : c.json({ hata: "Kayıt bulunamadı" }, 404);
});

r.post("/", requirePerm("write:finance"), async (c) => {
  const data = pick(await body(c), FIELDS, NUMERIC);
  data.status ??= (String(data.date) > todayTR() ? "BEKLIYOR" : "GERCEKLESTI");
  data.method ??= "HAVALE";
  data.currency ??= "TRY";
  const err = validate(data);
  if (err) return c.json({ hata: err }, 400);
  const { sql, binds } = insertSQL("transactions", { ...data, created_by: c.get("user").id });
  const row = await c.env.FINDB.prepare(sql).bind(...binds).first<{ id: number }>();
  await audit(c, "OLUSTUR", "transaction", row?.id, data);
  changed(c, "islem");
  return c.json(row, 201);
});

r.put("/:id", requirePerm("write:finance"), async (c) => {
  const id = Number(c.req.param("id"));
  const before = await c.env.FINDB.prepare("SELECT * FROM transactions WHERE id = ?").bind(id).first();
  if (!before) return c.json({ hata: "Kayıt bulunamadı" }, 404);
  const data = pick(await body(c), FIELDS, NUMERIC);
  const err = validate(data, true);
  if (err) return c.json({ hata: err }, 400);
  const { sql, binds } = updateSQL("transactions", "id", { ...data, updated_at: new Date().toISOString() });
  const row = await c.env.FINDB.prepare(sql).bind(...binds, id).first();
  await audit(c, "GUNCELLE", "transaction", id, { once: before, sonra: data });
  changed(c, "islem");
  return c.json(row);
});

/** Bekleyen kaydı "tahsil edildi / ödendi" yapar. */
r.post("/:id/gerceklesti", requirePerm("write:finance"), async (c) => {
  const id = Number(c.req.param("id"));
  const b = await body<{ tarih?: string; hesap_id?: number; tutar?: number }>(c);
  const tx = await c.env.FINDB.prepare("SELECT * FROM transactions WHERE id = ?").bind(id).first<{ amount: number; account_id: number | null }>();
  if (!tx) return c.json({ hata: "Kayıt bulunamadı" }, 404);
  const tutar = b.tutar && b.tutar > 0 ? b.tutar : tx.amount;
  // Kısmi tahsilat: kalan tutar ayrı bekleyen kayıt olarak kalır
  if (tutar < tx.amount) {
    await c.env.FINDB.prepare(
      `INSERT INTO transactions (direction, status, date, amount, currency, vat_rate, method, account_id, contact_id, category_id, project_id, branch_id, employee_id, document_no, description, source, created_by)
       SELECT direction, 'BEKLIYOR', date, amount - ?, currency, vat_rate, method, account_id, contact_id, category_id, project_id, branch_id, employee_id, document_no, COALESCE(description,'') || ' (kalan)', source, ? FROM transactions WHERE id = ?`
    ).bind(tutar, c.get("user").id, id).run();
  }
  await c.env.FINDB.prepare("UPDATE transactions SET status = 'GERCEKLESTI', date = ?, amount = ?, account_id = COALESCE(?, account_id), forecast = 0, updated_at = datetime('now') WHERE id = ?")
    .bind(b.tarih ?? todayTR(), tutar, b.hesap_id ?? null, id).run();
  await audit(c, "GUNCELLE", "transaction", id, `Gerçekleşti: ${tutar}`);
  changed(c, "islem");
  return c.json({ tamam: true });
});

r.delete("/:id", requirePerm("write:finance"), async (c) => {
  const id = Number(c.req.param("id"));
  const before = await c.env.FINDB.prepare("SELECT * FROM transactions WHERE id = ?").bind(id).first();
  if (!before) return c.json({ hata: "Kayıt bulunamadı" }, 404);
  await c.env.FINDB.prepare("DELETE FROM transactions WHERE id = ?").bind(id).run();
  // Silinen kaydın tamamı audit log'da saklanır (geri alınabilirlik)
  await audit(c, "SIL", "transaction", id, before);
  changed(c, "islem");
  return c.json({ tamam: true });
});

export default r;
