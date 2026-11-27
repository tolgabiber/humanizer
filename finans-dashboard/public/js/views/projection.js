// Nakit Projeksiyonu: 7 / 15 / 30 / 60 / 90 / 180 / 365 gün, gün sonu tahmini bakiye
import { api } from "../api.js";
import { badge, chart, date, h, kpi, pageHead, table, tl } from "../ui.js";

const PERIODS = [7, 15, 30, 60, 90, 180, 365];
const state = { gun: 90, gecikenDahil: false, siparisHaric: false, tahminHaric: false };

export async function render(root) {
  const p = await api("/projeksiyon", {
    query: { gun: state.gun, gecikenDahil: state.gecikenDahil ? 1 : "", siparisHaric: state.siparisHaric ? 1 : "", tahminHaric: state.tahminHaric ? 1 : "" },
  });

  const seg = h("div", { class: "seg", role: "group", "aria-label": "Projeksiyon süresi" },
    PERIODS.map((g) => h("button", { type: "button", class: g === state.gun ? "on" : "", onclick: () => { state.gun = g; render(root); } }, `${g} gün`)));
  const toggle = (key, label) => h("label", { class: "check" },
    h("input", { type: "checkbox", checked: state[key] || null, onchange: (e) => { state[key] = e.target.checked; render(root); } }), label);

  // Uzun dönemlerde haftalık özetle (okunabilirlik)
  const weekly = state.gun > 60;
  const rows = weekly ? groupWeekly(p.series) : p.series.map((s) => ({ ...s, etiket: date(s.date) }));

  root.replaceChildren(
    pageHead("Nakit Projeksiyonu",
      h("a", { class: "btn no-print", href: `/api/raporlar/nakit-akis?format=csv&gun=${state.gun}` }, "⬇️ Excel"),
      h("button", { class: "btn no-print", onclick: () => window.print() }, "🖨️ PDF")),
    h("div", { class: "filters no-print" }, h("div", { class: "f", style: { flex: "3 1 400px" } }, h("label", {}, "Süre"), seg),
      toggle("gecikenDahil", "Gecikmiş alacakları dahil et"), toggle("siparisHaric", "Siparişleri hariç tut"), toggle("tahminHaric", "Bütçe tahminlerini hariç tut")),
    h("div", { class: "grid kpis" },
      kpi("Bugünkü Nakit", tl(p.startBalance)),
      kpi(`${p.days} Gün Sonra`, tl(p.endBalance), { cls: p.endBalance < 0 ? "neg" : "" }),
      kpi("Beklenen Tahsilat", tl(p.totalIn)),
      kpi("Beklenen Ödeme", tl(p.totalOut)),
      kpi("En Düşük Bakiye", tl(p.minBalance), { cls: p.minBalance < 0 ? "neg" : "", sub: date(p.minDate) }),
      kpi("Nakit Açığı Tarihi", p.firstNegativeDate ? date(p.firstNegativeDate) : "Yok", { cls: p.firstNegativeDate ? "neg" : "", sub: p.firstNegativeDate ? "Bu tarihte bakiye eksiye düşüyor" : "Dönem boyunca nakit pozitif" }),
      kpi("Kullanılabilir Kredi", tl(p.availableCredit)),
      kpi("Ek Finansman İhtiyacı", tl(p.financingNeed), { cls: p.financingNeed > 0 ? "neg" : "", sub: p.creditUseNeeded ? (p.financingNeed > 0 ? "Kredi limitleri yetmiyor" : "Kredi limiti açığı karşılıyor") : "Kredi gerekmiyor" })),
    p.excludedOverdueReceivables > 0 && !state.gecikenDahil
      ? h("div", { class: "info-box section" }, `Temkinli hesap: vadesi geçmiş ${tl(p.excludedOverdueReceivables)} alacak ve vadesi geçmiş alınan çekler tahsil edilecek kabul edilmedi.`)
      : null,
  );

  const chartCard = h("div", { class: "card section" }, h("h2", {}, weekly ? "Haftalık nakit akışı ve hafta sonu bakiyesi" : "Günlük nakit akışı ve gün sonu bakiyesi"));
  root.append(chartCard);
  chart(chartCard, {
    labels: rows.map((r) => r.etiket),
    datasets: [
      { label: weekly ? "Hafta sonu bakiye" : "Gün sonu bakiye", data: rows.map((r) => r.balance), type: "line", color: "--series-1", fill: true },
      { label: "Giriş", data: rows.map((r) => r.inflow), color: "--series-3" },
      { label: "Çıkış", data: rows.map((r) => -r.outflow), color: "--series-2" },
    ],
    height: 380,
  });

  root.append(h("div", { class: "card section" }, h("h2", {}, weekly ? "Haftalık tablo" : "Günlük tablo"),
    table([
      { ad: weekly ? "Hafta" : "Tarih", k: "etiket" },
      { ad: "Not", k: (r) => (r.holiday ? badge(r.holiday, "warn") : r.weekend ? badge("Hafta sonu", "muted") : "") },
      { ad: "Giriş", k: "inflow", tip: "para" },
      { ad: "Çıkış", k: "outflow", tip: "para" },
      { ad: "Bakiye", k: "balance", tip: "para", cls: (r) => (r.balance < 0 ? "neg" : "") },
      { ad: "Hareketler", k: (r) => (r.items?.length ? r.items.slice(0, 4).map((i) => `${i.direction === "GELIR" ? "▲" : "▼"} ${i.label}${i.shifted ? " (kaydırıldı)" : ""}`).join("\n") : "") },
    ], rows.filter((r) => r.inflow || r.outflow || r.holiday))));
}

function groupWeekly(series) {
  const out = [];
  for (let i = 0; i < series.length; i += 7) {
    const chunk = series.slice(i, i + 7);
    out.push({
      etiket: `${date(chunk[0].date)} – ${date(chunk[chunk.length - 1].date).slice(0, 5)}`,
      inflow: chunk.reduce((s, x) => s + x.inflow, 0),
      outflow: chunk.reduce((s, x) => s + x.outflow, 0),
      balance: chunk[chunk.length - 1].balance,
      holiday: chunk.map((x) => x.holiday).filter(Boolean).join(", "),
      items: chunk.flatMap((x) => x.items),
    });
  }
  return out;
}

