// Günlük Nakit Akışı: takvim görünümü; her gün tahsilat türleri ve gider kalemleri ayrı ayrı
import { api } from "../api.js";
import { badge, chart, date, dateLong, h, infoDialog, kpi, monthName, pageHead, table, tl, today } from "../ui.js";

let month = today().slice(0, 7);
const DOW = ["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"];
const GIDER_AD = { CEK_ODEME: "Çek Ödemesi", SENET_ODEME: "Senet Ödemesi" };

function shift(m, n) {
  const d = new Date(m + "-01T00:00:00");
  d.setMonth(d.getMonth() + n);
  return d.toISOString().slice(0, 7);
}

export async function render(root) {
  const [cal, cats] = await Promise.all([api("/nakit/takvim", { query: { ay: month } }), api("/ana-veri/kategoriler")]);
  const catName = Object.fromEntries(cats.map((c) => [c.code, c.name]));
  const giderAd = (k) => GIDER_AD[k] ?? catName[k] ?? k;

  const nav = h("div", { class: "btn-row no-print" },
    h("button", { class: "btn", onclick: () => { month = shift(month, -1); render(root); } }, "◀ Önceki ay"),
    h("button", { class: "btn", onclick: () => { month = today().slice(0, 7); render(root); } }, "Bu ay"),
    h("button", { class: "btn", onclick: () => { month = shift(month, 1); render(root); } }, "Sonraki ay ▶"),
    h("button", { class: "btn", onclick: () => window.print() }, "🖨️ Yazdır"));

  // Takvim ızgarası (Pazartesi başlangıçlı)
  const first = new Date(cal.gunler[0].date + "T00:00:00").getDay();
  const pad = (first + 6) % 7;
  const grid = h("div", { class: "calendar" }, DOW.map((d) => h("div", { class: "dow" }, d)), Array.from({ length: pad }, () => h("div", { class: "day empty" })));
  for (const g of cal.gunler) {
    const moves = g.gelirToplam || g.giderToplam;
    grid.append(h("button", {
      type: "button",
      class: `day ${g.date === cal.bugun ? "today" : ""} ${g.weekend || g.holiday ? "off" : ""} ${moves ? "" : "nomove"}`,
      onclick: () => showDay(g, cal.gelirTurleri, giderAd),
      "aria-label": `${dateLong(g.date)}: giriş ${tl(g.gelirToplam)}, çıkış ${tl(g.giderToplam)}`,
    },
      h("span", { class: "d" }, String(+g.date.slice(8))),
      g.holiday ? h("span", { class: "hol" }, g.holiday) : null,
      g.gelirToplam ? h("span", { class: "in" }, "▲ " + tl(g.gelirToplam)) : null,
      g.giderToplam ? h("span", { class: "out" }, "▼ " + tl(g.giderToplam)) : null,
    ));
  }

  // Tür bazında aylık toplamlar
  const inTotals = {};
  const outTotals = {};
  for (const g of cal.gunler) {
    for (const [k, v] of Object.entries(g.gelir)) inTotals[k] = (inTotals[k] ?? 0) + v;
    for (const [k, v] of Object.entries(g.gider)) outTotals[k] = (outTotals[k] ?? 0) + v;
  }
  const inRows = Object.keys(cal.gelirTurleri).map((k) => ({ tur: cal.gelirTurleri[k], tutar: inTotals[k] ?? 0 }));
  const outRows = Object.entries(outTotals).sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ tur: giderAd(k), tutar: v }));

  root.replaceChildren(
    pageHead(`Günlük Nakit Akışı — ${monthName(month)}`, nav),
    h("div", { class: "grid kpis" },
      kpi("Aylık Toplam Giriş", tl(cal.toplamGelir)),
      kpi("Aylık Toplam Çıkış", tl(cal.toplamGider)),
      kpi("Aylık Net", tl(cal.toplamGelir - cal.toplamGider), { cls: cal.toplamGelir - cal.toplamGider < 0 ? "neg" : "" })),
    h("p", { class: "muted small section" }, "Bir güne dokunarak o günün tahsilat ve ödemelerini ayrıntılı görebilirsiniz. Gri günler hafta sonu veya resmi tatildir."),
    h("div", { class: "card" }, grid),
  );

  const chartCard = h("div", { class: "card section" }, h("h2", {}, "Günlük Giriş ve Çıkışlar"));
  root.append(chartCard);
  chart(chartCard, {
    labels: cal.gunler.map((g) => String(+g.date.slice(8))),
    datasets: [
      { label: "Giriş", data: cal.gunler.map((g) => g.gelirToplam), color: "--series-1" },
      { label: "Çıkış", data: cal.gunler.map((g) => g.giderToplam), color: "--series-2" },
    ],
  });

  root.append(h("div", { class: "grid cols-2 section" },
    h("div", { class: "card" }, h("h2", {}, "Tahsilat Türleri"), table([{ ad: "Tür", k: "tur" }, { ad: "Tutar", k: "tutar", tip: "para" }], inRows, { footer: ["Toplam", cal.toplamGelir] })),
    h("div", { class: "card" }, h("h2", {}, "Gider Kalemleri"), table([{ ad: "Kalem", k: "tur" }, { ad: "Tutar", k: "tutar", tip: "para" }], outRows, { footer: ["Toplam", cal.toplamGider] })),
  ));
}

function showDay(g, gelirTurleri, giderAd) {
  const durumCls = { "Gerçekleşti": "good", Bekliyor: "info", Gecikti: "crit", "Vadesi geçti": "crit", "Karşılıksız/Protestolu": "crit" };
  infoDialog(dateLong(g.date) + (g.holiday ? ` — ${g.holiday}` : ""), h("div", {},
    h("div", { class: "grid cols-2" },
      h("div", {}, h("h3", {}, `▲ Tahsilatlar: ${tl(g.gelirToplam)}`),
        Object.keys(g.gelir).length ? table([{ ad: "Tür", k: "t" }, { ad: "Tutar", k: "v", tip: "para" }], Object.entries(g.gelir).map(([k, v]) => ({ t: gelirTurleri[k] ?? k, v })), { cards: false }) : h("p", { class: "muted" }, "Tahsilat yok")),
      h("div", {}, h("h3", {}, `▼ Ödemeler: ${tl(g.giderToplam)}`),
        Object.keys(g.gider).length ? table([{ ad: "Kalem", k: "t" }, { ad: "Tutar", k: "v", tip: "para" }], Object.entries(g.gider).map(([k, v]) => ({ t: giderAd(k), v })), { cards: false }) : h("p", { class: "muted" }, "Ödeme yok"))),
    g.kalemler.length ? h("div", { class: "section" }, h("h3", {}, "Hareket ayrıntıları"),
      table([
        { ad: "Yön", k: (x) => (x.yon === "GELIR" ? "▲ Giriş" : "▼ Çıkış") },
        { ad: "Tür", k: "tur" },
        { ad: "Açıklama", k: "aciklama" },
        { ad: "Durum", k: (x) => badge(x.durum, durumCls[x.durum] ?? "muted") },
        { ad: "Tutar", k: "tutar", tip: "para" },
      ], g.kalemler)) : null,
    h("p", { class: "muted small" }, `Tarih: ${date(g.date)}`)
  ));
}
