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
