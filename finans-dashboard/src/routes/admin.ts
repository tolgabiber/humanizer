// /api/yonetim — kullanıcılar, audit log, bildirimler, yedekleme, kurlar, zamanlanmış görevler
import { Hono } from "hono";
import type { AppContext, Role } from "../types";
import { PERMISSIONS, ROLE_LABELS, hashPassword, passwordProblem, requirePerm } from "../lib/auth";
import { audit } from "../lib/audit";
import { body, changed } from "../lib/http";
import { dispatchNotification } from "../lib/notify";
import { updateRatesFromTCMB } from "../lib/rates";
import { BACKUP_TABLES, runDailyJobs } from "../jobs";

const r = new Hono<AppContext>();

// ── Kullanıcılar ─────────────────────────────────────────────────
r.get("/roller", requirePerm("admin"), (c) =>
  c.json(Object.entries(ROLE_LABELS).map(([id, ad]) => ({ id, ad, yetkiler: PERMISSIONS[id as Role] })))
);

r.get("/kullanicilar", requirePerm("admin"), async (c) => {
  const { results } = await c.env.FINDB.prepare(
    "SELECT id, username, name, email, phone, role, active, totp_secret IS NOT NULL AS iki_asama, created_at FROM users ORDER BY id"
  ).all();
  return c.json(results);
});

r.post("/kullanicilar", requirePerm("admin"), async (c) => {
  const b = await body<{ username?: string; name?: string; role?: Role; sifre?: string; email?: string; phone?: string }>(c);
  if (!b.username || !b.name || !b.role || !(b.role in PERMISSIONS)) return c.json({ hata: "Kullanıcı adı, ad ve rol zorunludur." }, 400);
  const problem = passwordProblem(b.sifre ?? "");
  if (problem) return c.json({ hata: problem }, 400);
  try {
    const row = await c.env.FINDB.prepare("INSERT INTO users (username, password_hash, name, role, email, phone) VALUES (?, ?, ?, ?, ?, ?) RETURNING id")
      .bind(b.username.trim().toLowerCase(), await hashPassword(b.sifre!), b.name, b.role, b.email || null, b.phone || null).first<{ id: number }>();
    await audit(c, "OLUSTUR", "user", row?.id, { username: b.username, role: b.role });
    return c.json(row, 201);
  } catch {
    return c.json({ hata: "Bu kullanıcı adı zaten kullanılıyor." }, 400);
  }
});

r.put("/kullanicilar/:id", requirePerm("admin"), async (c) => {
  const id = Number(c.req.param("id"));
  const b = await body<{ name?: string; role?: Role; active?: boolean; sifre?: string; email?: string; phone?: string; iki_asama_sifirla?: boolean }>(c);
  if (id === c.get("user").id && (b.active === false || (b.role && b.role !== "YONETICI"))) {
    return c.json({ hata: "Kendi yönetici yetkinizi kaldıramaz veya hesabınızı pasife alamazsınız." }, 400);
  }
  const sets: string[] = [];
  const binds: (string | number | null)[] = [];
  if (b.name) { sets.push("name = ?"); binds.push(b.name); }
  if (b.role && b.role in PERMISSIONS) { sets.push("role = ?"); binds.push(b.role); }
  if (b.active !== undefined) { sets.push("active = ?"); binds.push(b.active ? 1 : 0); }
  if (b.email !== undefined) { sets.push("email = ?"); binds.push(b.email || null); }
  if (b.phone !== undefined) { sets.push("phone = ?"); binds.push(b.phone || null); }
  if (b.iki_asama_sifirla) sets.push("totp_secret = NULL");
  if (b.sifre) {
    const problem = passwordProblem(b.sifre);
    if (problem) return c.json({ hata: problem }, 400);
    sets.push("password_hash = ?");
    binds.push(await hashPassword(b.sifre));
  }
  if (!sets.length) return c.json({ hata: "Değişiklik yok." }, 400);
  await c.env.FINDB.prepare(`UPDATE users SET ${sets.join(", ")} WHERE id = ?`).bind(...binds, id).run();
  await audit(c, "GUNCELLE", "user", id, { ...b, sifre: b.sifre ? "***" : undefined });
  return c.json({ tamam: true });
});

