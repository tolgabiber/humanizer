// Ana panel, bağımsız bölümler, aidat & tahsilat, giderler, belgeler, "Benim Dairem"
import { Hono } from "hono";
import type { AppContext } from "../types";
import { managerOnly, seesAll } from "../lib/auth";
import { alerts, cashSummary, createReceipt, dueFor, loadUnits, monthStatus, monthlySeries, unitBalances, type Due } from "../lib/core";
import { audit, body, bolumAdi, round2, todayTR } from "../lib/util";
import { parseAmount } from "../lib/util";

const r = new Hono<AppContext>();
const METHODS = ["NAKIT", "BANKA", "FAST_EFT", "ELDEN", "DIGER"];
const CATEGORIES = ["TEMIZLIK", "ELEKTRIK", "SU", "ASANSOR", "BAKIM_ONARIM", "YONETIM", "NOTER", "BANKA_MASRAFI", "HUKUKI", "DIGER"];
const MAX_DOC = 1.5 * 1024 * 1024;

// ── Ana panel ────────────────────────────────────────────────────
r.get("/panel", seesAll, async (c) => {
  const db = c.env.APTDB;
  const [kasa, ay, bakiyeler, seri, uyarilar, kararlar, mesajlar, banka] = await Promise.all([
    cashSummary(db), monthStatus(db), unitBalances(db), monthlySeries(db), alerts(db),
    db.prepare("SELECT id, title, date FROM decisions ORDER BY date DESC LIMIT 3").all(),
    db.prepare("SELECT recipient, body, created_at FROM whatsapp_messages ORDER BY id DESC LIMIT 3").all(),
    db.prepare("SELECT t.id, t.amount, t.date, a.no, a.type FROM bank_transactions t LEFT JOIN apartments a ON a.id = t.matched_unit_id WHERE t.status = 'BEKLIYOR' ORDER BY t.date DESC LIMIT 5").all<{ amount: number; date: string; no: string | null; type: string | null }>(),
  ]);
  const geciken = bakiyeler.filter((b) => b.balance > 0);
  return c.json({
    ...kasa, ay, bakiyeler, seri, uyarilar,
    gecikenToplam: round2(geciken.reduce((s, b) => s + b.balance, 0)),
    gecikenAdet: geciken.length,
    kararlar: kararlar.results, mesajlar: mesajlar.results,
    bankaBekleyen: banka.results.map((t) => ({ ...t, bolum: t.no ? bolumAdi({ no: t.no, type: t.type! }) : "Eşleşmedi" })),
  });
});

// ── Kat maliki / kiracı: kendi bölümü ────────────────────────────
r.get("/benim", async (c) => {
  const u = c.get("user");
  if (!u.unitId) return c.json({ hata: "Hesabınıza bağlı bir daire yok. Yöneticinize başvurun." }, 404);
  const db = c.env.APTDB;
  const bal = (await unitBalances(db)).find((b) => b.unitId === u.unitId);
  const payments = await db.prepare(
    `SELECT p.date, p.amount, p.method, p.description, d.type AS due_type, d.year, d.month, r.id AS receipt_id, r.number
     FROM payments p LEFT JOIN monthly_dues d ON d.id = p.due_id LEFT JOIN receipts r ON r.payment_id = p.id AND r.cancelled = 0
     WHERE p.unit_id = ? ORDER BY p.date DESC`
  ).bind(u.unitId).all();
  const bank = await db.prepare("SELECT bank_name, iban, description_format FROM bank_accounts WHERE active = 1 LIMIT 1").first();
  const duyurular = await db.prepare("SELECT body, created_at FROM whatsapp_messages WHERE recipient = 'TOPLU' AND type IN ('DUYURU','KARAR_DUYURU','IBAN','OZET') ORDER BY id DESC LIMIT 10").all();
  return c.json({ bakiye: bal, odemeler: payments.results, banka: bank, duyurular: duyurular.results, kiraci: u.role === "KIRACI" });
});

