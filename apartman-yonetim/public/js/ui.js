// ═══════════════════════════════════════════════════════════════════
// Arayüz yardımcıları
// h(): güvenli eleman üretici — metinler her zaman textContent ile basılır
// (cari adı, açıklama gibi kullanıcı verileri HTML olarak yorumlanmaz).
// ═══════════════════════════════════════════════════════════════════

export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === "class") el.className = v;
    else if (k === "style" && typeof v === "object") Object.assign(el.style, v);
    else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v);
    else if (k === "dataset") Object.assign(el.dataset, v);
    else if (v === true) el.setAttribute(k, "");
    else el.setAttribute(k, v);
  }
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

// ── Biçimlendirme (Türkçe) ───────────────────────────────────────
const tlFmt = new Intl.NumberFormat("tr-TR", { style: "currency", currency: "TRY", maximumFractionDigits: 0 });
const tl2Fmt = new Intl.NumberFormat("tr-TR", { style: "currency", currency: "TRY", minimumFractionDigits: 2 });
const numFmt = new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 2 });
export const tl = (n) => (n === null || n === undefined || n === "" ? "—" : tlFmt.format(n));
export const tl2 = (n) => (n === null || n === undefined ? "—" : tl2Fmt.format(n));
export const num = (n) => (n === null || n === undefined ? "—" : numFmt.format(n));
export const money = (n, cur = "TRY") =>
  cur === "TRY" ? tl2(n) : new Intl.NumberFormat("tr-TR", { style: "currency", currency: cur }).format(n);
/** Kısa gösterim: 1,2 Mn ₺ / 850 B ₺ (grafik ekseni) */
export const short = (n) => {
  const a = Math.abs(n);
  if (a >= 1e6) return (n / 1e6).toLocaleString("tr-TR", { maximumFractionDigits: 1 }) + " Mn";
  if (a >= 1e3) return (n / 1e3).toLocaleString("tr-TR", { maximumFractionDigits: 0 }) + " B";
  return String(Math.round(n));
};
/** "1.234,56" (Türkçe) veya "1234.56" girişini sayıya çevirir. */
export function parseNum(s) {
  let v = String(s ?? "").trim().replace(/\s|₺|TL/gi, "");
  if (v === "") return null;
  if (v.includes(",")) v = v.replace(/\./g, "").replace(",", ".");
  else if ((v.match(/\./g) ?? []).length > 1) v = v.replace(/\./g, "");
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : null;
}
export const date = (d) => (d ? d.slice(0, 10).split("-").reverse().join(".") : "—");
export const dateLong = (d) =>
  d ? new Date(d + "T00:00:00").toLocaleDateString("tr-TR", { day: "numeric", month: "long", year: "numeric", weekday: "long" }) : "—";
export const monthName = (ym) => new Date(ym + "-01T00:00:00").toLocaleDateString("tr-TR", { month: "long", year: "numeric" });
export const today = () => new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10);

export const METHODS = { NAKIT: "Nakit", BANKA: "Banka", FAST_EFT: "FAST / EFT", ELDEN: "Elden", DIGER: "Diğer" };
export const AYLAR = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];
export const CATS = { TEMIZLIK: "Temizlik", ELEKTRIK: "Elektrik", SU: "Su", ASANSOR: "Asansör", BAKIM_ONARIM: "Bakım-Onarım", YONETIM: "Yönetim", NOTER: "Noter", BANKA_MASRAFI: "Banka Masrafı", HUKUKI: "Hukuki Gider", DIGER: "Diğer" };

/** Her hukuki ekranda sabit duran uyarı */
export const legalNotice = () => h("div", { class: "hukuki" }, "⚖️ Bu ekran hukuki bilgilendirme amaçlıdır. Kesin işlem öncesi avukat, mali müşavir veya ilgili kurumdan görüş alınmalıdır.");

