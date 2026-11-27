// Uyarılar: otomatik kontroller + WhatsApp ile elle paylaşım
import { api } from "../api.js";
import { can } from "../app.js";
import { date, h, kpi, levelBadge, pageHead, toast } from "../ui.js";

let filter = "";

export async function render(root) {
  const list = await api("/uyarilar");
  const shown = filter ? list.filter((a) => a.seviye === filter) : list;
  const count = (s) => list.filter((a) => a.seviye === s).length;
  const summary = `Finans uyarıları (${date(new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10))})\n` +
    list.filter((a) => a.seviye !== "BILGI").slice(0, 15).map((a) => `${a.seviye === "KRITIK" ? "🔴" : "🟠"} ${a.baslik}: ${a.mesaj}`).join("\n");

  root.replaceChildren(
    pageHead("Uyarılar",
      h("a", { class: "btn", href: `https://wa.me/?text=${encodeURIComponent(summary)}`, target: "_blank", rel: "noopener" }, "💬 WhatsApp ile paylaş"),
      can("admin") ? h("button", { class: "btn", onclick: async () => { const r = await api("/yonetim/gunluk-gorev", { method: "POST" }); toast(`Bildirim kuyruğu: ${r.uyarilar?.bildirim ?? 0} gönderim`); } }, "📨 Bildirimleri şimdi gönder") : null),
    h("div", { class: "grid kpis" },
      h("button", { class: "card kpi risk KIRMIZI", style: { cursor: "pointer", textAlign: "left" }, onclick: () => { filter = filter === "KRITIK" ? "" : "KRITIK"; render(root); } }, h("div", { class: "label" }, "⛔ Kritik"), h("div", { class: "value" }, String(count("KRITIK")))),
      h("button", { class: "card kpi risk SARI", style: { cursor: "pointer", textAlign: "left" }, onclick: () => { filter = filter === "UYARI" ? "" : "UYARI"; render(root); } }, h("div", { class: "label" }, "⚠️ Uyarı"), h("div", { class: "value" }, String(count("UYARI")))),
      h("button", { class: "card kpi", style: { cursor: "pointer", textAlign: "left" }, onclick: () => { filter = filter === "BILGI" ? "" : "BILGI"; render(root); } }, h("div", { class: "label" }, "ℹ️ Bilgi"), h("div", { class: "value" }, String(count("BILGI")))),
      kpi("Toplam", String(list.length), { sub: filter ? "Filtre açık — karta tekrar dokunun" : "Karta dokunarak filtreleyin" })),
    h("div", { class: "card section" }, h("div", { class: "alert-list" },
      shown.length ? shown.map((a) => h("div", { class: `alert ${a.seviye}` }, levelBadge(a.seviye), h("div", { class: "t" }, a.baslik), h("div", { class: "m" }, a.mesaj)))
        : h("div", { class: "empty-state" }, "Uyarı yok. 🎉"))),
    h("div", { class: "info-box section" },
      "Uyarılar her açılışta canlı hesaplanır. Her sabah 06:00'da kritik ve önemli uyarılar, Ayarlar ekranında bildirim tercihini açan yönetici ve finans kullanıcılarına e-posta, SMS ve WhatsApp ile gönderilir (sağlayıcı anahtarları tanımlıysa)."),
  );
}
