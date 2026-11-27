// Banka / IBAN: hesap bilgisi, dekont yükleme, onay + otomatik ödeme/makbuz, eşleştirme, çakışma uyarısı
import { api } from "../api.js";
import { isManager, refresh } from "../app.js";
import { badge, date, formDialog, h, legalNotice, pageHead, table, today, toast, tl2 } from "../ui.js";

const ST = { BEKLIYOR: ["Onay bekliyor", "warn"], ONAYLANDI: ["Onaylandı", "good"], REDDEDILDI: ["Reddedildi", "crit"] };

export async function render(root) {
  const [d, units] = await Promise.all([api("/banka"), api("/daireler")]);
  const mgr = isManager();
  const h0 = d.hesap;
  const unitOpts = units.filter((u) => u.active).map((u) => [u.id, `${u.bolum} — ${u.resident ?? ""}`]);
  root.replaceChildren(
    pageHead("🏦 Banka / IBAN", mgr ? h("button", { class: "btn primary", onclick: () => addTx(unitOpts) }, "➕ Dekont / banka hareketi") : null),
    h("div", { class: "card" }, h("h2", {}, "Apartman banka hesabı"),
      h0 ? h("div", {}, h("p", { style: { fontSize: "1.15rem" } }, h("b", {}, h0.name), h("br"), h0.bank_name),
        h("p", { class: "num", style: { fontSize: "1.4rem" } }, h0.iban),
        h("p", {}, "Açıklama formatı: ", h("b", {}, h0.description_format ?? "—"))) : h("p", { class: "muted" }, "Hesap tanımlanmadı."),
      mgr ? h("button", { class: "btn", onclick: () => editAccount(h0) }, "✏️ Hesap bilgilerini düzenle") : null,
      h("div", { class: "hukuki" }, "⚖️ Apartman adına banka hesabı açmak ve işlem yapmak için kat malikleri kurulu kararı, yönetici atama kararı ve vergi numarası gerekebilir. Bankanızdan teyit alınız.")),
    h("div", { class: "card section" }, h("h2", {}, "📑 Banka hareketleri ve dekontlar"),
      d.hareketler.length ? table([
        { ad: "Tarih", k: "date", tip: "tarih" },
        { ad: "Tutar", k: "amount", tip: "para" },
        { ad: "Açıklama", k: (t) => t.description || badge("⚠️ Açıklama eksik", "warn") },
        { ad: "Eşleşen", k: (t) => t.bolum ?? badge("Eşleşmedi", "warn") },
        { ad: "Durum", k: (t) => h("span", {}, badge(ST[t.status][0], ST[t.status][1]), t.cakisma ? badge("⚠️ Aynı gün aynı tutar", "crit") : null) },
        { ad: "Dekont", k: (t) => (t.document_id ? h("a", { href: `/api/belge/${t.document_id}`, target: "_blank", rel: "noopener" }, "📎 Görüntüle") : "—") },
        { ad: "", k: (t) => (mgr && t.status === "BEKLIYOR" ? h("button", { class: "btn sm primary", onclick: () => approve(t, unitOpts) }, "✔ İncele / onayla") : "") },
      ], d.hareketler) : h("p", { class: "muted" }, "Hareket yok."),
      h("p", { class: "muted small" }, "Onaylarken “ödeme kaydı oluştur” seçilirse ilgili dairenin aidat ödemesi ve makbuzu otomatik oluşur. Banka masraflarını Giderler ekranından “Banka Masrafı” kategorisiyle girin.")),
    legalNotice(),
  );
}

function editAccount(a) {
  formDialog("Apartman banka hesabı", [
    { ad: "Hesap adı", k: "name", zorunlu: true, deger: a?.name, wide: true },
    { ad: "Banka", k: "bank_name", zorunlu: true, deger: a?.bank_name },
    { ad: "IBAN", k: "iban", zorunlu: true, deger: a?.iban, ipucu: "TR ile başlayan 26 karakter" },
    { ad: "Açıklama formatı", k: "description_format", deger: a?.description_format ?? "Daire [No] [Ay] aidatı", wide: true },
  ], async (v) => { await api("/banka/hesap", { method: "PUT", body: v }); toast("Kaydedildi"); refresh(); });
}

function addTx(unitOpts) {
  formDialog("➕ Dekont / banka hareketi", [
    { ad: "Tutar (TL)", k: "amount", tip: "number", zorunlu: true },
    { ad: "Tarih", k: "date", tip: "date", deger: today() },
    { ad: "Açıklama (dekonttaki)", k: "description", wide: true, ipucu: "Örn: Daire 5 Kasım aidatı" },
    { ad: "Kişi / bölüm eşleştir", k: "unit_id", tip: "select", bos: "Henüz eşleşmedi", secenek: unitOpts },
    { ad: "Dekont görseli", k: "dekont", tip: "file" },
  ], async (v) => {
    const f = new FormData();
    for (const [k, x] of Object.entries(v)) if (x !== null && x !== "") f.append(k, x);
    await api("/banka/hareket", { method: "POST", body: f });
    toast("Kaydedildi; onay bekliyor"); refresh();
  });
}

async function approve(t, unitOpts) {
  const ad = await api("/aidat");
  const dueOpts = ad.tumAidatlar.filter((a) => a.amount_daire || a.amount_dukkan).map((a) => [a.id, `${a.type === "TEK_SEFERLIK" ? "Tek seferlik" : a.month + ". ay"} ${a.year}`]);
  formDialog(`${date(t.date)} · ${tl2(t.amount)}`, [
    { ad: "Karar", k: "durum", tip: "select", bos: false, secenek: [["ONAYLANDI", "✔ Onayla"], ["REDDEDILDI", "✖ Reddet"]] },
    { ad: "Daire", k: "unit_id", tip: "select", bos: "Seçiniz", secenek: unitOpts, deger: t.matched_unit_id ?? "" },
    { ad: "Hangi aidat için", k: "due_id", tip: "select", bos: "Genel", secenek: dueOpts },
    { ad: "Ödeme kaydı ve makbuz oluştur", k: "odemeOlustur", tip: "check", deger: true },
  ], async (v) => {
    const r = await api(`/banka/hareket/${t.id}/durum`, { method: "POST", body: { ...v, odemeOlustur: !!v.odemeOlustur } });
    toast("Kaydedildi");
    if (r.makbuzId) location.hash = `#/makbuz/${r.makbuzId}`; else refresh();
  });
}
