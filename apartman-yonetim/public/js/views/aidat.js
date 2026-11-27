// Aidat & Tahsilat: Excel görünümlü yıllık tablo, aidat tanımlama, ödeme kaydı (kısmi/fazla), otomatik makbuz
import { api } from "../api.js";
import { isManager, refresh } from "../app.js";
import { AYLAR, METHODS, formDialog, h, pageHead, today, toast, tl2 } from "../ui.js";

let year = new Date().getFullYear();
const SIGN = { ODENDI: "✓", BORC: "✗", GELECEK: "·", TANIMSIZ: "—" };

export async function render(root) {
  const d = await api("/aidat", { query: { yil: year } });
  const months = d.aidatlar.filter((x) => x.type === "AYLIK");
  const extra = d.aidatlar.filter((x) => x.type === "TEK_SEFERLIK");
  const cols = [...Array.from({ length: 12 }, (_, i) => months.find((m) => m.month === i + 1) ?? null), ...extra];
  const mgr = isManager();

  const head = h("tr", {}, h("th", { style: { textAlign: "left" } }, "Bölüm / Ay"),
    cols.map((c, i) => h("th", { style: i >= 12 ? { background: "var(--warning-bg)" } : null },
      i < 12 ? AYLAR[i].slice(0, 3) : "Ek",
      h("div", { class: "small muted" }, c && (c.amount_daire || c.amount_dukkan) ? `${c.amount_daire}/${c.amount_dukkan}` : "—"))));
  const body = d.satirlar.map((r) => h("tr", {},
    h("td", { class: "ad" }, r.bolum, h("small", {}, r.ad ?? "")),
    cols.map((c) => {
      if (!c) return h("td", { class: "TANIMSIZ" }, "—");
      const cell = r.hucreler.find((x) => x.dueId === c.id);
      const txt = cell.durum === "KISMI" ? tl2(cell.odenen).replace(",00", "") : SIGN[cell.durum];
      return h("td", {
        class: `${cell.durum} ${mgr && cell.beklenen ? "tik" : ""}`,
        title: `Beklenen: ${tl2(cell.beklenen)} · Ödenen: ${tl2(cell.odenen)}`,
        onclick: mgr && cell.beklenen ? () => pay(d, r.id, c.id, Math.max(0, cell.beklenen - cell.odenen)) : null,
      }, txt);
    })));

  root.replaceChildren(
    pageHead(`💰 Aidat Takibi — ${year}`,
      h("div", { class: "seg" }, d.yillar.map((y) => h("button", { class: y === year ? "on" : "", onclick: () => { year = y; render(root); } }, String(y)))),
      h("button", { class: "btn no-print", onclick: () => { year = d.yillar.at(-1) + 1; render(root); } }, "+ Yeni yıl")),
    mgr ? h("div", { class: "btn-row no-print" },
      h("button", { class: "btn primary", onclick: () => pay(d) }, "✅ Ödeme kaydet"),
      h("button", { class: "btn", onclick: () => defineYear() }, "📅 Yıllık aidat tanımla"),
      h("button", { class: "btn", onclick: () => defineMonth() }, "➕ Tek ay aidat"),
      h("button", { class: "btn", onclick: () => oneTime() }, "⚡ Tek seferlik ek ödeme")) : null,
    h("div", { class: "card section" }, h("h2", {}, "📅 Yıllık Takip Tablosu (Excel görünümü)"),
      h("div", { class: "table-wrap" }, h("table", { class: "excel" }, h("thead", {}, head), h("tbody", {}, body))),
      h("p", { class: "small", style: { marginTop: "10px" } },
        h("span", { class: "badge b-good" }, "✓ Ödendi"), " ", h("span", { class: "badge b-warn" }, "Tutar: kısmi ödeme"), " ",
        h("span", { class: "badge b-crit" }, "✗ Ödenmedi"), " ", h("span", { class: "badge b-muted" }, "· Henüz vadesi gelmedi"),
        mgr ? " — Bir hücreye dokunarak o ay için ödeme girebilirsiniz." : ""),
      h("p", { class: "muted small" }, "Başlıktaki rakamlar: daire / dükkan aidatı (TL).")),
    mgr && d.aidatlar.length ? h("div", { class: "card section" }, h("h2", {}, `${year} aidat tanımları`),
      h("div", { class: "btn-row" }, d.aidatlar.map((a) => h("button", { class: "btn sm", title: "Silmek için dokunun (ödeme yoksa)", onclick: async () => {
        if (!confirm(`${a.type === "AYLIK" ? AYLAR[a.month - 1] : "Tek seferlik"} ${a.year} aidat tanımı silinsin mi?`)) return;
        try { await api(`/aidat/${a.id}`, { method: "DELETE" }); toast("Silindi"); refresh(); } catch (e) { toast(e.message, true); }
      } }, `${a.type === "AYLIK" ? AYLAR[a.month - 1] : "Ek"}: ${a.amount_daire}/${a.amount_dukkan} 🗑️`)))) : null,
  );
}

