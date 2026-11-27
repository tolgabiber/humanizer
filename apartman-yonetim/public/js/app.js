// Uygulama kabuğu: oturum, role göre menü, yönlendirme (#/ekran/parametre), tema
import { api, setUnauthorizedHandler } from "./api.js";
import { dateLong, destroyCharts, h, today } from "./ui.js";

// roller: hangi rollerin göreceği
const ALL = ["YONETICI", "DENETCI", "GORUNTULEME"];
const ROUTES = [
  { yol: "panel",     ad: "Ana Panel",          ikon: "🏠", roller: ALL,                              modul: "./views/panel.js" },
  { yol: "benim",     ad: "Benim Dairem",       ikon: "🔑", roller: ["KAT_MALIKI", "KIRACI"],         modul: "./views/benim.js" },
  { yol: "daireler",  ad: "Daireler",           ikon: "🚪", roller: ALL,                              modul: "./views/daireler.js" },
  { yol: "aidat",     ad: "Aidat & Tahsilat",   ikon: "💰", roller: ALL,                              modul: "./views/aidat.js" },
  { yol: "giderler",  ad: "Giderler",           ikon: "🧾", roller: ALL,                              modul: "./views/giderler.js" },
  { yol: "kararlar",  ad: "Kararlar",           ikon: "📋", roller: [...ALL, "KAT_MALIKI"],           modul: "./views/kararlar.js" },
  { yol: "makbuzlar", ad: "Makbuzlar",          ikon: "🧿", roller: ALL,                              modul: "./views/makbuzlar.js" },
  { yol: "makbuz",    ad: "Makbuz",             ikon: "",   roller: [...ALL, "KAT_MALIKI", "KIRACI"], modul: "./views/makbuz.js", gizli: true },
  { yol: "whatsapp",  ad: "WhatsApp",           ikon: "💬", roller: ["YONETICI"],                     modul: "./views/whatsapp.js" },
  { yol: "banka",     ad: "Banka / IBAN",       ikon: "🏦", roller: ALL,                              modul: "./views/banka.js" },
  { yol: "raporlar",  ad: "Raporlar",           ikon: "📊", roller: ALL,                              modul: "./views/raporlar.js" },
  { yol: "ayarlar",   ad: "Ayarlar",            ikon: "⚙️", roller: null,                             modul: "./views/ayarlar.js" },
];

export const session = { user: null };
export const isManager = () => session.user?.role === "YONETICI";
const allowed = (r) => !r.roller || r.roller.includes(session.user?.role);
const $ = (id) => document.getElementById(id);
let current = null;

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
    await api("/auth/login", { method: "POST", body: { kullanici: $("l-user").value, sifre: $("l-pass").value } });
    $("l-pass").value = "";
    location.hash = "";
    await start();
  } catch (ex) { err.textContent = ex.message; err.classList.remove("hidden"); }
});

function buildNav() {
  $("sidenav").replaceChildren(
    ...ROUTES.filter((r) => allowed(r) && !r.gizli).map((r) =>
      h("a", { href: `#/${r.yol}`, "data-yol": r.yol }, h("span", { class: "ico", "aria-hidden": "true" }, r.ikon), r.ad)),
    h("hr", { style: { border: 0, borderTop: "1px solid var(--border)", margin: "10px 0" } }),
    h("a", { href: "#", onclick: async (e) => { e.preventDefault(); await api("/auth/logout", { method: "POST" }); showLogin(); } }, h("span", { class: "ico" }, "🚪"), "Çıkış"));
}

const first = () => ROUTES.find((r) => allowed(r) && !r.gizli).yol;

async function route() {
  if (!session.user) return;
  const [yol, param] = location.hash.replace(/^#\/?/, "").split("/");
  const r = ROUTES.find((x) => x.yol === (yol || first()) && allowed(x)) ?? ROUTES.find((x) => x.yol === first());
  document.querySelectorAll("#sidenav a").forEach((a) => a.classList.toggle("active", a.dataset.yol === r.yol || (r.yol === "makbuz" && a.dataset.yol === "makbuzlar")));
  $("sidenav").classList.remove("open");
  destroyCharts();
  const main = $("view");
  main.replaceChildren(h("div", { class: "loading" }, "Yükleniyor…"));
  document.title = `${r.ad} · Apartman Yönetimi`;
  try {
    const mod = await import(r.modul);
    current = { mod, param };
    await mod.render(main, param);
  } catch (e) {
    console.error(e);
    main.replaceChildren(h("div", { class: "error-box" }, e.message));
  }
  main.focus({ preventScroll: true });
}

export async function refresh() {
  if (!current) return;
  const y = window.scrollY;
  destroyCharts();
  await current.mod.render($("view"), current.param);
  window.scrollTo(0, y);
}

$("theme-btn").addEventListener("click", () => {
  const dark = document.documentElement.dataset.theme ? document.documentElement.dataset.theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
  document.documentElement.dataset.theme = dark ? "light" : "dark";
  try { localStorage.setItem("apt-tema", dark ? "light" : "dark"); } catch { /* yoksay */ }
  refresh();
});
$("menu-btn").addEventListener("click", () => $("sidenav").classList.toggle("open"));
$("user-btn").addEventListener("click", () => { location.hash = "#/ayarlar"; });

async function start() {
  try { session.user = await api("/auth/me"); } catch { return showLogin(); }
  $("login").classList.add("hidden");
  $("app").classList.remove("hidden");
  $("company").textContent = session.user.apartman || "Apartman Yönetimi";
  $("user-name").replaceChildren("👤", h("span", { class: "full" }, " " + session.user.name.split(" ")[0]));
  $("today").textContent = dateLong(today());
  buildNav();
  await route();
}

window.addEventListener("hashchange", route);
start();
if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
