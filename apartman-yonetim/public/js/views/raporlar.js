// Raporlar: 9 rapor, ekranda tablo, Excel (CSV) ve PDF (yazdır)
import { api } from "../api.js";
import { h, pageHead, table } from "../ui.js";

const LIST = [
  ["aylik-gelir-gider", "Aylık gelir-gider"], ["yillik-aidat", "Yıllık aidat takibi"], ["borclular", "Borçlu listesi"],
  ["daire-odemeleri", "Daire bazlı ödeme geçmişi"], ["gider-kategori", "Gider kategorisi analizi"], ["kasa-defteri", "Kasa defteri"],
  ["karar-defteri", "Karar defteri özeti"], ["whatsapp", "WhatsApp gönderim kayıtları"], ["banka-eslesme", "Banka / dekont eşleşme"],
];
let cur = "aylik-gelir-gider";
let year = new Date().getFullYear();

export async function render(root) {
  const q = cur === "yillik-aidat" ? { yil: year } : {};
  const rep = await api(`/raporlar/${cur}`, { query: q });
  const money = (c) => /TL|Tutar|Gelir|Gider|Bakiye|Beklenen|Ödenen|Kalan|Borç|Tahakkuk/.test(c) && !/Tarih/.test(c);
  root.replaceChildren(
    pageHead("📊 Raporlar",
      h("a", { class: "btn primary", href: `/api/raporlar/${cur}?format=csv${cur === "yillik-aidat" ? `&yil=${year}` : ""}` }, "⬇️ Excel'e aktar"),
      h("button", { class: "btn", onclick: () => window.print() }, "🖨️ PDF")),
    h("div", { class: "tabs no-print" }, LIST.map(([id, ad]) => h("button", { class: id === cur ? "on" : "", onclick: () => { cur = id; render(root); } }, ad))),
    cur === "yillik-aidat" ? h("div", { class: "filters no-print" }, h("div", { class: "seg" }, [year - 2, year - 1, year, year + 1].map((y) => h("button", { class: y === year ? "on" : "", onclick: () => { year = y; render(root); } }, String(y))))) : null,
    h("div", { class: "card" }, h("h2", {}, rep.baslik),
      rep.satirlar.length ? table(rep.kolonlar.map((k, i) => ({ ad: k, k: (r) => r[i], tip: money(k) ? "para" : undefined })), rep.satirlar)
        : h("div", { class: "empty-state" }, "Kayıt yok.")),
  );
}
