"use strict";
const fs = require("fs");
const vm = require("vm");
const path = require("path");
const root = path.resolve(__dirname, "..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");
const required = [
  "welcome-v1.webp", "fonts/plus-jakarta-sans-latin-v5.woff2", "index.html", "app.css", "journey.css", "app.js", "app.runtime.js", "app.runtime.css", "journey.runtime.css", "sw.js", "config.js",
  "manifest.webmanifest", "quick-expense.webmanifest", "quick-expense-install.html",
  "quick-expense/index.html", "quick-expense/install.html", "quick-expense/manifest.webmanifest",
  "receipt-parser.js", "receipt-scan.js", "ocr/vendor/tesseract.min.js", "ocr/vendor/worker.min.js",
  "ocr/core/tesseract-core-lstm.wasm.js", "ocr/core/tesseract-core-simd-lstm.wasm.js",
  "ocr/core/tesseract-core-relaxedsimd-lstm.wasm.js", "ocr/lang/eng.traineddata.gz",
  "favicon.svg", "icon-192.png", "icon-512.png", "quick-expense-icon-192.png", "quick-expense-icon-512.png"
];
let failed = false;
function check(ok, message) { console.log(`${ok ? "✓" : "✗"} ${message}`); if (!ok) failed = true; }
required.forEach(file => {
  const full = path.join(root, file);
  check(fs.existsSync(full) && fs.statSync(full).size > 0, `${file} exists and is not empty`);
});
for (const file of ["app.js", "sw.js", "config.js", "receipt-parser.js", "receipt-scan.js"]) {
  try { new vm.Script(read(file), { filename: file }); check(true, `${file} syntax`); }
  catch (error) { check(false, `${file} syntax: ${error.message}`); }
}
for (const file of ["manifest.webmanifest", "quick-expense.webmanifest", "quick-expense/manifest.webmanifest"]) {
  try { JSON.parse(read(file)); check(true, `${file} JSON`); }
  catch (error) { check(false, `${file} JSON: ${error.message}`); }
}
const app = read("app.js"), html = read("index.html"), quickHtml = read("quick-expense/index.html"), quickInstall = read("quick-expense/install.html"), quickSw = read("quick-expense/sw.js"), sw = read("sw.js"), config = read("config.js");
const fe = app.split('const frontendVersion = "')[1]?.split('"')[0];
const be = app.split('const requiredBackendVersion = "')[1]?.split('"')[0];
check(Boolean(fe), `frontend version is declared (${fe || "missing"})`);
check(Boolean(be), `minimum backend compatibility version is declared (${be || "missing"})`);
check(html.includes(`app.runtime.js?v=${fe}`) && html.includes(`app.runtime.css?v=${fe}`), "HTML cache-bust versions match frontend");
check(html.includes(`data-source="config.js?v=${fe}"`) && html.includes('id="mytrip-bootstrap-config"') && !html.includes(`<script defer src="config.js?v=${fe}"`), "embedded configuration source matches frontend");
const visibleVersions = [...html.matchAll(/v\d+\.\d+\.\d+/g)].map(match => match[0]);
check(visibleVersions.every(version => version === `v${fe}`), "all visible HTML frontend version labels match the running bundle");
const quickVisibleVersions = [...quickHtml.matchAll(/v\d+\.\d+\.\d+/g)].map(match => match[0]);
check(quickHtml.includes(`config.js?v=${fe}`) && quickVisibleVersions.every(version => version === `v${fe}`), "Quick Expense version labels and config cache tag match the running bundle");
check(quickInstall.includes('href="./quick-expense/manifest.webmanifest"'), "Quick Expense installer uses the same-origin nested manifest");
check(quickSw.includes(`mytrip-quick-separate-v${fe}`) && quickSw.includes(`app.js?v=${fe}`) && quickSw.includes(`app.runtime.css?v=${fe}`), "separate Quick Expense worker references the current shared frontend assets");
check(sw.includes(`mytrip-static-v${fe}`) && sw.includes(`app.runtime.js?v=${fe}`) && sw.includes(`app.runtime.css?v=${fe}`), "service-worker cache and asset versions match frontend");
check(config.includes("https://script.google.com/macros/s/") && config.includes("/exec"), "Google Apps Script endpoint is configured");
const quick = JSON.parse(read("quick-expense/manifest.webmanifest")), normal = JSON.parse(read("manifest.webmanifest"));
check(quick.id !== normal.id, "Quick Expense has a separate PWA identity");
check(quick.start_url.includes("quick-expense-home=1"), "Quick Expense starts at its no-login form");
check(new URL(quick.scope, "https://test.example/MyTrip/quick-expense/manifest.webmanifest").pathname === "/MyTrip/quick-expense/", "Quick Expense has its own narrow scope");
const child = require("child_process");
check(child.spawnSync(process.execPath, ["tools/sync-quick-expense-entry.js", "--check"], { cwd: root, stdio: "inherit" }).status === 0, "Quick Expense HTML entry matches the main shell");
try { require("zlib").gunzipSync(fs.readFileSync(path.join(root, "ocr/lang/eng.traineddata.gz"))); check(true, "English OCR model is a valid gzip asset"); }
catch { check(false, "English OCR model is corrupt"); }
// Inline install-page scripts are covered by the browser DOM suite below.
const tests = [
  "tests/mytrip-release.test.js", "tests/receipt-scan-dom.test.js", "tests/separate-quick-app.test.js",
  "tests/entry-transparency.test.js", "tests/settlement-print.test.js", "tests/settlement-reopen.test.js"
];
check(tests.every(file => fs.existsSync(path.join(root, file))), "all configured regression test files exist");
if (failed) process.exit(1);
console.log("\\nFrontend release verification passed. Apps Script backend source is external to this repository and is not syntax-tested here.");
