// Canlı güncelleme: Durable Object tabanlı WebSocket yayın merkezi.
// Veri değiştiren her API çağrısından sonra broadcast() çağrılır; açık olan
// tüm dashboard ekranları ilgili bölümü otomatik yeniler.
// WebSocket Hibernation API kullanıldığı için boşta beklerken ücret oluşmaz.
import { DurableObject } from "cloudflare:workers";
import type { Env } from "../types";

export class LiveHub extends DurableObject<Env> {
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/broadcast") {
      const msg = await request.text();
      for (const ws of this.ctx.getWebSockets()) {
        try { ws.send(msg); } catch { /* kopmuş bağlantı */ }
      }
      return new Response("ok");
    }
    if (request.headers.get("Upgrade") !== "websocket") {
      return new Response("WebSocket bekleniyor", { status: 426 });
    }
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer) {
    if (message === "ping") ws.send("pong");
  }

  async webSocketClose(ws: WebSocket, code: number) {
    try { ws.close(code, "kapandı"); } catch { /* zaten kapalı */ }
  }
}

function hub(env: Env) {
  return env.LIVE.get(env.LIVE.idFromName("genel"));
}

export function liveSocket(env: Env, request: Request) {
  return hub(env).fetch(request);
}

/** Değişikliği tüm açık ekranlara duyurur. Hata uygulamayı durdurmaz. */
export async function broadcast(env: Env, topic: string) {
  try {
    await hub(env).fetch("https://live/broadcast", {
      method: "POST",
      body: JSON.stringify({ topic, at: Date.now() }),
    });
  } catch {
    /* Canlı yayın opsiyoneldir; istemciler ayrıca periyodik yeniler */
  }
}
