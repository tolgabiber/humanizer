// Kimlik doğrulama ve yetkilendirme
// - Şifreler: PBKDF2-SHA256, 100.000 tur, kullanıcıya özel tuz (Web Crypto)
// - Oturum: rastgele 256-bit anahtar, KV'de 12 saat ömürlü, HttpOnly çerez
// - İki aşamalı doğrulama: TOTP (RFC 6238) — Google/Microsoft Authenticator uyumlu
// - Yetki: rol → izin listesi (PERMISSIONS)
import type { Context, Next } from "hono";
import { getCookie } from "hono/cookie";
import type { AppContext, Role, SessionUser } from "../types";

const enc = new TextEncoder();
const PBKDF2_ITER = 100_000;
export const SESSION_COOKIE = "fd_oturum";
export const SESSION_TTL = 12 * 3600;

const hex = (buf: ArrayBuffer | Uint8Array) =>
  [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
const unhex = (s: string) => new Uint8Array(s.match(/.{2}/g)!.map((h) => parseInt(h, 16)));

export function randomHex(bytes = 32): string {
  return hex(crypto.getRandomValues(new Uint8Array(bytes)));
}

async function pbkdf2(password: string, salt: Uint8Array, iterations: number): Promise<ArrayBuffer> {
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  return crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, key, 256);
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `${PBKDF2_ITER}:${hex(salt)}:${hex(await pbkdf2(password, salt, PBKDF2_ITER))}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [iter, salt, hash] = stored.split(":");
  if (!iter || !salt || !hash) return false;
  const test = hex(await pbkdf2(password, unhex(salt), +iter));
  // Sabit zamanlı karşılaştırma
  let diff = test.length ^ hash.length;
  for (let i = 0; i < Math.min(test.length, hash.length); i++) diff |= test.charCodeAt(i) ^ hash.charCodeAt(i);
  return diff === 0;
}

/** Şifre politikası: en az 8 karakter, harf ve rakam içermeli. */
export function passwordProblem(pw: string): string | null {
  if (pw.length < 8) return "Şifre en az 8 karakter olmalıdır.";
  if (!/[A-Za-zÇĞİÖŞÜçğıöşü]/.test(pw) || !/\d/.test(pw)) return "Şifre harf ve rakam içermelidir.";
  return null;
}

// ── TOTP (iki aşamalı doğrulama) ─────────────────────────────────
const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function generateTotpSecret(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(20));
  let bits = "";
  for (const b of bytes) bits += b.toString(2).padStart(8, "0");
  let out = "";
  for (let i = 0; i + 5 <= bits.length; i += 5) out += B32[parseInt(bits.slice(i, i + 5), 2)];
  return out;
}

function base32Decode(s: string): Uint8Array {
  let bits = "";
  for (const ch of s.replace(/=+$/, "").toUpperCase()) {
    const v = B32.indexOf(ch);
    if (v >= 0) bits += v.toString(2).padStart(5, "0");
  }
  const out = new Uint8Array(Math.floor(bits.length / 8));
  for (let i = 0; i < out.length; i++) out[i] = parseInt(bits.slice(i * 8, i * 8 + 8), 2);
  return out;
}

async function totpAt(secret: string, counter: number): Promise<string> {
  const key = await crypto.subtle.importKey("raw", base32Decode(secret), { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
  const msg = new ArrayBuffer(8);
  new DataView(msg).setUint32(4, counter);
  const h = new Uint8Array(await crypto.subtle.sign("HMAC", key, msg));
  const o = h[h.length - 1] & 0xf;
  const code = (((h[o] & 0x7f) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3]) % 1_000_000;
  return String(code).padStart(6, "0");
}

/** ±30 saniye saat kaymasına tolerans tanır. */
export async function verifyTotp(secret: string, code: string): Promise<boolean> {
  const c = (code || "").replace(/\s/g, "");
  if (!/^\d{6}$/.test(c)) return false;
  const step = Math.floor(Date.now() / 30_000);
  for (const w of [-1, 0, 1]) if ((await totpAt(secret, step + w)) === c) return true;
  return false;
}

export function totpUri(secret: string, username: string, issuer: string): string {
  return `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(username)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&digits=6&period=30`;
}

// ── Yetkiler ─────────────────────────────────────────────────────
export type Permission =
  | "read:finance"   // Dashboard, nakit, çek, projeksiyon, analiz, raporlar
  | "read:sales"
  | "read:orders"
  | "read:master"    // Cari, ürün, hesap listeleri
  | "write:finance"  // İşlem, çek/senet girişi
  | "write:orders"
  | "write:sales"
  | "write:master"
  | "import"
  | "admin";         // Kullanıcılar, ayarlar, yedek, audit log

export const PERMISSIONS: Record<Role, Permission[]> = {
  YONETICI: ["read:finance", "read:sales", "read:orders", "read:master", "write:finance", "write:orders", "write:sales", "write:master", "import", "admin"],
  FINANS:   ["read:finance", "read:sales", "read:orders", "read:master", "write:finance", "write:orders", "write:master", "import"],
  MUHASEBE: ["read:finance", "read:sales", "read:orders", "read:master", "write:finance", "write:master", "write:sales", "import"],
  SATIS:    ["read:sales", "read:orders", "read:master", "write:orders", "write:sales"],
  DEPO:     ["read:orders", "read:master", "write:orders"],
  ORTAK:    ["read:finance", "read:sales", "read:orders", "read:master"],
};

export const ROLE_LABELS: Record<Role, string> = {
  YONETICI: "Yönetici",
  FINANS: "Finans",
  MUHASEBE: "Muhasebe",
  SATIS: "Satış",
  DEPO: "Depo",
  ORTAK: "Ortak (görüntüleme)",
};

export function can(user: SessionUser, perm: Permission): boolean {
  return PERMISSIONS[user.role]?.includes(perm) ?? false;
}

// ── Oturum middleware'leri ───────────────────────────────────────
export async function requireAuth(c: Context<AppContext>, next: Next) {
  const token = getCookie(c, SESSION_COOKIE) || c.req.header("Authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return c.json({ hata: "Oturum açmanız gerekiyor." }, 401);
  const user = await c.env.SESSIONS.get<SessionUser>(`sess:${token}`, "json");
  if (!user) return c.json({ hata: "Oturum süresi doldu, tekrar giriş yapın." }, 401);
  c.set("user", user);
  await next();
}

export function requirePerm(perm: Permission) {
  return async (c: Context<AppContext>, next: Next) => {
    if (!can(c.get("user"), perm)) return c.json({ hata: "Bu işlem için yetkiniz yok." }, 403);
    await next();
  };
}