/** wa.me bağlantısı (telefon yoksa kişi seçerek paylaşım) */
export function waLink(phone, text) {
  let p = String(phone ?? "").replace(/\D/g, "");
  if (p.startsWith("0")) p = "9" + p;
  if (p.length === 10) p = "90" + p;
  return p.length >= 11 ? `https://wa.me/${p}?text=${encodeURIComponent(text)}` : `https://wa.me/?text=${encodeURIComponent(text)}`;
}
export const LEVEL_ICON = { KRITIK: "⛔", UYARI: "⚠️", BILGI: "ℹ️", IYI: "✅" };
export const LEVEL_TEXT = { KRITIK: "Kritik", UYARI: "Uyarı", BILGI: "Bilgi", IYI: "İyi" };

// ── Bileşenler ───────────────────────────────────────────────────
export function pageHead(title, ...actions) {
  return h("div", { class: "page-head" }, h("h1", {}, title), ...actions);
}

export function kpi(label, value, { sub, cls = "", title } = {}) {
  return h("div", { class: `card kpi ${cls}`, title }, h("div", { class: "label" }, label), h("div", { class: "value" }, value), sub ? h("div", { class: "sub" }, sub) : null);
}

export function badge(text, cls) {
  return h("span", { class: `badge b-${cls}` }, text);
}

export function levelBadge(level) {
  return badge(`${LEVEL_ICON[level] ?? ""} ${LEVEL_TEXT[level] ?? level}`, level);
}

export function loading() {
  return h("div", { class: "loading" }, "Yükleniyor…");
}

export function empty(text = "Kayıt bulunamadı.") {
  return h("div", { class: "empty-state" }, text);
}

let toastTimer;
export function toast(msg, isErr = false) {
  document.querySelector(".toast")?.remove();
  const t = h("div", { class: `toast ${isErr ? "err" : ""}`, role: "status" }, msg);
  document.body.append(t);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.remove(), isErr ? 6000 : 3000);
}

/**
 * Tablo: kolon = { ad, k (alan adı veya fonksiyon), tip: "para"|"sayi"|"tarih"|"yuzde", cls(row) }
 * Mobilde otomatik kart görünümüne geçer (data-label).
 */
export function table(columns, rows, { footer, cards = true, onRow } = {}) {
  const val = (c, r) => (typeof c.k === "function" ? c.k(r) : r[c.k]);
  const fmt = (c, v) => {
    if (v instanceof Node) return v;
    if (v === null || v === undefined || v === "") return "";
    if (c.tip === "para") return tl2(v);
    if (c.tip === "sayi") return num(v);
    if (c.tip === "tarih") return date(v);
    if (c.tip === "yuzde") return "%" + num(v);
    return String(v);
  };
  const isNum = (c) => ["para", "sayi", "yuzde"].includes(c.tip);
  return h("div", { class: "table-wrap" },
    h("table", { class: `data ${cards ? "cards" : ""}` },
      h("thead", {}, h("tr", {}, columns.map((c) => h("th", { class: isNum(c) ? "n" : "" }, c.ad)))),
      h("tbody", {}, rows.map((r) =>
        h("tr", { onclick: onRow ? () => onRow(r) : null, style: onRow ? { cursor: "pointer" } : null },
          columns.map((c) => {
            const v = val(c, r);
            const extra = c.cls ? c.cls(r, v) : isNum(c) && typeof v === "number" && v < 0 ? "neg" : "";
            return h("td", { class: `${isNum(c) ? "n" : ""} ${extra ?? ""}`, "data-label": c.ad }, fmt(c, v));
          })
        )
      )),
      footer ? h("tfoot", {}, h("tr", {}, columns.map((c, i) => h("td", { class: isNum(c) ? "n" : "", "data-label": c.ad }, footer[i] === null || footer[i] === undefined ? "" : fmt(c, footer[i]))))) : null
    )
  );
}

