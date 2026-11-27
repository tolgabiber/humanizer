// ═══════════════════════════════════════════════════════════════════
// Uygulama kabuğu: oturum, menü (yetkiye göre), yönlendirme, tema, canlı bağlantı
// Yeni ekran eklemek: views/ altına modül yazıp ROUTES listesine eklemek yeterli.
// ═══════════════════════════════════════════════════════════════════
import { api, setUnauthorizedHandler } from "./api.js";
import { clearMasterCache, dateLong, destroyCharts, h, today, toast } from "./ui.js";

const ROUTES = [
  { yol: "dashboard",   ad: "Ana Panel",           ikon: "📊", yetki: "read:finance", modul: "./views/dashboard.js" },
  { yol: "nakit",       ad: "Günlük Nakit Akışı",  ikon: "📅", yetki: "read:finance", modul: "./views/cashflow.js" },
  { yol: "projeksiyon", ad: "Nakit Projeksiyonu",  ikon: "📈", yetki: "read:finance", modul: "./views/projection.js" },
  { yol: "islemler",    ad: "Tahsilat & Ödemeler", ikon: "💳", yetki: "read:finance", modul: "./views/transactions.js" },
  { yol: "cekler",      ad: "Çek & Senet",         ikon: "🧾", yetki: "read:finance", modul: "./views/cheques.js" },
  { yol: "siparisler",  ad: "Siparişler",          ikon: "📦", yetki: "read:orders",  modul: "./views/orders.js" },
  { yol: "satis",       ad: "Satış Analizi",       ikon: "🛒", yetki: "read:sales",   modul: "./views/sales.js" },
  { yol: "analiz",      ad: "Yapay Zeka Analizi",  ikon: "🤖", yetki: "read:finance", modul: "./views/analysis.js" },
  { yol: "uyarilar",    ad: "Uyarılar",            ikon: "🔔", yetki: "read:finance", modul: "./views/alerts.js" },
  { yol: "raporlar",    ad: "Raporlar",            ikon: "📑", yetki: "read:finance", modul: "./views/reports.js" },
  { yol: "entegrasyon", ad: "Entegrasyon",         ikon: "🔗", yetki: "import",       modul: "./views/integrations.js" },
  { yol: "ana-veri",    ad: "Tanımlar",            ikon: "🗂️", yetki: "read:master",  modul: "./views/master.js" },
  { yol: "ayarlar",     ad: "Ayarlar & Güvenlik",  ikon: "⚙️", yetki: null,           modul: "./views/settings.js" },
];

export const session = { user: null };
export const can = (perm) => !perm || session.user?.yetkiler?.includes(perm);

const $ = (id) => document.getElementById(id);
let currentView = null;

// ── Giriş ────────────────────────────────────────────────────────
function showLogin() {
  session.user = null;
  $("app").classList.add("hidden");
  $("login").classList.remove("hidden");
  $("l-user").focus();
}
setUnauthorizedHandler(showLogin);

$("login-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const err = $("login-error");
  err.classList.add("hidden");
  try {
    const res = await api("/auth/login", { method: "POST", body: { kullanici: $("l-user").value, sifre: $("l-pass").value, kod: $("l-code").value || undefined } });
    if (res.ikiAsama) {
      $("l-code-wrap").classList.remove("hidden");
      $("l-code").focus();
      err.textContent = res.mesaj; err.classList.remove("hidden");
      return;
    }
    $("l-pass").value = ""; $("l-code").value = ""; $("l-code-wrap").classList.add("hidden");
    await start();
  } catch (ex) {
    err.textContent = ex.message; err.classList.remove("hidden");
  }
});

// ── Menü ve yönlendirme ──────────────────────────────────────────
function buildNav() {
  const nav = $("sidenav");
  nav.replaceChildren(
    ...ROUTES.filter((r) => can(r.yetki)).map((r) =>
      h("a", { href: `#/${r.yol}`, "data-yol": r.yol }, h("span", { class: "ico", "aria-hidden": "true" }, r.ikon), r.ad)
    ),
    h("hr", { style: { border: 0, borderTop: "1px solid var(--border)", margin: "10px 0" } }),
    h("a", { href: "#", onclick: async (e) => { e.preventDefault(); await api("/auth/logout", { method: "POST" }); showLogin(); } }, h("span", { class: "ico" }, "🚪"), "Çıkış")
  );
}

