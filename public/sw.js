// Kunci ERP mobile service worker (scope /m).
// - Page navigations: network first; when the network is down the offline page is shown.
// - Static assets: served from cache when present; only responses the server marks `immutable`
//   (content-hashed production bundles) are stored, so development builds never go stale.
// - API responses and other data are never cached (they are private and must stay current).
const VERSION = "kunci-m-v12-2";
const OFFLINE = "/offline.html";

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(VERSION).then((cache) => cache.addAll([OFFLINE, "/icons/icon-192.png"])).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== VERSION).map((key) => caches.delete(key)))).then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;
  if (request.mode === "navigate") {
    event.respondWith(fetch(request).catch(() => caches.match(OFFLINE)));
    return;
  }
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/")) {
    event.respondWith(
      caches.open(VERSION).then(async (cache) => {
        const hit = await cache.match(request);
        if (hit) return hit;
        const response = await fetch(request);
        if (response.ok && /\bimmutable\b/.test(response.headers.get("cache-control") ?? "")) cache.put(request, response.clone());
        return response;
      }),
    );
  }
});
