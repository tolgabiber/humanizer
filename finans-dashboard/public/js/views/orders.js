// Sipariş Yönetimi: alınan/verilen, teslim bekleyen, faturalanacak, iptal, kârlılık
import { api } from "../api.js";
import { can, refresh } from "../app.js";
import { badge, filterBar, formDialog, h, kpi, master, opts, pageHead, table, tl, today, toast } from "../ui.js";

let query = { tur: "" };
const STATUS_CLS = { ACIK: "info", TESLIM_BEKLIYOR: "warn", TESLIM_EDILDI: "good", FATURALANACAK: "serious", FATURALANDI: "good", IPTAL: "muted" };

export async function render(root) {
  const writable = can("write:orders");
  const data = await api("/siparisler", { query });
  const o = data.ozet;
  const bar = await filterBar(["donem", "cari", "proje", "sube", "personel"], (q) => { query = { ...q, tur: query.tur }; render(root); }, query);

  root.replaceChildren(
    pageHead("Siparişler",
      writable ? h("button", { class: "btn primary", onclick: () => edit(null, data.durumlar) }, "➕ Yeni sipariş") : null,
      h("a", { class: "btn", href: `/api/raporlar/siparis?format=csv` }, "⬇️ Excel")),
    bar,
    h("div", { class: "grid kpis" },
      kpi("Alınan siparişler", tl(o.alinan.tutar), { sub: `${o.alinan.adet} adet` }),
      kpi("Verilen siparişler", tl(o.verilen.tutar), { sub: `${o.verilen.adet} adet` }),
      kpi("Teslim bekleyen", tl(o.teslimBekleyen.tutar), { sub: `${o.teslimBekleyen.adet} adet · gecikmiş ${o.teslimGeciken.adet}` }),
      kpi("Faturalanacak", tl(o.faturalanacak.tutar), { sub: `${o.faturalanacak.adet} adet` }),
      kpi("İptal edilen", tl(o.iptal.tutar), { sub: `${o.iptal.adet} adet` }),
      kpi("Sipariş kârı", tl(o.toplamKar), { sub: `Ortalama marj %${o.ortalamaMarj.toLocaleString("tr-TR")}` })),
    h("div", { class: "tabs section no-print" },
      [["", "Tümü"], ["ALINAN", "Alınan"], ["VERILEN", "Verilen"]].map(([v, l]) => h("button", { class: query.tur === v ? "on" : "", onclick: () => { query.tur = v; render(root); } }, l))),
    h("div", { class: "card" }, data.satirlar.length ? table([
      { ad: "Sipariş", k: "order_no" },
      { ad: "Tarih", k: "order_date", tip: "tarih" },
      { ad: "Tür", k: (r) => (r.type === "ALINAN" ? "Alınan" : "Verilen") },
      { ad: "Cari", k: "cari" },
      { ad: "Durum", k: (r) => h("span", {}, badge(r.durumAdi, STATUS_CLS[r.status]), r.teslimGecikti ? badge("⚠️ Teslim gecikti", "crit") : null) },
      { ad: "Teslim", k: "delivery_date", tip: "tarih" },
      { ad: "Tahmini tahsilat / ödeme", k: "expected_cash_date", tip: "tarih" },
      { ad: "Tutar", k: "amount", tip: "para" },
      { ad: "Kâr", k: "kar", tip: "para" },
      { ad: "Marj", k: "karMarji", tip: "yuzde", cls: (r) => (r.karMarji !== null && r.karMarji < 20 ? "neg" : "") },
      { ad: "", k: (r) => (writable ? h("button", { class: "btn sm", onclick: () => edit(r, data.durumlar) }, "✏️ Düzenle") : "") },
    ], data.satirlar) : h("div", { class: "empty-state" }, "Sipariş yok.")),
    h("p", { class: "muted small" }, "Durumu 'Faturalandı' yapılan sipariş için tahmini tahsilat/ödeme tarihine otomatik bekleyen hareket oluşturulur."),
  );
}

async function edit(row, durumlar) {
  const [contacts, projects, branches, employees] = await Promise.all(["cariler", "projeler", "subeler", "personel"].map(master));
  const r = row ?? { type: "ALINAN", order_date: today(), status: "ACIK", currency: "TRY" };
  formDialog(row ? `Sipariş ${r.order_no ?? ""}` : "Yeni sipariş", [
    { ad: "Sipariş no", k: "order_no", deger: r.order_no },
    { ad: "Tür", k: "type", tip: "select", bos: false, secenek: [["ALINAN", "Alınan (müşteriden)"], ["VERILEN", "Verilen (tedarikçiye)"]], deger: r.type },
    { ad: "Cari", k: "contact_id", tip: "select", secenek: opts(contacts), deger: r.contact_id, zorunlu: true },
    { ad: "Durum", k: "status", tip: "select", bos: false, secenek: Object.entries(durumlar), deger: r.status },
    { ad: "Sipariş tarihi", k: "order_date", tip: "date", deger: r.order_date },
    { ad: "Teslim tarihi", k: "delivery_date", tip: "date", deger: r.delivery_date },
    { ad: "Tahmini tahsilat / ödeme tarihi", k: "expected_cash_date", tip: "date", deger: r.expected_cash_date },
    { ad: "Tutar (KDV dahil)", k: "amount", tip: "number", zorunlu: true, deger: r.amount ? String(r.amount).replace(".", ",") : "" },
    { ad: "Maliyet (kârlılık için)", k: "cost", tip: "number", deger: r.cost ? String(r.cost).replace(".", ",") : "" },
    { ad: "Proje", k: "project_id", tip: "select", secenek: opts(projects), deger: r.project_id },
    { ad: "Şube", k: "branch_id", tip: "select", secenek: opts(branches), deger: r.branch_id },
    { ad: "Satış temsilcisi", k: "employee_id", tip: "select", secenek: opts(employees), deger: r.employee_id },
    { ad: "Not", k: "note", tip: "textarea", wide: true, deger: r.note },
  ], async (v) => {
    const body = { ...v };
    for (const k of ["contact_id", "project_id", "branch_id", "employee_id"]) body[k] = v[k] ? +v[k] : null;
    const status = body.status;
    if (row) {
      delete body.status;
      await api(`/siparisler/${row.id}`, { method: "PUT", body });
      if (status !== row.status) await api(`/siparisler/${row.id}/durum`, { method: "POST", body: { durum: status } });
    } else await api("/siparisler", { method: "POST", body });
    toast("Kaydedildi"); refresh();
  });
}
