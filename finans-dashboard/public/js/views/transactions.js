// Tahsilat & Ödemeler: tüm para hareketleri, filtreleme, ekleme/düzenleme, tahsil edildi işaretleme
import { api } from "../api.js";
import { can, refresh } from "../app.js";
import { METHODS, badge, confirmAction, filterBar, formDialog, h, kpi, master, money, opts, pageHead, table, tl, today, toast } from "../ui.js";

let query = { donem: "ay" };

export async function render(root) {
  const writable = can("write:finance");
  const data = await api("/islemler", { query: { ...query, limit: 500 } });
  const bar = await filterBar(["donem", "cari", "banka", "proje", "sube", "personel", "kategori", "yon", "durum"], (q) => { query = q; render(root); }, query);
  const t = today();

  root.replaceChildren(
    pageHead("Tahsilat & Ödemeler",
      writable ? h("button", { class: "btn primary", onclick: () => edit(null, "GELIR") }, "➕ Tahsilat") : null,
      writable ? h("button", { class: "btn primary", onclick: () => edit(null, "GIDER") }, "➖ Ödeme / Gider") : null,
      h("a", { class: "btn", href: `/api/raporlar/tahsilat?format=csv&${new URLSearchParams(query)}` }, "⬇️ Excel")),
    bar,
    h("div", { class: "grid kpis" },
      kpi("Kayıt sayısı", String(data.ozet.adet)),
      kpi("Toplam giriş", tl(data.ozet.gelir)),
      kpi("Toplam çıkış", tl(data.ozet.gider)),
      kpi("Net", tl(data.ozet.gelir - data.ozet.gider), { cls: data.ozet.gelir - data.ozet.gider < 0 ? "neg" : "" })),
    h("div", { class: "card section" },
      data.satirlar.length ? table([
        { ad: "Tarih", k: "date", tip: "tarih" },
        { ad: "Yön", k: (r) => (r.direction === "GELIR" ? badge("▲ Giriş", "good") : badge("▼ Çıkış", "serious")) },
        { ad: "Cari", k: "cari" },
        { ad: "Kategori", k: "kategori" },
        { ad: "Yöntem", k: (r) => METHODS[r.method] ?? r.method },
        { ad: "Hesap", k: "hesap" },
        { ad: "Açıklama", k: "description" },
        { ad: "Durum", k: (r) => r.status === "GERCEKLESTI" ? badge("Gerçekleşti", "good") : r.status === "IPTAL" ? badge("İptal", "muted") : r.date < t ? badge("Gecikmiş", "crit") : badge(r.forecast ? "Tahmin" : "Bekliyor", "info") },
        { ad: "Tutar", k: (r) => money(r.amount, r.currency), cls: (r) => `n ${r.direction === "GIDER" ? "neg" : ""}` },
        { ad: "", k: (r) => actions(r, writable) },
      ], data.satirlar) : h("div", { class: "empty-state" }, "Bu filtrelere uyan hareket yok."),
      data.satirlar.length >= 500 ? h("p", { class: "muted small" }, "İlk 500 kayıt gösteriliyor; filtreleri daraltın.") : null),
  );
}

function actions(r, writable) {
  if (!writable) return "";
  return h("div", { class: "btn-row" },
    r.status === "BEKLIYOR" ? h("button", { class: "btn sm", onclick: (e) => { e.stopPropagation(); realize(r); } }, r.direction === "GELIR" ? "✔ Tahsil edildi" : "✔ Ödendi") : null,
    h("button", { class: "btn sm", onclick: (e) => { e.stopPropagation(); edit(r, r.direction); }, "aria-label": "Düzenle" }, "✏️"),
    h("button", { class: "btn sm", onclick: async (e) => {
      e.stopPropagation();
      if (!(await confirmAction("Bu kayıt silinsin mi? (Silme işlemi kayıt altına alınır)"))) return;
      await api(`/islemler/${r.id}`, { method: "DELETE" }); toast("Kayıt silindi"); refresh();
    }, "aria-label": "Sil" }, "🗑️"));
}