// ── Bağımsız bölümler ────────────────────────────────────────────
r.get("/daireler", seesAll, async (c) => {
  const [units, bals] = await Promise.all([loadUnits(c.env.APTDB, false), unitBalances(c.env.APTDB)]);
  const bm = new Map(bals.map((b) => [b.unitId, b.balance]));
  return c.json(units.map((u) => ({ ...u, bolum: bolumAdi(u), bakiye: bm.get(u.id) ?? 0 })));
});

r.get("/daireler/:id/odemeler", seesAll, async (c) => {
  const { results } = await c.env.APTDB.prepare(
    `SELECT p.*, d.type AS due_type, d.year, d.month, r.number AS makbuz FROM payments p
     LEFT JOIN monthly_dues d ON d.id = p.due_id LEFT JOIN receipts r ON r.payment_id = p.id
     WHERE p.unit_id = ? ORDER BY p.date DESC`
  ).bind(Number(c.req.param("id"))).all();
  return c.json(results);
});

r.put("/daireler/:id", managerOnly, async (c) => {
  const id = Number(c.req.param("id"));
  const b = await body<Record<string, unknown>>(c);
  const s = (k: string) => (b[k] === "" || b[k] === undefined ? null : String(b[k]));
  if (!s("name")) return c.json({ hata: "Malik / kiracı adı zorunludur." }, 400);
  const db = c.env.APTDB;
  const stmts = [
    db.prepare("UPDATE apartments SET coefficient = ?, arsa_payi = ?, notes = ?, active = ? WHERE id = ?")
      .bind(Number(b.coefficient) || 1, b.arsa_payi === "" || b.arsa_payi == null ? null : Number(b.arsa_payi), s("notes"), b.active ? 1 : 0, id),
  ];
  if (b.resident_id) {
    stmts.push(db.prepare("UPDATE residents SET name = ?, phone = ?, whatsapp = ?, email = ?, is_owner = ? WHERE id = ? AND unit_id = ?")
      .bind(s("name"), s("phone"), s("whatsapp"), s("email"), b.is_owner ? 1 : 0, Number(b.resident_id), id));
  } else {
    stmts.push(db.prepare("INSERT INTO residents (unit_id, name, phone, whatsapp, email, is_owner) VALUES (?, ?, ?, ?, ?, ?)")
      .bind(id, s("name"), s("phone"), s("whatsapp"), s("email"), b.is_owner ? 1 : 0));
  }
  await db.batch(stmts);
  await audit(c, "GUNCELLE", "apartment", id, b);
  return c.json({ tamam: true });
});

/** Malik/kiracı değişimi: eski kişi pasife alınır, geçmiş kayıtlar korunur. */
r.post("/daireler/:id/yeni-kisi", managerOnly, async (c) => {
  const id = Number(c.req.param("id"));
  const b = await body<Record<string, string>>(c);
  if (!b.name) return c.json({ hata: "Ad zorunludur." }, 400);
  await c.env.APTDB.batch([
    c.env.APTDB.prepare("UPDATE residents SET active = 0 WHERE unit_id = ? AND is_owner = ?").bind(id, b.is_owner ? 1 : 0),
    c.env.APTDB.prepare("INSERT INTO residents (unit_id, name, phone, whatsapp, email, is_owner) VALUES (?, ?, ?, ?, ?, ?)")
      .bind(id, b.name, b.phone || null, b.whatsapp || null, b.email || null, b.is_owner ? 1 : 0),
  ]);
  await audit(c, "OLUSTUR", "resident", id, b);
  return c.json({ tamam: true });
});

