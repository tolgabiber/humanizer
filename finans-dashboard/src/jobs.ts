// Günlük zamanlanmış görevler (Cron: her sabah 06:00 TSİ)
//  1) TCMB döviz kurlarını güncelle
//  2) Uyarıları üret, yöneticilere SMS / e-posta / WhatsApp gönder
//  3) Veritabanını R2'ye yedekle (bağlıysa), 90 günden eski yedekleri sil
//  4) Eski oturum dışı kayıtları temizle
import type { Env } from "./types";
import { updateRatesFromTCMB } from "./lib/rates";
import { persistAndNotify } from "./lib/alerts";
import { runAnalysis } from "./lib/analysis";

export const BACKUP_TABLES = ["settings", "exchange_rates", "branches", "projects", "employees", "accounts", "contacts", "categories", "products", "transactions", "cheques", "orders", "sales", "holidays", "tax_calendar", "documents", "users", "alerts", "notifications", "audit_logs"];

export async function runDailyJobs(env: Env) {
  const sonuc: Record<string, unknown> = {};

  try { sonuc.kurlar = await updateRatesFromTCMB(env.FINDB); }
  catch (e) { sonuc.kurlar = `hata: ${(e as Error).message}`; }

  try { sonuc.uyarilar = await persistAndNotify(env); }
  catch (e) { sonuc.uyarilar = `hata: ${(e as Error).message}`; }

  try { await runAnalysis(env, true); sonuc.analiz = "yenilendi"; }
  catch (e) { sonuc.analiz = `hata: ${(e as Error).message}`; }

  if (env.BACKUPS) {
    try {
      const data: Record<string, unknown[]> = {};
      for (const t of BACKUP_TABLES) data[t] = (await env.FINDB.prepare(`SELECT * FROM ${t}`).all()).results;
      const key = `yedek/${new Date().toISOString().slice(0, 10)}.json`;
      await env.BACKUPS.put(key, JSON.stringify({ surum: 1, tarih: new Date().toISOString(), tablolar: data }), {
        httpMetadata: { contentType: "application/json" },
      });
      const cutoff = Date.now() - 90 * 86_400_000;
      const old = (await env.BACKUPS.list({ prefix: "yedek/" })).objects.filter((o) => o.uploaded.getTime() < cutoff);
      if (old.length) await env.BACKUPS.delete(old.map((o) => o.key));
      sonuc.yedek = key;
    } catch (e) { sonuc.yedek = `hata: ${(e as Error).message}`; }
  } else {
    sonuc.yedek = "R2 bağlı değil — D1 Time Travel (30 gün) aktif";
  }

  await env.FINDB.prepare("DELETE FROM alerts WHERE created_at < datetime('now', '-90 day')").run();
  return sonuc;
}
