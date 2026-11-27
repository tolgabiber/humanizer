import type { Context } from "hono";
import type { AppContext } from "../types";

/** Türkiye saatiyle bugün (UTC+3) */
export const todayTR = () => new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);
export const round2 = (n: number) => Math.round(n * 100) / 100;

/** "1.234,56" (Türkçe) ve "1234.56" biçimlerini sayıya çevirir. */
export function parseAmount(raw: string | null | undefined): number {
  let s = String(raw ?? "").trim().replace(/\s|₺|TL/gi, "");
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  else if ((s.match(/\./g) ?? []).length > 1) s = s.replace(/\./g, "");
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : NaN;
}

export const AYLAR = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];
export const ayAdi = (m: number | null | undefined) => (m && m >= 1 && m <= 12 ? AYLAR[m - 1] : "-");
export const bolumAdi = (u: { no: string; type: string }) => (u.type === "DUKKAN" ? "Dükkan" : `Daire ${u.no}`);
export const tl = (n: number) => new Intl.NumberFormat("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);

export async function body<T = Record<string, unknown>>(c: Context<AppContext>): Promise<T> {
  try { return (await c.req.json()) as T; } catch { return {} as T; }
}

export async function audit(c: Context<AppContext>, action: string, entity: string, entityId?: number | null, detail?: unknown) {
  const u = c.get("user");
  await c.env.APTDB.prepare("INSERT INTO audit_logs (user_id, username, action, entity, entity_id, detail) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(u?.id ?? null, u?.username ?? null, action, entity, entityId ?? null,
      detail === undefined ? null : typeof detail === "string" ? detail : JSON.stringify(detail).slice(0, 2000))
    .run();
}

export async function settings(db: D1Database): Promise<Record<string, string>> {
  const { results } = await db.prepare("SELECT key, value FROM settings").all<{ key: string; value: string }>();
  return Object.fromEntries(results.map((r) => [r.key, r.value]));
}

/** Excel'in Türkçe ayarlarıyla açtığı CSV (noktalı virgül + UTF-8 BOM) */
export function csv(name: string, headers: string[], rows: (string | number | null | undefined)[][]) {
  const esc = (v: unknown) => {
    if (v === null || v === undefined) return "";
    if (typeof v === "number") return String(v).replace(".", ",");
    const s = String(v);
    return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const text = "﻿" + [headers, ...rows].map((r) => r.map(esc).join(";")).join("\r\n");
  return new Response(text, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}.csv"` } });
}

/** Şablondaki [YerTutucu] alanlarını doldurur */
export function fillTemplate(body: string, values: Record<string, string>) {
  let r = body;
  for (const [k, v] of Object.entries(values)) r = r.split(`[${k}]`).join(v);
  return r;
}
