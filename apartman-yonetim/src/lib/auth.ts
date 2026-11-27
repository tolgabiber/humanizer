// Kimlik doğrulama ve yetki
// - Şifre: PBKDF2-SHA256, 100.000 tur, kullanıcıya özel tuz
// - Oturum: rastgele 256-bit anahtar, KV'de 12 saat, HttpOnly çerez
// - Roller: Yönetici her şeyi yapar; Denetçi her şeyi görür, değiştiremez;
//   Kat maliki ve kiracı yalnızca kendi bölümünü ve genel duyuruları görür.
import type { Context, Next } from "hono";
import { getCookie } from "hono/cookie";
import type { AppContext, Role, SessionUser } from "../types";

const enc = new TextEncoder();
export const SESSION_COOKIE = "apt_oturum";
export const SESSION_TTL = 12 * 3600;

const hex = (b: ArrayBuffer | Uint8Array) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
const unhex = (s: string) => new Uint8Array(s.match(/.{2}/g)!.map((h) => parseInt(h, 16)));

export const randomHex = (n = 32) => hex(crypto.getRandomValues(new Uint8Array(n)));

async function pbkdf2(pw: string, salt: Uint8Array, iter: number) {
  const key = await crypto.subtle.importKey("raw", enc.encode(pw), "PBKDF2", false, ["deriveBits"]);
  return crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: iter }, key, 256);
}

export async function hashPassword(pw: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `100000:${hex(salt)}:${hex(await pbkdf2(pw, salt, 100000))}`;
}

export async function verifyPassword(pw: string, stored: string) {
  const [iter, salt, hash] = stored.split(":");
  if (!iter || !salt || !hash) return false;
  const test = hex(await pbkdf2(pw, unhex(salt), +iter));
  let diff = test.length ^ hash.length;
  for (let i = 0; i < Math.min(test.length, hash.length); i++) diff |= test.charCodeAt(i) ^ hash.charCodeAt(i);
  return diff === 0;
}

export function passwordProblem(pw: string): string | null {
  if (pw.length < 8) return "Şifre en az 8 karakter olmalıdır.";
  if (!/[A-Za-zÇĞİÖŞÜçğıöşü]/.test(pw) || !/\d/.test(pw)) return "Şifre harf ve rakam içermelidir.";
  return null;
}

export const ROLE_LABELS: Record<Role, string> = {
  YONETICI: "Yönetici",
  DENETCI: "Denetçi",
  KAT_MALIKI: "Kat Maliki",
  KIRACI: "Kiracı",
  GORUNTULEME: "Sadece Görüntüleme",
};

/** Tüm apartmanın verilerini görebilen roller */
export const SEES_ALL: Role[] = ["YONETICI", "DENETCI", "GORUNTULEME"];

export async function requireAuth(c: Context<AppContext>, next: Next) {
  const token = getCookie(c, SESSION_COOKIE);
  const user = token ? await c.env.SESSIONS.get<SessionUser>(`sess:${token}`, "json") : null;
  if (!user) return c.json({ hata: "Oturum açmanız gerekiyor." }, 401);
  c.set("user", user);
  await next();
}

export function requireRole(...roles: Role[]) {
  return async (c: Context<AppContext>, next: Next) => {
    if (!roles.includes(c.get("user").role)) return c.json({ hata: "Bu işlem için yetkiniz yok." }, 403);
    await next();
  };
}

export const managerOnly = requireRole("YONETICI");
export const seesAll = requireRole(...SEES_ALL);
