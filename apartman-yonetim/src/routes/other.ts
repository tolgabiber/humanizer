// Kararlar, makbuzlar, WhatsApp, banka / IBAN
import { Hono } from "hono";
import type { AppContext } from "../types";
import { managerOnly, requireRole, seesAll } from "../lib/auth";
import { cashSummary, createReceipt, loadUnits, unitBalances } from "../lib/core";
import { saveDocument } from "./main";
import { audit, ayAdi, body, bolumAdi, fillTemplate, settings, tl, todayTR } from "../lib/util";
import { parseAmount } from "../lib/util";

const r = new Hono<AppContext>();
const VOTES = ["KABUL", "RET", "CEKIMSER", "KATILMADI"];

// ── Kararlar ─────────────────────────────────────────────────────
// Kat malikleri de kararları görür; kiracılar görmez (KMK: karar kat maliklerine aittir).
const decisionReaders = requireRole("YONETICI", "DENETCI", "GORUNTULEME", "KAT_MALIKI");

/**
 * KMK m.30: Kat malikleri kurulu, kat maliklerinin sayı ve arsa payı
 * çoğunluğuyla toplanır ve oy çokluğuyla karar verir. Arsa payları
 * girilmişse arsa payı çoğunluğu da hesaplanır.
 */
function quorum(votes: { vote: string; arsa_payi: number | null }[]) {
  const total = votes.length;
  const present = votes.filter((v) => v.vote !== "KATILMADI");
  const yes = votes.filter((v) => v.vote === "KABUL");
  const hasShares = votes.every((v) => v.arsa_payi !== null && v.arsa_payi > 0);
  const share = (l: typeof votes) => l.reduce((s, v) => s + (v.arsa_payi ?? 0), 0);
  const totalShare = hasShares ? share(votes) : 0;
  const toplantiSayi = present.length > total / 2;
  const toplantiArsa = hasShares ? share(present) > totalShare / 2 : null;
  const karar = present.length > 0 && yes.length > present.length / 2;
  return {
    toplam: total, katilan: present.length, kabul: yes.length,
    ret: votes.filter((v) => v.vote === "RET").length,
    cekimser: votes.filter((v) => v.vote === "CEKIMSER").length,
    toplantiYeterli: toplantiSayi && toplantiArsa !== false,
    arsaPayiKontrol: hasShares ? (toplantiArsa ? "SAGLANDI" : "SAGLANMADI") : "GIRILMEDI",
    kararYeterli: karar,
    dortteBes: yes.length * 5 >= total * 4,   // Yönetim planı değişikliği vb. (KMK m.28) için bilgi
  };
}

r.get("/kararlar", decisionReaders, async (c) => {
  const { results } = await c.env.APTDB.prepare(
    `SELECT d.*, (SELECT COUNT(*) FROM decision_votes v WHERE v.decision_id = d.id AND v.vote = 'KABUL') AS kabul,
            (SELECT COUNT(*) FROM decision_votes v WHERE v.decision_id = d.id) AS toplam
     FROM decisions d ORDER BY d.date DESC, d.id DESC`
  ).all();
  return c.json(results);
});

r.get("/kararlar/:id", decisionReaders, async (c) => {
  const id = Number(c.req.param("id"));
  const d = await c.env.APTDB.prepare("SELECT * FROM decisions WHERE id = ?").bind(id).first<{ date: string; meeting_type: string; title: string; text: string }>();
  if (!d) return c.json({ hata: "Karar bulunamadı" }, 404);
  const { results: votes } = await c.env.APTDB.prepare(
    `SELECT v.unit_id, v.vote, a.no, a.type, a.arsa_payi,
            (SELECT name FROM residents WHERE unit_id = a.id AND active = 1 AND is_owner = 1 LIMIT 1) AS malik
     FROM decision_votes v JOIN apartments a ON a.id = v.unit_id WHERE v.decision_id = ? ORDER BY a.id`
  ).bind(id).all<{ unit_id: number; vote: string; no: string; type: string; arsa_payi: number | null; malik: string | null }>();
  const s = await settings(c.env.APTDB);
  const duyuru = `Sayın kat malikleri, ${d.date.split("-").reverse().join(".")} tarihli ${d.meeting_type === "OLAGAN" ? "olağan" : "olağanüstü"} toplantıda alınan karar: "${d.title}" — ${d.text} Bilgilerinize sunarız. ${s.apartman_adi ?? "Apartman Yönetimi"}`;
  return c.json({ ...d, oylar: votes.map((v) => ({ ...v, bolum: bolumAdi(v) })), yeterSayi: quorum(votes), duyuru });
});

