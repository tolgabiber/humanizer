// ═══════════════════════════════════════════════════════════════════
// Bildirim sağlayıcıları (SMS / E-posta / WhatsApp)
// Her kanal bir "provider" fonksiyonudur. Gizli anahtar tanımlı değilse
// bildirim SAGLAYICI_YOK durumunda bekler; anahtar eklendiğinde
// "Bekleyenleri gönder" ile tekrar denenebilir.
//
//  E-posta  : Resend (EMAIL_API_KEY, EMAIL_FROM)
//  WhatsApp : Meta WhatsApp Cloud API (WHATSAPP_TOKEN, WHATSAPP_PHONE_ID)
//             Not: 24 saatlik pencere dışında Meta onaylı şablon gerekir.
//  SMS      : Genel HTTP sağlayıcı (SMS_API_URL, SMS_API_KEY) — Netgsm,
//             İleti Merkezi vb. için sendSms() içindeki gövde uyarlanır.
// ═══════════════════════════════════════════════════════════════════
import type { Env } from "../types";

interface Notification {
  id: number;
  channel: "SMS" | "EMAIL" | "WHATSAPP";
  recipient: string;
  subject: string | null;
  body: string;
}

type Provider = (env: Env, n: Notification) => Promise<void>;

/** Türkiye telefon numarasını uluslararası biçime çevirir: 905XXXXXXXXX */
export function normalizePhone(phone: string): string {
  let p = phone.replace(/\D/g, "");
  if (p.startsWith("0")) p = "9" + p;
  if (p.length === 10) p = "90" + p;
  return p;
}

const sendEmail: Provider = async (env, n) => {
  if (!env.EMAIL_API_KEY || !env.EMAIL_FROM) throw new SaglayiciYok();
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.EMAIL_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: env.EMAIL_FROM, to: [n.recipient], subject: n.subject ?? "Finans bildirimi", text: n.body }),
  });
  if (!res.ok) throw new Error(`E-posta hatası ${res.status}: ${await res.text()}`);
};

const sendWhatsapp: Provider = async (env, n) => {
  if (!env.WHATSAPP_TOKEN || !env.WHATSAPP_PHONE_ID) throw new SaglayiciYok();
  const res = await fetch(`https://graph.facebook.com/v20.0/${env.WHATSAPP_PHONE_ID}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${env.WHATSAPP_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", to: normalizePhone(n.recipient), type: "text", text: { body: n.body.slice(0, 4000) } }),
  });
  if (!res.ok) throw new Error(`WhatsApp hatası ${res.status}: ${await res.text()}`);
};

const sendSms: Provider = async (env, n) => {
  if (!env.SMS_API_URL || !env.SMS_API_KEY) throw new SaglayiciYok();
  const res = await fetch(env.SMS_API_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${env.SMS_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ to: normalizePhone(n.recipient), message: n.body.slice(0, 900) }),
  });
  if (!res.ok) throw new Error(`SMS hatası ${res.status}: ${await res.text()}`);
};

const PROVIDERS: Record<Notification["channel"], Provider> = {
  EMAIL: sendEmail,
  WHATSAPP: sendWhatsapp,
  SMS: sendSms,
};

class SaglayiciYok extends Error {}

export async function dispatchNotification(env: Env, id: number): Promise<string> {
  const n = await env.FINDB.prepare("SELECT id, channel, recipient, subject, body FROM notifications WHERE id = ?").bind(id).first<Notification>();
  if (!n) return "YOK";
  try {
    await PROVIDERS[n.channel](env, n);
    await env.FINDB.prepare("UPDATE notifications SET status = 'GONDERILDI', sent_at = datetime('now'), error = NULL WHERE id = ?").bind(id).run();
    return "GONDERILDI";
  } catch (e) {
    const status = e instanceof SaglayiciYok ? "SAGLAYICI_YOK" : "HATA";
    const msg = e instanceof SaglayiciYok ? "Sağlayıcı anahtarı tanımlı değil" : String((e as Error).message).slice(0, 500);
    await env.FINDB.prepare("UPDATE notifications SET status = ?, error = ? WHERE id = ?").bind(status, msg, id).run();
    return status;
  }
}

/** wa.me paylaşım linki: API olmadan telefondaki WhatsApp ile elle gönderim. */
export function waLink(phone: string | null, text: string): string {
  const t = encodeURIComponent(text);
  return phone ? `https://wa.me/${normalizePhone(phone)}?text=${t}` : `https://wa.me/?text=${t}`;
}