// ── Modal form ───────────────────────────────────────────────────
/**
 * fields: [{ ad, k, tip: "text"|"number"|"date"|"select"|"textarea"|"check", secenek: [[v, label]], zorunlu, wide, ipucu, deger }]
 * Kaydet'e basınca onSubmit(values) çağrılır; hata fırlatırsa modal açık kalır.
 */
export function formDialog(title, fields, onSubmit, { submitText = "Kaydet", extra } = {}) {
  const dlg = h("dialog", { "aria-label": title });
  const inputs = {};
  const err = h("div", { class: "error-box hidden", role: "alert" });
  const body = h("div", { class: "dlg-body" }, err, h("div", { class: "form" },
    fields.map((f) => {
      const id = "f-" + f.k;
      let input;
      if (f.tip === "select") {
        input = h("select", { id }, (f.bos !== false ? [h("option", { value: "" }, f.bos ?? "— Seçiniz —")] : []), (f.secenek ?? []).map(([v, l]) => h("option", { value: v }, l)));
      } else if (f.tip === "file") {
        input = h("input", { id, type: "file", accept: f.accept ?? "image/*,.pdf" });
      } else if (f.tip === "textarea") {
        input = h("textarea", { id, rows: 3 });
      } else if (f.tip === "check") {
        input = h("input", { id, type: "checkbox" });
        inputs[f.k] = input;
        if (f.deger) input.checked = true;
        return h("label", { class: "check field" }, input, f.ad);
      } else {
        input = h("input", { id, type: f.tip === "number" ? "text" : f.tip ?? "text", inputmode: f.tip === "number" ? "decimal" : null });
      }
      if (f.zorunlu) input.required = true;
      if (f.deger !== undefined && f.deger !== null) input.value = f.deger;
      inputs[f.k] = input;
      return h("div", { class: `field ${f.wide ? "wide" : ""}` }, h("label", { for: id }, f.ad + (f.zorunlu ? " *" : "")), input, f.ipucu ? h("span", { class: "hint" }, f.ipucu) : null);
    })
  ), extra ?? null);
  const save = h("button", { class: "btn primary", type: "button" }, submitText);
  const close = () => { dlg.close(); dlg.remove(); };
  save.addEventListener("click", async () => {
    const values = {};
    for (const f of fields) {
      const el = inputs[f.k];
      if (f.tip === "check") values[f.k] = el.checked ? 1 : 0;
      else if (f.tip === "file") values[f.k] = el.files[0] ?? null;
      else if (f.tip === "number") values[f.k] = parseNum(el.value);
      else values[f.k] = el.value;
      if (f.zorunlu && (values[f.k] === "" || values[f.k] === null)) {
        err.textContent = `"${f.ad}" alanı zorunludur.`; err.classList.remove("hidden"); el.focus(); return;
      }
    }
    save.disabled = true;
    try { await onSubmit(values); close(); }
    catch (e) { err.textContent = e.message; err.classList.remove("hidden"); }
    finally { save.disabled = false; }
  });
  dlg.append(
    h("div", { class: "dlg-head" }, h("h2", { style: { margin: 0 } }, title), h("button", { class: "icon-btn", onclick: close, "aria-label": "Kapat" }, "✕")),
    body,
    h("div", { class: "dlg-foot" }, h("button", { class: "btn", onclick: close }, "Vazgeç"), save)
  );
  dlg.addEventListener("cancel", (e) => { e.preventDefault(); close(); });
  document.body.append(dlg);
  dlg.showModal();
  return dlg;
}

export function infoDialog(title, content) {
  const dlg = h("dialog", { "aria-label": title });
  const close = () => { dlg.close(); dlg.remove(); };
  dlg.append(
    h("div", { class: "dlg-head" }, h("h2", { style: { margin: 0 } }, title), h("button", { class: "icon-btn", onclick: close, "aria-label": "Kapat" }, "✕")),
    h("div", { class: "dlg-body" }, content),
    h("div", { class: "dlg-foot" }, h("button", { class: "btn primary", onclick: close }, "Tamam"))
  );
  dlg.addEventListener("cancel", (e) => { e.preventDefault(); close(); });
  document.body.append(dlg);
  dlg.showModal();
}