r.post("/kararlar", managerOnly, async (c) => {
  const b = await body<Record<string, string | boolean>>(c);
  if (!b.title || !b.text) return c.json({ hata: "Başlık ve karar metni zorunludur." }, 400);
  const row = await c.env.APTDB.prepare(
    "INSERT INTO decisions (title, date, text, meeting_type, notary_required, bank_required, legal_note, manager_signed) VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id"
  ).bind(String(b.title), String(b.date || todayTR()), String(b.text), b.meeting_type === "OLAGANUSTU" ? "OLAGANUSTU" : "OLAGAN",
    b.notary_required ? 1 : 0, b.bank_required ? 1 : 0, b.legal_note ? String(b.legal_note) : null, b.manager_signed ? 1 : 0).first<{ id: number }>();
  await c.env.APTDB.prepare("INSERT INTO decision_votes (decision_id, unit_id, vote) SELECT ?, id, 'KATILMADI' FROM apartments WHERE active = 1").bind(row!.id).run();
  await audit(c, "OLUSTUR", "decision", row!.id, b.title);
  return c.json(row, 201);
});

r.put("/kararlar/:id", managerOnly, async (c) => {
  const id = Number(c.req.param("id"));
  const b = await body<Record<string, string | boolean>>(c);
  await c.env.APTDB.prepare("UPDATE decisions SET title = ?, date = ?, text = ?, meeting_type = ?, notary_required = ?, bank_required = ?, legal_note = ?, manager_signed = ? WHERE id = ?")
    .bind(String(b.title), String(b.date), String(b.text), b.meeting_type === "OLAGANUSTU" ? "OLAGANUSTU" : "OLAGAN", b.notary_required ? 1 : 0, b.bank_required ? 1 : 0, b.legal_note ? String(b.legal_note) : null, b.manager_signed ? 1 : 0, id).run();
  await audit(c, "GUNCELLE", "decision", id, b);
  return c.json({ tamam: true });
});

r.put("/kararlar/:id/oylar", managerOnly, async (c) => {
  const id = Number(c.req.param("id"));
  const { oylar } = await body<{ oylar?: Record<string, string> }>(c);
  const stmts = Object.entries(oylar ?? {}).filter(([, v]) => VOTES.includes(v)).map(([unit, v]) =>
    c.env.APTDB.prepare("UPDATE decision_votes SET vote = ? WHERE decision_id = ? AND unit_id = ?").bind(v, id, Number(unit)));
  if (stmts.length) await c.env.APTDB.batch(stmts);
  await audit(c, "GUNCELLE", "decision_votes", id, oylar);
  return c.json({ tamam: true });
});

r.post("/kararlar/:id/duyuruldu", managerOnly, async (c) => {
  const id = Number(c.req.param("id"));
  const { metin } = await body<{ metin?: string }>(c);
  await c.env.APTDB.batch([
    c.env.APTDB.prepare("UPDATE decisions SET whatsapp_sent = 1 WHERE id = ?").bind(id),
    c.env.APTDB.prepare("INSERT INTO whatsapp_messages (type, recipient, body) VALUES ('KARAR_DUYURU', 'TOPLU', ?)").bind(metin ?? ""),
  ]);
  await audit(c, "GUNCELLE", "decision", id, "WhatsApp duyurusu paylaşıldı");
  return c.json({ tamam: true });
});

r.delete("/kararlar/:id", managerOnly, async (c) => {
  const id = Number(c.req.param("id"));
  const before = await c.env.APTDB.prepare("SELECT * FROM decisions WHERE id = ?").bind(id).first();
  await c.env.APTDB.batch([
    c.env.APTDB.prepare("DELETE FROM decision_votes WHERE decision_id = ?").bind(id),
    c.env.APTDB.prepare("DELETE FROM decisions WHERE id = ?").bind(id),
  ]);
  await audit(c, "SIL", "decision", id, before);
  return c.json({ tamam: true });
});

