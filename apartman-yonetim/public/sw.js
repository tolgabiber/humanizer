// Servis çalışanı: arayüz dosyalarını önbelleğe alır (hızlı açılış).
// Finansal veriler (API) güvenlik ve güncellik için ASLA önbelleğe alınmaz.
const CACHE = "apt-v1";
const SHELL = ["/", "/css/app.css", "/js/app.js", "/js/api.js", "/js/ui.js", "/js/theme-init.js", "/icon.svg", "/vendor/chart-4.4.1.umd.min.js"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin || url.pathname.startsWith("/api/")) return;
  // Önce ağ, ağ yoksa önbellek (güncel sürüm her zaman öncelikli)
  e.respondWith(
    fetch(e.request)
      .then((res) => { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); return res; })
      .catch(() => caches.match(e.request).then((r) => r ?? caches.match("/")))
  );
});
