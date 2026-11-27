// Yapay Zeka Analizi: bulgular, risk puanları, tahsilat hedefleri, masraf önerileri
import { api } from "../api.js";
import { badge, date, h, kpi, levelBadge, pageHead, table, tl, toast } from "../ui.js";

const SCORE = { DUSUK: "Düşük", ORTA: "Orta", YUKSEK: "Yüksek" };

export async function render(root, force = false) {
  const a = await api("/analiz", { query: { yenile: force ? 1 : "" } });
  const m = a.metrikler;
  const scoreCol = { ad: "Risk puanı", k: (r) => badge(`${r.puan} · ${SCORE[r.seviye]}`, r.seviye) };

  root.replaceChildren(
    pageHead("Yapay Zeka Finans Analizi",
      h("button", { class: "btn no-print", onclick: async () => { await render(root, true); toast("Analiz yenilendi"); } }, "🔄 Yeniden analiz et"),
      h("button", { class: "btn no-print", onclick: () => window.print() }, "🖨️ PDF")),
    h("div", { class: "card", style: { borderLeft: "6px solid var(--series-1)" } },
      h("h2", {}, "🤖 Yönetici özeti"),
      h("p", { style: { whiteSpace: "pre-line", fontSize: "1.05rem", fontWeight: 600, margin: 0 } }, a.aiOzet.metin),
      h("p", { class: "muted small" }, `Kaynak: ${a.aiOzet.kaynak === "workers-ai" ? "Cloudflare Workers AI" : "Kural tabanlı finans motoru"} · ${new Date(a.olusturma).toLocaleString("tr-TR")}`)),
    h("div", { class: "grid kpis section" },
      kpi("Nakit açığı tarihi", m.nakitAcigiTarihi ? date(m.nakitAcigiTarihi) : "Öngörülmüyor", { cls: m.nakitAcigiTarihi ? "neg" : "", sub: "365 günlük projeksiyon" }),
      kpi("Finansman ihtiyacı", tl(m.finansmanIhtiyaci), { sub: `En düşük bakiye ${date(m.enDusukTarih)}` }),
      kpi("Limit üstü ek finansman", tl(m.ekFinansman), { cls: m.ekFinansman > 0 ? "neg" : "", sub: `Kullanılabilir limit ${tl(m.kullanilabilirKredi)}` }),
      kpi("Alacak tahsil süresi (DSO)", `${m.dso} gün`, { sub: "Alacak / günlük ortalama satış" }),
      kpi("Cari oran", m.cariOran.toLocaleString("tr-TR"), { cls: m.cariOran < 1 ? "neg" : "", sub: "Hedef ≥ 1,5" }),
      kpi("Nakit oranı", m.nakitOrani.toLocaleString("tr-TR"), { sub: "Hedef ≥ 0,2" })),
    h("div", { class: "card section" }, h("h2", {}, "Tespitler ve öneriler"),
      h("div", { class: "alert-list" }, a.bulgular.map((f) =>
        h("div", { class: `alert ${f.seviye}` }, levelBadge(f.seviye), h("div", { class: "t" }, f.baslik), h("div", { class: "m" }, f.aciklama), f.oneri ? h("div", { class: "o" }, "💡 " + f.oneri) : null)))),
  );

  if (a.krediDonemleri.length) {
    root.append(h("div", { class: "card section" }, h("h2", {}, "🏦 Kredi kullanılması gereken dönemler"),
      table([{ ad: "Başlangıç", k: "bas", tip: "tarih" }, { ad: "Bitiş", k: "bit", tip: "tarih" }, { ad: "En düşük bakiye", k: "enDusuk", tip: "para" }], a.krediDonemleri)));
  }

  root.append(
    h("div", { class: "grid cols-2 section" },
      h("div", { class: "card" }, h("h2", {}, "📞 Tahsilatı hızlandırılması gereken müşteriler"),
        a.tahsilatHedefleri.length ? table([
          { ad: "Müşteri", k: "ad" }, scoreCol,
          { ad: "Geciken", k: "gecikenTutar", tip: "para" },
          { ad: "Öneri", k: "oneri" },
        ], a.tahsilatHedefleri) : h("p", { class: "muted" }, "Gecikmiş alacak yok.")),
      h("div", { class: "card" }, h("h2", {}, "✂️ Masraf azaltılabilecek kalemler"),
        a.masrafOnerileri.length ? table([
          { ad: "Kalem", k: "kategori" },
          { ad: "Aylık ortalama", k: "aylikOrtalama", tip: "para" },
          { ad: "Artış (son 3 ay)", k: "artis", tip: "yuzde", cls: (r) => (r.artis > 5 ? "neg" : "") },
          { ad: "%15 tasarruf (yıllık)", k: "tasarrufPotansiyeli", tip: "para" },
        ], a.masrafOnerileri) : h("p", { class: "muted" }, "Öne çıkan masraf artışı yok."))),
    h("div", { class: "grid cols-2 section" },
      h("div", { class: "card" }, h("h2", {}, "👥 Müşteri risk puanları"),
        table([{ ad: "Müşteri", k: "ad" }, scoreCol, { ad: "Açık bakiye", k: "acikTutar", tip: "para" }, { ad: "Gerekçe", k: (r) => r.gerekce.join(", ") }], a.musteriRisk)),
      h("div", { class: "card" }, h("h2", {}, "🏭 Tedarikçi risk puanları"),
        table([{ ad: "Tedarikçi", k: "ad" }, scoreCol, { ad: "Açık borç", k: "acikTutar", tip: "para" }, { ad: "Gerekçe", k: (r) => r.gerekce.join(", ") }], a.tedarikciRisk))),
    h("p", { class: "muted small section" }, "Risk puanı 0 (güvenli) ile 100 (çok riskli) arasındadır. Analiz her veri değişikliğinde ve her sabah otomatik yenilenir. Bu ekran karar desteği içindir; kredi ve hukuki kararlarda mali müşavir / avukat görüşü alınmalıdır."),
  );
}