// ── Makbuzlar ────────────────────────────────────────────────────
r.get("/makbuzlar", seesAll, async (c) => {
  const [rec, open] = await Promise.all([
    c.env.APTDB.prepare("SELECT r.*, a.no, a.type FROM receipts r JOIN apartments a ON a.id = r.unit_id ORDER BY r.id DESC").all<{ no: string; type: string }>(),
    c.env.APTDB.prepare(
      `SELECT p.*, a.no, a.type, (SELECT name FROM residents WHERE unit_id = a.id AND active = 1 ORDER BY is_owner DESC LIMIT 1) AS ad
       FROM payments p JOIN apartments a ON a.id = p.unit_id
       WHERE NOT EXISTS (SELECT 1 FROM receipts r WHERE r.payment_id = p.id) ORDER BY p.date DESC`
    ).all<{ no: string; type: string }>(),
  ]);
  return c.json({ makbuzlar: rec.results.map((x) => ({ ...x, bolum: bolumAdi(x) })), makbuzsuz: open.results.map((x) => ({ ...x, bolum: bolumAdi(x) })) });
});

r.post("/makbuzlar", managerOnly, async (c) => {
  const { odemeId } = await body<{ odemeId?: number }>(c);
  try {
    const id = await createReceipt(c.env.APTDB, Number(odemeId));
    await audit(c, "OLUSTUR", "receipt", id);
    return c.json({ id }, 201);
  } catch (e) { return c.json({ hata: (e as Error).message }, 400); }
});

/** Makbuz görüntüleme: yönetici/denetçi hepsini, malik/kiracı yalnızca kendi bölümününkini görür. */
r.get("/makbuzlar/:id", async (c) => {
  const u = c.get("user");
  const rec = await c.env.APTDB.prepare(
    `SELECT r.*, a.no, a.type, d.type AS due_type, d.year, d.month,
            (SELECT whatsapp FROM residents WHERE unit_id = a.id AND active = 1 ORDER BY is_owner DESC LIMIT 1) AS whatsapp
     FROM receipts r JOIN apartments a ON a.id = r.unit_id JOIN payments p ON p.id = r.payment_id
     LEFT JOIN monthly_dues d ON d.id = p.due_id WHERE r.id = ?`
  ).bind(Number(c.req.param("id"))).first<{ unit_id: number; no: string; type: string; due_type: string | null; year: number | null; month: number | null }>();
  if (!rec) return c.json({ hata: "Makbuz bulunamadı" }, 404);
  if (!["YONETICI", "DENETCI", "GORUNTULEME"].includes(u.role) && rec.unit_id !== u.unitId) return c.json({ hata: "Bu makbuzu görme yetkiniz yok." }, 403);
  const donem = rec.due_type === "TEK_SEFERLIK" ? `${rec.year} tek seferlik` : rec.month ? `${ayAdi(rec.month)} ${rec.year}` : "-";
  const s = await settings(c.env.APTDB);
  return c.json({ ...rec, bolum: bolumAdi(rec), donem, apartman: s.apartman_adi });
});

r.post("/makbuzlar/:id/iptal", managerOnly, async (c) => {
  const id = Number(c.req.param("id"));
  const { sebep } = await body<{ sebep?: string }>(c);
  if (!sebep?.trim()) return c.json({ hata: "İptal sebebi zorunludur." }, 400);
  await c.env.APTDB.prepare("UPDATE receipts SET cancelled = 1, cancel_reason = ? WHERE id = ?").bind(sebep.trim(), id).run();
  await audit(c, "IPTAL", "receipt", id, sebep);
  return c.json({ tamam: true });
});