// ── Audit log ────────────────────────────────────────────────────
r.get("/audit", requirePerm("admin"), async (c) => {
  const q = c.req.query();
  const parts: string[] = [];
  const binds: (string | number)[] = [];
  if (q.islem) { parts.push("action = ?"); binds.push(q.islem); }
  if (q.kullanici) { parts.push("username = ?"); binds.push(q.kullanici); }
  if (q.tablo) { parts.push("entity = ?"); binds.push(q.tablo); }
  const { results } = await c.env.FINDB.prepare(
    `SELECT * FROM audit_logs ${parts.length ? "WHERE " + parts.join(" AND ") : ""} ORDER BY id DESC LIMIT ?`
  ).bind(...binds, Math.min(1000, +(q.limit ?? 200))).all();
  return c.json(results);
});

// ── Bildirimler ──────────────────────────────────────────────────
r.get("/bildirimler", requirePerm("admin"), async (c) => {
  const { results } = await c.env.FINDB.prepare("SELECT * FROM notifications ORDER BY id DESC LIMIT 200").all();
  return c.json(results);
});

r.post("/bildirimler/test", requirePerm("admin"), async (c) => {
  const { kanal, alici } = await body<{ kanal?: string; alici?: string }>(c);
  if (!kanal || !["EMAIL", "SMS", "WHATSAPP"].includes(kanal) || !alici) return c.json({ hata: "Kanal ve alıcı gerekli." }, 400);
  const row = await c.env.FINDB.prepare("INSERT INTO notifications (channel, recipient, subject, body) VALUES (?, ?, 'Test bildirimi', 'Finans Dashboard test mesajıdır.') RETURNING id")
    .bind(kanal, alici).first<{ id: number }>();
  const durum = await dispatchNotification(c.env, row!.id);
  return c.json({ durum });
});

r.post("/bildirimler/tekrar-dene", requirePerm("admin"), async (c) => {
  const { results } = await c.env.FINDB.prepare("SELECT id FROM notifications WHERE status IN ('BEKLIYOR','HATA','SAGLAYICI_YOK') ORDER BY id LIMIT 50").all<{ id: number }>();
  const sonuc: Record<string, number> = {};
  for (const n of results) {
    const d = await dispatchNotification(c.env, n.id);
    sonuc[d] = (sonuc[d] ?? 0) + 1;
  }
  return c.json(sonuc);
});

// ── Yedekleme ────────────────────────────────────────────────────
r.get("/yedek", requirePerm("admin"), async (c) => {
  const data: Record<string, unknown[]> = {};
  for (const t of BACKUP_TABLES) {
    data[t] = (await c.env.FINDB.prepare(`SELECT * FROM ${t}`).all()).results.map((row) =>
      t === "users" ? { ...row, password_hash: "***", totp_secret: null } : row
    );
  }
  await audit(c, "YEDEK", "database", null, "Manuel yedek indirildi");
  return new Response(JSON.stringify({ surum: 1, tarih: new Date().toISOString(), tablolar: data }), {
    headers: { "Content-Type": "application/json", "Content-Disposition": `attachment; filename="finans-yedek-${new Date().toISOString().slice(0, 10)}.json"` },
  });
});

r.get("/yedekler", requirePerm("admin"), async (c) => {
  if (!c.env.BACKUPS) return c.json({ etkin: false, mesaj: "R2 yedekleme bağlantısı tanımlı değil (wrangler.toml)." });
  const list = await c.env.BACKUPS.list({ prefix: "yedek/" });
  return c.json({ etkin: true, dosyalar: list.objects.map((o) => ({ ad: o.key, boyut: o.size, tarih: o.uploaded })) });
});

// ── Kurlar ve zamanlanmış görevler ───────────────────────────────
r.post("/kur-guncelle", requirePerm("write:master"), async (c) => {
  try {
    const rates = await updateRatesFromTCMB(c.env.FINDB);
    changed(c, "kur");
    return c.json({ tamam: true, kurlar: rates });
  } catch (e) {
    return c.json({ hata: `TCMB kurları alınamadı: ${(e as Error).message}. Kurları elle güncelleyebilirsiniz.` }, 502);
  }
});

r.post("/gunluk-gorev", requirePerm("admin"), async (c) => {
  const sonuc = await runDailyJobs(c.env);
  await audit(c, "GOREV", "cron", null, sonuc);
  changed(c, "uyari");
  return c.json(sonuc);
});

export default r;
