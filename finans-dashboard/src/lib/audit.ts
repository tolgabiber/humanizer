// İşlem kayıtları (audit log): kim, ne zaman, neyi, hangi IP'den değiştirdi.
import type { Context } from "hono";
import type { AppContext } from "../types";

export async function audit(
  c: Context<AppContext>,
  action: string,
  entity: string,
  entityId?: number | null,
  detail?: unknown
) {
  const user = c.get("user");
  await c.env.FINDB.prepare(
    "INSERT INTO audit_logs (user_id, username, action, entity, entity_id, detail, ip) VALUES (?, ?, ?, ?, ?, ?, ?)"
  )
    .bind(
      user?.id ?? null,
      user?.username ?? null,
      action,
      entity,
      entityId ?? null,
      detail === undefined ? null : typeof detail === "string" ? detail : JSON.stringify(detail).slice(0, 2000),
      c.req.header("CF-Connecting-IP") ?? null
    )
    .run();
}
