// /api/auth — giriş, çıkış, oturum bilgisi, şifre ve iki aşamalı doğrulama
import { Hono } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import type { AppContext, Role, SessionUser } from "../types";
import {
  PERMISSIONS, ROLE_LABELS, SESSION_COOKIE, SESSION_TTL, generateTotpSecret, hashPassword,
  passwordProblem, randomHex, requireAuth, totpUri, verifyPassword, verifyTotp,
} from "../lib/auth";
import { audit } from "../lib/audit";
import { body } from "../lib/http";

const auth = new Hono<AppContext>();

/** İlk kurulum: hiç kullanıcı yoksa her rol için demo hesap oluşturur. */
async function bootstrapUsers(db: D1Database) {
  const row = await db.prepare("SELECT COUNT(*) AS n FROM users").first<{ n: number }>();
  if (row && row.n > 0) return;
  const demo: [string, string, string, Role][] = [
    ["yonetici", "Yonetici123", "Şirket Yöneticisi", "YONETICI"],
    ["finans", "Finans123", "Finans Müdürü", "FINANS"],
    ["muhasebe", "Muhasebe123", "Muhasebe Uzmanı", "MUHASEBE"],
    ["satis", "Satis123", "Satış Müdürü", "SATIS"],
    ["depo", "Depo123", "Depo Sorumlusu", "DEPO"],
    ["ortak", "Ortak123", "Şirket Ortağı", "ORTAK"],
  ];
  for (const [u, p, n, r] of demo) {
    await db.prepare("INSERT INTO users (username, password_hash, name, role) VALUES (?, ?, ?, ?)")
      .bind(u, await hashPassword(p), n, r).run();
  }
}

auth.post("/login", async (c) => {
  const { kullanici, sifre, kod } = await body<{ kullanici?: string; sifre?: string; kod?: string }>(c);
  const ip = c.req.header("CF-Connecting-IP") ?? "yerel";
  const rlKey = `giris:${ip}`;
  const attempts = +((await c.env.SESSIONS.get(rlKey)) ?? 0);
  if (attempts >= 10) return c.json({ hata: "Çok fazla hatalı deneme. 15 dakika sonra tekrar deneyin." }, 429);

  await bootstrapUsers(c.env.FINDB);
  const user = await c.env.FINDB
    .prepare("SELECT id, username, name, role, password_hash, totp_secret, active FROM users WHERE username = ?")
    .bind((kullanici ?? "").trim().toLowerCase())
    .first<{ id: number; username: string; name: string; role: Role; password_hash: string; totp_secret: string | null; active: number }>();

  const fail = async (msg: string) => {
    await c.env.SESSIONS.put(rlKey, String(attempts + 1), { expirationTtl: 900 });
    await c.env.FINDB.prepare("INSERT INTO audit_logs (username, action, entity, detail, ip) VALUES (?, 'GIRIS_HATALI', 'user', ?, ?)")
      .bind(kullanici ?? null, msg, ip).run();
    return c.json({ hata: msg }, 401);
  };
  if (!user || !user.active || !(await verifyPassword(sifre ?? "", user.password_hash))) {
    return fail("Kullanıcı adı veya şifre hatalı.");
  }
  if (user.totp_secret) {
    if (!kod) return c.json({ ikiAsama: true, mesaj: "Doğrulama uygulamanızdaki 6 haneli kodu girin." });
    if (!(await verifyTotp(user.totp_secret, kod))) return fail("Doğrulama kodu hatalı.");
  }

  const token = randomHex(32);
  const session: SessionUser = { id: user.id, username: user.username, name: user.name, role: user.role };
  await c.env.SESSIONS.put(`sess:${token}`, JSON.stringify(session), { expirationTtl: SESSION_TTL });
  await c.env.SESSIONS.delete(rlKey);
  const secure = new URL(c.req.url).protocol === "https:";
  setCookie(c, SESSION_COOKIE, token, { httpOnly: true, secure, sameSite: "Lax", path: "/", maxAge: SESSION_TTL });
  c.set("user", session);
  await audit(c, "GIRIS", "user", user.id);
  return c.json({ tamam: true, kullanici: session });
});

auth.post("/logout", async (c) => {
  const token = getCookie(c, SESSION_COOKIE);
  if (token) await c.env.SESSIONS.delete(`sess:${token}`);
  deleteCookie(c, SESSION_COOKIE, { path: "/" });
  return c.json({ tamam: true });
});