// ── Aidat ────────────────────────────────────────────────────────
r.get("/aidat", seesAll, async (c) => {
  const db = c.env.APTDB;
  const year = Number(c.req.query("yil")) || +todayTR().slice(0, 4);
  const [units, dues, years, payments, allDues] = await Promise.all([
    loadUnits(db),
    db.prepare("SELECT * FROM monthly_dues WHERE year = ? ORDER BY type, month").bind(year).all<Due>(),
    db.prepare("SELECT DISTINCT year FROM monthly_dues ORDER BY year").all<{ year: number }>(),
    db.prepare("SELECT unit_id, due_id, SUM(amount) s FROM payments WHERE due_id IN (SELECT id FROM monthly_dues WHERE year = ?) GROUP BY unit_id, due_id").bind(year).all<{ unit_id: number; due_id: number; s: number }>(),
    db.prepare("SELECT id, type, year, month, amount_daire, amount_dukkan FROM monthly_dues ORDER BY year DESC, month DESC").all(),
  ]);
  const paid = new Map(payments.results.map((p) => [`${p.unit_id}-${p.due_id}`, p.s]));
  const ys = [...new Set([...years.results.map((y) => y.year), +todayTR().slice(0, 4)])].sort();
  const t = todayTR();
  return c.json({
    yil: year, yillar: ys,
    aidatlar: dues.results,
    tumAidatlar: allDues.results,
    satirlar: units.map((u) => ({
      id: u.id, bolum: bolumAdi(u), ad: u.resident, type: u.type,
      hucreler: dues.results.map((d) => {
        const beklenen = dueFor(d, u);
        const odenen = paid.get(`${u.id}-${d.id}`) ?? 0;
        const vadesiGeldi = d.type === "TEK_SEFERLIK" || `${d.year}-${String(d.month).padStart(2, "0")}` <= t.slice(0, 7);
        return { dueId: d.id, beklenen, odenen, durum: !beklenen ? "TANIMSIZ" : odenen >= beklenen ? "ODENDI" : odenen > 0 ? "KISMI" : vadesiGeldi ? "BORC" : "GELECEK" };
      }),
    })),
  });
});

r.post("/aidat", managerOnly, async (c) => {
  const b = await body<Record<string, string>>(c);
  const year = Number(b.year), month = Number(b.month);
  if (!year || !(month >= 1 && month <= 12)) return c.json({ hata: "Yıl ve ay seçin." }, 400);
  const daire = Number(b.amount_daire), dukkan = Number(b.amount_dukkan);
  if (!(daire >= 0) || !(dukkan >= 0)) return c.json({ hata: "Tutarlar geçerli olmalı." }, 400);
  await c.env.APTDB.prepare(
    `INSERT INTO monthly_dues (type, year, month, amount_daire, amount_dukkan, due_date, description) VALUES ('AYLIK', ?, ?, ?, ?, ?, ?)
     ON CONFLICT(year, month) WHERE type = 'AYLIK' DO UPDATE SET amount_daire = excluded.amount_daire, amount_dukkan = excluded.amount_dukkan, due_date = excluded.due_date, description = excluded.description`
  ).bind(year, month, daire, dukkan, b.due_date || null, b.description || null).run();
  await audit(c, "GUNCELLE", "monthly_due", null, b);
  return c.json({ tamam: true });
});

/** Bir yılın tüm aylarına aynı aidatı tek seferde tanımlar */
r.post("/aidat/yil", managerOnly, async (c) => {
  const b = await body<Record<string, string>>(c);
  const year = Number(b.year), from = Number(b.from || 1), to = Number(b.to || 12);
  const daire = Number(b.amount_daire), dukkan = Number(b.amount_dukkan);
  if (!year || !(from >= 1 && to <= 12 && from <= to) || !(daire >= 0) || !(dukkan >= 0)) return c.json({ hata: "Bilgileri kontrol edin." }, 400);
  const stmts = [];
  for (let m = from; m <= to; m++) {
    stmts.push(c.env.APTDB.prepare(
      `INSERT INTO monthly_dues (type, year, month, amount_daire, amount_dukkan) VALUES ('AYLIK', ?, ?, ?, ?)
       ON CONFLICT(year, month) WHERE type = 'AYLIK' DO UPDATE SET amount_daire = excluded.amount_daire, amount_dukkan = excluded.amount_dukkan, description = NULL`
    ).bind(year, m, daire, dukkan));
  }
  await c.env.APTDB.batch(stmts);
  await audit(c, "GUNCELLE", "monthly_due", null, b);
  return c.json({ tamam: true });
});

