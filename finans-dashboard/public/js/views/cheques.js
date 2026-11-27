// Çek & Senet Yönetimi: alınan/verilen, vadeler, vadesi geçen, riskli, karşılıksız — renk kodlu
import { api } from "../api.js";
import { can, refresh } from "../app.js";
import { badge, confirmAction, formDialog, h, kpi, master, opts, pageHead, table, tl, today, toast } from "../ui.js";

let query = { tur: "", durum: "acik" };

export async function render(root) {
  const writable = can("write:finance");
  const data = await api("/cekler", { query });
  const o = data.ozet;
  const tabs = [["acik", "Portföyde / tahsilde"], ["riskli", "Riskli & vadesi geçen"], ["", "Tümü"]];
  const turs = [["", "Alınan + verilen"], ["ALINAN", "Alınan"], ["VERILEN", "Verilen"]];

  root.replaceChildren(
    pageHead("Çek & Senet",
      writable ? h("button", { class: "btn primary", onclick: () => edit(null) }, "➕ Yeni çek / senet") : null,
      h("a", { class: "btn", href: "/api/raporlar/cek?format=csv" }, "⬇️ Excel")),
    h("div", { class: "grid kpis" },
      kpi("Alınan (portföy)", tl(o.alinan.tutar), { sub: `${o.alinan.adet} adet` }),
      kpi("Verilen (ödenecek)", tl(o.verilen.tutar), { sub: `${o.verilen.adet} adet` }),
      kpi("7 gün içinde vade", tl(o.yaklasan7.tutar), { sub: `${o.yaklasan7.adet} adet`, cls: "risk SARI" }),
      kpi("Vadesi geçen", tl(o.vadesiGecen.tutar), { sub: `${o.vadesiGecen.adet} adet`, cls: o.vadesiGecen.adet ? "risk KIRMIZI" : "" }),
      kpi("Karşılıksız / protestolu", tl(o.karsiliksiz.tutar), { sub: `${o.karsiliksiz.adet} adet`, cls: o.karsiliksiz.adet ? "risk KIRMIZI" : "" })),
    h("div", { class: "filters no-print section" },
      h("div", { class: "seg" }, tabs.map(([v, l]) => h("button", { class: query.durum === v ? "on" : "", onclick: () => { query.durum = v; render(root); } }, l))),
      h("div", { class: "seg" }, turs.map(([v, l]) => h("button", { class: query.tur === v ? "on" : "", onclick: () => { query.tur = v; render(root); } }, l)))),
    h("div", { class: "legend" },
      badge("⛔ Karşılıksız / vadesi geçti", "KIRMIZI"), badge("⚠️ 7 gün içinde / riskli", "TURUNCU"),
      badge("⏳ 30 gün içinde", "SARI"), badge("✅ Portföyde", "YESIL"), badge("Kapandı", "GRI")),
    h("div", { class: "card" }, data.satirlar.length ? table([
      { ad: "Vade", k: "due_date", tip: "tarih" },
      { ad: "Durum", k: (c) => badge(c.etiket, c.renk) },
      { ad: "Tür", k: (c) => `${c.type === "ALINAN" ? "Alınan" : "Verilen"} ${c.kind === "SENET" ? "senet" : "çek"}` },
      { ad: "Cari", k: "cari" },
      { ad: "Banka / Seri", k: (c) => [c.bank_name, c.serial_no].filter(Boolean).join(" · ") },
      { ad: "Keşideci", k: "drawer" },
      { ad: "Aşama", k: "durumAdi" },
      { ad: "Tutar", k: "amount", tip: "para" },
      { ad: "", k: (c) => (writable ? actions(c) : "") },
    ], data.satirlar) : h("div", { class: "empty-state" }, "Kayıt yok.")),
  );
}