export async function confirmAction(text) {
  return window.confirm(text);
}

// ── Grafik (Chart.js) ────────────────────────────────────────────
const charts = new Set();
export function destroyCharts() { charts.forEach((c) => c.destroy()); charts.clear(); }

export function css(name) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

/**
 * Tema renklerine bağlı grafik. type: "bar" | "line"
 * datasets: [{ label, data, color: "--series-1", type?, fill? }]
 * Tooltip: aynı X'teki tüm serileri listeler (çapraz çizgi davranışı).
 */
export function chart(container, { type = "bar", labels, datasets, stacked = false, yFormat = short, horizontal = false, height }) {
  const box = h("div", { class: "chart-box", style: height ? { height: height + "px" } : null });
  const canvas = h("canvas", { role: "img", "aria-label": datasets.map((d) => d.label).join(", ") });
  box.append(canvas);
  container.append(box);
  if (!window.Chart) { box.replaceChildren(empty("Grafik kütüphanesi yüklenemedi (internet bağlantısını kontrol edin).")); return null; }
  const ink = css("--text-2"), grid = css("--grid"), surface = css("--surface");
  const c = new window.Chart(canvas, {
    type,
    data: {
      labels,
      datasets: datasets.map((d) => {
        const col = css(d.color ?? "--series-1");
        return {
          label: d.label, data: d.data, type: d.type ?? type,
          backgroundColor: d.fill ? col + "22" : col, borderColor: col,
          borderWidth: (d.type ?? type) === "line" ? 2.5 : 0, borderRadius: 4, borderSkipped: "start",
          pointRadius: 0, pointHoverRadius: 6, pointHoverBorderColor: surface, pointHoverBorderWidth: 2,
          fill: d.fill ?? false, tension: 0.25, stack: stacked ? "s" : undefined,
          maxBarThickness: 34, categoryPercentage: 0.7, barPercentage: 0.9,
        };
      }),
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      indexAxis: horizontal ? "y" : "x",
      interaction: { mode: "index", intersect: false },
      animation: { duration: 250 },
      plugins: {
        legend: { display: datasets.length > 1, position: "top", align: "start", labels: { color: ink, font: { size: 15, weight: "600" }, boxWidth: 14, boxHeight: 14, useBorderRadius: true, borderRadius: 4 } },
        tooltip: {
          titleFont: { size: 15 }, bodyFont: { size: 15, weight: "600" }, padding: 12,
          callbacks: { label: (ctx) => ` ${ctx.dataset.label}: ${tl(horizontal ? ctx.parsed.x : ctx.parsed.y)}` },
        },
      },
      scales: {
        x: { stacked, grid: { display: horizontal, color: grid }, border: { color: css("--axis") }, ticks: { color: ink, font: { size: 13, weight: "600" }, maxRotation: 0, autoSkipPadding: 12 } },
        y: { stacked, grid: { display: !horizontal, color: grid }, border: { display: false }, ticks: { color: ink, font: { size: 13, weight: "600" } } },
      },
    },
  });
  // Değer ekseni para biçiminde, kategori ekseni etiket metniyle (uzunsa kısaltılır).
  // callback anahtarı yalnızca gerektiğinde atanır: undefined atamak Chart.js'in
  // varsayılan etiketleyicisini kapatıp sıra numarası gösterir.
  const valueAxis = horizontal ? c.options.scales.x : c.options.scales.y;
  const catAxis = horizontal ? c.options.scales.y : c.options.scales.x;
  valueAxis.ticks.callback = (v) => yFormat(v);
  catAxis.ticks.callback = function (v) { const l = String(this.getLabelForValue(v)); return l.length > 22 ? l.slice(0, 21) + "…" : l; };
  c.update("none");
  charts.add(c);
  return c;
}
