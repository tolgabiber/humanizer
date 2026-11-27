// Apartman Yönetim Paneli — Cloudflare Worker giriş noktası
//   /api/*   → REST API (oturum + rol kontrolü)
//   diğer    → public/ arayüz dosyaları
import { Hono } from "hono";
import { secureHeaders } from "hono/secure-headers";
import type { AppContext } from "./types";
import { requireAuth } from "./lib/auth";
import authRoutes from "./routes/auth";
import mainRoutes from "./routes/main";
import otherRoutes from "./routes/other";
import adminRoutes from "./routes/admin";

const app = new Hono<AppContext>();
app.use("/api/*", secureHeaders());

const api = new Hono<AppContext>();
api.onError((err, c) => {
  console.error(err);
  return c.json({ hata: "Beklenmeyen bir hata oluştu.", detay: err.message }, 500);
});
api.get("/saglik", (c) => c.json({ durum: "ok" }));
api.route("/auth", authRoutes);
api.use("*", requireAuth);
api.route("/", mainRoutes);
api.route("/", otherRoutes);
api.route("/", adminRoutes);

app.route("/api", api);
app.all("/api/*", (c) => c.json({ hata: "Uç nokta bulunamadı" }, 404));
app.all("*", (c) => c.env.ASSETS.fetch(c.req.raw));

export default app;
