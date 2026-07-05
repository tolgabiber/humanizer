// Denetim kaydı (audit log) — özellikle silme işlemleri loglanır.
import { db } from "./db";
import { getCurrentUser } from "./auth";

export async function logAction(
  action: string,
  entity: string,
  entityId?: number,
  detail?: string
) {
  const user = await getCurrentUser().catch(() => null);
  await db.auditLog.create({
    data: { userId: user?.id, action, entity, entityId, detail },
  });
}
