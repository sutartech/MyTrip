"use strict";
// Build a demo-only static preview for GitHub Pages or Cloudflare. Never run against production hosting.
const fs = require("node:fs"), path = require("node:path");
const root = path.resolve(__dirname, ".."), out = path.join(root, "preview-dist");
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
  if (entry.isFile() && /\.(html|js|css|png|webp|svg|webmanifest)$/i.test(entry.name)) {
    fs.copyFileSync(path.join(root, entry.name), path.join(out, entry.name));
  }
}
for (const dir of ["ocr", "quick-expense", "fonts"]) fs.cpSync(path.join(root, dir), path.join(out, dir), { recursive: true });
const appPath = path.join(out, "app.js");
let app = fs.readFileSync(appPath, "utf8");
const version = app.match(/const frontendVersion = "([^"]+)"/)?.[1];
if (!version) throw Error("Frontend version missing");
const candidates = "function backendCandidates() {";
const request = "async function requestOnce(url, action, payload = {}) {";
if (!app.includes(candidates) || !app.includes(request)) throw Error("Preview API isolation markers changed");
app = app.replace(candidates, candidates + "\n    if (window.MYTRIP_CONFIG?.PREVIEW_ONLY) return [];")
  .replace(request, request + "\n    if (window.MYTRIP_CONFIG?.PREVIEW_ONLY) throw new Error('Preview: live backend disabled. Use Try Demo.');");
// Preview state is kept in memory; it must never read or clear other apps' stored sessions.
const scopeMarker = '  "use strict";';
const memoryStorage = `function previewStorage() {
  const data = Object.create(null);
  return new Proxy(data, { get(target, key) {
    if (key === "getItem") return k => Object.hasOwn(target, String(k)) ? target[String(k)] : null;
    if (key === "setItem") return (k,v) => { target[String(k)] = String(v); };
    if (key === "removeItem") return k => { delete target[String(k)]; };
    if (key === "clear") return () => { for (const k of Object.keys(target)) delete target[k]; };
    if (key === "key") return i => Object.keys(target)[i] ?? null;
    if (key === "length") return Object.keys(target).length;
    return target[key];
  } });
}
const localStorage = previewStorage(), sessionStorage = previewStorage();`;
if (!app.includes(scopeMarker)) throw Error("Preview storage marker changed");
app = app.replace(scopeMarker, scopeMarker + "\n" + memoryStorage)
  .replace('const themeCookieKey = "mytrip_theme";', 'const themeCookieKey = "mytrip_preview_theme";')
  .replace('if ("serviceWorker" in navigator && location.protocol === "https:") scheduleBackgroundTask', 'if (false) scheduleBackgroundTask')
  .replace('if ("serviceWorker" in navigator) { const regs = await navigator.serviceWorker.getRegistrations(); await Promise.all(regs.map((r) => r.unregister())); }', '/* preview never unregisters service workers */');
fs.writeFileSync(appPath, app);
fs.writeFileSync(path.join(out, "config.js"), 'window.MYTRIP_CONFIG = Object.freeze({API_URL:"",TESTING_FEEDBACK_URL:"",PREVIEW_ONLY:true,APP_NAME:"MyTrip Preview",DEFAULT_CURRENCY:"INR"});\n');
const headers = "/*\n  Content-Security-Policy: connect-src 'self'; form-action 'self'\n  X-Robots-Tag: noindex, nofollow\n  Cache-Control: no-store\n";
fs.writeFileSync(path.join(out, "_headers"), headers);
fs.writeFileSync(path.join(out, "preview-status.json"), JSON.stringify({mode:"demo-only",version,branch:process.env.GITHUB_REF_NAME || process.env.WORKERS_CI_BRANCH || "not-reported",commit:process.env.GITHUB_SHA || process.env.WORKERS_CI_COMMIT_SHA || "not-reported"}, null, 2));
for (const file of ["index.html","quick-expense/index.html"]) {
  const dest = path.join(out,file);
  const html=fs.readFileSync(dest,"utf8");
  fs.writeFileSync(dest,html.replace("<head>", "<head>\n<meta name=\"robots\" content=\"noindex,nofollow\">").replace("<body class=\"journey-release\">", '<body class="journey-release"><div style="background:#0b3b44;color:white;padding:8px 12px;text-align:center;font:600 13px system-ui">MyTrip PREVIEW · '+version+' · Demo only</div>'));
}
const sw = path.join(out,"sw.js");
fs.writeFileSync(sw,fs.readFileSync(sw,"utf8").replace(/const STATIC_CACHE = "([^"]+)"/,'const STATIC_CACHE = "$1-preview-only"'));
// GitHub Pages does not process _headers; apply restrictions in HTML as well.
for (const file of ["index.html", "quick-expense/index.html"]) {
  const dest = path.join(out, file);
  let html = fs.readFileSync(dest, "utf8").replaceAll("app.runtime.js?", "app.js?").replaceAll("app.runtime.css?", "app.css?").replaceAll("journey.runtime.css?", "journey.css?");
  html = html.replace("<head>", "<head>\n<meta http-equiv=\"Content-Security-Policy\" content=\"connect-src 'self'; form-action 'none'\">\n<style>#accessScreen #accountLoginForm,#accessScreen #otpLoginForm,#accessScreen #joinForm,#accessScreen #joinTesterButton,#accessScreen #showCreateButton,#accessScreen #testerFeedbackButton,#accessScreen #clearAppCache,#accessScreen .tester-start small{display:none!important}</style>")
    .replace('<link rel="manifest" href="manifest.webmanifest">', '')
    .replace('<link rel="manifest" href="quick-expense/manifest.webmanifest">', '');
  fs.writeFileSync(dest, html);
}
fs.writeFileSync(path.join(out, ".nojekyll"), "");
// No standalone cache repair or install pages in a shared-origin preview.
for (const file of ["repair.html", "quick-expense-install.html", "quick-expense/install.html", "quick-expense/sw.js", "sw.js"]) fs.rmSync(path.join(out,file), {force:true});
console.log("Demo-only preview built: "+version);
