// TCMB döviz kurları (today.xml). Cron her sabah çalıştırır; ağ hatası
// olursa son bilinen kurlar kullanılmaya devam eder.
const TCMB_URL = "https://www.tcmb.gov.tr/kurlar/today.xml";
const CURRENCIES = ["USD", "EUR", "GBP", "CHF"];

export async function updateRatesFromTCMB(db: D1Database): Promise<Record<string, number>> {
  const res = await fetch(TCMB_URL, { cf: { cacheTtl: 600 } } as RequestInit);
  if (!res.ok) throw new Error(`TCMB yanıtı: ${res.status}`);
  const xml = await res.text();
  const found: Record<string, number> = {};
  for (const code of CURRENCIES) {
    const block = xml.match(new RegExp(`<Currency[^>]*CurrencyCode="${code}"[\\s\\S]*?</Currency>`))?.[0];
    const sell = block?.match(/<ForexSelling>([\d.]+)<\/ForexSelling>/)?.[1];
    if (sell) found[code] = parseFloat(sell);
  }
  const stmts = Object.entries(found).map(([c, r]) =>
    db.prepare("INSERT INTO exchange_rates (currency, rate, updated_at) VALUES (?, ?, datetime('now')) ON CONFLICT(currency) DO UPDATE SET rate = excluded.rate, updated_at = excluded.updated_at").bind(c, r)
  );
  if (stmts.length) await db.batch(stmts);
  return found;
}