async function realize(r) {
  const accounts = await master("hesaplar");
  formDialog(r.direction === "GELIR" ? "Tahsilatı kaydet" : "Ödemeyi kaydet", [
    { ad: "Tarih", k: "tarih", tip: "date", deger: today(), zorunlu: true },
    { ad: "Tutar", k: "tutar", tip: "number", deger: String(r.amount).replace(".", ","), ipucu: "Kısmi tahsilatta kalan tutar bekleyen olarak kalır" },
    { ad: "Hesap", k: "hesap_id", tip: "select", secenek: opts(accounts), deger: r.account_id ?? "" },
  ], async (v) => {
    await api(`/islemler/${r.id}/gerceklesti`, { method: "POST", body: { tarih: v.tarih, tutar: v.tutar, hesap_id: v.hesap_id ? +v.hesap_id : undefined } });
    toast("Kaydedildi"); refresh();
  });
}

export async function edit(row, direction) {
  const [accounts, contacts, cats, projects, branches, employees] = await Promise.all(
    ["hesaplar", "cariler", "kategoriler", "projeler", "subeler", "personel"].map(master));
  const r = row ?? { direction, date: today(), method: "HAVALE", currency: "TRY", vat_rate: 20 };
  formDialog(row ? "Hareketi düzenle" : direction === "GELIR" ? "Yeni tahsilat" : "Yeni ödeme / gider", [
    { ad: "Tarih (gelecek tarih = vadeli)", k: "date", tip: "date", deger: r.date, zorunlu: true },
    { ad: "Tutar (KDV dahil)", k: "amount", tip: "number", deger: r.amount ? String(r.amount).replace(".", ",") : "", zorunlu: true },
    { ad: "Kategori", k: "category_id", tip: "select", secenek: opts(cats.filter((c) => c.direction === r.direction)), deger: r.category_id },
    { ad: "Cari", k: "contact_id", tip: "select", secenek: opts(contacts), deger: r.contact_id },
    { ad: "Ödeme yöntemi", k: "method", tip: "select", bos: false, secenek: Object.entries(METHODS), deger: r.method },
    { ad: "Hesap (kasa / banka)", k: "account_id", tip: "select", secenek: opts(accounts, (a) => `${a.name} (${a.currency})`), deger: r.account_id },
    { ad: "Para birimi", k: "currency", tip: "select", bos: false, secenek: [["TRY", "TL"], ["USD", "USD"], ["EUR", "EUR"], ["GBP", "GBP"]], deger: r.currency },
    { ad: "KDV oranı", k: "vat_rate", tip: "select", bos: false, secenek: [["20", "%20"], ["10", "%10"], ["1", "%1"], ["0", "%0 / KDV yok"]], deger: String(r.vat_rate ?? 20) },
    { ad: "Durum", k: "status", tip: "select", bos: "Otomatik (tarihe göre)", secenek: [["GERCEKLESTI", "Gerçekleşti"], ["BEKLIYOR", "Bekliyor (vadeli)"], ["IPTAL", "İptal"]], deger: row ? r.status : "" },
    { ad: "Proje", k: "project_id", tip: "select", secenek: opts(projects), deger: r.project_id },
    { ad: "Şube", k: "branch_id", tip: "select", secenek: opts(branches), deger: r.branch_id },
    { ad: "Personel", k: "employee_id", tip: "select", secenek: opts(employees), deger: r.employee_id },
    { ad: "Belge / fatura no", k: "document_no", deger: r.document_no },
    { ad: "Bütçe tahmini (kesinleşmemiş)", k: "forecast", tip: "check", deger: r.forecast },
    { ad: "Açıklama", k: "description", tip: "textarea", wide: true, deger: r.description },
  ], async (v) => {
    const body = { ...v, direction: r.direction };
    for (const k of ["category_id", "contact_id", "account_id", "project_id", "branch_id", "employee_id"]) body[k] = v[k] ? +v[k] : null;
    if (!body.status) delete body.status;
    body.vat_rate = +v.vat_rate;
    if (row) await api(`/islemler/${row.id}`, { method: "PUT", body });
    else await api("/islemler", { method: "POST", body });
    toast("Kaydedildi"); refresh();
  });
}

