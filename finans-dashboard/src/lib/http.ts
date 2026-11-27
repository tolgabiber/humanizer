// API yardımcıları
import type { Context } from "hono";
import type { AppContext } from "../types";
import { broadcast } from "./live";
import { invalidateAnalysis } from "./analysis";

/** Veri değişikliği sonrası: analiz önbelleğini temizle, açık ekranlara duyur. */
export function changed(c: Context<AppContext>, topic: string) {
  c.executionCtx.waitUntil(Promise.all([invalidateAnalysis(c.env), broadcast(c.env, topic)]));
}

export async function body<T = Record<string, unknown>>(c: Context<AppContext>): Promise<T> {
  try {
    return (await c.req.json()) as T;
  } catch {
    return {} as T;
  }
}

/** Gövdeden yalnızca izin verilen alanları alır; boş metinleri NULL yapar. */
export function pick(src: Record<string, unknown>, fields: string[], numeric: string[] = []): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const f of fields) {
    if (!(f in src)) continue;
    let v = src[f];
    if (v === "" || v === undefined) v = null;
    if (v !== null && numeric.includes(f)) {
      const n = typeof v === "number" ? v : parseFloat(String(v).replace(",", "."));
      v = Number.isFinite(n) ? n : null;
    }
    if (typeof v === "boolean") v = v ? 1 : 0;
    out[f] = v;
  }
  return out;
}

export function insertSQL(table: string, data: Record<string, unknown>) {
  const keys = Object.keys(data);
  return {
    sql: `INSERT INTO ${table} (${keys.join(", ")}) VALUES (${keys.map(() => "?").join(", ")}) RETURNING *`,
    binds: keys.map((k) => data[k] as string | number | null),
  };
}

export function updateSQL(table: string, pk: string, data: Record<string, unknown>) {
  const keys = Object.keys(data);
  return {
    sql: `UPDATE ${table} SET ${keys.map((k) => `${k} = ?`).join(", ")} WHERE ${pk} = ? RETURNING *`,
    binds: keys.map((k) => data[k] as string | number | null),
  };
}

export function csvResponse(name: string, csv: string) {
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${name}.csv"`,
    },
  });
}

export const VALID_DIRECTIONS = ["GELIR", "GIDER"];
export const VALID_METHODS = ["NAKIT", "HAVALE", "EFT", "FAST", "POS", "KREDI_KARTI", "CEK", "SENET", "DIGER"];
export const VALID_TX_STATUS = ["BEKLIYOR", "GERCEKLESTI", "IPTAL"];
