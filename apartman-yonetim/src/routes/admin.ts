// Raporlar (Excel/CSV), kullanıcılar, işlem kayıtları, ayarlar
import { Hono } from "hono";
import type { AppContext, Role } from "../types";
import { ROLE_LABELS, hashPassword, managerOnly, passwordProblem, requireRole, seesAll } from "../lib/auth";
import { monthlySeries, unitBalances } from "../lib/core";
import { audit, ayAdi, body, bolumAdi, csv, round2, settings } from "../lib/util";

const r = new Hono<AppContext>();
const reportReaders = requireRole("YONETICI", "DENETCI", "GORUNTULEME");

const METHOD: Record<string, string> = { NAKIT: "Nakit", BANKA: "Banka", FAST_EFT: "FAST / EFT", ELDEN: "Elden", DIGER: "Diğer" };
const CAT: Record<string, string> = { TEMIZLIK: "Temizlik", ELEKTRIK: "Elektrik", SU: "Su", ASANSOR: "Asansör", BAKIM_ONARIM: "Bakım-Onarım", YONETIM: "Yönetim", NOTER: "Noter", BANKA_MASRAFI: "Banka Masrafı", HUKUKI: "Hukuki Gider", DIGER: "Diğer" };
const dmy = (d: string) => d.slice(0, 10).split("-").reverse().join(".");