// ── WhatsApp ─────────────────────────────────────────────────────
r.get("/whatsapp", managerOnly, async (c) => {
  const db = c.env.APTDB;
  const t = todayTR();
  const y = +t.slice(0, 4), m = +t.slice(5, 7);
  const [tpl, units, bals, bank, cash, log, due] = await Promise.all([
    db.prepare("SELECT * FROM message_templates").all<{ key: string; title: string; body: string }>(),
    loadUnits(db), unitBalances(db),
    db.prepare("SELECT * FROM bank_accounts WHERE active = 1 LIMIT 1").first<{ bank_name: string; iban: string }>(),
    cashSummary(db),
    db.prepare("SELECT * FROM whatsapp_messages ORDER BY id DESC LIMIT 30").all(),
    db.prepare("SELECT amount_daire, amount_dukkan FROM monthly_dues WHERE type='AYLIK' AND year=? AND month=?").bind(y, m).first<{ amount_daire: number; amount_dukkan: number }>(),
  ]);
  const T = Object.fromEntries(tpl.results.map((x) => [x.key, x.body]));
  const iban = bank?.iban ?? "IBAN tanımlanmadı";
  const ay = ayAdi(m);
  const bm = new Map(bals.map((b) => [b.unitId, b]));
  // KVKK: toplu mesajlar kişisel borç bilgisi içermez
  const toplu = [
    { tur: "AIDAT_HATIRLATMA", baslik: "📢 Toplu aidat hatırlatma", metin: fillTemplate(T.AIDAT_HATIRLATMA ?? "", { AdSoyad: "Kat Maliki", Ay: ay, Tutar: due?.amount_daire ? `daire ${tl(due.amount_daire)} / dükkan ${tl(due.amount_dukkan)}` : "[tutar tanımlanmadı]", IBAN: iban, DaireNo: "[No]" }) },
    { tur: "IBAN", baslik: "🏦 IBAN paylaşımı", metin: fillTemplate(T.IBAN_PAYLASIM ?? "", { Banka: bank?.bank_name ?? "", IBAN: iban, DaireNo: "[No]", Ay: ay }) },
    { tur: "OZET", baslik: "📊 Aylık gelir-gider özeti", metin: fillTemplate(T.AYLIK_OZET ?? "", { Ay: ay, Gelir: tl(cash.toplamTahsilat), Gider: tl(cash.toplamGider), Bakiye: tl(cash.kasa) }) },
  ];
  const kisisel = units.map((u) => {
    const b = bm.get(u.id);
    const borclu = (b?.balance ?? 0) > 0;
    return {
      unitId: u.id, bolum: bolumAdi(u), ad: u.resident, whatsapp: u.whatsapp ?? u.phone, borc: b?.balance ?? 0,
      tur: borclu ? "BORC_BILDIRIM" : "TESEKKUR",
      metin: borclu
        ? fillTemplate(T.BORC_BILDIRIM ?? "", { AdSoyad: u.resident ?? "", Tutar: tl(b!.balance), IBAN: iban, DaireNo: u.no })
        : fillTemplate(T.TESEKKUR ?? "", { AdSoyad: u.resident ?? "", Tutar: tl(b?.paid ?? 0) }),
    };
  });
  return c.json({ toplu, kisisel, sablonlar: tpl.results, kayitlar: log.results });
});

r.post("/whatsapp/kayit", managerOnly, async (c) => {
  const b = await body<{ tur?: string; alici?: string; telefon?: string; metin?: string }>(c);
  if (!b.metin) return c.json({ hata: "Mesaj boş." }, 400);
  await c.env.APTDB.prepare("INSERT INTO whatsapp_messages (type, recipient, phone, body) VALUES (?, ?, ?, ?)")
    .bind(b.tur ?? "DUYURU", b.alici ?? "TOPLU", b.telefon ?? null, b.metin).run();
  return c.json({ tamam: true });
});

r.put("/whatsapp/sablon/:key", managerOnly, async (c) => {
  const { metin } = await body<{ metin?: string }>(c);
  if (!metin) return c.json({ hata: "Şablon boş olamaz." }, 400);
  await c.env.APTDB.prepare("UPDATE message_templates SET body = ? WHERE key = ?").bind(metin, c.req.param("key")).run();
  await audit(c, "GUNCELLE", "message_template", null, c.req.param("key"));
  return c.json({ tamam: true });
});

// ── Banka / IBAN ─────────────────────────────────────────────────
r.get("/banka", seesAll, async (c) => {
  const db = c.env.APTDB;
  const [hesap, hareket] = await Promise.all([
    db.prepare("SELECT * FROM bank_accounts WHERE active = 1 LIMIT 1").first(),
    db.prepare("SELECT t.*, a.no, a.type FROM bank_transactions t LEFT JOIN apartments a ON a.id = t.matched_unit_id ORDER BY t.date DESC, t.id DESC").all<{ date: string; amount: number; status: string; no: string | null; type: string | null }>(),
  ]);
  const seen = new Map<string, number>();
  for (const t of hareket.results) seen.set(`${t.date}|${t.amount}`, (seen.get(`${t.date}|${t.amount}`) ?? 0) + 1);
  return c.json({
    hesap,
    hareketler: hareket.results.map((t) => ({ ...t, bolum: t.no ? bolumAdi({ no: t.no, type: t.type! }) : null, cakisma: (seen.get(`${t.date}|${t.amount}`) ?? 0) > 1 })),
  });
});

