// /api/ana-veri/:tur — ana veri tabloları için genel CRUD
// Yeni bir ana veri tablosu eklemek için TABLES'a bir kayıt eklemek yeterlidir.
// "active" kolonu olan tablolarda silme = pasife alma (geçmiş raporlar bozulmaz).
import { Hono, type Context } from "hono";
import type { AppContext } from "../types";
import { can, requirePerm } from "../lib/auth";
import { audit } from "../lib/audit";
import { body, changed, insertSQL, pick, updateSQL } from "../lib/http";

interface TableDef {
  table: string;
  pk: string;
  fields: string[];
  numeric: string[];
  required: string[];
  order: string;
  soft: boolean;           // active=0 ile pasife al
  writePerm: "write:master" | "admin";
}

const TABLES: Record<string, TableDef> = {
  hesaplar: { table: "accounts", pk: "id", fields: ["name", "type", "bank_name", "iban", "currency", "opening_balance", "credit_limit", "branch_id", "active"], numeric: ["opening_balance", "credit_limit", "branch_id", "active"], required: ["name", "type"], order: "type, name", soft: true, writePerm: "write:master" },
  cariler: { table: "contacts", pk: "id", fields: ["name", "kind", "tax_no", "tax_office", "phone", "email", "whatsapp", "city", "region", "payment_term", "credit_limit", "external_code", "active"], numeric: ["payment_term", "credit_limit", "active"], required: ["name", "kind"], order: "name", soft: true, writePerm: "write:master" },
  kategoriler: { table: "categories", pk: "id", fields: ["code", "name", "direction", "has_vat", "opex", "parent_id", "sort", "active"], numeric: ["has_vat", "opex", "parent_id", "sort", "active"], required: ["code", "name", "direction"], order: "direction DESC, sort, name", soft: true, writePerm: "write:master" },
  urunler: { table: "products", pk: "id", fields: ["name", "unit", "vat_rate", "price", "cost", "stock_qty", "external_code", "active"], numeric: ["vat_rate", "price", "cost", "stock_qty", "active"], required: ["name"], order: "name", soft: true, writePerm: "write:master" },
  subeler: { table: "branches", pk: "id", fields: ["name", "active"], numeric: ["active"], required: ["name"], order: "name", soft: true, writePerm: "write:master" },
  projeler: { table: "projects", pk: "id", fields: ["name", "active"], numeric: ["active"], required: ["name"], order: "name", soft: true, writePerm: "write:master" },
  personel: { table: "employees", pk: "id", fields: ["name", "title", "branch_id", "active"], numeric: ["branch_id", "active"], required: ["name"], order: "name", soft: true, writePerm: "write:master" },
  tatiller: { table: "holidays", pk: "date", fields: ["date", "name", "half_day"], numeric: ["half_day"], required: ["date", "name"], order: "date", soft: false, writePerm: "admin" },
  "vergi-takvimi": { table: "tax_calendar", pk: "id", fields: ["name", "day_of_month", "months", "category_code", "note"], numeric: ["day_of_month"], required: ["name", "day_of_month"], order: "day_of_month", soft: false, writePerm: "admin" },
  kurlar: { table: "exchange_rates", pk: "currency", fields: ["currency", "rate"], numeric: ["rate"], required: ["currency", "rate"], order: "currency", soft: false, writePerm: "write:master" },
  ayarlar: { table: "settings", pk: "key", fields: ["key", "value"], numeric: [], required: ["key", "value"], order: "key", soft: false, writePerm: "admin" },
};

const r = new Hono<AppContext>();

r.get("/:tur", requirePerm("read:master"), async (c) => {
  const def = TABLES[c.req.param("tur") ?? ""];
  if (!def) return c.json({ hata: "Bilinmeyen tablo" }, 404);
  const onlyActive = def.soft && c.req.query("tumu") !== "1" ? "WHERE active = 1" : "";
  const { results } = await c.env.FINDB.prepare(`SELECT * FROM ${def.table} ${onlyActive} ORDER BY ${def.order}`).all();
  return c.json(results);
});

r.post("/:tur", async (c) => {
  const def = TABLES[c.req.param("tur") ?? ""];
  if (!def) return c.json({ hata: "Bilinmeyen tablo" }, 404);
  if (!allowed(c, def)) return c.json({ hata: "Bu işlem için yetkiniz yok." }, 403);
  const data = pick(await body(c), def.fields, def.numeric);
  const missing = def.required.filter((f) => data[f] === null || data[f] === undefined);
  if (missing.length) return c.json({ hata: `Zorunlu alanlar: ${missing.join(", ")}` }, 400);
  const { sql, binds } = insertSQL(def.table, data);
  try {
    const row = await c.env.FINDB.prepare(sql).bind(...binds).first<Record<string, number>>();
    await audit(c, "OLUSTUR", def.table, typeof row?.id === "number" ? row.id : null, data);
    changed(c, "ana-veri");
    return c.json(row, 201);
  } catch (e) {
    return c.json({ hata: /UNIQUE/.test(String(e)) ? "Bu kayıt zaten mevcut." : "Kayıt eklenemedi." }, 400);
  }
});

r.put("/:tur/:id", async (c) => {
  const def = TABLES[c.req.param("tur") ?? ""];
  if (!def) return c.json({ hata: "Bilinmeyen tablo" }, 404);
  if (!allowed(c, def)) return c.json({ hata: "Bu işlem için yetkiniz yok." }, 403);
  const id = c.req.param("id") ?? "";
  const before = await c.env.FINDB.prepare(`SELECT * FROM ${def.table} WHERE ${def.pk} = ?`).bind(id).first();
  if (!before) return c.json({ hata: "Kayıt bulunamadı" }, 404);
  const data = pick(await body(c), def.fields.filter((f) => f !== def.pk), def.numeric);
  const { sql, binds } = updateSQL(def.table, def.pk, data);
  const row = await c.env.FINDB.prepare(sql).bind(...binds, id).first();
  await audit(c, "GUNCELLE", def.table, /^\d+$/.test(id) ? +id : null, { anahtar: id, once: before, sonra: data });
  changed(c, "ana-veri");
  return c.json(row);
});

r.delete("/:tur/:id", async (c) => {
  const def = TABLES[c.req.param("tur") ?? ""];
  if (!def) return c.json({ hata: "Bilinmeyen tablo" }, 404);
  if (!allowed(c, def)) return c.json({ hata: "Bu işlem için yetkiniz yok." }, 403);
  const id = c.req.param("id") ?? "";
  const before = await c.env.FINDB.prepare(`SELECT * FROM ${def.table} WHERE ${def.pk} = ?`).bind(id).first();
  if (!before) return c.json({ hata: "Kayıt bulunamadı" }, 404);
  if (def.soft) await c.env.FINDB.prepare(`UPDATE ${def.table} SET active = 0 WHERE ${def.pk} = ?`).bind(id).run();
  else await c.env.FINDB.prepare(`DELETE FROM ${def.table} WHERE ${def.pk} = ?`).bind(id).run();
  await audit(c, def.soft ? "PASIF" : "SIL", def.table, /^\d+$/.test(id) ? +id : null, before);
  changed(c, "ana-veri");
  return c.json({ tamam: true });
});

function allowed(c: Context<AppContext>, def: TableDef) {
  return can(c.get("user"), def.writePerm);
}

export default r;
