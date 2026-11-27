// /api/auth — giriş, çıkış, oturum, şifre
import { Hono } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import type { AppContext, Role, SessionUser } from "../types";
import { ROLE_LABELS, SESSION_COOKIE, SESSION_TTL, hashPassword, passwordProblem, randomHex, requireAuth, verifyPassword } from "../lib/auth";
import { audit, body, settings } from "../lib/util";

const r = new Hono<AppContext>();

/** Hiç kullanıcı yoksa demo yönetici hesabını açar. */
async function bootstrap(db: D1Database) {
  const n = await db.prepare("SELECT COUNT(*) n FROM users").first<{ n: number }>();
  if (n && n.n > 0) return;
  await db.prepare("INSERT INTO users (username, password_hash, name, role) VALUES ('yonetici', ?, 'Apartman Yöneticisi', 'YONETICI')")
    .bind(await hashPassword("yonetici123")).run();
}

r.post("/login", async (c) => {
  const { kullanici, sifre } = await body<{ kullanici?: string; sifre?: string }>(c);
  const ip = c.req.header("CF-Connecting-IP") ?? "yerel";
  const rl = `giris:${ip}`;
  const tries = +((await c.env.SESSIONS.get(rl)) ?? 0);
  if (tries >= 10) return c.json({ hata: "Çok fazla hatalı deneme. 15 dakika sonra tekrar deneyin." }, 429);
  await bootstrap(c.env.APTDB);
  const u = await c.env.APTDB.prepare("SELECT * FROM users WHERE username = ?").bind((kullanici ?? "").trim().toLowerCase())
    .first<{ id: number; username: string; name: string; role: Role; unit_id: number | null; password_hash: string; active: number }>();
  if (!u || !u.active || !(await verifyPassword(sifre ?? "", u.password_hash))) {
    await c.env.SESSIONS.put(rl, String(tries + 1), { expirationTtl: 900 });
    await c.env.APTDB.prepare("INSERT INTO audit_logs (username, action, entity) VALUES (?, 'GIRIS_HATALI', 'user')").bind(kullanici ?? null).run();
    return c.json({ hata: "Kullanıcı adı veya şifre hatalı." }, 401);
  }
  const s: SessionUser = { id: u.id, username: u.username, name: u.name, role: u.role, unitId: u.unit_id };
  const token = randomHex();
  await c.env.SESSIONS.put(`sess:${token}`, JSON.stringify(s), { expirationTtl: SESSION_TTL });
  await c.env.SESSIONS.delete(rl);
  setCookie(c, SESSION_COOKIE, token, { httpOnly: true, secure: new URL(c.req.url).protocol === "https:", sameSite: "Lax", path: "/", maxAge: SESSION_TTL });
  c.set("user", s);
  await audit(c, "GIRIS", "user", u.id);
  return c.json({ tamam: true });
});

r.post("/logout", async (c) => {
  const t = getCookie(c, SESSION_COOKIE);
  if (t) await c.env.SESSIONS.delete(`sess:${t}`);
  deleteCookie(c, SESSION_COOKIE, { path: "/" });
  return c.json({ tamam: true });
});

r.get("/me", requireAuth, async (c) => {
  const u = c.get("user");
  const s = await settings(c.env.APTDB);
  const unit = u.unitId ? await c.env.APTDB.prepare("SELECT no, type FROM apartments WHERE id = ?").bind(u.unitId).first<{ no: string; type: string }>() : null;
  return c.json({ ...u, rolAdi: ROLE_LABELS[u.role], apartman: s.apartman_adi, bolum: unit ? (unit.type === "DUKKAN" ? "Dükkan" : `Daire ${unit.no}`) : null });
});

r.post("/sifre", requireAuth, async (c) => {
  const { eski, yeni } = await body<{ eski?: string; yeni?: string }>(c);
  const u = c.get("user");
  const row = await c.env.APTDB.prepare("SELECT password_hash FROM users WHERE id = ?").bind(u.id).first<{ password_hash: string }>();
  if (!row || !(await verifyPassword(eski ?? "", row.password_hash))) return c.json({ hata: "Mevcut şifre hatalı." }, 400);
  const p = passwordProblem(yeni ?? "");
  if (p) return c.json({ hata: p }, 400);
  await c.env.APTDB.prepare("UPDATE users SET password_hash = ? WHERE id = ?").bind(await hashPassword(yeni!), u.id).run();
  await audit(c, "GUNCELLE", "user", u.id, "Şifre değiştirildi");
  return c.json({ tamam: true });
});

export default r;