r.post("/aidat/tek-seferlik", managerOnly, async (c) => {
  const b = await body<Record<string, string>>(c);
  if (!Number(b.year) || !(Number(b.amount_daire) >= 0)) return c.json({ hata: "Bilgileri kontrol edin." }, 400);
  await c.env.APTDB.prepare("INSERT INTO monthly_dues (type, year, amount_daire, amount_dukkan, description) VALUES ('TEK_SEFERLIK', ?, ?, ?, ?)")
    .bind(Number(b.year), Number(b.amount_daire), Number(b.amount_dukkan), b.description || "Tek seferlik ek ödeme").run();
  await audit(c, "OLUSTUR", "monthly_due", null, b);
  return c.json({ tamam: true });
});

r.delete("/aidat/:id", managerOnly, async (c) => {
  const id = Number(c.req.param("id"));
  const used = await c.env.APTDB.prepare("SELECT COUNT(*) n FROM payments WHERE due_id = ?").bind(id).first<{ n: number }>();
  if (used?.n) return c.json({ hata: "Bu aidata bağlı ödemeler var; önce ödemeleri silin veya tutarı düzenleyin." }, 400);
  const before = await c.env.APTDB.prepare("SELECT * FROM monthly_dues WHERE id = ?").bind(id).first();
  await c.env.APTDB.prepare("DELETE FROM monthly_dues WHERE id = ?").bind(id).run();
  await audit(c, "SIL", "monthly_due", id, before);
  return c.json({ tamam: true });
});

// ── Ödemeler ─────────────────────────────────────────────────────
r.post("/odemeler", managerOnly, async (c) => {
  const b = await body<Record<string, string | boolean>>(c);
  const amount = Number(b.amount);
  if (!Number(b.unit_id) || !(amount > 0)) return c.json({ hata: "Bölüm ve tutar zorunludur." }, 400);
  const method = METHODS.includes(String(b.method)) ? String(b.method) : "NAKIT";
  const p = await c.env.APTDB.prepare("INSERT INTO payments (unit_id, due_id, amount, date, method, description) VALUES (?, ?, ?, ?, ?, ?) RETURNING id")
    .bind(Number(b.unit_id), b.due_id ? Number(b.due_id) : null, amount, String(b.date || todayTR()), method, b.description ? String(b.description) : null)
    .first<{ id: number }>();
  await audit(c, "OLUSTUR", "payment", p!.id, b);
  const receiptId = b.makbuz ? await createReceipt(c.env.APTDB, p!.id) : null;
  return c.json({ id: p!.id, makbuzId: receiptId }, 201);
});

r.delete("/odemeler/:id", managerOnly, async (c) => {
  const id = Number(c.req.param("id"));
  const before = await c.env.APTDB.prepare("SELECT * FROM payments WHERE id = ?").bind(id).first();
  if (!before) return c.json({ hata: "Ödeme bulunamadı" }, 404);
  const rec = await c.env.APTDB.prepare("SELECT number, cancelled FROM receipts WHERE payment_id = ?").bind(id).first<{ number: string; cancelled: number }>();
  if (rec && !rec.cancelled) return c.json({ hata: `Bu ödemenin ${rec.number} numaralı makbuzu var. Önce makbuzu iptal edin.` }, 400);
  await c.env.APTDB.batch([
    c.env.APTDB.prepare("DELETE FROM receipts WHERE payment_id = ?").bind(id),
    c.env.APTDB.prepare("DELETE FROM payments WHERE id = ?").bind(id),
  ]);
  await audit(c, "SIL", "payment", id, before);
  return c.json({ tamam: true });
});

// ── Belgeler (fatura, fiş, dekont) ───────────────────────────────
export async function saveDocument(db: D1Database, file: File | null): Promise<number | null> {
  if (!file || typeof file === "string" || file.size === 0) return null;
  if (file.size > MAX_DOC) throw new Error("Dosya çok büyük (en fazla 1,5 MB). Telefonla çekilen fotoğrafı küçülterek yükleyin.");
  const row = await db.prepare("INSERT INTO documents (name, mime, data) VALUES (?, ?, ?) RETURNING id")
    .bind(file.name, file.type || "application/octet-stream", await file.arrayBuffer()).first<{ id: number }>();
  return row?.id ?? null;
}

