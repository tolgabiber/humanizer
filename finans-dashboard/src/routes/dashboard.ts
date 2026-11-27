// /api — dashboard, nakit takvimi, projeksiyon, AI analizi, uyarılar
import { Hono } from "hono";
import type { AppContext } from "../types";
import { requirePerm } from "../lib/auth";
import { buildCalendar, buildDashboard, buildProjection, loadAccountBalances } from "../lib/finance";
import { runAnalysis } from "../lib/analysis";
import { computeAlerts } from "../lib/alerts";
import { loadRates, todayTR } from "../lib/util";

const r = new Hono<AppContext>();
// Bu router /api köküne bağlandığı için yetki kontrolü "*" yerine
// her rotada ayrı yapılır; aksi halde diğer modüllerin isteklerini de engeller.
const fin = requirePerm("read:finance");

r.get("/dashboard", fin, async (c) => c.json(await buildDashboard(c.env.FINDB)));

r.get("/hesaplar/bakiyeler", fin, async (c) => {
  const rates = await loadRates(c.env.FINDB);
  return c.json(await loadAccountBalances(c.env.FINDB, rates));
});

/** Takvim: ?ay=2026-11 */
r.get("/nakit/takvim", fin, async (c) => {
  const ay = c.req.query("ay") ?? todayTR().slice(0, 7);
  if (!/^\d{4}-\d{2}$/.test(ay)) return c.json({ hata: "Ay biçimi YYYY-AA olmalı" }, 400);
  return c.json(await buildCalendar(c.env.FINDB, ay));
});

/** Projeksiyon: ?gun=7|15|30|60|90|180|365 &gecikenDahil=1 &siparisHaric=1 &tahminHaric=1 */
r.get("/projeksiyon", fin, async (c) => {
  const gun = Math.min(365, Math.max(1, +(c.req.query("gun") ?? 90)));
  const p = await buildProjection(c.env.FINDB, gun, {
    includeOverdueReceivables: c.req.query("gecikenDahil") === "1",
    includeOrders: c.req.query("siparisHaric") !== "1",
    includeForecast: c.req.query("tahminHaric") !== "1",
  });
  return c.json(p);
});

r.get("/analiz", fin, async (c) => c.json(await runAnalysis(c.env, c.req.query("yenile") === "1")));

r.get("/uyarilar", fin, async (c) => c.json(await computeAlerts(c.env)));

export default r;