r.put("/banka/hesap", managerOnly, async (c) => {
  const b = await body<Record<string, string>>(c);
  if (!b.name || !b.bank_name || !b.iban) return c.json({ hata: "Hesap adı, banka ve IBAN zorunludur." }, 400);
  const iban = b.iban.replace(/\s/g, "").toUpperCase();
  if (!/^TR\d{24}$/.test(iban)) return c.json({ hata: "IBAN TR ile başlamalı ve 26 karakter olmalı." }, 400);
  const pretty = iban.replace(/(.{4})/g, "$1 ").trim();
  const ex = await c.env.APTDB.prepare("SELECT id FROM bank_accounts WHERE active = 1 LIMIT 1").first<{ id: number }>();
  if (ex) await c.env.APTDB.prepare("UPDATE bank_accounts SET name = ?, bank_name = ?, iban = ?, description_format = ? WHERE id = ?").bind(b.name, b.bank_name, pretty, b.description_format || null, ex.id).run();
  else await c.env.APTDB.prepare("INSERT INTO bank_accounts (name, bank_name, iban, description_format) VALUES (?, ?, ?, ?)").bind(b.name, b.bank_name, pretty, b.description_format || null).run();
  await audit(c, "GUNCELLE", "bank_account", ex?.id ?? null, b);
  return c.json({ tamam: true });
});

r.post("/banka/hareket", managerOnly, async (c) => {
  const f = await c.req.formData();
  const g = (k: string) => { const v = f.get(k); return typeof v === "string" && v !== "" ? v : null; };
  const amount = parseAmount(g("amount"));
  if (!(amount > 0)) return c.json({ hata: "Tutar zorunludur." }, 400);
  let docId: number | null;
  try { docId = await saveDocument(c.env.APTDB, f.get("dekont") as File | null); }
  catch (e) { return c.json({ hata: (e as Error).message }, 400); }
  const acc = await c.env.APTDB.prepare("SELECT id FROM bank_accounts WHERE active = 1 LIMIT 1").first<{ id: number }>();
  const row = await c.env.APTDB.prepare("INSERT INTO bank_transactions (account_id, date, amount, description, matched_unit_id, document_id) VALUES (?, ?, ?, ?, ?, ?) RETURNING id")
    .bind(acc?.id ?? null, g("date") ?? todayTR(), amount, g("description"), g("unit_id") ? Number(g("unit_id")) : null, docId).first<{ id: number }>();
  await audit(c, "OLUSTUR", "bank_transaction", row?.id, { amount });
  return c.json(row, 201);
});

/** Onay: istenirse eşleşen bölüm için ödeme kaydı ve makbuz otomatik oluşur. */
r.post("/banka/hareket/:id/durum", managerOnly, async (c) => {
  const id = Number(c.req.param("id"));
  const b = await body<{ durum?: string; unit_id?: number; due_id?: number; odemeOlustur?: boolean }>(c);
  if (!["ONAYLANDI", "REDDEDILDI"].includes(b.durum ?? "")) return c.json({ hata: "Geçersiz durum." }, 400);
  const t = await c.env.APTDB.prepare("SELECT * FROM bank_transactions WHERE id = ?").bind(id).first<{ amount: number; date: string; description: string | null; matched_unit_id: number | null }>();
  if (!t) return c.json({ hata: "Hareket bulunamadı" }, 404);
  const unit = b.unit_id ? Number(b.unit_id) : t.matched_unit_id;
  await c.env.APTDB.prepare("UPDATE bank_transactions SET status = ?, matched_unit_id = ? WHERE id = ?").bind(b.durum, unit, id).run();
  let makbuzId: number | null = null;
  if (b.durum === "ONAYLANDI" && b.odemeOlustur) {
    if (!unit) return c.json({ hata: "Ödeme oluşturmak için daire seçin." }, 400);
    const already = await c.env.APTDB.prepare("SELECT id FROM payments WHERE bank_tx_id = ?").bind(id).first();
    if (already) return c.json({ hata: "Bu banka hareketi için zaten ödeme kaydı var." }, 409);
    const p = await c.env.APTDB.prepare("INSERT INTO payments (unit_id, due_id, amount, date, method, description, bank_tx_id) VALUES (?, ?, ?, ?, 'FAST_EFT', ?, ?) RETURNING id")
      .bind(unit, b.due_id ? Number(b.due_id) : null, t.amount, t.date, t.description ?? "Banka ile ödeme", id).first<{ id: number }>();
    makbuzId = await createReceipt(c.env.APTDB, p!.id);
  }
  await audit(c, "GUNCELLE", "bank_transaction", id, b);
  return c.json({ tamam: true, makbuzId });
});

export default r;
