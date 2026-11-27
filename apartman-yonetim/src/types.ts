export interface Env {
  APTDB: D1Database;
  SESSIONS: KVNamespace;
  ASSETS: Fetcher;
}

export type Role = "YONETICI" | "DENETCI" | "KAT_MALIKI" | "KIRACI" | "GORUNTULEME";

export interface SessionUser {
  id: number;
  username: string;
  name: string;
  role: Role;
  unitId: number | null;
}

export type AppContext = { Bindings: Env; Variables: { user: SessionUser } };
