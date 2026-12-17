"use strict";
// This app owns only its sibling /QuickExpense/ scope and its own cache.
const CACHE = "mytrip-quick-separate-v4.100.59-route-isolation-mobile2";
const ROOT = new URL("./", self.location.href);
const MAIN = "https://sutartech.github.io/MyTrip/";
const LOCAL = ["index.html", "install.html", "standalone.js?v=4.100.59", "standalone.css?v=4.100.59", "manifest.webmanifest", "quick-expense-icon.svg", "quick-expense-icon-192.png", "quick-expense-icon-512.png", "quick-expense-maskable-512.png"];
const SHARED = ["fonts/plus-jakarta-sans-latin-v5.woff2", "app.runtime.js?v=4.100.59", "app.js?v=4.100.59", "app.runtime.css?v=4.100.59", "journey.runtime.css?v=4.100.59", "mobile-accessibility.css?v=5"].map(path => new URL(path, MAIN).href);
self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE).then(cache => Promise.all([...LOCAL.map(path => new URL(path, ROOT).href), ...SHARED].map(url => cache.add(url).catch(() => {})))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith("mytrip-quick-separate-") && key !== CACHE).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
// Cache only validated application assets. Never replace scripts with HTML error pages.
function validResponse(url,response) {
  if (!response || !response.ok || response.redirected) return false;
  const type=response.headers.get("content-type")||"", path=url.pathname;
  if (/\.js$/.test(path)) return /^(?:text|application)\/(?:javascript|ecmascript|x-javascript)\b/i.test(type);
  if (/\.css$/.test(path)) return /^text\/css\b/i.test(type);
  if (/\.html$/.test(path)) return /^text\/html\b/i.test(type);
  if (/\.(?:svg|png)$/.test(path)) return /^image\//i.test(type);
  return !/^text\/html\b/i.test(type);
}
async function freshResponse(request,key,url,cache,cached) {
  try {
    const response=await fetch(request,{cache:"reload"});
    if (validResponse(url,response)) { await cache.put(key,response.clone()).catch(()=>{}); return response; }
    return cached || response;
  } catch { return cached || Response.error(); }
}
self.addEventListener("fetch", event => {
  const request=event.request,url=new URL(request.url);
  if (request.method!=="GET") return;
  const own=url.origin===ROOT.origin && url.pathname.startsWith(ROOT.pathname);
  const shared=SHARED.some(item=>new URL(item).pathname===url.pathname && new URL(item).origin===url.origin);
  if ((!own && !shared) || /\/config\.js$/.test(url.pathname)) return;
  if (request.mode==="navigate" && own) {
    const path=url.pathname.slice(ROOT.pathname.length);
    const page=path==="" || path==="index.html" ? "index.html" : path==="install.html" ? "install.html" : null;
    if (!page) return;
    event.respondWith((async()=>{
      const cache=await caches.open(CACHE),key=new URL(page,ROOT).href,pageUrl=new URL(key);
      const entry=await cache.match(key),cached=validResponse(pageUrl,entry)?entry:null;
      return freshResponse(request,key,pageUrl,cache,cached);
    })());
    return;
  }
  if (!/\.(?:js|css|webmanifest|svg|png|woff2)$/.test(url.pathname)) return;
  event.respondWith((async()=>{
    const cache=await caches.open(CACHE),entry=await cache.match(request),cached=validResponse(url,entry)?entry:null;
    const fresh=freshResponse(request,request,url,cache,cached);
    if (cached && !/\.(?:js|css)$/.test(url.pathname)) {event.waitUntil(fresh);return cached;}
    return fresh;
  })());
});
