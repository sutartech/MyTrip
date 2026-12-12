"use strict";
// This app owns only its sibling /quick-expense/ scope and its own cache.
const CACHE = "mytrip-quick-separate-v4.100.10-route-isolation-mobile1";
const ROOT = new URL("./", self.location.href);
const MAIN = new URL("../", ROOT).href;
const LOCAL = ["index.html", "install.html", "standalone.js?v=4.100.10", "standalone.css?v=4.100.10", "manifest.webmanifest", "quick-expense-icon.svg", "quick-expense-icon-192.png", "quick-expense-icon-512.png", "quick-expense-maskable-512.png"];
const SHARED = ["app.js?v=4.100.10", "app.css?v=4.100.10", "journey.css?v=4.100.10", "mobile-accessibility.css?v=3"].map(path => new URL(path, MAIN).href);
self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE).then(cache => Promise.all([...LOCAL.map(path => new URL(path, ROOT).href), ...SHARED].map(url => cache.add(url).catch(() => {})))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith("mytrip-quick-separate-") && key !== CACHE).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", event => {
  const request = event.request, url = new URL(request.url);
  if (request.method !== "GET") return;
  // Never intercept Google APIs, account/trip responses, receipts, or config.js.
  const own = url.origin === ROOT.origin && url.pathname.startsWith(ROOT.pathname);
  const shared = SHARED.some(item => new URL(item).pathname === url.pathname && new URL(item).origin === url.origin);
  if (!own && !shared || /\/config\.js$/.test(url.pathname)) return;
  if (request.mode === "navigate" && own) {
    const path = url.pathname.slice(ROOT.pathname.length);
    const page = path === "" || path === "index.html" ? "index.html" : path === "install.html" ? "install.html" : null;
    if (!page) return;
    event.respondWith((async () => {
      const cache = await caches.open(CACHE), key = new URL(page, ROOT).href;
      const cached = await cache.match(key);
      const fresh = fetch(request).then(async response => { if (response.ok && !response.redirected && /^text\/html\b/i.test(response.headers.get("content-type") || "")) await cache.put(key, response.clone()).catch(() => {}); return response; });
      if (cached) { event.waitUntil(fresh.catch(() => {})); return cached; }
      try { return await fresh; } catch { return Response.error(); }
    })());
    return;
  }
  if (!/\.(?:js|css|webmanifest|svg|png)$/.test(url.pathname)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE), cached = await cache.match(request);
    const fresh = fetch(request).then(async response => { if (response.ok) await cache.put(request, response.clone()); return response; });
    if (cached) { event.waitUntil(fresh.catch(() => {})); return cached; }
    try { return await fresh; } catch { return Response.error(); }
  })());
});
