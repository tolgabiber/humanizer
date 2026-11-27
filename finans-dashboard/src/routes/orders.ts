// /api/siparisler — alınan / verilen siparişler, teslim ve faturalama takibi
import { Hono } from "hono";
import type { AppContext } from "../types";
import { requirePerm } from "../lib/auth";
import { audit } from "../lib/audit";
import { buildWhere } from "../lib/filters";
import { body, changed, insertSQL, pick, updateSQL } from "../lib/http";
import { round2, todayTR } from "../lib/util";

const r = new Hono<AppContext>();

const FIELDS = ["order_no", "type", "contact_id", "project_id", "branch_id", "employee_id", "order_date", "delivery_date", "expected_cash_date", "amount", "currency", "cost", "status", "note"];
const NUMERIC = ["contact_id", "project_id", "branch_id", "employee_id", "amount", "cost"];

export const ORDER_STATUS: Record<string, string> = {
  ACIK: "Açık",
  TESLIM_BEKLIYOR: "Teslim bekliyor",
  TESLIM_EDILDI: "Teslim edildi",
  FATURALANACAK: "Faturalanacak",
  FATURALANDI: "Faturalandı",
  IPTAL: "İptal",
};

r.get("/", requirePerm("read:orders"), async (c) => {
  const q = c.req.query();
  const { where, binds } = buildWhere(q, "o", ["cari", "proje", "sube", "personel", "durum"], "order_date");
  const extra: string[] = [];
  if (q.tur) { extra.push("o.type = ?"); binds.push(q.tur); }
  const fullWhere = where ? where + (extra.length ? " AND " + extra.join(" AND ") : "") : extra.length ? "WHERE " + extra.join(" AND ") : "";
  const { results } = await c.env.FINDB
    .prepare(
      `SELECT o.*, c.name AS cari, p.name AS proje, e.name AS personel
       FROM orders o LEFT JOIN contacts c ON c.id = o.contact_id
       LEFT JOIN projects p ON p.id = o.project_id LEFT JOIN employees e ON e.id = o.employee_id
       ${fullWhere} ORDER BY o.order_date DESC`
    ).bind(...binds)
    .all<{ type: string; status: string; amount: number; cost: number; delivery_date: string | null }>();
  const today = todayTR();
  const rows = results.map((o) => {
    const kar = o.type === "ALINAN" ? round2(o.amount - o.cost) : null;
    return {
      ...o,
      durumAdi: ORDER_STATUS[o.status] ?? o.status,
      kar,
      karMarji: kar !== null && o.amount ? round2((kar / o.amount) * 100) : null,
      teslimGecikti: !!o.delivery_date && o.delivery_date < today && ["ACIK", "TESLIM_BEKLIYOR"].includes(o.status),
    };
  });
  const group = (f: (o: (typeof rows)[number]) => boolean) => {
    const l = rows.filter(f);
    return { adet: l.length, tutar: round2(l.reduce((s, o) => s + o.amount, 0)) };
  };
  const active = rows.filter((o) => o.type === "ALINAN" && o.status !== "IPTAL");
  return c.json({
    satirlar: rows,
    ozet: {
      alinan: group((o) => o.type === "ALINAN" && o.status !== "IPTAL"),
      verilen: group((o) => o.type === "VERILEN" && o.status !== "IPTAL"),
      teslimBekleyen: group((o) => ["ACIK", "TESLIM_BEKLIYOR"].includes(o.status)),
      teslimGeciken: group((o) => o.teslimGecikti),
      faturalanacak: group((o) => o.status === "FATURALANACAK" || (o.type === "ALINAN" && o.status === "TESLIM_EDILDI")),
      iptal: group((o) => o.status === "IPTAL"),
      toplamKar: round2(active.reduce((s, o) => s + (o.kar ?? 0), 0)),
      ortalamaMarj: active.length ? round2((active.reduce((s, o) => s + (o.kar ?? 0), 0) / active.reduce((s, o) => s + o.amount, 0)) * 100) : 0,
    },
    durumlar: ORDER_STATUS,
  });
});

