// Ana Panel: tahsilat, gider, kasa, bu ay ödeyen/ödemeyen, bakiyeler, grafik, uyarılar
import { api } from "../api.js";
import { badge, chart, date, h, kpi, pageHead, tl2 } from "../ui.js";

const LV = { KRITIK: ["⛔", "Kritik"], UYARI: ["⚠️", "Uyarı"], HUKUKI: ["⚖️", "Hukuki"], BILGI: ["ℹ️", "Bilgi"] };

export async function render(root) {
  const d = await api("/panel");
  root.replaceChildren(
    pageHead(`Ana Panel — ${d.ay.ay}`, h("button", { class: "btn no-print", onclick: () => window.print() }, "🖨️ Yazdır")),
    h("div", { class: "grid kpis" },
      kpi("Toplam Tahsilat", tl2(d.toplamTahsilat), { cls: "risk YESIL" }),
      kpi("Toplam Gider", tl2(d.toplamGider), { cls: "risk KIRMIZI" }),
      kpi("Kasa Bakiyesi", tl2(d.kasa), { cls: d.kasa < 0 ? "neg" : "" }),
      kpi("Geciken Borç", tl2(d.gecikenToplam), { cls: d.gecikenToplam > 0 ? "risk KIRMIZI" : "risk YESIL", sub: `${d.gecikenAdet} bağımsız bölüm` })),

    h("div", { class: "card section" }, h("h2", {}, "⚠️ Uyarılar"),
      h("div", { class: "alert-list" }, d.uyarilar.slice(0, 10).map((a) =>
        h("a", { class: `alert ${a.seviye}`, href: `#/${a.link}`, style: { textDecoration: "none", color: "inherit" } },
          h("span", { class: "badge b-muted" }, `${LV[a.seviye][0]} ${LV[a.seviye][1]}`), h("div", { class: "t" }, a.metin))))),

    h("div", { class: "grid cols-2 section" },
      h("div", { class: "card" }, h("h2", { style: { color: "var(--good-ink)" } }, `✅ Bu Ay Ödeyenler (${d.ay.odeyenler.length})`),
        !d.ay.tanimli ? h("div", { class: "kritik-kutu" }, "Bu ay için aidat tanımlanmadı. ", h("a", { href: "#/aidat" }, "Aidat tanımla →"))
          : d.ay.odeyenler.length ? h("div", { class: "alert-list" }, d.ay.odeyenler.map((u) => h("div", { class: "alert IYI" }, badge("Ödendi", "good"), h("div", { class: "t" }, `${u.bolum} — ${u.ad}`))))
            : h("p", { class: "muted" }, "Bu ay henüz ödeme yok.")),
      h("div", { class: "card" }, h("h2", { style: { color: "var(--critical-ink)" } }, `❌ Bu Ay Ödemeyenler (${d.ay.tanimli ? d.ay.odemeyenler.length : "-"})`),
        d.ay.tanimli ? h("div", { class: "alert-list" }, d.ay.odemeyenler.map((u) => h("div", { class: "alert KRITIK" }, badge("Ödemedi", "crit"), h("div", { class: "t" }, `${u.bolum} — ${u.ad}`), h("div", { class: "m" }, `Kalan: ${tl2(u.kalan)}`))))
          : h("p", { class: "muted" }, "Aidat tanımlanınca listelenir."))),

    h("div", { class: "card section" }, h("h2", {}, "🏠 Daire / Dükkan Bazlı Bakiye"),
      h("div", { class: "grid cols-3" }, d.bakiyeler.map((b) =>
        h("div", { class: `card kpi risk ${b.balance > 0 ? "KIRMIZI" : "YESIL"}` },
          h("div", { class: "label" }, b.bolum), h("div", { class: "sub" }, b.resident),
          h("div", { class: "value" }, b.balance > 0 ? `Borç: ${tl2(b.balance)}` : b.balance < 0 ? `Alacak: ${tl2(-b.balance)}` : "Borcu yok"))))),
  );

  const g = h("div", { class: "card section" }, h("h2", {}, "📊 Aylık Gelir - Gider"));
  root.append(g);
  if (d.seri.length) chart(g, { labels: d.seri.map((x) => x.ay), datasets: [{ label: "Gelir", data: d.seri.map((x) => x.gelir), color: "--series-1" }, { label: "Gider", data: d.seri.map((x) => x.gider), color: "--series-2" }] });
  else g.append(h("p", { class: "muted" }, "Henüz hareket yok."));

  root.append(h("div", { class: "grid cols-3 section" },
    h("div", { class: "card" }, h("h2", {}, "📋 Son Kararlar"), d.kararlar.length ? d.kararlar.map((k) => h("p", {}, h("a", { href: `#/kararlar/${k.id}` }, k.title), h("br"), h("span", { class: "muted small" }, date(k.date)))) : h("p", { class: "muted" }, "Karar yok.")),
    h("div", { class: "card" }, h("h2", {}, "💬 Son WhatsApp Bildirimleri"), d.mesajlar.length ? d.mesajlar.map((m) => h("p", {}, h("b", {}, m.recipient), h("br"), h("span", { class: "muted small" }, m.body.slice(0, 120)))) : h("p", { class: "muted" }, "Henüz kayıt yok.")),
    h("div", { class: "card" }, h("h2", {}, "🏦 Onay Bekleyen Banka Ödemeleri"), d.bankaBekleyen.length ? d.bankaBekleyen.map((t) => h("p", {}, `${t.bolum} — ${tl2(t.amount)} `, badge("Bekliyor", "warn"))) : h("p", { class: "muted" }, "Bekleyen ödeme yok."))));
}
