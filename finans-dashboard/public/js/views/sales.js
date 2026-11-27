// Satış Analizi: günlük/haftalık/aylık/yıllık, ürün, müşteri, bölge, temsilci, şube; brüt ve net kâr
import { api } from "../api.js";
import { chart, filterBar, h, kpi, pageHead, table, tl } from "../ui.js";

let query = { grup: "ay", donem: "yil" };
const GROUPS = [["gun", "Günlük"], ["hafta", "Haftalık"], ["ay", "Aylık"], ["yil", "Yıllık"], ["urun", "Ürün"], ["musteri", "Müşteri"], ["bolge", "Bölge"], ["temsilci", "Satış temsilcisi"], ["sube", "Şube"]];

export async function render(root) {
  const d = await api("/satis/analiz", { query });
  const bar = await filterBar(["donem", "cari", "urun", "personel", "sube", "proje"], (q) => { query = { ...q, grup: query.grup }; render(root); }, query);
  const z = d.ozet;
  const per = d.donemler;
  const timeGroup = ["gun", "hafta", "ay", "yil"].includes(d.grup);
  const label = GROUPS.find((g) => g[0] === d.grup)?.[1] ?? "";

  root.replaceChildren(
    pageHead("Satış Analizi",
      h("a", { class: "btn no-print", href: `/api/raporlar/satis?format=csv&${new URLSearchParams(query)}` }, "⬇️ Excel"),
      h("button", { class: "btn no-print", onclick: () => window.print() }, "🖨️ PDF")),
    h("div", { class: "grid kpis" },
      kpi("Bugünkü satış", tl(per.gunluk.ciro), { sub: `Brüt kâr ${tl(per.gunluk.brutKar)}` }),
      kpi("Bu hafta", tl(per.haftalik.ciro), { sub: `Brüt kâr ${tl(per.haftalik.brutKar)}` }),
      kpi("Bu ay", tl(per.aylik.ciro), { sub: `Brüt kâr ${tl(per.aylik.brutKar)}` }),
      kpi("Bu yıl", tl(per.yillik.ciro), { sub: `Brüt kâr ${tl(per.yillik.brutKar)}` })),
    h("div", { class: "section" }, bar),
    h("div", { class: "tabs no-print" }, GROUPS.map(([v, l]) => h("button", { class: query.grup === v ? "on" : "", onclick: () => { query.grup = v; render(root); } }, l))),
    h("div", { class: "grid kpis" },
      kpi("Net satış (KDV hariç)", tl(z.ciro), { sub: `${d.aralik.bas.split("-").reverse().join(".")} – ${d.aralik.bit.split("-").reverse().join(".")}` }),
      kpi("Brüt kâr", tl(z.brutKar), { sub: `Brüt kâr marjı %${z.brutMarj.toLocaleString("tr-TR")}` }),
      kpi("İşletme giderleri", tl(z.isletmeGideri), { sub: "Personel, kira, enerji, pazarlama… (KDV hariç)" }),
      kpi("Net kâr", tl(z.netKar), { cls: z.netKar < 0 ? "neg" : "", sub: `Net kâr marjı (kârlılık oranı) %${z.netMarj.toLocaleString("tr-TR")}` })),
  );

  const rows = d.satirlar;
  const top = timeGroup ? rows : rows.slice(0, 12);
  const c1 = h("div", { class: "card" }, h("h2", {}, `${label} bazında satış ve brüt kâr`));
  const c2 = h("div", { class: "card" }, h("h2", {}, "Kârlılık oranı (brüt marj %)"));
  root.append(h("div", { class: "grid cols-2 section" }, c1, c2));
  chart(c1, {
    labels: top.map((r) => r.etiket),
    datasets: [{ label: "Net satış", data: top.map((r) => r.ciro), color: "--series-1" }, { label: "Brüt kâr", data: top.map((r) => r.brutKar), color: "--series-3" }],
    horizontal: !timeGroup,
    height: timeGroup ? 320 : Math.max(260, top.length * 44),
  });
  chart(c2, {
    type: timeGroup ? "line" : "bar",
    labels: top.map((r) => r.etiket),
    datasets: [{ label: "Brüt marj %", data: top.map((r) => r.karMarji), color: "--series-1" }],
    yFormat: (v) => "%" + v,
    horizontal: !timeGroup,
    height: timeGroup ? 320 : Math.max(260, top.length * 44),
  });

  root.append(h("div", { class: "card section" }, h("h2", {}, "Ayrıntı tablosu"),
    table([
      { ad: label, k: "etiket" },
      { ad: "Adet / miktar", k: "miktar", tip: "sayi" },
      { ad: "Net satış", k: "ciro", tip: "para" },
      { ad: "KDV", k: "kdv", tip: "para" },
      { ad: "Maliyet", k: "maliyet", tip: "para" },
      { ad: "Brüt kâr", k: "brutKar", tip: "para" },
      { ad: "Marj", k: "karMarji", tip: "yuzde" },
    ], rows, { footer: ["Toplam", rows.reduce((s, r) => s + r.miktar, 0), z.ciro, rows.reduce((s, r) => s + r.kdv, 0), rows.reduce((s, r) => s + r.maliyet, 0), z.brutKar, z.brutMarj] })));

  const trend = h("div", { class: "card section" }, h("h2", {}, "12 aylık satış trendi"));
  root.append(trend);
  chart(trend, {
    labels: d.trend.map((t) => t.ay),
    datasets: [{ label: "Net satış", data: d.trend.map((t) => t.ciro), color: "--series-1" }, { label: "Brüt kâr", data: d.trend.map((t) => t.brutKar), color: "--series-3" }],
  });
}
