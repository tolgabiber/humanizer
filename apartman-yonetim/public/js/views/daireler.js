// Bağımsız bölümler: kart görünümü, düzenleme, ödeme geçmişi, malik/kiracı değişimi
import { api } from "../api.js";
import { isManager, refresh } from "../app.js";
import { AYLAR, METHODS, badge, formDialog, h, infoDialog, pageHead, table, tl2, toast } from "../ui.js";

export async function render(root) {
  const units = await api("/daireler");
  root.replaceChildren(
    pageHead("🚪 Bağımsız Bölümler"),
    h("div", { class: "grid cols-3" }, units.map((u) =>
      h("div", { class: "card", style: { opacity: u.active ? 1 : 0.6 } },
        h("div", { class: "page-head", style: { marginBottom: "6px" } }, h("h2", { style: { margin: 0, marginRight: "auto" } }, u.bolum),
          badge(u.active ? "Aktif" : "Pasif", u.active ? "info" : "muted")),
        h("p", { style: { margin: "4px 0" } }, h("b", {}, u.resident ?? "—"), " ", badge(u.is_owner === 0 ? "Kiracı" : "Malik", "muted")),
        h("p", { class: "muted", style: { margin: "4px 0" } }, `📞 ${u.phone ?? "—"} · 💬 ${u.whatsapp ?? "—"}`),
        u.email ? h("p", { class: "muted", style: { margin: "4px 0" } }, `✉️ ${u.email}`) : null,
        h("p", { class: "muted small", style: { margin: "4px 0" } }, `Katsayı: ${u.coefficient}${u.arsa_payi ? ` · Arsa payı: ${u.arsa_payi}` : ""}`),
        u.notes ? h("p", { class: "small" }, `📝 ${u.notes}`) : null,
        h("div", { style: { margin: "10px 0" } }, u.bakiye > 0 ? badge(`Borç: ${tl2(u.bakiye)}`, "crit") : u.bakiye < 0 ? badge(`Alacak: ${tl2(-u.bakiye)}`, "info") : badge("Borcu yok", "good")),
        h("div", { class: "btn-row" },
          h("button", { class: "btn sm", onclick: () => history(u) }, "💰 Ödeme geçmişi"),
          isManager() ? h("button", { class: "btn sm", onclick: () => edit(u) }, "✏️ Düzenle") : null,
          isManager() ? h("button", { class: "btn sm", onclick: () => newPerson(u) }, "🔁 Malik/kiracı değişti") : null)))),
  );
}

async function history(u) {
  const rows = await api(`/daireler/${u.id}/odemeler`);
  infoDialog(`${u.bolum} — Ödeme geçmişi`, rows.length ? table([
    { ad: "Tarih", k: "date", tip: "tarih" },
    { ad: "Dönem", k: (p) => (p.due_type === "TEK_SEFERLIK" ? `${p.year} tek seferlik` : p.month ? `${AYLAR[p.month - 1]} ${p.year}` : "Genel") },
    { ad: "Yöntem", k: (p) => METHODS[p.method] ?? p.method },
    { ad: "Makbuz", k: "makbuz" },
    { ad: "Tutar", k: "amount", tip: "para" },
  ], rows) : h("p", { class: "muted" }, "Ödeme kaydı yok."));
}

function edit(u) {
  formDialog(`${u.bolum} — Düzenle`, [
    { ad: "Malik / kiracı adı", k: "name", zorunlu: true, deger: u.resident, wide: true },
    { ad: "Telefon", k: "phone", deger: u.phone, ipucu: "0532 000 00 00" },
    { ad: "WhatsApp numarası", k: "whatsapp", deger: u.whatsapp },
    { ad: "E-posta", k: "email", deger: u.email },
    { ad: "Aidat / gider katsayısı", k: "coefficient", tip: "number", deger: String(u.coefficient).replace(".", ","), ipucu: "Dükkan için genelde 2" },
    { ad: "Arsa payı (isteğe bağlı)", k: "arsa_payi", tip: "number", deger: u.arsa_payi ? String(u.arsa_payi).replace(".", ",") : "", ipucu: "Tapudaki pay; karar yeter sayısında kullanılır (ör. 1/10 için 0,1)" },
    { ad: "Notlar", k: "notes", tip: "textarea", deger: u.notes, wide: true },
    { ad: "Malik (işaretli değilse kiracı)", k: "is_owner", tip: "check", deger: u.is_owner !== 0 },
    { ad: "Aktif", k: "active", tip: "check", deger: !!u.active },
  ], async (v) => {
    await api(`/daireler/${u.id}`, { method: "PUT", body: { ...v, resident_id: u.resident_id } });
    toast("Kaydedildi"); refresh();
  });
}

function newPerson(u) {
  formDialog(`${u.bolum} — Yeni malik / kiracı`, [
    { ad: "Ad soyad", k: "name", zorunlu: true, wide: true },
    { ad: "Telefon", k: "phone" }, { ad: "WhatsApp", k: "whatsapp" }, { ad: "E-posta", k: "email" },
    { ad: "Malik (işaretli değilse kiracı)", k: "is_owner", tip: "check", deger: true },
  ], async (v) => {
    await api(`/daireler/${u.id}/yeni-kisi`, { method: "POST", body: v });
    toast("Kaydedildi; eski kişinin geçmiş ödemeleri korunur."); refresh();
  });
}
