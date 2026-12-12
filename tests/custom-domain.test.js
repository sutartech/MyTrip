"use strict";
const {test} = require("node:test"), assert = require("node:assert/strict"), vm = require("node:vm");
const fs = require("node:fs"), path = require("node:path");
const read = p => fs.readFileSync(path.join(__dirname, "..", p), "utf8");
const source = read("app.js");
function extract(start, end) {
  const a = source.indexOf("  function " + start + "(");
  const b = source.indexOf(end, a);
  assert.ok(a >= 0 && b > a);
  return source.slice(a, b);
}
test("production invitations use custom domain; previews remain local", () => {
  const fn = extract("mytripPublicLink", "  async function loadJoinAdmin(");
  for (const [href, expected] of [
    ["https://mytrip.sutartech.com/index.html?old=1", "https://mytrip.sutartech.com/"],
    ["https://sutartech.github.io/MyTrip/", "https://mytrip.sutartech.com/"],
    ["https://preview.example/MyTrip/index.html", "https://preview.example/MyTrip/index.html"]
  ]) {
    const c = vm.createContext({URL, location:{href}});
    vm.runInContext(fn,c);
    assert.equal(c.mytripPublicLink(new URLSearchParams({trip:"T1"})), expected+"?trip=T1");
  }
  assert.match(source,/mytripPublicLink\(p\)/);
  assert.match(source,/mytripPublicLink\(inviteParams\)/);
});
test("custom domain routes Quick Expense to established separate app", () => {
  const fn = extract("quickExpensePublicLink", "  function quickExpenseDefaultExpiry(");
  for (const baseURI of ["https://mytrip.sutartech.com/", "https://mytrip.sutartech.com/index.html", "https://sutartech.github.io/MyTrip/"]) {
    const c = vm.createContext({URL, document:{baseURI}, quickExpenseStandalone:false, apiUrlReady:()=>false});
    vm.runInContext(fn,c);
    const url = new URL(c.quickExpensePublicLink("abc123"));
    assert.equal(url.origin+url.pathname,"https://sutartech.github.io/QuickExpense/index.html");
    assert.equal(url.searchParams.get("quick-expense"),"1");
    assert.equal(url.hash,"#qe=abc123");
    assert.equal(url.searchParams.has("qe"),false);
  }
});
test("PWA scope and canonical link work on the new origin", () => {
  const root = "https://mytrip.sutartech.com/";
  const m = JSON.parse(read("manifest.webmanifest"));
  assert.equal(new URL(m.scope,root+"manifest.webmanifest").href,root);
  assert.equal(new URL(m.start_url,root+"manifest.webmanifest").origin,new URL(root).origin);
  const q = JSON.parse(read("quick-expense/manifest.webmanifest"));
  assert.equal(new URL(q.scope,root+"quick-expense/manifest.webmanifest").href,root+"quick-expense/");
  assert.match(read("index.html"), /rel="canonical" href="https:\/\/mytrip\.sutartech\.com\/"/);
  assert.match(read("quick-expense/install.html"), /href="\.\/quick-expense\/manifest\.webmanifest"/);
});

test("Digital Asset Links authorize exactly the supplied MyTrip Play signing certificates", () => {
  const manifest = JSON.parse(read("android/twa-manifest.json"));
  const statements = JSON.parse(read(".well-known/assetlinks.json"));
  assert.equal(manifest.host, "mytrip.sutartech.com");
  assert.equal(manifest.packageId, "com.sutartech.mytrip");
  assert.equal(statements.length, 1);
  const statement = statements[0];
  assert.deepEqual(statement.relation, ["delegate_permission/common.handle_all_urls"]);
  assert.equal(statement.target.namespace, "android_app");
  assert.equal(statement.target.package_name, manifest.packageId);
  const fingerprints = statement.target.sha256_cert_fingerprints;
  assert.deepEqual(fingerprints, [
    "7B:DA:00:AA:7C:48:B0:72:A5:73:84:85:07:B1:42:F8:6F:3C:88:C7:6A:DF:C9:F6:27:C1:37:8B:3E:B6:78:74",
    "C8:FC:05:BA:D5:2F:13:BC:4C:EA:31:B2:EC:CC:6C:2F:9C:6E:1E:18:89:53:75:EC:79:CB:8C:2F:93:5F:0A:94",
    "1D:46:EE:07:14:3A:7C:4C:05:25:54:0A:C1:D6:78:EB:72:81:3D:4B:9B:D8:19:E3:FB:1F:81:BE:45:2F:68:60"
  ]);
  assert.ok(fingerprints.every(f => /^(?:[0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(f)));
  assert.equal(new Set(fingerprints).size, fingerprints.length);
});

test("mobile readability stylesheet is loaded last and available offline", () => {
  for (const file of ["index.html", "quick-expense/index.html"]) {
    const html = read(file);
    const mobile = html.indexOf('href="mobile-accessibility.css?v=1"');
    assert.ok(mobile > html.indexOf('href="journey.css?v='));
    assert.ok(mobile < html.indexOf("</head>"));
  }
  for (const file of ["sw.js","quick-expense/sw.js","tools/separate-quick-app/sw.js","tools/build-separate-quick-app.js"]) assert.ok(read(file).includes("mobile-accessibility.css?v=1"));
  const css = read("mobile-accessibility.css");
  assert.match(css,/prefers-reduced-motion:reduce/);
  assert.match(css,/animation:none!important/);
  assert.match(css,/min-height:44px!important/);
  assert.match(css,/font-size:16px!important/);
});
