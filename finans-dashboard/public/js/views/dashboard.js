// Ana Panel: 15 temel gösterge, risk seviyesi, grafikler, kritik uyarılar
import { api } from "../api.js";
import { badge, chart, date, h, kpi, levelBadge, pageHead, short, table, tl } from "../ui.js";

const RISK = {
  YESIL: { ikon: "🟢", ad: "Düşük risk" },
  SARI: { ikon: "🟡", ad: "Dikkat" },
  KIRMIZI: { ikon: "🔴", ad: "Yüksek risk" },
};

export async function render(root) {
  const [d, uyarilar, satis, cekler] = await Promise.all([
    api("/dashboard"),
    api("/uyarilar"),
    api("/satis/analiz", { query: { grup: "ay" } }).catch(() => null),
    api("/cekler", { query: { durum: "acik" } }).catch(() => null),
  ]);
  const k = d.kartlar;
  const w = (x) => h("span", {}, "Tahsilat ", h("b", {}, tl(x.tahsilat)), " · Ödeme ", h("b", {}, tl(x.odeme)), h("br"), "En düşük bakiye ", h("b", {}, tl(x.enDusuk)));
  const neg = (v) => (v < 0 ? "neg" : "");
  const r = RISK[k.risk];

  root.replaceChildren(
    pageHead("Ana Panel", h("button", { class: "btn no-print", onclick: () => window.print() }, "🖨️ PDF / Yazdır")),

    // ── Nakit durumu ──
    h("div", { class: "grid kpis" },
      h("div", { class: `card kpi risk ${k.risk} big` },
        h("div", { class: "label" }, "Risk Seviyesi"),
        h("div", { class: "value" }, h("span", { "aria-hidden": "true" }, r.ikon), r.ad),
        h("ul", {}, k.riskNedenleri.map((n) => h("li", {}, n)))
      ),
      kpi("Toplam Nakit", tl(k.toplamNakit), { cls: neg(k.toplamNakit), sub: "Kasa + banka + POS (TL karşılığı)" }),
      kpi("Bugünkü Kasa", tl(k.bugunkuKasa), { cls: neg(k.bugunkuKasa) }),
      kpi("Banka Bakiyesi", tl(k.bankaBakiyesi), { cls: neg(k.bankaBakiyesi), sub: "Döviz hesapları TCMB kuruyla" }),
      kpi("Bugünkü Tahsilatlar", tl(k.bugunkuTahsilat)),
      kpi("Bugünkü Ödemeler", tl(k.bugunkuOdeme)),
      kpi("Bekleyen Tahsilatlar", tl(k.bekleyenTahsilat), { sub: h("span", {}, "30 gün içinde · gecikmiş ", h("b", { class: "neg-text" }, tl(k.bekleyenTahsilatGeciken))) }),
      kpi("Bekleyen Ödemeler", tl(k.bekleyenOdeme), { sub: h("span", {}, "30 gün içinde · gecikmiş ", h("b", { class: "neg-text" }, tl(k.bekleyenOdemeGeciken))) }),
      kpi("7 Günlük Nakit Durumu", tl(k.nakit7.bakiye), { cls: neg(k.nakit7.bakiye), sub: w(k.nakit7) }),
      kpi("30 Günlük Nakit Durumu", tl(k.nakit30.bakiye), { cls: neg(k.nakit30.bakiye), sub: w(k.nakit30) }),
      kpi("90 Günlük Nakit Projeksiyonu", tl(k.nakit90.bakiye), { cls: neg(k.nakit90.bakiye), sub: w(k.nakit90) }),
      kpi("Kullanılabilir Kredi Limiti", tl(k.kullanilabilirKredi), { sub: "KMH + kredi kartı + rotatif" }),
      kpi("Toplam Borç", tl(k.toplamBorc), { sub: h("span", {}, "Kesinleşmiş ödemeler, verilen çekler, kart borcu ", h("b", {}, tl(k.krediKartiBorcu))) }),
      kpi("Toplam Alacak", tl(k.toplamAlacak), { sub: "Kesinleşmiş alacaklar + portföydeki çek/senet" }),
      kpi("Net İşletme Sermayesi", tl(k.netIsletmeSermayesi), { cls: neg(k.netIsletmeSermayesi), sub: "Nakit + alacak − borç" }),
    ),
  );

  // ── 90 günlük nakit projeksiyonu grafiği ──
  const projCard = h("div", { class: "card section" },
    h("h2", {}, "Nakit Akışı — Önümüzdeki 90 Gün"),
    h("p", { class: "muted small" }, d.nakitAcigiTarihi
      ? `⚠️ Nakit ${date(d.nakitAcigiTarihi)} tarihinde eksiye düşüyor.`
      : "Gün sonu tahmini bakiye. Vadesi hafta sonu / resmi tatile denk gelen ödemeler bir sonraki iş gününe kaydırılmıştır."));
  root.append(projCard);
  const p = d.projeksiyon90;
  chart(projCard, {
    type: "bar",
    labels: p.map((x) => date(x.date).slice(0, 5)),
    datasets: [
      { label: "Gün sonu bakiye", data: p.map((x) => x.balance), type: "line", color: "--series-1", fill: true },
      { label: "Giriş", data: p.map((x) => x.inflow), color: "--series-3" },
      { label: "Çıkış", data: p.map((x) => -x.outflow), color: "--series-2" },
    ],
    height: 360,
  });

  // ── Uyarılar + banka bakiyeleri ──
  const alertCard = h("div", { class: "card" },
    h("h2", {}, `🔔 Kritik Uyarılar (${uyarilar.filter((a) => a.seviye !== "BILGI").length})`),
    h("div", { class: "alert-list" },
      uyarilar.slice(0, 8).map((a) =>
        h("div", { class: `alert ${a.seviye}` }, levelBadge(a.seviye), h("div", { class: "t" }, a.baslik), h("div", { class: "m" }, a.mesaj))
      )
    ),
    h("a", { href: "#/uyarilar", class: "btn sm", style: { marginTop: "12px" } }, "Tüm uyarılar →")
  );
  const bankCard = h("div", { class: "card" }, h("h2", {}, "🏦 Banka Bazında Bakiyeler"));
  chart(bankCard, {
    labels: d.hesaplar.map((a) => a.name),
    datasets: [{ label: "Bakiye (TL)", data: d.hesaplar.map((a) => a.balanceTRY), color: "--series-1" }],
    horizontal: true,
    height: 260,
  });
  bankCard.append(table(
    [{ ad: "Hesap", k: "name" }, { ad: "Bakiye", k: (a) => `${a.balance.toLocaleString("tr-TR", { minimumFractionDigits: 2 })} ${a.currency}` }, { ad: "Kullanılabilir Limit", k: "availableCredit", tip: "para" }],
    d.hesaplar
  ));
  root.append(h("div", { class: "grid cols-2 section" }, alertCard, bankCard));

  // ── Gelir-gider ve satış trendi (12 ay) ──
  if (satis) {
    const trendCard = h("div", { class: "card" }, h("h2", {}, "Satış ve Brüt Kâr — 12 Ay"));
    chart(trendCard, {
      labels: satis.trend.map((t) => t.ay),
      datasets: [
        { label: "Net satış", data: satis.trend.map((t) => t.ciro), color: "--series-1" },
        { label: "Brüt kâr", data: satis.trend.map((t) => t.brutKar), color: "--series-3" },
      ],
    });
    const marginCard = h("div", { class: "card" }, h("h2", {}, "Kârlılık — Brüt Marj %"));
    chart(marginCard, {
      type: "line",
      labels: satis.trend.map((t) => t.ay),
      datasets: [{ label: "Brüt marj %", data: satis.trend.map((t) => t.marj), color: "--series-1" }],
      yFormat: (v) => "%" + v,
    });
    root.append(h("div", { class: "grid cols-2 section" }, trendCard, marginCard));
  }

  // ── Yaklaşan çek/senet vadeleri ──
  if (cekler) {
    const yakin = cekler.satirlar.filter((c) => ["KIRMIZI", "TURUNCU", "SARI"].includes(c.renk)).slice(0, 8);
    root.append(h("div", { class: "card section" },
      h("h2", {}, "🧾 Yaklaşan ve Riskli Çek / Senetler"),
      yakin.length
        ? table([
            { ad: "Vade", k: "due_date", tip: "tarih" },
            { ad: "Tür", k: (c) => `${c.type === "ALINAN" ? "Alınan" : "Verilen"} ${c.kind === "SENET" ? "senet" : "çek"}` },
            { ad: "Cari", k: "cari" },
            { ad: "Durum", k: (c) => badge(c.etiket, c.renk) },
            { ad: "Tutar", k: "amount", tip: "para" },
          ], yakin)
        : h("p", { class: "muted" }, "Önümüzdeki 30 günde vadesi gelen çek/senet yok.")
    ));
  }

  root.append(h("p", { class: "muted small section" }, `Son güncelleme: ${new Date().toLocaleTimeString("tr-TR")} · Kurlar: ${Object.entries(d.kurlar).filter(([c]) => c !== "TRY").map(([c, v]) => `${c} ${v.toLocaleString("tr-TR")}`).join(" · ")} · Grafik değerleri: ${short(1e6)} = milyon TL`));
}