function actions(c) {
  const open = ["PORTFOYDE", "BANKADA_TAHSILDE"].includes(c.status);
  const set = async (durum, msg) => {
    if (msg && !(await confirmAction(msg))) return;
    await api(`/cekler/${c.id}/durum`, { method: "POST", body: { durum } });
    toast("Durum güncellendi"); refresh();
  };
  return h("div", { class: "btn-row" },
    open && c.type === "ALINAN" ? h("button", { class: "btn sm", onclick: () => set("TAHSIL_EDILDI", "Çek tahsil edildi olarak işaretlensin mi? Banka hareketi otomatik oluşturulur.") }, "✔ Tahsil") : null,
    open && c.type === "VERILEN" ? h("button", { class: "btn sm", onclick: () => set("ODENDI", "Çek ödendi olarak işaretlensin mi? Banka hareketi otomatik oluşturulur.") }, "✔ Ödendi") : null,
    open && c.type === "ALINAN" && c.status === "PORTFOYDE" ? h("button", { class: "btn sm", onclick: () => set("BANKADA_TAHSILDE") }, "🏦 Tahsile ver") : null,
    open && c.type === "ALINAN" ? h("button", { class: "btn sm", onclick: () => set("CIRO_EDILDI", "Çek ciro edildi mi?") }, "↪ Ciro") : null,
    open && c.type === "ALINAN" ? h("button", { class: "btn sm danger", onclick: () => set(c.kind === "SENET" ? "PROTESTOLU" : "KARSILIKSIZ", "Karşılıksız / protestolu olarak işaretlensin mi?") }, "⛔ Karşılıksız") : null,
    h("button", { class: "btn sm", onclick: () => edit(c), "aria-label": "Düzenle" }, "✏️"));
}

async function edit(row) {
  const [contacts, accounts] = await Promise.all([master("cariler"), master("hesaplar")]);
  const r = row ?? { kind: "CEK", type: "ALINAN", currency: "TRY", issue_date: today() };
  formDialog(row ? "Çek / senet düzenle" : "Yeni çek / senet", [
    { ad: "Cins", k: "kind", tip: "select", bos: false, secenek: [["CEK", "Çek"], ["SENET", "Senet"]], deger: r.kind },
    { ad: "Tür", k: "type", tip: "select", bos: false, secenek: [["ALINAN", "Alınan (tahsil edilecek)"], ["VERILEN", "Verilen (ödenecek)"]], deger: r.type },
    { ad: "Tutar", k: "amount", tip: "number", zorunlu: true, deger: r.amount ? String(r.amount).replace(".", ",") : "" },
    { ad: "Vade tarihi", k: "due_date", tip: "date", zorunlu: true, deger: r.due_date },
    { ad: "Düzenleme tarihi", k: "issue_date", tip: "date", deger: r.issue_date },
    { ad: "Cari", k: "contact_id", tip: "select", secenek: opts(contacts), deger: r.contact_id },
    { ad: "Banka", k: "bank_name", deger: r.bank_name },
    { ad: "Şube", k: "branch_name", deger: r.branch_name },
    { ad: "Seri / çek no", k: "serial_no", deger: r.serial_no },
    { ad: "Keşideci (asıl borçlu)", k: "drawer", deger: r.drawer },
    { ad: "Tahsil / ödeme hesabı", k: "account_id", tip: "select", secenek: opts(accounts), deger: r.account_id },
    { ad: "Para birimi", k: "currency", tip: "select", bos: false, secenek: [["TRY", "TL"], ["USD", "USD"], ["EUR", "EUR"]], deger: r.currency },
    { ad: "Riskli olarak işaretle", k: "risk_flag", tip: "check", deger: r.risk_flag },
    { ad: "Not", k: "note", tip: "textarea", wide: true, deger: r.note },
  ], async (v) => {
    const body = { ...v, contact_id: v.contact_id ? +v.contact_id : null, account_id: v.account_id ? +v.account_id : null };
    if (row) await api(`/cekler/${row.id}`, { method: "PUT", body });
    else await api("/cekler", { method: "POST", body });
    toast("Kaydedildi"); refresh();
  });
}
