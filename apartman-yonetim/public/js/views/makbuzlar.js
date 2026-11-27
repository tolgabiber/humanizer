// Makbuz listesi ve makbuzu kesilmemiş ödemeler
import { api } from "../api.js";
import { isManager, refresh } from "../app.js";
import { METHODS, badge, date, h, pageHead, table, tl2, toast } from "../ui.js";

export async function render(root) {
  const d = await api("/makbuzlar");
  const mgr = isManager();
  root.replaceChildren(
    pageHead("🧿 Makbuzlar"),
    d.makbuzsuz.length ? h("div", { class: "card", style: { borderLeft: "6px solid var(--warning)" } },
      h("h2", {}, `⚠️ Makbuzu kesilmemiş ödemeler (${d.makbuzsuz.length})`),
      table([
        { ad: "Tarih", k: "date", tip: "tarih" }, { ad: "Bölüm", k: "bolum" }, { ad: "Kişi", k: "ad" },
        { ad: "Tutar", k: "amount", tip: "para" },
        { ad: "", k: (p) => (mgr ? h("button", { class: "btn sm primary", onclick: async () => {
          const r = await api("/makbuzlar", { method: "POST", body: { odemeId: p.id } }); toast("Makbuz kesildi"); location.hash = `#/makbuz/${r.id}`;
        } }, "🧾 Makbuz kes") : "") },
        { ad: "", k: (p) => (mgr ? h("button", { class: "btn sm", onclick: async () => {
          if (!confirm("Bu ödeme kaydı silinsin mi? (Silme kayıt altına alınır)")) return;
          try { await api(`/odemeler/${p.id}`, { method: "DELETE" }); toast("Silindi"); refresh(); } catch (e) { toast(e.message, true); }
        } }, "🗑️") : "") },
      ], d.makbuzsuz)) : null,
    h("div", { class: "grid cols-3 section" }, d.makbuzlar.length ? d.makbuzlar.map((r) =>
      h("a", { class: "card", href: `#/makbuz/${r.id}`, style: { textDecoration: "none", color: "inherit", opacity: r.cancelled ? 0.6 : 1 } },
        h("div", { class: "page-head", style: { margin: 0 } }, h("h2", { style: { margin: 0, marginRight: "auto" } }, r.number), r.cancelled ? badge("İptal", "crit") : badge("Geçerli", "good")),
        h("p", { style: { margin: "6px 0" } }, h("b", {}, r.payer_name), ` — ${r.bolum}`),
        h("p", { class: "muted", style: { margin: "4px 0" } }, `${date(r.date)} · ${METHODS[r.method] ?? r.method}`),
        h("div", { class: "num", style: { fontSize: "1.5rem", color: "var(--good-ink)" } }, tl2(r.amount))))
      : h("div", { class: "empty-state" }, "Henüz makbuz yok.")),
  );
}
