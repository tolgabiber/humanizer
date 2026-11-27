// Raporlar: 11 standart rapor, ortak filtreler, Excel (CSV) ve PDF (yazdır) çıktı
import { api } from "../api.js";
import { filterBar, h, pageHead, table } from "../ui.js";

let current = "nakit-akis";
let query = {};

// Raporların desteklediği filtreler
const FILTERS = {
  "nakit-akis": [],
  "gelir-gider": ["donem", "cari", "banka", "proje", "sube"],
  "borc-alacak": [],
  "banka-hareketleri": ["donem", "banka", "cari", "proje", "sube"],
  tahsilat: ["donem", "cari", "banka", "proje", "sube", "personel", "kategori"],
  odeme: ["donem", "cari", "banka", "proje", "sube", "personel", "kategori"],
  cek: ["cari"],
  siparis: ["donem", "cari", "proje", "sube", "personel"],
  satis: ["donem", "cari", "urun", "personel", "sube", "proje"],
  kdv: ["donem"],
  "vergi-takvimi": [],
};

export async function render(root) {
  const list = await api("/raporlar");
  const extra = current === "nakit-akis" ? { gun: query.gun ?? 90 } : current === "gelir-gider" ? { kirilim: query.kirilim ?? "ay" } : {};
  const q = { ...query, ...extra };
  const rep = await api(`/raporlar/${current}`, { query: q });
  const bar = FILTERS[current].length ? await filterBar(FILTERS[current], (nq) => { query = { ...nq, gun: query.gun, kirilim: query.kirilim }; render(root); }, query) : null;
  const csvHref = `/api/raporlar/${current}?format=csv&${new URLSearchParams(Object.entries(q).filter(([, v]) => v))}`;

  const special = current === "nakit-akis"
    ? h("div", { class: "filters no-print" }, h("div", { class: "seg" }, [7, 15, 30, 60, 90, 180, 365].map((g) => h("button", { class: +(query.gun ?? 90) === g ? "on" : "", onclick: () => { query.gun = g; render(root); } }, `${g} gün`))))
    : current === "gelir-gider"
      ? h("div", { class: "filters no-print" }, h("div", { class: "seg" }, [["ay", "Aylık"], ["kategori", "Kategori bazında"]].map(([v, l]) => h("button", { class: (query.kirilim ?? "ay") === v ? "on" : "", onclick: () => { query.kirilim = v; render(root); } }, l))))
      : null;

  root.replaceChildren(
    pageHead("Raporlar",
      h("a", { class: "btn primary", href: csvHref }, "⬇️ Excel'e aktar"),
      h("button", { class: "btn", onclick: () => window.print() }, "🖨️ PDF olarak kaydet")),
    h("div", { class: "tabs no-print" }, list.map((r) => h("button", { class: r.id === current ? "on" : "", onclick: () => { current = r.id; query = {}; render(root); } }, r.ad))),
    special, bar,
    h("div", { class: "card" },
      h("div", { class: "print-only" }, h("h2", {}, document.getElementById("company")?.textContent ?? ""), h("p", {}, `Rapor tarihi: ${new Date().toLocaleString("tr-TR")}`)),
      h("h2", {}, rep.baslik),
      rep.aciklama ? h("p", { class: "muted" }, rep.aciklama) : null,
      rep.satirlar.length
        ? table(rep.kolonlar.map((k, i) => ({ ad: k.ad, k: (row) => row[i], tip: k.tip })), rep.satirlar, { footer: rep.toplam })
        : h("div", { class: "empty-state" }, "Bu filtrelere uyan kayıt yok.")),
    h("p", { class: "muted small" }, "PDF için: “PDF olarak kaydet” → yazıcı olarak “PDF olarak kaydet / Microsoft Print to PDF” seçin. Excel dosyası Türkçe karakterlerle doğrudan açılır."),
  );
}
