// /api/cekler — çek ve senet yönetimi
// Renk kodu: KIRMIZI (karşılıksız/protestolu/vadesi geçmiş), TURUNCU (riskli
// veya 7 gün içinde vade), SARI (30 gün içinde), YESIL (portföyde), GRI (kapanmış)
import { Hono } from "hono";
import type { AppContext } from "../types";
import { requirePerm } from "../lib/auth";
import { audit } from "../lib/audit";
import { body, changed, insertSQL, pick, updateSQL } from "../lib/http";
import { diffDays, todayTR } from "../lib/util";

const r = new Hono<AppContext>();

const FIELDS = ["kind", "type", "contact_id", "account_id", "bank_name", "branch_name", "serial_no", "drawer", "amount", "currency", "issue_date", "due_date", "status", "risk_flag", "note"];
const NUMERIC = ["contact_id", "account_id", "amount", "risk_flag"];
const OPEN = ["PORTFOYDE", "BANKADA_TAHSILDE"];
const BAD = ["KARSILIKSIZ", "PROTESTOLU"];

export const CHEQUE_STATUS: Record<string, string> = {
  PORTFOYDE: "Portföyde",
  BANKADA_TAHSILDE: "Bankada tahsilde",
  TAHSIL_EDILDI: "Tahsil edildi",
  ODENDI: "Ödendi",
  CIRO_EDILDI: "Ciro edildi",
  KARSILIKSIZ: "Karşılıksız",
  PROTESTOLU: "Protestolu",
  IADE: "İade",
};

function colorOf(q: { status: string; due_date: string; risk_flag: number }, today: string) {
  const days = diffDays(today, q.due_date);
  if (BAD.includes(q.status)) return { renk: "KIRMIZI", etiket: CHEQUE_STATUS[q.status] };
  if (!OPEN.includes(q.status)) return { renk: "GRI", etiket: CHEQUE_STATUS[q.status] ?? q.status };
  if (days < 0) return { renk: "KIRMIZI", etiket: `Vadesi ${-days} gün geçti` };
  if (q.risk_flag) return { renk: "TURUNCU", etiket: "Riskli" };
  if (days <= 7) return { renk: "TURUNCU", etiket: days === 0 ? "Vade bugün" : `${days} gün kaldı` };
  if (days <= 30) return { renk: "SARI", etiket: `${days} gün kaldı` };
  return { renk: "YESIL", etiket: `${days} gün kaldı` };
}

r.get("/", requirePerm("read:finance"), async (c) => {
  const q = c.req.query();
  const today = todayTR();
  const parts: string[] = [];
  const binds: (string | number)[] = [];
  if (q.tur) { parts.push("q.type = ?"); binds.push(q.tur); }
  if (q.cins) { parts.push("q.kind = ?"); binds.push(q.cins); }
  if (q.cari) { parts.push("q.contact_id = ?"); binds.push(+q.cari); }
  if (q.banka) { parts.push("q.account_id = ?"); binds.push(+q.banka); }
  if (q.durum === "acik") parts.push(`q.status IN ('PORTFOYDE','BANKADA_TAHSILDE')`);
  else if (q.durum === "riskli") parts.push(`(q.status IN ('KARSILIKSIZ','PROTESTOLU') OR q.risk_flag = 1 OR (q.status IN ('PORTFOYDE','BANKADA_TAHSILDE') AND q.due_date < '${today}'))`);
  else if (q.durum) { parts.push("q.status = ?"); binds.push(q.durum); }
  if (q.bas) { parts.push("q.due_date >= ?"); binds.push(q.bas); }
  if (q.bit) { parts.push("q.due_date <= ?"); binds.push(q.bit); }
  const where = parts.length ? "WHERE " + parts.join(" AND ") : "";
  const { results } = await c.env.FINDB
    .prepare(`SELECT q.*, c.name AS cari, a.name AS hesap FROM cheques q LEFT JOIN contacts c ON c.id = q.contact_id LEFT JOIN accounts a ON a.id = q.account_id ${where} ORDER BY q.due_date`)
    .bind(...binds).all<{ type: string; status: string; due_date: string; risk_flag: number; amount: number }>();
  const rows = results.map((x) => ({ ...x, durumAdi: CHEQUE_STATUS[x.status] ?? x.status, ...colorOf(x, today) }));

  const sum = (f: (x: (typeof rows)[number]) => boolean) => {
    const l = rows.filter(f);
    return { adet: l.length, tutar: Math.round(l.reduce((s, x) => s + x.amount, 0) * 100) / 100 };
  };
  return c.json({
    satirlar: rows,
    ozet: {
      alinan: sum((x) => x.type === "ALINAN" && OPEN.includes(x.status)),
      verilen: sum((x) => x.type === "VERILEN" && OPEN.includes(x.status)),
      vadesiGecen: sum((x) => OPEN.includes(x.status) && x.due_date < today),
      yaklasan7: sum((x) => OPEN.includes(x.status) && x.due_date >= today && diffDays(today, x.due_date) <= 7),
      riskli: sum((x) => x.risk_flag === 1 && OPEN.includes(x.status)),
      karsiliksiz: sum((x) => BAD.includes(x.status)),
    },
    durumlar: CHEQUE_STATUS,
  });
});

