"use strict";

const STATIC_CACHE = "mytrip-static-v4.100.59";
const VERSIONED_ASSETS = [
  "./index.html",
  "./welcome-v1.webp", "./fonts/plus-jakarta-sans-latin-v5.woff2",
  "./app.runtime.css?v=4.100.59",
  "./app.runtime.js?v=4.100.59",
  "./journey.runtime.css?v=4.100.59",
  "./mobile-accessibility.css?v=5",
  "./favicon.svg", "./manifest.webmanifest", "./apple-touch-icon.png",
  "./icon-192.png", "./icon-512.png", "./icon-maskable-512.png", "./quick-expense-icon.svg", "./quick-expense-icon-192.png", "./quick-expense-icon-512.png", "./quick-expense-install.html", "./quick-expense.webmanifest",
  "./testing-activity.js?v=4.100.59", "./testing-activity.css?v=4.100.59",
  "./repair.html", "./privacy.html", "./account-deletion.html", "./community-guidelines.html", "./quick-expense/index.html", "./quick-expense/install.html", "./quick-expense/manifest.webmanifest"
];

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(STATIC_CACHE);
    const core = VERSIONED_ASSETS.filter(asset => asset === "./index.html" || /\.runtime\.|\.woff2$|mobile-accessibility\.css\?v=5$/.test(asset));
    // A partial deployment must not activate a mixed HTML/script/style release.
    await Promise.all(core.map(async asset => {
      const url = new URL(asset, self.registration.scope);
      const release = STATIC_CACHE.slice("mytrip-static-v".length);
      const compatible = async response => {
        if (!validStaticResponse(url, response)) return false;
        if (/\.runtime\./.test(asset)) return (await response.clone().text()).startsWith("/*! MyTrip runtime v" + release + " */");
        if (asset === "./index.html") {
          const html = await response.clone().text();
          return core.filter(file => /\.runtime\./.test(file)).every(file => html.includes(file.slice(2)));
        }
        return true;
      };
      let response;
      // Immutable file URLs retain their release version; never reuse private data.
      if (asset !== "./index.html") {
        const names = (await caches.keys()).filter(name => name.startsWith("mytrip-static-"));
        for (const name of names) {
          const candidate = await (await caches.open(name)).match(url.href);
          if (candidate && await compatible(candidate)) { response = candidate; break; }
        }
      }
      if (!response) response = await fetch(url.href, {cache: asset === "./index.html" ? "reload" : "default"});
      if (!await compatible(response)) {
        response = await fetch(url.href, {cache:"reload"});
        if (!await compatible(response)) throw new Error("MyTrip shell/assets version mismatch: " + asset);
      }
      await cache.put(url.href, response);
    }));
    await Promise.all(VERSIONED_ASSETS.filter(asset => !core.includes(asset) && /(?:favicon\.svg|manifest\.webmanifest|privacy\.html|account-deletion\.html|community-guidelines\.html)$/.test(asset)).map(asset => {
      const url = new URL(asset, self.registration.scope);
      return cache.add(new Request(url, { cache: "reload" })).catch(() => {});
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener("message", event => {
  if (event.data?.type === "MYTRIP_RELEASE" && event.ports?.[0]) event.ports[0].postMessage({version: STATIC_CACHE.slice("mytrip-static-v".length)});
});

self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((key) => key.startsWith("mytrip-static-") && key !== STATIC_CACHE).map((key) => caches.delete(key)))).then(() => self.clients.claim()));
});

// Only known application pages can share an offline cache key.
function navigationKey(url) {
  const scope = new URL(self.registration.scope);
  if (url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return null;
  const path = url.pathname.slice(scope.pathname.length);
  const routes = {
    "": "./index.html", "index.html": "./index.html",
    "privacy.html": "./privacy.html", "account-deletion.html": "./account-deletion.html", "community-guidelines.html": "./community-guidelines.html", "repair.html": "./repair.html",
    "quick-expense-install.html": "./quick-expense-install.html",
    "quick-expense/": "./quick-expense/index.html",
    "quick-expense/index.html": "./quick-expense/index.html",
    "quick-expense/install.html": "./quick-expense/install.html"
  };
  return Object.hasOwn(routes, path) ? routes[path] : null;
}

async function navigationResponse(event, key) {
  const request = event.request;
  const cache = await caches.open(STATIC_CACHE);
  const cached = await cache.match(key);
  if (cached && key === "./index.html") {
    // Refresh the complete release through installation, never replace just its HTML.
    if (typeof self.registration.update === "function") event.waitUntil(self.registration.update().catch(() => {}));
    return cached;
  }
  let timer;
  try {
    const response = await Promise.race([
      fetch(request, { cache: "reload" }),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("navigation timeout")), 8000); })
    ]);
    if (response && response.ok) {
      // Do not store redirected pages or non-HTML responses as the application shell.
      if (!response.redirected && /^text\/html\b/i.test(response.headers.get("content-type") || "")) {
        await cache.put(key, response.clone()).catch(() => {});
      }
      return response;
    }
    if (response && response.status < 500) return response;
    return cached || response || Response.error();
  } catch {
    return cached || Response.error();
  } finally {
    clearTimeout(timer);
  }
}

