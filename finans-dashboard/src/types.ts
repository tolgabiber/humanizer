// Cloudflare bağlantıları (wrangler.toml) ve istek bağlamı tipleri.
// Opsiyonel servisler (AI, R2, Queue) tanımlı değilse undefined gelir;
// kod her kullanımda varlığını kontrol eder.

export interface Env {
  FINDB: D1Database;
  SESSIONS: KVNamespace;
  LIVE: DurableObjectNamespace;
  ASSETS: Fetcher;
  AI?: Ai;
  BACKUPS?: R2Bucket;
  NOTIFY_QUEUE?: Queue<NotificationMessage>;
  SIRKET_ADI?: string;
  // Bildirim sağlayıcı gizli anahtarları (wrangler secret put)
  WHATSAPP_TOKEN?: string;
  WHATSAPP_PHONE_ID?: string;
  SMS_API_URL?: string;
  SMS_API_KEY?: string;
  EMAIL_API_KEY?: string;
  EMAIL_FROM?: string;
}

export type Role = "YONETICI" | "FINANS" | "MUHASEBE" | "SATIS" | "DEPO" | "ORTAK";

export interface SessionUser {
  id: number;
  username: string;
  name: string;
  role: Role;
}

export type AppContext = { Bindings: Env; Variables: { user: SessionUser } };

export interface NotificationMessage {
  notificationId: number;
}
