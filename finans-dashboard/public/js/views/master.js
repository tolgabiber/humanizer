// Tanımlar: cariler, hesaplar, ürünler, kategoriler, şube, proje, personel, kurlar, tatiller, vergi takvimi
// Her tablo aşağıdaki yapılandırmayla tanımlanır; yeni tablo = yeni bir kayıt.
import { api } from "../api.js";
import { can, refresh } from "../app.js";
import { badge, clearMasterCache, confirmAction, formDialog, h, pageHead, table, toast } from "../ui.js";

const YESNO = [["1", "Evet"], ["0", "Hayır"]];
const CUR = [["TRY", "TL"], ["USD", "USD"], ["EUR", "EUR"], ["GBP", "GBP"]];

const DEFS = {
  cariler: {
    ad: "Cariler", kolon: [["Ünvan", "name"], ["Tür", (r) => ({ MUSTERI: "Müşteri", TEDARIKCI: "Tedarikçi", HER_IKISI: "Her ikisi" })[r.kind]], ["VKN/TCKN", "tax_no"], ["Şehir", "city"], ["Bölge", "region"], ["Vade (gün)", "payment_term"], ["Risk limiti", "credit_limit", "para"], ["Telefon", "phone"]],
    alan: [
      { ad: "Ünvan", k: "name", zorunlu: true, wide: true },
      { ad: "Tür", k: "kind", tip: "select", bos: false, secenek: [["MUSTERI", "Müşteri"], ["TEDARIKCI", "Tedarikçi"], ["HER_IKISI", "Her ikisi"]] },
      { ad: "VKN / TCKN", k: "tax_no", ipucu: "VKN 10, TCKN 11 hane" }, { ad: "Vergi dairesi", k: "tax_office" },
      { ad: "Telefon", k: "phone" }, { ad: "WhatsApp", k: "whatsapp" }, { ad: "E-posta", k: "email" },
      { ad: "Şehir", k: "city" }, { ad: "Bölge", k: "region", ipucu: "Satış analizinde bölge kırılımı" },
      { ad: "Vade (gün)", k: "payment_term", tip: "number" }, { ad: "Risk limiti (TL)", k: "credit_limit", tip: "number" },
      { ad: "ERP cari kodu", k: "external_code", ipucu: "Logo / Mikro / Netsis eşleştirmesi" },
    ],
  },
  hesaplar: {
    ad: "Kasa & Banka Hesapları", kolon: [["Hesap", "name"], ["Tür", "type"], ["Banka", "bank_name"], ["IBAN", "iban"], ["Döviz", "currency"], ["Açılış bakiyesi", "opening_balance", "para"], ["Limit", "credit_limit", "para"]],
    alan: [
      { ad: "Hesap adı", k: "name", zorunlu: true },
      { ad: "Tür", k: "type", tip: "select", bos: false, secenek: [["KASA", "Kasa"], ["BANKA", "Banka"], ["POS", "POS"], ["KREDI_KARTI", "Kredi kartı"]] },
      { ad: "Banka", k: "bank_name" }, { ad: "IBAN", k: "iban" },
      { ad: "Para birimi", k: "currency", tip: "select", bos: false, secenek: CUR },
      { ad: "Açılış bakiyesi", k: "opening_balance", tip: "number", ipucu: "Kredi kartında borç eksi (-) yazılır" },
      { ad: "Kredi / KMH limiti", k: "credit_limit", tip: "number" },
    ],
  },
  urunler: {
    ad: "Ürün & Hizmetler", kolon: [["Ürün", "name"], ["Birim", "unit"], ["KDV %", "vat_rate"], ["Satış fiyatı", "price", "para"], ["Maliyet", "cost", "para"], ["Stok", "stock_qty", "sayi"]],
    alan: [
      { ad: "Ürün / hizmet adı", k: "name", zorunlu: true, wide: true }, { ad: "Birim", k: "unit" },
      { ad: "KDV oranı", k: "vat_rate", tip: "select", bos: false, secenek: [["20", "%20"], ["10", "%10"], ["1", "%1"], ["0", "%0"]] },
      { ad: "Satış fiyatı", k: "price", tip: "number" }, { ad: "Maliyet", k: "cost", tip: "number" },
      { ad: "Stok miktarı", k: "stock_qty", tip: "number" }, { ad: "ERP stok kodu", k: "external_code" },
    ],
  },
  kategoriler: {
    ad: "Gelir & Gider Kategorileri", kolon: [["Kod", "code"], ["Ad", "name"], ["Yön", "direction"], ["KDV'li", (r) => (r.has_vat ? "Evet" : "Hayır")], ["İşletme gideri", (r) => (r.opex ? "Evet" : "Hayır")]],
    alan: [
      { ad: "Kod", k: "code", zorunlu: true, ipucu: "Büyük harf, boşluksuz (ör. KIRTASIYE)" }, { ad: "Ad", k: "name", zorunlu: true },
      { ad: "Yön", k: "direction", tip: "select", bos: false, secenek: [["GIDER", "Gider"], ["GELIR", "Gelir"]] },
      { ad: "KDV'li mi (indirilecek KDV)", k: "has_vat", tip: "select", bos: false, secenek: YESNO },
      { ad: "Net kârdan düşülen işletme gideri mi", k: "opex", tip: "select", bos: false, secenek: YESNO },
    ],
  },
  subeler: { ad: "Şubeler", kolon: [["Şube", "name"]], alan: [{ ad: "Şube adı", k: "name", zorunlu: true }] },
  projeler: { ad: "Projeler", kolon: [["Proje", "name"]], alan: [{ ad: "Proje adı", k: "name", zorunlu: true }] },
  personel: { ad: "Personel", kolon: [["Ad soyad", "name"], ["Unvan", "title"]], alan: [{ ad: "Ad soyad", k: "name", zorunlu: true }, { ad: "Unvan", k: "title" }] },
  kurlar: {
    ad: "Döviz Kurları", pk: "currency", kolon: [["Döviz", "currency"], ["Kur (TL)", "rate", "sayi"], ["Güncelleme", "updated_at"]],
    alan: [{ ad: "Döviz kodu", k: "currency", zorunlu: true }, { ad: "Kur (1 birim = ? TL)", k: "rate", tip: "number", zorunlu: true }],
    ek: () => h("button", { class: "btn", onclick: async () => { try { await api("/yonetim/kur-guncelle", { method: "POST" }); toast("TCMB kurları güncellendi"); refresh(); } catch (e) { toast(e.message, true); } } }, "🔄 TCMB'den güncelle"),
  },
  tatiller: {
    ad: "Resmi Tatiller", pk: "date", yetki: "admin", kolon: [["Tarih", "date", "tarih"], ["Tatil", "name"], ["Yarım gün", (r) => (r.half_day ? "Arife" : "")]],
    alan: [{ ad: "Tarih", k: "date", tip: "date", zorunlu: true }, { ad: "Tatil adı", k: "name", zorunlu: true }, { ad: "Yarım gün (arife)", k: "half_day", tip: "check" }],
  },
  "vergi-takvimi": {
    ad: "Vergi Takvimi Kuralları", yetki: "admin", kolon: [["Yükümlülük", "name"], ["Ayın günü", "day_of_month"], ["Aylar", "months"], ["Kategori", "category_code"], ["Not", "note"]],
    alan: [{ ad: "Yükümlülük", k: "name", zorunlu: true, wide: true }, { ad: "Ayın günü (31 = son gün)", k: "day_of_month", tip: "number", zorunlu: true }, { ad: "Aylar", k: "months", ipucu: "* = her ay, ya da 5,8,11" }, { ad: "Gider kategorisi kodu", k: "category_code" }, { ad: "Not", k: "note", wide: true }],
  },
};

