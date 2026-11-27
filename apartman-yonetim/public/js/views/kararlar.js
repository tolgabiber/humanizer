// Kararlar: liste, yeni karar, oylama, yeter sayısı kontrolü, tutanak (PDF), WhatsApp duyurusu
import { api } from "../api.js";
import { isManager, refresh } from "../app.js";
import { badge, date, formDialog, h, legalNotice, pageHead, today, toast, waLink } from "../ui.js";

const OY = { KABUL: "Kabul", RET: "Ret", CEKIMSER: "Çekimser", KATILMADI: "Katılmadı" };

export async function render(root, id) {
  if (id) return detail(root, Number(id));
  const list = await api("/kararlar");
  root.replaceChildren(
    pageHead("📋 Apartman Kararları", isManager() ? h("button", { class: "btn primary", onclick: () => edit(null) }, "➕ Yeni karar") : null),
    legalNotice(),
    list.length ? h("div", { class: "grid", style: { gap: "12px" } }, list.map((d) =>
      h("a", { class: "card", href: `#/kararlar/${d.id}`, style: { textDecoration: "none", color: "inherit" } },
        h("h2", { style: { margin: 0, color: "var(--accent)" } }, d.title),
        h("p", { class: "muted", style: { margin: "4px 0 10px" } }, date(d.date)),
        h("div", { class: "btn-row" },
          badge(d.meeting_type === "OLAGAN" ? "Olağan" : "Olağanüstü", "info"),
          badge(`${d.kabul}/${d.toplam} kabul`, d.kabul * 2 > d.toplam ? "good" : "warn"),
          d.notary_required ? badge("⚖️ Noter gerekebilir", "warn") : null,
          d.bank_required ? badge("🏦 Banka işlemi", "info") : null,
          d.whatsapp_sent ? badge("Duyuruldu", "good") : badge("Duyuru gönderilmedi", "crit"),
          d.manager_signed ? badge("İmzalı", "good") : badge("İmza bekliyor", "warn"))))) : h("div", { class: "empty-state" }, "Kayıtlı karar yok."),
  );
}