auth.use("/me", requireAuth);
auth.get("/me", async (c) => {
  const u = c.get("user");
  const row = await c.env.FINDB.prepare("SELECT email, phone, totp_secret IS NOT NULL AS iki_asama, notify_email, notify_sms, notify_whatsapp FROM users WHERE id = ?")
    .bind(u.id).first();
  return c.json({ ...u, rolAdi: ROLE_LABELS[u.role], yetkiler: PERMISSIONS[u.role], ...row, sirket: c.env.SIRKET_ADI });
});

auth.use("/sifre", requireAuth);
auth.post("/sifre", async (c) => {
  const { eski, yeni } = await body<{ eski?: string; yeni?: string }>(c);
  const u = c.get("user");
  const row = await c.env.FINDB.prepare("SELECT password_hash FROM users WHERE id = ?").bind(u.id).first<{ password_hash: string }>();
  if (!row || !(await verifyPassword(eski ?? "", row.password_hash))) return c.json({ hata: "Mevcut şifre hatalı." }, 400);
  const problem = passwordProblem(yeni ?? "");
  if (problem) return c.json({ hata: problem }, 400);
  await c.env.FINDB.prepare("UPDATE users SET password_hash = ? WHERE id = ?").bind(await hashPassword(yeni!), u.id).run();
  await audit(c, "GUNCELLE", "user", u.id, "Şifre değiştirildi");
  return c.json({ tamam: true });
});

auth.use("/profil", requireAuth);
auth.put("/profil", async (c) => {
  const b = await body<Record<string, unknown>>(c);
  const u = c.get("user");
  await c.env.FINDB.prepare("UPDATE users SET email = ?, phone = ?, notify_email = ?, notify_sms = ?, notify_whatsapp = ? WHERE id = ?")
    .bind(b.email || null, b.phone || null, b.notify_email ? 1 : 0, b.notify_sms ? 1 : 0, b.notify_whatsapp ? 1 : 0, u.id).run();
  await audit(c, "GUNCELLE", "user", u.id, "Profil / bildirim tercihleri");
  return c.json({ tamam: true });
});

// ── İki aşamalı doğrulama ────────────────────────────────────────
auth.use("/2fa/*", requireAuth);
auth.post("/2fa/baslat", async (c) => {
  const u = c.get("user");
  const secret = generateTotpSecret();
  await c.env.SESSIONS.put(`2fa:${u.id}`, secret, { expirationTtl: 600 });
  return c.json({ gizliAnahtar: secret, uri: totpUri(secret, u.username, c.env.SIRKET_ADI ?? "Finans Dashboard") });
});

auth.post("/2fa/etkinlestir", async (c) => {
  const u = c.get("user");
  const { kod } = await body<{ kod?: string }>(c);
  const secret = await c.env.SESSIONS.get(`2fa:${u.id}`);
  if (!secret) return c.json({ hata: "Kurulum süresi doldu, yeniden başlatın." }, 400);
  if (!(await verifyTotp(secret, kod ?? ""))) return c.json({ hata: "Kod hatalı. Telefonunuzun saatinin doğru olduğundan emin olun." }, 400);
  await c.env.FINDB.prepare("UPDATE users SET totp_secret = ? WHERE id = ?").bind(secret, u.id).run();
  await c.env.SESSIONS.delete(`2fa:${u.id}`);
  await audit(c, "GUNCELLE", "user", u.id, "İki aşamalı doğrulama açıldı");
  return c.json({ tamam: true });
});

auth.post("/2fa/kapat", async (c) => {
  const u = c.get("user");
  const { sifre } = await body<{ sifre?: string }>(c);
  const row = await c.env.FINDB.prepare("SELECT password_hash FROM users WHERE id = ?").bind(u.id).first<{ password_hash: string }>();
  if (!row || !(await verifyPassword(sifre ?? "", row.password_hash))) return c.json({ hata: "Şifre hatalı." }, 400);
  await c.env.FINDB.prepare("UPDATE users SET totp_secret = NULL WHERE id = ?").bind(u.id).run();
  await audit(c, "GUNCELLE", "user", u.id, "İki aşamalı doğrulama kapatıldı");
  return c.json({ tamam: true });
});

export default auth;