let current = "cariler";

export async function render(root) {
  const def = DEFS[current];
  const writable = can(def.yetki ?? "write:master");
  const rows = await api(`/ana-veri/${current}`);
  const pk = def.pk ?? "id";

  root.replaceChildren(
    pageHead("Tanımlar", writable ? h("button", { class: "btn primary", onclick: () => edit(null) }, `➕ Yeni kayıt`) : null, def.ek && writable ? def.ek() : null),
    h("div", { class: "tabs" }, Object.entries(DEFS).map(([k, d]) => h("button", { class: k === current ? "on" : "", onclick: () => { current = k; render(root); } }, d.ad))),
    h("div", { class: "card" }, h("h2", {}, `${def.ad} (${rows.length})`),
      rows.length ? table([
        ...def.kolon.map(([ad, k, tip]) => ({ ad, k, tip })),
        { ad: "", k: (r) => (writable ? h("div", { class: "btn-row" },
          h("button", { class: "btn sm", onclick: () => edit(r) }, "✏️"),
          h("button", { class: "btn sm", onclick: async () => {
            if (!(await confirmAction(`"${r.name ?? r[pk]}" ${pk === "id" ? "pasife alınsın" : "silinsin"} mi?`))) return;
            await api(`/ana-veri/${current}/${encodeURIComponent(r[pk])}`, { method: "DELETE" }); clearMasterCache(); toast("Tamam"); refresh();
          } }, pk === "id" ? "Pasife al" : "🗑️")) : "") },
      ], rows) : h("div", { class: "empty-state" }, "Kayıt yok.")),
    pk === "id" ? h("p", { class: "muted small" }, "Silinen kayıtlar geçmiş raporların bozulmaması için pasife alınır; işlem kayıtlarında (audit log) saklanır.") : null,
    current === "tatiller" ? h("div", { class: "info-box" }, badge("Önemli", "warn"), " Ramazan ve Kurban Bayramı tarihleri her yıl değişir. Yeni yılın tarihlerini Diyanet takviminden buraya ekleyin; vadesi tatile denk gelen ödemeler otomatik olarak sonraki iş gününe kaydırılır.") : null,
  );
}

function edit(row) {
  const def = DEFS[current];
  const pk = def.pk ?? "id";
  const fields = def.alan.map((f) => ({ ...f, deger: row ? (f.tip === "select" && typeof row[f.k] === "number" ? String(row[f.k]) : row[f.k]) : f.tip === "select" && f.bos === false ? f.secenek[0][0] : undefined }));
  formDialog(row ? `${def.ad} — düzenle` : `${def.ad} — yeni`, fields, async (v) => {
    for (const f of def.alan) if (f.secenek === YESNO) v[f.k] = +v[f.k];
    if (row) await api(`/ana-veri/${current}/${encodeURIComponent(row[pk])}`, { method: "PUT", body: v });
    else await api(`/ana-veri/${current}`, { method: "POST", body: v });
    clearMasterCache(); toast("Kaydedildi"); refresh();
  });
}
