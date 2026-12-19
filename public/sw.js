// GilgitWheels service worker.
// - Photos and built assets: cache-first, so ads you have seen reopen fast on slow or dropped connections.
// - Pages: network-first; if the network fails, show the last copy or /offline.html.
// - Never touches POSTs (server actions), sign-in, posting or admin pages.
const VERSION = "v1";
const PAGES = `gw-pages-${VERSION}`;
const ASSETS = `gw-assets-${VERSION}`;
const PHOTOS = `gw-photos-${VERSION}`;
const KEEP = [PAGES, ASSETS, PHOTOS];
const PRIVATE = /^\/(en|ur)\/(admin|account|login|post|my-ads|welcome|pay)(\/|$)/;
const CACHEABLE_PAGE = /^\/(en|ur)(\/(listing|dealer|search|terms|privacy)(\/.*)?)?$/;

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(PAGES).then((c) => c.add("/offline.html")).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((n) => !KEEP.includes(n)).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  );
});

async function trim(cacheName, max) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  if (keys.length > max) await Promise.all(keys.slice(0, keys.length - max).map((k) => cache.delete(k)));
}

async function cacheFirst(request, cacheName, max) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok || res.type === "opaque") {
    cache.put(request, res.clone());
    if (max) trim(cacheName, max);
  }
  return res;
}

async function networkFirstPage(request) {
  const cache = await caches.open(PAGES);
  const path = new URL(request.url).pathname;
  try {
    const res = await fetch(request);
    if (res.ok && CACHEABLE_PAGE.test(path) && !res.headers.get("cache-control")?.includes("no-store")) {
      cache.put(request, res.clone());
      trim(PAGES, 40);
    }
    return res;
  } catch {
    return (await cache.match(request)) ?? (await cache.match("/offline.html"));
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);

  if (url.pathname.includes("/storage/v1/object/public/listing-photos/")) {
    event.respondWith(cacheFirst(request, PHOTOS, 200));
    return;
  }
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(cacheFirst(request, ASSETS));
    return;
  }
  if (request.mode === "navigate" && !PRIVATE.test(url.pathname)) {
    event.respondWith(networkFirstPage(request));
  }
});