/* Immutable release assets open directly from cache. Unversioned assets still refresh. */
// Only cache successful, non-redirected files with the expected content type.
// In particular, a login/error HTML response must never replace a script.
function validStaticResponse(url, response) {
  if (!response || !response.ok || response.redirected) return false;
  const type = response.headers.get("content-type") || "";
  const path = url.pathname;
  if (/\.js$/.test(path)) return /^(?:text|application)\/(?:javascript|ecmascript|x-javascript)\b/i.test(type);
  if (/\.css$/.test(path)) return /^text\/css\b/i.test(type);
  if (/\.html$/.test(path)) return /^text\/html\b/i.test(type);
  if (/\.(?:svg|png|webp)$/.test(path)) return /^image\//i.test(type);
  if (/\.woff2$/.test(path)) return /^(?:font\/woff2|application\/(?:font-woff|octet-stream))\b/i.test(type);
  if (/\.wasm$/.test(path)) return /^application\/wasm\b/i.test(type);
  return !/^text\/html\b/i.test(type);
}

// Earlier Android and web launches shared one URL across several different builds.
// An older entry page can still be restored after this worker takes control.
// Only upgrade those three frontend files inside the application scope.
function entryAssetUrl(url) {
  if (!["4.100.27", "4.100.28", "4.100.29", "4.100.30", "4.100.31", "4.100.32", "4.100.33", "4.100.34", "4.100.35", "4.100.36", "4.100.37", "4.100.38", "4.100.39", "4.100.40", "4.100.41", "4.100.42", "4.100.43", "4.100.44", "4.100.45", "4.100.46", "4.100.47", "4.100.48", "4.100.49", "4.100.50", "4.100.51", "4.100.52", "4.100.53", "4.100.54", "4.100.55", "4.100.56", "4.100.57"].includes(url.searchParams.get("v"))) return url;
  const scope = self.registration.scope;
  const path = url.pathname;
  const release = STATIC_CACHE.slice("mytrip-static-v".length);
  const asset = ["app.js", "app.css", "journey.css"].map(file => "./" + file + "?v=" + release).find(file => new URL(file, scope).pathname === path);
  return asset ? new URL(asset, scope) : url;
}

async function staticResponse(event, freshFirst) {
  const url = entryAssetUrl(new URL(event.request.url));
  const request = url.href === event.request.url ? event.request : url.href;
  const cache = await caches.open(STATIC_CACHE);
  const entry = await cache.match(request);
  const cached = validStaticResponse(url, entry) ? entry : null;
  const immutable = VERSIONED_ASSETS.some(asset => /\.runtime\.|\.woff2$|welcome-v1\.webp$|mobile-accessibility\.css\?v=5$/.test(asset) && new URL(asset, self.registration.scope).href === url.href);
  if (cached && immutable) return cached;
  const fresh = (async () => {
    try {
      const response = await fetch(request, immutable ? {cache:"default"} : freshFirst ? { cache: "reload" } : undefined);
      if (validStaticResponse(url, response)) {
        await cache.put(request, response.clone()).catch(() => {});
        return response;
      }
      // Keep the last usable asset when a deployment or network fails.
      // Preserve the actual response if no valid cached asset exists.
      return cached || response;
    } catch { return cached || Response.error(); }
  })();
  if (cached && !freshFirst) {
    event.waitUntil(fresh);
    return cached;
  }
  return fresh;
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.mode === "navigate") {
    const key = navigationKey(url);
    if (key) event.respondWith(navigationResponse(event, key));
    return;
  }
  if (url.pathname.endsWith("/config.js")) return;
  if (/\.(?:css|js|svg|png|webp|html|gz|wasm|woff2)$/.test(url.pathname)) {
    const freshFirst = /\.(?:js|css|html)$/.test(url.pathname) && !/\/ocr\//.test(url.pathname);
    event.respondWith(staticResponse(event, freshFirst));
  }
});

