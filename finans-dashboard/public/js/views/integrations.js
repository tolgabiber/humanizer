// Entegrasyon: Excel/CSV, banka ekstresi, Logo/Mikro/Netsis/ETA/Nebim/Paraşüt, Google Sheets, e-Fatura
import { api } from "../api.js";
import { badge, h, master, pageHead, table, toast } from "../ui.js";

export async function render(root) {
  const [adapters, accounts] = await Promise.all([api("/entegrasyon/adaptorler"), master("hesaplar")]);
  const result = h("div", { class: "section" });

  const adapterSel = h("select", { id: "i-adaptor" }, adapters.map((a) => h("option", { value: a.id }, a.ad)));
  const accountSel = h("select", { id: "i-hesap" }, h("option", { value: "" }, "— Hesap seçmeden —"), accounts.map((a) => h("option", { value: a.id }, a.name)));
  const hint = h("span", { class: "hint" });
  const showHint = () => { hint.textContent = adapters.find((a) => a.id === adapterSel.value)?.aciklama ?? ""; };
  adapterSel.addEventListener("change", showHint); showHint();
  const file = h("input", { type: "file", accept: ".csv,.txt", id: "i-file" });
  const sheetUrl = h("input", { type: "url", placeholder: "https://docs.google.com/spreadsheets/d/…", id: "i-url" });

  const readFile = (f) => new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => {
      const buf = new Uint8Array(r.result);
      // Excel'in Türkçe CSV'leri çoğu zaman Windows-1254 kodludur; UTF-8 değilse ona göre çöz
      let text = new TextDecoder("utf-8").decode(buf);
      if (text.includes("�")) text = new TextDecoder("windows-1254").decode(buf);
      res(text);
    };
    r.onerror = rej;
    r.readAsArrayBuffer(f);
  });

  async function run(preview, source) {
    try {
      let body = { adaptor: adapterSel.value, hesap_id: accountSel.value ? +accountSel.value : undefined, onizleme: preview };
      let path = "/entegrasyon/aktar";
      if (source === "sheets") { path = "/entegrasyon/google-sheets"; body.url = sheetUrl.value; }
      else {
        if (!file.files[0]) return toast("Önce bir CSV dosyası seçin.", true);
        body.icerik = await readFile(file.files[0]);
      }
      const r = await api(path, { method: "POST", body });
      if (preview) {
        result.replaceChildren(h("div", { class: "card" },
          h("h2", {}, "Önizleme"),
          h("p", {}, `Toplam ${r.toplam} satır · geçerli `, h("b", {}, String(r.gecerli)), ` · hatalı ${r.hatali.length}`),
          h("p", { class: "muted small" }, "Eşleşen kolonlar: " + Object.entries(r.kolonlar).map(([k, v]) => `${k} ← "${v}"`).join(", ")),
          table([
            { ad: "Satır", k: "satir" }, { ad: "Tarih", k: "date", tip: "tarih" },
            { ad: "Yön", k: (x) => badge(x.direction === "GELIR" ? "▲ Giriş" : "▼ Çıkış", x.direction === "GELIR" ? "good" : "serious") },
            { ad: "Durum", k: (x) => (x.status === "BEKLIYOR" ? "Vadeli" : "Gerçekleşti") },
            { ad: "Cari", k: "contact" }, { ad: "Açıklama", k: "description" }, { ad: "Tutar", k: "amount", tip: "para" },
          ], r.ornek),
          r.hatali.length ? h("div", { class: "error-box section" }, r.hatali.map((x) => `Satır ${x.satir}: ${x.hata}`).join(" · ")) : null,
          h("div", { class: "btn-row section" }, h("button", { class: "btn primary", onclick: () => run(false, source) }, `✔ ${r.gecerli} kaydı aktar`))));
      } else {
        result.replaceChildren(h("div", { class: "info-box" }, `Aktarım tamamlandı: ${r.eklenen} kayıt eklendi, ${r.mukerrerAtlandi} mükerrer kayıt atlandı, ${r.hatali} hatalı satır.`));
        toast("Aktarım tamamlandı");
      }
    } catch (e) { toast(e.message, true); }
  }

  const xmlFile = h("input", { type: "file", accept: ".xml", id: "i-xml" });
  async function runXml(preview) {
    if (!xmlFile.files[0]) return toast("Önce XML dosyası seçin.", true);
    try {
      const xml = await xmlFile.files[0].text();
      const r = await api("/entegrasyon/efatura", { method: "POST", body: { xml, onizleme: preview } });
      const doc = preview ? r : r.belge;
      result.replaceChildren(h("div", { class: "card" },
        h("h2", {}, doc.tur === "IRSALIYE" ? "e-İrsaliye" : doc.profil === "EARSIVFATURA" ? "e-Arşiv Fatura" : "e-Fatura"),
        table([{ ad: "Alan", k: 0 }, { ad: "Değer", k: 1 }], [
          ["Belge no", doc.belgeNo], ["Tarih", doc.tarih], ["Vade", doc.vade ?? "—"], ["Satıcı", `${doc.saticiAd ?? ""} (${doc.saticiVkn ?? "—"})`],
          ["Alıcı", `${doc.aliciAd ?? ""} (${doc.aliciVkn ?? "—"})`], ["Tutar", `${doc.tutar.toLocaleString("tr-TR")} ${doc.doviz}`], ["KDV", doc.kdv.toLocaleString("tr-TR")], ["Sipariş ref.", doc.siparisNo ?? "—"],
        ], { cards: false }),
        preview ? h("button", { class: "btn primary section", onclick: () => runXml(false) }, "✔ Kaydet") : h("div", { class: "info-box section" }, r.yon ?? (r.siparisGuncellendi ? "Sipariş teslim edildi olarak güncellendi." : "Eşleşen sipariş bulunamadı."))));
      if (!preview) toast("Belge işlendi");
    } catch (e) { toast(e.message, true); }
  }

  root.replaceChildren(
    pageHead("Entegrasyon", h("a", { class: "btn", href: "/api/entegrasyon/sablon" }, "⬇️ Excel şablonu")),
    h("div", { class: "grid cols-2" },
      h("div", { class: "card" }, h("h2", {}, "📄 Excel / CSV · Banka · ERP aktarımı"),
        h("div", { class: "form", style: { gridTemplateColumns: "1fr" } },
          h("div", { class: "field" }, h("label", { for: "i-adaptor" }, "Kaynak"), adapterSel, hint),
          h("div", { class: "field" }, h("label", { for: "i-hesap" }, "İşlenecek hesap"), accountSel),
          h("div", { class: "field" }, h("label", { for: "i-file" }, "CSV dosyası"), file, h("span", { class: "hint" }, "Excel'de: Dosya → Farklı Kaydet → CSV (noktalı virgülle ayrılmış)")),
          h("div", { class: "btn-row" }, h("button", { class: "btn primary", onclick: () => run(true, "file") }, "👁️ Önizle")))),
      h("div", { class: "card" }, h("h2", {}, "📊 Google Sheets"),
        h("div", { class: "form", style: { gridTemplateColumns: "1fr" } },
          h("div", { class: "field" }, h("label", { for: "i-url" }, "Tablo bağlantısı"), sheetUrl, h("span", { class: "hint" }, "Google Sheets → Dosya → Paylaş → Web'de yayınla → CSV. Yukarıdaki kaynak ve hesap seçimi kullanılır.")),
          h("div", { class: "btn-row" }, h("button", { class: "btn primary", onclick: () => run(true, "sheets") }, "👁️ Önizle"))),
        h("h2", { class: "section" }, "🧾 e-Fatura · e-Arşiv · e-İrsaliye"),
        h("div", { class: "form", style: { gridTemplateColumns: "1fr" } },
          h("div", { class: "field" }, h("label", { for: "i-xml" }, "UBL-TR XML dosyası"), xmlFile, h("span", { class: "hint" }, "GİB portalı veya entegratörden indirilen XML. Gelen fatura → bekleyen ödeme, kestiğiniz fatura → bekleyen tahsilat. İrsaliye siparişi 'teslim edildi' yapar.")),
          h("div", { class: "btn-row" }, h("button", { class: "btn primary", onclick: () => runXml(true) }, "👁️ Önizle"))))),
    result,
    h("div", { class: "card section" }, h("h2", {}, "Desteklenen sistemler"),
      table([{ ad: "Sistem", k: "kaynak" }, { ad: "Aktarım", k: "ad" }, { ad: "Beklenen dosya", k: "aciklama" }], adapters),
      h("p", { class: "muted small" }, "Kolon adları otomatik tanınır (Tarih, Tutar, Borç, Alacak, Vade, Cari Ünvanı, Evrak No…). Aynı tarih + tutar + belge no ile tekrar yüklenen satırlar mükerrer sayılıp atlanır. Doğrudan API bağlantısı (Logo REST, Paraşüt API, banka API'leri) için src/lib/importers.ts içindeki adaptör yapısı kullanılır.")),
  );
}