r.post("/", requirePerm("write:finance"), async (c) => {
  const data = pick(await body(c), FIELDS, NUMERIC);
  if (!["ALINAN", "VERILEN"].includes(String(data.type))) return c.json({ hata: "Tür ALINAN veya VERILEN olmalı." }, 400);
  if (!(Number(data.amount) > 0)) return c.json({ hata: "Tutar sıfırdan büyük olmalı." }, 400);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(data.due_date))) return c.json({ hata: "Vade tarihi gerekli." }, 400);
  data.kind ??= "CEK";
  const { sql, binds } = insertSQL("cheques", data);
  const row = await c.env.FINDB.prepare(sql).bind(...binds).first<{ id: number }>();
  await audit(c, "OLUSTUR", "cheque", row?.id, data);
  changed(c, "cek");
  return c.json(row, 201);
});

r.put("/:id", requirePerm("write:finance"), async (c) => {
  const id = Number(c.req.param("id"));
  const before = await c.env.FINDB.prepare("SELECT * FROM cheques WHERE id = ?").bind(id).first();
  if (!before) return c.json({ hata: "Kayıt bulunamadı" }, 404);
  const data = pick(await body(c), FIELDS, NUMERIC);
  const { sql, binds } = updateSQL("cheques", "id", data);
  const row = await c.env.FINDB.prepare(sql).bind(...binds, id).first();
  await audit(c, "GUNCELLE", "cheque", id, { once: before, sonra: data });
  changed(c, "cek");
  return c.json(row);
});

/**
 * Durum değişikliği. Tahsil edildi / ödendi seçilirse kasa-banka hareketi
 * otomatik oluşturulur; karşılıksız seçilirse çek riskli işaretlenir.
 */
r.post("/:id/durum", requirePerm("write:finance"), async (c) => {
  const id = Number(c.req.param("id"));
  const { durum, tarih, hesap_id } = await body<{ durum?: string; tarih?: string; hesap_id?: number }>(c);
  if (!durum || !(durum in CHEQUE_STATUS)) return c.json({ hata: "Geçersiz durum." }, 400);
  const q = await c.env.FINDB.prepare("SELECT * FROM cheques WHERE id = ?").bind(id)
    .first<{ id: number; kind: string; type: string; amount: number; currency: string; contact_id: number | null; account_id: number | null; serial_no: string | null; status: string }>();
  if (!q) return c.json({ hata: "Kayıt bulunamadı" }, 404);

  const stmts = [c.env.FINDB.prepare("UPDATE cheques SET status = ?, risk_flag = CASE WHEN ? THEN 1 ELSE risk_flag END WHERE id = ?").bind(durum, BAD.includes(durum) ? 1 : 0, id)];
  const closes = (q.type === "ALINAN" && durum === "TAHSIL_EDILDI") || (q.type === "VERILEN" && durum === "ODENDI");
  if (closes && OPEN.includes(q.status)) {
    const accountId = hesap_id ?? q.account_id;
    if (!accountId) return c.json({ hata: "Tahsilat/ödeme için banka hesabı seçin." }, 400);
    const cat = q.type === "ALINAN" ? "CARI_TAHSILAT" : "TEDARIKCI";
    stmts.push(
      c.env.FINDB.prepare(
        `INSERT INTO transactions (direction, status, date, amount, currency, method, account_id, contact_id, category_id, description, source, created_by)
         VALUES (?, 'GERCEKLESTI', ?, ?, ?, ?, ?, ?, (SELECT id FROM categories WHERE code = ?), ?, 'CEK', ?)`
      ).bind(
        q.type === "ALINAN" ? "GELIR" : "GIDER", tarih ?? todayTR(), q.amount, q.currency, q.kind === "SENET" ? "SENET" : "CEK",
        accountId, q.contact_id, cat, `${q.kind === "SENET" ? "Senet" : "Çek"} ${q.serial_no ?? ""} ${q.type === "ALINAN" ? "tahsilatı" : "ödemesi"}`, c.get("user").id
      )
    );
  }
  await c.env.FINDB.batch(stmts);
  await audit(c, "GUNCELLE", "cheque", id, `Durum: ${q.status} → ${durum}`);
  changed(c, "cek");
  return c.json({ tamam: true, hareketOlustu: closes });
});

r.delete("/:id", requirePerm("write:finance"), async (c) => {
  const id = Number(c.req.param("id"));
  const before = await c.env.FINDB.prepare("SELECT * FROM cheques WHERE id = ?").bind(id).first();
  if (!before) return c.json({ hata: "Kayıt bulunamadı" }, 404);
  await c.env.FINDB.prepare("DELETE FROM cheques WHERE id = ?").bind(id).run();
  await audit(c, "SIL", "cheque", id, before);
  changed(c, "cek");
  return c.json({ tamam: true });
});

export default r;
