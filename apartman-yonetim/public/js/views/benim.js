// Kat maliki / kiracı ekranı: kendi borcu, ödemeleri, makbuzları, IBAN ve duyurular
import { api } from "../api.js";
import { AYLAR, METHODS, h, kpi, pageHead, table, tl2, toast } from "../ui.js";

export async function render(root) {
  const d = await api("/benim");
  const b = d.bakiye;
  const iban = d.banka?.iban;
  root.replaceChildren(
    pageHead(`🔑 ${b.bolum}`),
    h("div", { class: "grid kpis" },
      kpi("Güncel Durum", b.balance > 0 ? `Borç: ${tl2(b.balance)}` : b.balance < 0 ? `Alacak: ${tl2(-b.balance)}` : "Borcunuz yok", { cls: b.balance > 0 ? "risk KIRMIZI" : "risk YESIL" }),
      kpi("Toplam Aidat", tl2(b.charged)),
      kpi("Toplam Ödenen", tl2(b.paid))),
    iban ? h("div", { class: "card section" }, h("h2", {}, "🏦 Ödeme Bilgileri"),
      h("p", { style: { fontSize: "1.2rem" } }, h("b", {}, d.banka.bank_name), h("br"), h("span", { class: "num", style: { fontSize: "1.3rem" } }, iban)),
      h("p", {}, "Açıklama: ", h("b", {}, (d.banka.description_format ?? "Daire [No] [Ay] aidatı").replace("[No]", b.no).replace("[Ay]", AYLAR[new Date().getMonth()]))),
      h("button", { class: "btn", onclick: async () => { try { await navigator.clipboard.writeText(iban.replace(/\s/g, "")); toast("IBAN kopyalandı"); } catch { toast("Kopyalanamadı", true); } } }, "📋 IBAN'ı kopyala")) : null,
    h("div", { class: "card section" }, h("h2", {}, "💰 Ödemelerim"),
      d.odemeler.length ? table([
        { ad: "Tarih", k: "date", tip: "tarih" },
        { ad: "Dönem", k: (p) => (p.due_type === "TEK_SEFERLIK" ? `${p.year} tek seferlik` : p.month ? `${AYLAR[p.month - 1]} ${p.year}` : "Genel") },
        { ad: "Yöntem", k: (p) => METHODS[p.method] ?? p.method },
        { ad: "Tutar", k: "amount", tip: "para" },
        ...(d.kiraci ? [] : [{ ad: "Makbuz", k: (p) => (p.receipt_id ? h("a", { class: "btn sm", href: `#/makbuz/${p.receipt_id}` }, `📄 ${p.number}`) : "—") }]),
      ], d.odemeler) : h("p", { class: "muted" }, "Kayıtlı ödeme yok.")),
    h("div", { class: "card section" }, h("h2", {}, "📣 Duyurular"),
      d.duyurular.length ? h("div", { class: "alert-list" }, d.duyurular.map((m) => h("div", { class: "alert BILGI" }, h("span", { class: "badge b-info" }, new Date(m.created_at + "Z").toLocaleDateString("tr-TR")), h("div", { class: "t" }, m.body))))
        : h("p", { class: "muted" }, "Duyuru yok.")),
  );
}
