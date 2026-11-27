// Giderler: kayıt, fatura/fiş görseli, paylaşım önizlemesi, belge arşivi
import { api } from "../api.js";
import { isManager, refresh } from "../app.js";
import { CATS, badge, date, formDialog, h, infoDialog, kpi, pageHead, table, today, toast, tl2 } from "../ui.js";

export async function render(root) {
  const d = await api("/giderler");
  const mgr = isManager();
  const byCat = {};
  for (const e of d.satirlar) byCat[e.category] = (byCat[e.category] ?? 0) + e.amount;
  root.replaceChildren(
    pageHead("🧾 Giderler", mgr ? h("button", { class: "btn primary", onclick: add }, "➕ Yeni gider") : null),
    h("div", { class: "grid kpis" },
      kpi("Toplam Gider", tl2(d.toplam), { cls: "risk KIRMIZI" }),
      kpi("Kayıt", String(d.satirlar.length)),
      kpi("Belgesi eksik", String(d.satirlar.filter((e) => !e.document_id).length), { cls: d.satirlar.some((e) => !e.document_id) ? "risk SARI" : "" })),
    h("div", { class: "card section" }, h("h2", {}, "Kategoriye göre"),
      h("div", { class: "btn-row" }, Object.entries(byCat).sort((a, b) => b[1] - a[1]).map(([k, v]) => badge(`${CATS[k] ?? k}: ${tl2(v)}`, "info")))),
    h("div", { class: "card section" }, d.satirlar.length ? table([
      { ad: "Tarih", k: "date", tip: "tarih" },
      { ad: "Gider", k: "title" },
      { ad: "Kategori", k: (e) => badge(CATS[e.category] ?? e.category, "info") },
      { ad: "Kim ödedi", k: "paid_by" },
      { ad: "Kasadan", k: (e) => (e.from_cash ? "Evet" : "Hayır") },
      { ad: "Belge", k: (e) => (e.document_id ? h("a", { href: `/api/belge/${e.document_id}`, target: "_blank", rel: "noopener" }, "📎 Görüntüle") : badge("Belge eksik", "warn")) },
      { ad: "Tutar", k: "amount", tip: "para", cls: () => "n neg" },
      { ad: "", k: (e) => h("div", { class: "btn-row" },
          e.shared ? h("button", { class: "btn sm", onclick: () => share(e) }, "➗ Paylaşım") : null,
          mgr && !e.document_id ? h("button", { class: "btn sm", onclick: () => upload(e) }, "📎 Belge ekle") : null,
          mgr ? h("button", { class: "btn sm", onclick: async () => {
            if (!confirm(`"${e.title}" silinsin mi? (Silme kayıt altına alınır)`)) return;
            await api(`/giderler/${e.id}`, { method: "DELETE" }); toast("Silindi"); refresh();
          } }, "🗑️") : null) },
    ], d.satirlar) : h("div", { class: "empty-state" }, "Gider kaydı yok.")),
  );
}

function add() {
  formDialog("➕ Yeni gider", [
    { ad: "Gider başlığı", k: "title", zorunlu: true, wide: true, ipucu: "Örn: Merdiven temizliği" },
    { ad: "Kategori", k: "category", tip: "select", bos: false, secenek: Object.entries(CATS), deger: "TEMIZLIK" },
    { ad: "Tutar (TL)", k: "amount", tip: "number", zorunlu: true },
    { ad: "Tarih", k: "date", tip: "date", deger: today() },
    { ad: "Kim ödedi", k: "paid_by", deger: "Yönetici" },
    { ad: "Fatura / fiş görseli", k: "belge", tip: "file", ipucu: "Fotoğraf veya PDF, en fazla 1,5 MB" },
    { ad: "Dükkan katsayısı (paylaşımda)", k: "shop_multiplier", tip: "number", deger: "2" },
    { ad: "Açıklama", k: "description", tip: "textarea", wide: true },
    { ad: "Kasadan ödendi", k: "from_cash", tip: "check", deger: true },
    { ad: "Dairelere paylaştırılacak", k: "shared", tip: "check", deger: true },
  ], async (v) => {
    const f = new FormData();
    for (const [k, x] of Object.entries(v)) if (x !== null && x !== "" && !(k === "belge" && !x) && !((k === "from_cash" || k === "shared") && !x)) f.append(k, x);
    await api("/giderler", { method: "POST", body: f });
    toast("Gider kaydedildi"); refresh();
  });
}

function upload(e) {
  formDialog(`📎 ${e.title} — belge ekle`, [{ ad: "Fatura / fiş", k: "belge", tip: "file", zorunlu: true }], async (v) => {
    const f = new FormData(); f.append("belge", v.belge);
    await api(`/giderler/${e.id}/belge`, { method: "POST", body: f });
    toast("Belge eklendi"); refresh();
  });
}

async function share(e) {
  const rows = await api(`/giderler/${e.id}/paylasim`);
  infoDialog(`➗ ${e.title} — paylaşım (${date(e.date)})`, h("div", {},
    h("p", {}, `Toplam ${tl2(e.amount)}, katsayılara göre paylaştırıldığında:`),
    table([{ ad: "Bölüm", k: "bolum" }, { ad: "Kişi", k: "ad" }, { ad: "Düşen pay", k: "pay", tip: "para" }], rows, { cards: false })));
}