async function route() {
  if (!session.user) return;
  const yol = location.hash.replace(/^#\/?/, "").split("?")[0] || firstRoute();
  const r = ROUTES.find((x) => x.yol === yol && can(x.yetki)) ?? ROUTES.find((x) => x.yol === firstRoute());
  document.querySelectorAll("#sidenav a").forEach((a) => a.classList.toggle("active", a.dataset.yol === r.yol));
  $("sidenav").classList.remove("open");
  destroyCharts();
  const main = $("view");
  main.replaceChildren(h("div", { class: "loading" }, "Yükleniyor…"));
  document.title = `${r.ad} · Finans Dashboard`;
  try {
    const mod = await import(r.modul);
    currentView = { yol: r.yol, mod };
    await mod.render(main);
  } catch (e) {
    console.error(e);
    main.replaceChildren(h("div", { class: "error-box" }, `Ekran yüklenemedi: ${e.message}`));
  }
  main.focus({ preventScroll: true });
}

function firstRoute() {
  return (ROUTES.find((r) => can(r.yetki)) ?? ROUTES[ROUTES.length - 1]).yol;
}

/** Açık ekranı yeniden çizer (canlı güncelleme ve kayıt sonrası). */
export async function refresh() {
  if (!currentView) return;
  const y = window.scrollY;
  destroyCharts();
  await currentView.mod.render($("view"));
  window.scrollTo(0, y);
}

// ── Tema ─────────────────────────────────────────────────────────
$("theme-btn").addEventListener("click", () => {
  const isDark = document.documentElement.dataset.theme
    ? document.documentElement.dataset.theme === "dark"
    : matchMedia("(prefers-color-scheme: dark)").matches;
  const next = isDark ? "light" : "dark";
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem("fd-tema", next); } catch { /* yoksay */ }
  refresh();
});
$("menu-btn").addEventListener("click", () => $("sidenav").classList.toggle("open"));
$("user-btn").addEventListener("click", () => { location.hash = "#/ayarlar"; });

// ── Canlı bağlantı (WebSocket + yedek olarak periyodik yenileme) ─
let ws;
let refreshTimer;
function connectLive() {
  try {
    ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/api/canli`);
    ws.onopen = () => $("live-dot").classList.add("on");
    ws.onclose = () => { $("live-dot").classList.remove("on"); if (session.user) setTimeout(connectLive, 5000); };
    ws.onmessage = (ev) => {
      if (ev.data === "pong") return;
      clearMasterCache();
      // Kullanıcı form doldururken ekranı yenileme
      if (document.querySelector("dialog[open]")) return;
      clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => { refresh(); toast("Veriler güncellendi"); }, 600);
    };
  } catch { /* WebSocket desteklenmiyor */ }
}
setInterval(() => { if (ws?.readyState === 1) ws.send("ping"); }, 30_000);
// Yedek: 5 dakikada bir ana paneli tazele
setInterval(() => { if (session.user && currentView?.yol === "dashboard" && !document.hidden && !document.querySelector("dialog[open]")) refresh(); }, 300_000);

// ── Başlangıç ────────────────────────────────────────────────────
async function start() {
  try {
    session.user = await api("/auth/me");
  } catch {
    return showLogin();
  }
  $("login").classList.add("hidden");
  $("app").classList.remove("hidden");
  $("company").textContent = session.user.sirket || "Finans";
  $("user-name").replaceChildren("👤", h("span", { class: "full" }, " " + session.user.username));
  $("today").textContent = dateLong(today());
  buildNav();
  if (!ws || ws.readyState > 1) connectLive();
  await route();
}

window.addEventListener("hashchange", route);
start();

if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
