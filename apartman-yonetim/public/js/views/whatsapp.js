// WhatsApp: toplu mesajlar (KVKK uyumlu), kişiye özel borç/teşekkür, serbest duyuru, şablonlar, kayıtlar
import { api } from "../api.js";
import { refresh } from "../app.js";
import { badge, formDialog, h, pageHead, table, toast, tl2, waLink } from "../ui.js";

export async function render(root) {
  const d = await api("/whatsapp");
  const send = (tur, alici, telefon, metin) => [
    h("a", { class: "btn sm primary", href: waLink(telefon, metin), target: "_blank", rel: "noopener", onclick: () => {
      api("/whatsapp/kayit", { method: "POST", body: { tur, alici, telefon, metin } }).then(() => toast("Gönderim kaydedildi")).catch(() => {});
    } }, "📲 WhatsApp'ta aç"),
  ];
  root.replaceChildren(
    pageHead("💬 WhatsApp Mesajları", h("button", { class: "btn primary", onclick: announce }, "📣 Yönetim duyurusu yaz")),
    h("div", { class: "hukuki" }, "🔒 KVKK: Toplu mesajlarda kişisel borç bilgisi paylaşılmaz; borç bildirimi yalnızca ilgili kişiye özel gönderilir. Telefon numaraları ve borç bilgileri kişisel veridir, yalnızca yönetim amacıyla kullanılmalıdır."),
    h("p", { class: "muted" }, "“WhatsApp'ta aç” düğmesi telefonunuzdaki WhatsApp'ı mesaj hazır şekilde açar; gönderim kayıt altına alınır."),
    h("div", { class: "grid cols-3" }, d.toplu.map((m) => h("div", { class: "card" },
      h("h2", {}, m.baslik), h("p", { style: { whiteSpace: "pre-wrap" } }, m.metin), h("div", { class: "btn-row" }, send(m.tur, "TOPLU", null, m.metin))))),
    h("div", { class: "card section" }, h("h2", {}, "👤 Kişiye özel mesajlar"),
      table([
        { ad: "Bölüm", k: "bolum" }, { ad: "Kişi", k: "ad" },
        { ad: "Durum", k: (k) => (k.borc > 0 ? badge(`Borç ${tl2(k.borc)}`, "crit") : badge("Borcu yok", "good")) },
        { ad: "Telefon", k: (k) => k.whatsapp ?? badge("Numara eksik", "warn") },
        { ad: "", k: (k) => h("div", { class: "btn-row" }, send(k.tur, k.ad ?? k.bolum, k.whatsapp, k.metin)) },
      ], d.kisisel),
      h("p", { class: "muted small" }, "Borçlu kişiye borç bildirimi, borcu olmayana teşekkür mesajı hazırlanır. Numarası eksik olanlar için Daireler ekranından WhatsApp numarası girin.")),
    h("div", { class: "card section" }, h("h2", {}, "✏️ Mesaj şablonları"),
      h("p", { class: "muted small" }, "Yer tutucular: [AdSoyad] [Ay] [Tutar] [IBAN] [DaireNo] [Banka] [Gelir] [Gider] [Bakiye] [Metin]"),
      table([{ ad: "Şablon", k: "title" }, { ad: "Metin", k: "body" }, { ad: "", k: (t) => h("button", { class: "btn sm", onclick: () => formDialog(`Şablon: ${t.title}`, [{ ad: "Metin", k: "metin", tip: "textarea", zorunlu: true, wide: true, deger: t.body }], async (v) => {
        await api(`/whatsapp/sablon/${t.key}`, { method: "PUT", body: v }); toast("Şablon kaydedildi"); refresh();
      }) }, "✏️") }], d.sablonlar)),
    h("div", { class: "card section" }, h("h2", {}, "🗒️ Gönderim kayıtları"),
      d.kayitlar.length ? table([{ ad: "Zaman", k: (m) => new Date(m.created_at + "Z").toLocaleString("tr-TR") }, { ad: "Alıcı", k: "recipient" }, { ad: "Mesaj", k: "body" }], d.kayitlar) : h("p", { class: "muted" }, "Kayıt yok.")),
  );
}

function announce() {
  formDialog("📣 Yönetim duyurusu", [{ ad: "Duyuru metni", k: "metin", tip: "textarea", zorunlu: true, wide: true, ipucu: "Kişisel borç bilgisi yazmayın (KVKK)" }], async (v) => {
    const metin = `Sayın sakinlerimiz, ${v.metin} Apartman Yönetimi`;
    await api("/whatsapp/kayit", { method: "POST", body: { tur: "DUYURU", alici: "TOPLU", metin } });
    window.open(waLink(null, metin), "_blank", "noopener");
    toast("Duyuru kaydedildi; sakinler 'Benim Dairem' ekranında da görür"); refresh();
  }, { submitText: "Kaydet ve WhatsApp'ta aç" });
}