r.get("/belge/:id", seesAll, async (c) => {
  const d = await c.env.APTDB.prepare("SELECT name, mime, data FROM documents WHERE id = ?").bind(Number(c.req.param("id"))).first<{ name: string; mime: string; data: ArrayBuffer | number[] }>();
  if (!d) return c.json({ hata: "Belge bulunamadı" }, 404);
  const bytes = d.data instanceof ArrayBuffer ? d.data : new Uint8Array(d.data);
  return new Response(bytes, { headers: { "Content-Type": d.mime, "Content-Disposition": `inline; filename="${encodeURIComponent(d.name)}"`, "Cache-Control": "private, max-age=3600" } });
});

// ── Giderler ─────────────────────────────────────────────────────
r.get("/giderler", seesAll, async (c) => {
  const { results } = await c.env.APTDB.prepare("SELECT * FROM expenses ORDER BY date DESC, id DESC").all<{ amount: number }>();
  return c.json({ satirlar: results, toplam: round2(results.reduce((s, e) => s + e.amount, 0)) });
});

r.post("/giderler", managerOnly, async (c) => {
  const f = await c.req.formData();
  const g = (k: string) => { const v = f.get(k); return typeof v === "string" && v !== "" ? v : null; };
  const amount = parseAmount(g("amount"));
  if (!g("title") || !(amount > 0)) return c.json({ hata: "Gider başlığı ve tutar zorunludur." }, 400);
  let docId: number | null;
  try { docId = await saveDocument(c.env.APTDB, f.get("belge") as File | null); }
  catch (e) { return c.json({ hata: (e as Error).message }, 400); }
  const cat = CATEGORIES.includes(g("category") ?? "") ? g("category") : "DIGER";
  const row = await c.env.APTDB.prepare(
    "INSERT INTO expenses (title, category, amount, date, description, paid_by, from_cash, shared, shop_multiplier, document_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id"
  ).bind(g("title"), cat, amount, g("date") ?? todayTR(), g("description"), g("paid_by"), f.get("from_cash") ? 1 : 0, f.get("shared") ? 1 : 0, Number(g("shop_multiplier") ?? 1) || 1, docId).first<{ id: number }>();
  await audit(c, "OLUSTUR", "expense", row?.id, { title: g("title"), amount });
  return c.json(row, 201);
});

r.post("/giderler/:id/belge", managerOnly, async (c) => {
  const f = await c.req.formData();
  try {
    const docId = await saveDocument(c.env.APTDB, f.get("belge") as File | null);
    if (!docId) return c.json({ hata: "Dosya seçin." }, 400);
    await c.env.APTDB.prepare("UPDATE expenses SET document_id = ? WHERE id = ?").bind(docId, Number(c.req.param("id"))).run();
    return c.json({ tamam: true });
  } catch (e) { return c.json({ hata: (e as Error).message }, 400); }
});

r.delete("/giderler/:id", managerOnly, async (c) => {
  const id = Number(c.req.param("id"));
  const before = await c.env.APTDB.prepare("SELECT * FROM expenses WHERE id = ?").bind(id).first();
  if (!before) return c.json({ hata: "Gider bulunamadı" }, 404);
  await c.env.APTDB.prepare("DELETE FROM expenses WHERE id = ?").bind(id).run();
  await audit(c, "SIL", "expense", id, before);
  return c.json({ tamam: true });
});

/** Gider paylaşımı önizlemesi: katsayıya göre bölüm başına düşen tutar */
r.get("/giderler/:id/paylasim", seesAll, async (c) => {
  const e = await c.env.APTDB.prepare("SELECT * FROM expenses WHERE id = ?").bind(Number(c.req.param("id"))).first<{ amount: number; shop_multiplier: number }>();
  if (!e) return c.json({ hata: "Gider bulunamadı" }, 404);
  const units = await loadUnits(c.env.APTDB);
  const w = units.map((u) => (u.type === "DUKKAN" ? e.shop_multiplier : u.coefficient));
  const total = w.reduce((s, x) => s + x, 0);
  return c.json(units.map((u, i) => ({ bolum: bolumAdi(u), ad: u.resident, pay: round2((e.amount * w[i]) / total) })));
});

export default r;
