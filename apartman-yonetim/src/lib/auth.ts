// Basit oturum yönetimi: HMAC imzalı çerez.
// İleride NextAuth vb. ile değiştirilebilir.
import { createHmac, scryptSync, timingSafeEqual } from "crypto";
import { cookies } from "next/headers";
import { db } from "./db";

const SECRET = process.env.SESSION_SECRET || "apartman-gizli-anahtar";
export const SESSION_COOKIE = "apartman_oturum";

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  const test = scryptSync(password, salt, 64);
  const expected = Buffer.from(hash, "hex");
  return test.length === expected.length && timingSafeEqual(test, expected);
}

export function signSession(userId: number): string {
  const payload = String(userId);
  const sig = createHmac("sha256", SECRET).update(payload).digest("hex");
  return `${payload}.${sig}`;
}

export function parseSession(token: string | undefined): number | null {
  if (!token) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  const expected = createHmac("sha256", SECRET).update(payload).digest("hex");
  if (sig !== expected) return null;
  const id = parseInt(payload, 10);
  return Number.isFinite(id) ? id : null;
}

/** Oturum açmış kullanıcıyı döndürür (server component / action içinde). */
export async function getCurrentUser() {
  const token = cookies().get(SESSION_COOKIE)?.value;
  const userId = parseSession(token);
  if (!userId) return null;
  const user = await db.user.findUnique({ where: { id: userId } });
  return user && user.active ? user : null;
}

/** Yönetici yetkisi kontrolü; yetki yoksa hata fırlatır. */
export async function requireManager() {
  const user = await getCurrentUser();
  if (!user || user.role !== "YONETICI") {
    throw new Error("Bu işlem için yönetici yetkisi gereklidir.");
  }
  return user;
}