r.post("/", requirePerm("write:orders"), async (c) => {
  const data = pick(await body(c), FIELDS, NUMERIC);
  if (!["ALINAN", "VERILEN"].includes(String(data.type))) return c.json({ hata: "Tür ALINAN veya VERILEN olmalı." }, 400);
  if (!(Number(data.amount) > 0)) return c.json({ hata: "Tutar sıfırdan büyük olmalı." }, 400);
  data.order_date ??= todayTR();
  data.status ??= "ACIK";
  const { sql, binds } = insertSQL("orders", data);
  const row = await c.env.FINDB.prepare(sql).bind(...binds).first<{ id: number }>();
  await audit(c, "OLUSTUR", "order", row?.id, data);
  changed(c, "siparis");
  return c.json(row, 201);
});

r.put("/:id", requirePerm("write:orders"), async (c) => {
  const id = Number(c.req.param("id"));
  const before = await c.env.FINDB.prepare("SELECT * FROM orders WHERE id = ?").bind(id).first();
  if (!before) return c.json({ hata: "Kayıt bulunamadı" }, 404);
  const data = pick(await body(c), FIELDS, NUMERIC);
  const { sql, binds } = updateSQL("orders", "id", data);
  const row = await c.env.FINDB.prepare(sql).bind(...binds, id).first();
  await audit(c, "GUNCELLE", "order", id, { once: before, sonra: data });
  changed(c, "siparis");
  return c.json(row);
});

/** Durum değişikliği. FATURALANDI → tahmini tahsilat/ödeme tarihine bekleyen hareket açılır. */
r.post("/:id/durum", requirePerm("write:orders"), async (c) => {
  const id = Number(c.req.param("id"));
  const { durum } = await body<{ durum?: string }>(c);
  if (!durum || !(durum in ORDER_STATUS)) return c.json({ hata: "Geçersiz durum." }, 400);
  const o = await c.env.FINDB.prepare("SELECT * FROM orders WHERE id = ?").bind(id)
    .first<{ type: string; amount: number; currency: string; contact_id: number | null; project_id: number | null; branch_id: number | null; employee_id: number | null; expected_cash_date: string | null; order_no: string | null; status: string }>();
  if (!o) return c.json({ hata: "Kayıt bulunamadı" }, 404);
  const stmts = [c.env.FINDB.prepare("UPDATE orders SET status = ? WHERE id = ?").bind(durum, id)];
  if (durum === "FATURALANDI" && o.status !== "FATURALANDI") {
    stmts.push(
      c.env.FINDB.prepare(
        `INSERT INTO transactions (direction, status, date, amount, currency, method, contact_id, category_id, project_id, branch_id, employee_id, document_no, description, source, created_by)
         VALUES (?, 'BEKLIYOR', ?, ?, ?, 'HAVALE', ?, (SELECT id FROM categories WHERE code = ?), ?, ?, ?, ?, ?, 'SIPARIS', ?)`
      ).bind(
        o.type === "ALINAN" ? "GELIR" : "GIDER", o.expected_cash_date ?? todayTR(), o.amount, o.currency, o.contact_id,
        o.type === "ALINAN" ? "SATIS" : "TEDARIKCI", o.project_id, o.branch_id, o.employee_id, o.order_no,
        `Sipariş ${o.order_no ?? id} faturası`, c.get("user").id
      )
    );
  }
  await c.env.FINDB.batch(stmts);
  await audit(c, "GUNCELLE", "order", id, `Durum: ${o.status} → ${durum}`);
  changed(c, "siparis");
  return c.json({ tamam: true });
});

r.delete("/:id", requirePerm("write:orders"), async (c) => {
  const id = Number(c.req.param("id"));
  const before = await c.env.FINDB.prepare("SELECT * FROM orders WHERE id = ?").bind(id).first();
  if (!before) return c.json({ hata: "Kayıt bulunamadı" }, 404);
  await c.env.FINDB.prepare("DELETE FROM orders WHERE id = ?").bind(id).run();
  await audit(c, "SIL", "order", id, before);
  changed(c, "siparis");
  return c.json({ tamam: true });
});

export default r;