type Report = { baslik: string; kolonlar: string[]; satirlar: (string | number | null)[][] };
const REPORTS: Record<string, (db: D1Database, q: Record<string, string>) => Promise<Report>> = {
  "aylik-gelir-gider": async (db) => {
    const s = await monthlySeries(db);
    return { baslik: "Aylık Gelir-Gider Raporu", kolonlar: ["Ay", "Gelir (TL)", "Gider (TL)", "Fark (TL)"], satirlar: s.map((x) => [x.ay, round2(x.gelir), round2(x.gider), round2(x.gelir - x.gider)]) };
  },
  "yillik-aidat": async (db, q) => {
    const year = Number(q.yil) || new Date().getFullYear();
    const { results } = await db.prepare(
      `SELECT a.no, a.type, (SELECT name FROM residents WHERE unit_id = a.id AND active = 1 ORDER BY is_owner DESC LIMIT 1) AS ad,
              d.month, d.type AS dt, CASE WHEN a.type = 'DUKKAN' THEN d.amount_dukkan ELSE d.amount_daire END AS beklenen,
              COALESCE((SELECT SUM(amount) FROM payments p WHERE p.unit_id = a.id AND p.due_id = d.id), 0) AS odenen
       FROM apartments a CROSS JOIN monthly_dues d WHERE a.active = 1 AND d.year = ? ORDER BY a.id, d.type, d.month`
    ).bind(year).all<{ no: string; type: string; ad: string; month: number | null; dt: string; beklenen: number; odenen: number }>();
    return { baslik: `${year} Yıllık Aidat Takip Raporu`, kolonlar: ["Bölüm", "Malik/Kiracı", "Dönem", "Beklenen", "Ödenen", "Kalan"], satirlar: results.map((x) => [bolumAdi(x), x.ad, x.dt === "TEK_SEFERLIK" ? "Tek seferlik" : ayAdi(x.month), x.beklenen, x.odenen, round2(Math.max(0, x.beklenen - x.odenen))]) };
  },
  borclular: async (db) => {
    const b = (await unitBalances(db)).filter((x) => x.balance > 0);
    return { baslik: "Borçlu Listesi", kolonlar: ["Bölüm", "Malik/Kiracı", "Tahakkuk", "Ödenen", "Borç"], satirlar: b.map((x) => [x.bolum, x.resident, x.charged, x.paid, x.balance]) };
  },
  "daire-odemeleri": async (db, q) => {
    const unit = Number(q.daire) || null;
    const { results } = await db.prepare(
      `SELECT p.date, a.no, a.type, (SELECT name FROM residents WHERE unit_id = a.id AND active = 1 ORDER BY is_owner DESC LIMIT 1) AS ad,
              d.type AS dt, d.year, d.month, p.method, r.number, p.amount
       FROM payments p JOIN apartments a ON a.id = p.unit_id LEFT JOIN monthly_dues d ON d.id = p.due_id LEFT JOIN receipts r ON r.payment_id = p.id
       ${unit ? "WHERE p.unit_id = ?" : ""} ORDER BY a.id, p.date`
    ).bind(...(unit ? [unit] : [])).all<{ date: string; no: string; type: string; ad: string; dt: string | null; year: number; month: number | null; method: string; number: string | null; amount: number }>();
    return { baslik: "Daire Bazlı Ödeme Geçmişi", kolonlar: ["Tarih", "Bölüm", "Kişi", "Dönem", "Yöntem", "Makbuz", "Tutar"], satirlar: results.map((x) => [dmy(x.date), bolumAdi(x), x.ad, x.dt === "TEK_SEFERLIK" ? `${x.year} tek seferlik` : x.month ? `${ayAdi(x.month)} ${x.year}` : "Genel", METHOD[x.method] ?? x.method, x.number, x.amount]) };
  },
  "gider-kategori": async (db) => {
    const { results } = await db.prepare("SELECT category, COUNT(*) n, SUM(amount) s FROM expenses GROUP BY category ORDER BY s DESC").all<{ category: string; n: number; s: number }>();
    const total = results.reduce((a, x) => a + x.s, 0) || 1;
    return { baslik: "Gider Kategorisi Analizi", kolonlar: ["Kategori", "Adet", "Tutar", "Pay %"], satirlar: results.map((x) => [CAT[x.category] ?? x.category, x.n, round2(x.s), round2((x.s / total) * 100)]) };
  },
  "kasa-defteri": async (db) => {
    const { results } = await db.prepare(
      `SELECT date, 'Tahsilat' AS tur, (SELECT CASE WHEN a.type='DUKKAN' THEN 'Dükkan' ELSE 'Daire ' || a.no END FROM apartments a WHERE a.id = p.unit_id) || ' aidat' AS aciklama, amount AS gelir, 0 AS gider FROM payments p
       UNION ALL SELECT date, 'Gider', title, 0, amount FROM expenses ORDER BY date`
    ).all<{ date: string; tur: string; aciklama: string; gelir: number; gider: number }>();
    let bal = 0;
    return { baslik: "Kasa Defteri", kolonlar: ["Tarih", "Tür", "Açıklama", "Gelir", "Gider", "Bakiye"], satirlar: results.map((x) => { bal += x.gelir - x.gider; return [dmy(x.date), x.tur, x.aciklama, x.gelir || null, x.gider || null, round2(bal)]; }) };
  },
  "karar-defteri": async (db) => {
    const { results } = await db.prepare(
      `SELECT d.date, d.title, d.meeting_type, d.whatsapp_sent, d.notary_required,
              SUM(v.vote='KABUL') k, SUM(v.vote='RET') r, SUM(v.vote='CEKIMSER') c, SUM(v.vote='KATILMADI') y
       FROM decisions d LEFT JOIN decision_votes v ON v.decision_id = d.id GROUP BY d.id ORDER BY d.date`
    ).all<{ date: string; title: string; meeting_type: string; whatsapp_sent: number; notary_required: number; k: number; r: number; c: number; y: number }>();
    return { baslik: "Karar Defteri Özeti", kolonlar: ["Tarih", "Karar", "Toplantı", "Kabul", "Ret", "Çekimser", "Katılmadı", "Duyuruldu", "Noter"], satirlar: results.map((x) => [dmy(x.date), x.title, x.meeting_type === "OLAGAN" ? "Olağan" : "Olağanüstü", x.k, x.r, x.c, x.y, x.whatsapp_sent ? "Evet" : "Hayır", x.notary_required ? "Gerekebilir" : "-"]) };
  },
  whatsapp: async (db) => {
    const { results } = await db.prepare("SELECT created_at, type, recipient, body FROM whatsapp_messages ORDER BY id").all<{ created_at: string; type: string; recipient: string; body: string }>();
    return { baslik: "WhatsApp Gönderim Kayıtları", kolonlar: ["Tarih", "Tür", "Alıcı", "Mesaj"], satirlar: results.map((x) => [x.created_at, x.type, x.recipient, x.body]) };
  },
  "banka-eslesme": async (db) => {
    const { results } = await db.prepare(
      "SELECT t.date, t.amount, t.description, a.no, a.type, t.status, t.document_id FROM bank_transactions t LEFT JOIN apartments a ON a.id = t.matched_unit_id ORDER BY t.date"
    ).all<{ date: string; amount: number; description: string | null; no: string | null; type: string | null; status: string; document_id: number | null }>();
    const S: Record<string, string> = { BEKLIYOR: "Onay bekliyor", ONAYLANDI: "Onaylandı", REDDEDILDI: "Reddedildi" };
    return { baslik: "Banka / Dekont Eşleşme Raporu", kolonlar: ["Tarih", "Tutar", "Açıklama", "Eşleşen bölüm", "Durum", "Dekont"], satirlar: results.map((x) => [dmy(x.date), x.amount, x.description, x.no ? bolumAdi({ no: x.no, type: x.type! }) : "Eşleşmedi", S[x.status] ?? x.status, x.document_id ? "Var" : "Yok"]) };
  },
};

r.get("/raporlar", reportReaders, (c) => c.json(Object.entries(REPORTS).map(([id]) => id)));

r.get("/raporlar/:id", reportReaders, async (c) => {
  const fn = REPORTS[c.req.param("id") ?? ""];
  if (!fn) return c.json({ hata: "Rapor bulunamadı" }, 404);
  const rep = await fn(c.env.APTDB, c.req.query());
  if (c.req.query("format") === "csv") return csv(`${c.req.param("id")}`, rep.kolonlar, rep.satirlar);
  return c.json(rep);
});