function pay(d, unitId, dueId, suggested) {
  const dueOpts = d.tumAidatlar.filter((a) => a.amount_daire || a.amount_dukkan)
    .map((a) => [a.id, `${a.type === "TEK_SEFERLIK" ? "Tek seferlik" : AYLAR[a.month - 1]} ${a.year} (${a.amount_daire}/${a.amount_dukkan} TL)`]);
  formDialog("✅ Ödeme kaydet", [
    { ad: "Bağımsız bölüm", k: "unit_id", tip: "select", zorunlu: true, secenek: d.satirlar.map((r) => [r.id, `${r.bolum} — ${r.ad ?? ""}`]), deger: unitId ?? "" },
    { ad: "Hangi aidat için", k: "due_id", tip: "select", bos: "Genel (aidat seçmeden)", secenek: dueOpts, deger: dueId ?? "" },
    { ad: "Tutar (TL)", k: "amount", tip: "number", zorunlu: true, deger: suggested ? String(suggested).replace(".", ",") : "", ipucu: "Kısmi veya fazla ödeme girilebilir; bakiye otomatik hesaplanır" },
    { ad: "Ödeme tarihi", k: "date", tip: "date", deger: today() },
    { ad: "Ödeme şekli", k: "method", tip: "select", bos: false, secenek: Object.entries(METHODS), deger: "NAKIT" },
    { ad: "Açıklama", k: "description", wide: true },
    { ad: "Otomatik makbuz kes", k: "makbuz", tip: "check", deger: true },
  ], async (v) => {
    const r = await api("/odemeler", { method: "POST", body: { ...v, makbuz: !!v.makbuz } });
    toast("Ödeme kaydedildi");
    if (r.makbuzId) location.hash = `#/makbuz/${r.makbuzId}`; else refresh();
  });
}

function defineYear() {
  formDialog("📅 Yıllık aidat tanımla", [
    { ad: "Yıl", k: "year", tip: "number", zorunlu: true, deger: String(year) },
    { ad: "Başlangıç ayı", k: "from", tip: "select", bos: false, secenek: AYLAR.map((a, i) => [i + 1, a]), deger: "1" },
    { ad: "Bitiş ayı", k: "to", tip: "select", bos: false, secenek: AYLAR.map((a, i) => [i + 1, a]), deger: "12" },
    { ad: "Daire aidatı (TL)", k: "amount_daire", tip: "number", zorunlu: true },
    { ad: "Dükkan aidatı (TL)", k: "amount_dukkan", tip: "number", zorunlu: true },
  ], async (v) => { await api("/aidat/yil", { method: "POST", body: v }); year = +v.year; toast("Aidatlar tanımlandı"); refresh(); });
}

function defineMonth() {
  formDialog("➕ Aylık aidat tanımla / güncelle", [
    { ad: "Yıl", k: "year", tip: "number", zorunlu: true, deger: String(year) },
    { ad: "Ay", k: "month", tip: "select", bos: false, secenek: AYLAR.map((a, i) => [i + 1, a]), deger: String(new Date().getMonth() + 1) },
    { ad: "Daire aidatı (TL)", k: "amount_daire", tip: "number", zorunlu: true },
    { ad: "Dükkan aidatı (TL)", k: "amount_dukkan", tip: "number", zorunlu: true },
    { ad: "Son ödeme tarihi", k: "due_date", tip: "date" },
    { ad: "Açıklama", k: "description", wide: true },
  ], async (v) => { await api("/aidat", { method: "POST", body: v }); toast("Kaydedildi"); refresh(); });
}

function oneTime() {
  formDialog("⚡ Tek seferlik ek ödeme", [
    { ad: "Yıl", k: "year", tip: "number", zorunlu: true, deger: String(year) },
    { ad: "Daire (TL)", k: "amount_daire", tip: "number", zorunlu: true },
    { ad: "Dükkan (TL)", k: "amount_dukkan", tip: "number", zorunlu: true },
    { ad: "Açıklama", k: "description", wide: true, ipucu: "Örn: Çatı onarımı katkısı" },
  ], async (v) => { await api("/aidat/tek-seferlik", { method: "POST", body: v }); toast("Kaydedildi"); refresh(); });
}
