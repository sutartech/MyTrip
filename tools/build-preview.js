"use strict";
// Build a demo-only Cloudflare static preview. Never run against production hosting.
const fs = require("node:fs"), path = require("node:path");
const root = path.resolve(__dirname, ".."), out = path.join(root, "preview-dist");
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
  if (entry.isFile() && /\.(html|js|css|png|svg|webmanifest)$/i.test(entry.name)) {
    fs.copyFileSync(path.join(root, entry.name), path.join(out, entry.name));
  }
}
for (const dir of ["ocr", "quick-expense"]) fs.cpSync(path.join(root, dir), path.join(out, dir), { recursive: true });
const appPath = path.join(out, "app.js");
let app = fs.readFileSync(appPath, "utf8");
const version = app.match(/const frontendVersion = "([^"]+)"/)?.[1];
if (!version) throw Error("Frontend version missing");
const candidates = "function backendCandidates() {";
const request = "async function requestOnce(url, action, payload = {}) {";
if (!app.includes(candidates) || !app.includes(request)) throw Error("Preview API isolation markers changed");
app = app.replace(candidates, candidates + "\n    if (window.MYTRIP_CONFIG?.PREVIEW_ONLY) return [];")
  .replace(request, request + "\n    if (window.MYTRIP_CONFIG?.PREVIEW_ONLY) throw new Error('Preview: live backend disabled. Use Try Demo.');");
fs.writeFileSync(appPath, app);
fs.writeFileSync(path.join(out, "config.js"), 'window.MYTRIP_CONFIG = Object.freeze({API_URL:"",TESTING_FEEDBACK_URL:"",PREVIEW_ONLY:true,APP_NAME:"MyTrip Preview",DEFAULT_CURRENCY:"INR"});\n');
const headers = "/*\n  Content-Security-Policy: connect-src 'self'; form-action 'self'\n  X-Robots-Tag: noindex, nofollow\n  Cache-Control: no-store\n";
fs.writeFileSync(path.join(out, "_headers"), headers);
fs.writeFileSync(path.join(out, "preview-status.json"), JSON.stringify({mode:"demo-only",version,branch:process.env.WORKERS_CI_BRANCH || "not-reported",commit:process.env.WORKERS_CI_COMMIT_SHA || "not-reported"}, null, 2));
for (const file of ["index.html","quick-expense/index.html"]) {
  const dest = path.join(out,file);
  const html=fs.readFileSync(dest,"utf8");
  fs.writeFileSync(dest,html.replace("<head>", "<head>\n<meta name=\"robots\" content=\"noindex,nofollow\">").replace("<body class=\"journey-release\">", '<body class="journey-release"><div style="background:#0b3b44;color:white;padding:8px 12px;text-align:center;font:600 13px system-ui">MyTrip PREVIEW · '+version+' · Demo only</div>'));
}
const sw = path.join(out,"sw.js");
fs.writeFileSync(sw,fs.readFileSync(sw,"utf8").replace(/const STATIC_CACHE = "([^"]+)"/,'const STATIC_CACHE = "$1-preview-only"'));
console.log("Demo-only preview built: "+version);
