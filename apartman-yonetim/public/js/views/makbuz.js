// Tek makbuz: yazdırılabilir (PDF), WhatsApp ile gönder, iptal
import { api } from "../api.js";
import { isManager, refresh } from "../app.js";
import { METHODS, date, formDialog, h, tl2, toast, waLink } from "../ui.js";

export async function render(root, id) {
  const r = await api(`/makbuzlar/${id}`);
  const wa = `Sayın ${r.payer_name}, ${tl2(r.amount)} tutarındaki ödemeniz için ${r.number} numaralı makbuzunuz düzenlenmiştir. Tarih: ${date(r.date)}. Teşekkür ederiz. ${r.apartman ?? "Apartman Yönetimi"}`;
  const row = (k, v) => h("tr", {}, h("td", { style: { fontWeight: 800, padding: "10px 0", borderBottom: "1px solid var(--grid)" } }, k), h("td", { style: { textAlign: "right", padding: "10px 0", borderBottom: "1px solid var(--grid)" } }, v));
  root.replaceChildren(
    h("div", { class: "btn-row no-print", style: { marginBottom: "12px" } },
      h("button", { class: "btn", onclick: () => history.back() }, "← Geri"),
      h("button", { class: "btn primary", onclick: () => window.print() }, "🖨️ PDF yap / yazdır"),
      h("a", { class: "btn", href: waLink(r.whatsapp, wa), target: "_blank", rel: "noopener" }, "📲 WhatsApp ile gönder"),
      isManager() && !r.cancelled ? h("button", { class: "btn danger", onclick: () => formDialog("Makbuzu iptal et", [{ ad: "İptal sebebi (kayıt altına alınır)", k: "sebep", zorunlu: true, wide: true }], async (v) => {
        await api(`/makbuzlar/${id}/iptal`, { method: "POST", body: v }); toast("Makbuz iptal edildi"); refresh();
      }, { submitText: "İptal et" }) }, "❌ İptal et") : null),
    h("div", { class: "belge" },
      h("h1", {}, "TAHSİLAT MAKBUZU"),
      h("div", { class: "no" }, `${r.apartman ?? ""} · ${r.number}`),
      r.cancelled ? h("div", { class: "iptal" }, "❌ BU MAKBUZ İPTAL EDİLMİŞTİR", h("div", { style: { fontSize: "1rem" } }, `Sebep: ${r.cancel_reason}`)) : null,
      h("table", { style: { width: "100%", fontSize: "1.1rem", borderCollapse: "collapse" } }, h("tbody", {},
        row("Tarih", date(r.date)), row("Ödeyen", r.payer_name), row("Bağımsız bölüm", r.bolum),
        row("Ödeme yöntemi", METHODS[r.method] ?? r.method), row("Dönem", r.donem), row("Açıklama", r.description ?? "—"),
        h("tr", {}, h("td", { style: { fontWeight: 900, fontSize: "1.3rem", paddingTop: "14px" } }, "TUTAR"), h("td", { class: "tutar", style: { textAlign: "right", paddingTop: "14px" } }, tl2(r.amount))))),
      h("div", { class: "imza" }, h("div", {}, "Düzenleyen", h("br"), r.manager_name), h("div", {}, "İmza"))),
    h("p", { class: "muted small no-print", style: { textAlign: "center" } }, "İpucu: Yazdır penceresinde hedef olarak “PDF olarak kaydet” seçin; PDF'i WhatsApp'tan dosya olarak da gönderebilirsiniz."),
  );
}