// ── Kullanıcılar ─────────────────────────────────────────────────
r.get("/kullanicilar", managerOnly, async (c) => {
  const { results } = await c.env.APTDB.prepare(
    "SELECT u.id, u.username, u.name, u.role, u.unit_id, u.active, a.no, a.type FROM users u LEFT JOIN apartments a ON a.id = u.unit_id ORDER BY u.id"
  ).all<{ no: string | null; type: string | null; role: Role }>();
  return c.json(results.map((u) => ({ ...u, rolAdi: ROLE_LABELS[u.role], bolum: u.no ? bolumAdi({ no: u.no, type: u.type! }) : null })));
});

function validRoleUnit(role: string, unit: unknown): string | null {
  if (!(role in ROLE_LABELS)) return "Geçersiz rol.";
  if ((role === "KAT_MALIKI" || role === "KIRACI") && !unit) return "Kat maliki ve kiracı için daire seçin.";
  return null;
}

r.post("/kullanicilar", managerOnly, async (c) => {
  const b = await body<Record<string, string>>(c);
  if (!b.username || !b.name) return c.json({ hata: "Kullanıcı adı ve ad zorunludur." }, 400);
  const e = validRoleUnit(b.role, b.unit_id) ?? passwordProblem(b.sifre ?? "");
  if (e) return c.json({ hata: e }, 400);
  try {
    const row = await c.env.APTDB.prepare("INSERT INTO users (username, password_hash, name, role, unit_id) VALUES (?, ?, ?, ?, ?) RETURNING id")
      .bind(b.username.trim().toLowerCase(), await hashPassword(b.sifre), b.name, b.role, b.unit_id ? Number(b.unit_id) : null).first<{ id: number }>();
    await audit(c, "OLUSTUR", "user", row?.id, { username: b.username, role: b.role });
    return c.json(row, 201);
  } catch { return c.json({ hata: "Bu kullanıcı adı kullanılıyor." }, 400); }
});

r.put("/kullanicilar/:id", managerOnly, async (c) => {
  const id = Number(c.req.param("id"));
  const b = await body<Record<string, string | boolean>>(c);
  if (id === c.get("user").id && (b.active === false || (b.role && b.role !== "YONETICI"))) return c.json({ hata: "Kendi yönetici yetkinizi kaldıramazsınız." }, 400);
  const e = validRoleUnit(String(b.role), b.unit_id);
  if (e) return c.json({ hata: e }, 400);
  await c.env.APTDB.prepare("UPDATE users SET name = ?, role = ?, unit_id = ?, active = ? WHERE id = ?")
    .bind(String(b.name), String(b.role), b.unit_id ? Number(b.unit_id) : null, b.active ? 1 : 0, id).run();
  if (b.sifre) {
    const p = passwordProblem(String(b.sifre));
    if (p) return c.json({ hata: p }, 400);
    await c.env.APTDB.prepare("UPDATE users SET password_hash = ? WHERE id = ?").bind(await hashPassword(String(b.sifre)), id).run();
  }
  await audit(c, "GUNCELLE", "user", id, { ...b, sifre: b.sifre ? "***" : undefined });
  return c.json({ tamam: true });
});

// ── İşlem kayıtları ve ayarlar ───────────────────────────────────
r.get("/audit", requireRole("YONETICI", "DENETCI"), async (c) => {
  const { results } = await c.env.APTDB.prepare("SELECT * FROM audit_logs ORDER BY id DESC LIMIT 300").all();
  return c.json(results);
});

r.get("/ayarlar", seesAll, async (c) => c.json(await settings(c.env.APTDB)));

r.put("/ayarlar", managerOnly, async (c) => {
  const b = await body<Record<string, string>>(c);
  const stmts = ["apartman_adi", "yonetici_adi"].filter((k) => b[k]?.trim()).map((k) =>
    c.env.APTDB.prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(k, b[k].trim()));
  if (stmts.length) await c.env.APTDB.batch(stmts);
  await audit(c, "GUNCELLE", "settings", null, b);
  return c.json({ tamam: true });
});

/** Örnek (demo) verileri temizler: kullanıcılar, daireler ve kişiler korunur. */
r.post("/ornek-verileri-temizle", managerOnly, async (c) => {
  const { onay } = await body<{ onay?: string }>(c);
  if (onay !== "TEMIZLE") return c.json({ hata: "Onay için TEMIZLE yazın." }, 400);
  const db = c.env.APTDB;
  await db.batch([
    db.prepare("DELETE FROM receipts"), db.prepare("DELETE FROM payments"), db.prepare("DELETE FROM expenses"),
    db.prepare("DELETE FROM decision_votes"), db.prepare("DELETE FROM decisions"), db.prepare("DELETE FROM bank_transactions"),
    db.prepare("DELETE FROM whatsapp_messages"), db.prepare("DELETE FROM documents"), db.prepare("DELETE FROM monthly_dues"),
    db.prepare("UPDATE settings SET value = '0' WHERE key = 'makbuz_sayac'"),
  ]);
  await audit(c, "SIL", "ornek_veri", null, "Örnek ödeme, gider, karar ve aidat kayıtları temizlendi");
  return c.json({ tamam: true });
});

export default r;
