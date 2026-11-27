// ═══════════════════════════════════════════════════════════════════
// Finans Dashboard — Cloudflare Worker giriş noktası
//
//   /api/*      → Hono REST API (kimlik doğrulamalı)
//   /api/canli  → WebSocket canlı güncelleme (Durable Object)
//   diğerleri   → public/ arayüz dosyaları (Workers Static Assets)
//   scheduled   → günlük cron görevleri
//   queue       → bildirim kuyruğu tüketicisi (opsiyonel)
//
// Modül ekleme: src/routes/ altına yeni bir Hono router yazıp aşağıda
// api.route("/yeni-modul", router) ile bağlamak yeterlidir. CRM, stok,
// satın alma, üretim ve İK modülleri aynı desenle eklenir.
// ═══════════════════════════════════════════════════════════════════
import { Hono } from "hono";
import { secureHeaders } from "hono/secure-headers";
import type { AppContext, Env, NotificationMessage } from "./types";
import { requireAuth } from "./lib/auth";
import { liveSocket } from "./lib/live";
import { dispatchNotification } from "./lib/notify";
import { runDailyJobs } from "./jobs";
import authRoutes from "./routes/auth";
import dashboardRoutes from "./routes/dashboard";
import transactionRoutes from "./routes/transactions";
import chequeRoutes from "./routes/cheques";
import orderRoutes from "./routes/orders";
import salesRoutes from "./routes/sales";
import masterRoutes from "./routes/master";
import reportRoutes from "./routes/reports";
import integrationRoutes from "./routes/integrations";
import adminRoutes from "./routes/admin";

export { LiveHub } from "./lib/live";

const app = new Hono<AppContext>();

// WebSocket yükseltme yanıtının (101) başlıkları değiştirilemez; bu yüzden
// canlı bağlantı rotası güvenlik başlığı katmanından önce tanımlanır.
app.get("/api/canli", requireAuth, (c) => liveSocket(c.env, c.req.raw));

app.use(
  "*",
  secureHeaders({
    contentSecurityPolicy: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
      fontSrc: ["'self'", "https://fonts.gstatic.com"],
      imgSrc: ["'self'", "data:"],
      connectSrc: ["'self'", "wss:", "ws:"],
    },
  })
);

const api = new Hono<AppContext>();

api.onError((err, c) => {
  console.error(err);
  return c.json({ hata: "Beklenmeyen bir hata oluştu.", detay: err.message }, 500);
});

api.get("/saglik", (c) => c.json({ durum: "ok", zaman: new Date().toISOString() }));
api.route("/auth", authRoutes);

// Bu noktadan sonraki tüm uç noktalar oturum ister
api.use("*", requireAuth);
api.route("/", dashboardRoutes);
api.route("/islemler", transactionRoutes);
api.route("/cekler", chequeRoutes);
api.route("/siparisler", orderRoutes);
api.route("/satis", salesRoutes);
api.route("/ana-veri", masterRoutes);
api.route("/raporlar", reportRoutes);
api.route("/entegrasyon", integrationRoutes);
api.route("/yonetim", adminRoutes);

app.route("/api", api);
app.all("/api/*", (c) => c.json({ hata: "Uç nokta bulunamadı" }, 404));
app.all("*", (c) => c.env.ASSETS.fetch(c.req.raw));

export default {
  fetch: app.fetch,

  async scheduled(_controller: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(runDailyJobs(env).then((r) => console.log("Günlük görevler:", JSON.stringify(r))));
  },

  async queue(batch: MessageBatch<NotificationMessage>, env: Env) {
    for (const msg of batch.messages) {
      const status = await dispatchNotification(env, msg.body.notificationId);
      if (status === "HATA") msg.retry({ delaySeconds: 300 });
      else msg.ack();
    }
  },
} satisfies ExportedHandler<Env, NotificationMessage>;