async function detail(root, id) {
  const d = await api(`/kararlar/${id}`);
  const y = d.yeterSayi;
  const mgr = isManager();
  const votes = {};
  root.replaceChildren(
    h("div", { class: "btn-row no-print", style: { marginBottom: "12px" } },
      h("a", { class: "btn", href: "#/kararlar" }, "← Kararlar"),
      h("button", { class: "btn primary", onclick: () => window.print() }, "🖨️ Tutanağı PDF yap / yazdır"),
      mgr ? h("button", { class: "btn", onclick: () => edit(d) }, "✏️ Düzenle") : null),
    h("div", { class: "belge" },
      h("h1", {}, "APARTMAN KAT MALİKLERİ KURULU KARAR TUTANAĞI"),
      h("div", { class: "no" }, `${d.meeting_type === "OLAGAN" ? "Olağan" : "Olağanüstü"} toplantı — ${date(d.date)} — Karar No: ${d.id}`),
      h("h2", {}, d.title),
      h("p", { style: { whiteSpace: "pre-wrap", fontSize: "1.1rem", lineHeight: 1.7 } }, d.text),
      h("div", { class: "grid kpis" },
        h("div", { class: "card kpi" }, h("div", { class: "label" }, "Katılan"), h("div", { class: "value" }, `${y.katilan}/${y.toplam}`)),
        h("div", { class: "card kpi risk YESIL" }, h("div", { class: "label" }, "Kabul"), h("div", { class: "value" }, String(y.kabul))),
        h("div", { class: "card kpi risk KIRMIZI" }, h("div", { class: "label" }, "Ret"), h("div", { class: "value" }, String(y.ret))),
        h("div", { class: "card kpi risk SARI" }, h("div", { class: "label" }, "Çekimser"), h("div", { class: "value" }, String(y.cekimser)))),
      !y.toplantiYeterli ? h("div", { class: "kritik-kutu" }, `⚠️ Toplantı yeter sayısı eksik olabilir: katılım ${y.katilan}/${y.toplam}. KMK m.30'a göre kurul, kat maliklerinin sayı ve arsa payı çoğunluğuyla toplanır.`)
        : !y.kararYeterli ? h("div", { class: "kritik-kutu" }, `⚠️ Karar yeter sayısı eksik olabilir: kabul oyu (${y.kabul}) katılanların çoğunluğunu sağlamıyor.`)
          : h("div", { class: "iyi-kutu" }, "✅ Sayı çoğunluğuna göre toplantı ve karar yeter sayısı sağlanmış görünüyor."),
      y.arsaPayiKontrol === "GIRILMEDI" ? h("div", { class: "hukuki" }, "⚖️ Arsa payları girilmediği için arsa payı çoğunluğu kontrol edilemedi. Daireler ekranından tapudaki arsa paylarını girebilirsiniz.") : null,
      h("div", { class: "hukuki" }, `⚖️ Yönetim planı değişikliği gibi bazı kararlar beşte dört (4/5) çoğunluk, bazıları oybirliği gerektirir. Bu kararda kabul oranı: ${y.kabul}/${y.toplam}${y.dortteBes ? " (4/5 sağlanıyor)" : " (4/5 sağlanmıyor)"}.`),
      d.notary_required ? h("div", { class: "hukuki" }, "📜 Bu karar için noter işlemi gerekebilir (karar defteri onayı, vekaletname vb.). İşlem öncesi noterden teyit alınız.") : null,
      d.bank_required ? h("div", { class: "hukuki" }, "🏦 Bu karar banka işlemi gerektirebilir. Bankadan gerekli belgeleri (karar örneği, imza sirküleri) öğreniniz.") : null,
      d.legal_note ? h("div", { class: "hukuki" }, `⚖️ Hukuki not: ${d.legal_note}`) : null,
      h("h3", { class: "section" }, "Oylar"),
      h("div", { class: "table-wrap" }, h("table", { class: "data" },
        h("thead", {}, h("tr", {}, h("th", {}, "Bölüm"), h("th", {}, "Kat maliki"), h("th", {}, "Oy"), h("th", { class: "print-only" }, "İmza"))),
        h("tbody", {}, d.oylar.map((v) => h("tr", {},
          h("td", {}, v.bolum), h("td", {}, v.malik ?? "—"),
          h("td", {}, mgr ? (() => {
            const s = h("select", { class: "no-print", style: { minHeight: "44px", fontSize: "1rem", borderRadius: "10px" } }, Object.entries(OY).map(([k, l]) => h("option", { value: k }, l)));
            s.value = v.vote; s.addEventListener("change", () => { votes[v.unit_id] = s.value; });
            return h("span", {}, s, h("span", { class: "print-only" }, OY[v.vote]));
          })() : OY[v.vote]),
          h("td", { class: "print-only" }, " ")))))),
      mgr ? h("button", { class: "btn primary no-print", style: { marginTop: "12px" }, onclick: async () => {
        await api(`/kararlar/${id}/oylar`, { method: "PUT", body: { oylar: votes } }); toast("Oylar kaydedildi"); refresh();
      } }, "💾 Oyları kaydet") : null,
      h("div", { class: "imza" }, h("div", {}, "Yönetici", h("br"), d.manager_signed ? "✅ İmzalandı" : ""), h("div", {}, "Denetçi"), h("div", {}, "Kat maliki temsilcisi"))),
    mgr ? h("div", { class: "card section no-print" },
      h("h2", {}, "💬 WhatsApp karar duyurusu"),
      d.whatsapp_sent ? badge("✅ Paylaşıldı olarak işaretli", "good") : badge("Henüz paylaşılmadı", "warn"),
      h("textarea", { readonly: true, rows: 5, style: { width: "100%", marginTop: "10px", fontSize: "1rem", padding: "12px", borderRadius: "12px" } }, d.duyuru),
      h("div", { class: "hukuki" }, "🔒 KVKK: Toplu duyuruda kişisel borç bilgisi veya kişisel veri paylaşmayınız."),
      h("div", { class: "btn-row" },
        h("a", { class: "btn primary", href: waLink(null, d.duyuru), target: "_blank", rel: "noopener" }, "📲 WhatsApp'ta paylaş"),
        h("button", { class: "btn", onclick: async () => { await api(`/kararlar/${id}/duyuruldu`, { method: "POST", body: { metin: d.duyuru } }); toast("İşaretlendi"); refresh(); } }, "✅ Paylaşıldı olarak işaretle"),
        h("button", { class: "btn danger", onclick: async () => {
          if (!confirm("Bu karar ve oyları silinsin mi? (Silme kayıt altına alınır)")) return;
          await api(`/kararlar/${id}`, { method: "DELETE" }); toast("Silindi"); location.hash = "#/kararlar";
        } }, "🗑️ Kararı sil"))) : null,
    legalNotice(),
  );
}

function edit(d) {
  formDialog(d ? "✏️ Kararı düzenle" : "➕ Yeni karar", [
    { ad: "Karar başlığı", k: "title", zorunlu: true, wide: true, deger: d?.title },
    { ad: "Karar tarihi", k: "date", tip: "date", zorunlu: true, deger: d?.date ?? today() },
    { ad: "Toplantı türü", k: "meeting_type", tip: "select", bos: false, secenek: [["OLAGAN", "Olağan toplantı"], ["OLAGANUSTU", "Olağanüstü toplantı"]], deger: d?.meeting_type ?? "OLAGAN" },
    { ad: "Karar metni", k: "text", tip: "textarea", zorunlu: true, wide: true, deger: d?.text },
    { ad: "Hukuki not (KMK açısından)", k: "legal_note", tip: "textarea", wide: true, deger: d?.legal_note, ipucu: "Örn: KMK m.20 ortak gider yükümlülüğü" },
    { ad: "Noter işlemi gerekebilir", k: "notary_required", tip: "check", deger: !!d?.notary_required },
    { ad: "Banka işlemi gerekebilir", k: "bank_required", tip: "check", deger: !!d?.bank_required },
    { ad: "Yönetici imzaladı", k: "manager_signed", tip: "check", deger: !!d?.manager_signed },
  ], async (v) => {
    const body = { ...v, notary_required: !!v.notary_required, bank_required: !!v.bank_required, manager_signed: !!v.manager_signed };
    if (d) { await api(`/kararlar/${d.id}`, { method: "PUT", body }); toast("Kaydedildi"); refresh(); }
    else { const r = await api("/kararlar", { method: "POST", body }); toast("Karar oluşturuldu; şimdi oyları girin"); location.hash = `#/kararlar/${r.id}`; }
  });
}
