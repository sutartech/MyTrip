"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const root=path.resolve(__dirname,".."),source=fs.readFileSync(path.join(root,"app.js"),"utf8");
const start=source.indexOf("  function quickExpensePublicLink("),end=source.indexOf("  function quickExpenseDefaultExpiry(",start);
assert.ok(start>=0&&end>start);
function link(base,standalone=false,config={}){
 const c=vm.createContext({URL,document:{baseURI:base},quickExpenseStandalone:standalone,config,apiUrlReady:()=>true,apiUrl:"https://script.google.com/macros/s/TEST/exec"});
 vm.runInContext(source.slice(start,end),c);return new URL(c.quickExpensePublicLink("t".repeat(43)));
}
test("Main-app expense links keep the independent app on both old and custom domains",()=>{
 for(const base of ["https://sutartech.github.io/MyTrip/","https://sutartech.github.io/MyTrip/index.html","https://mytrip.sutartech.com/","https://mytrip.sutartech.com/index.html"]){
  const actual=link(base);assert.equal(actual.origin,"https://sutartech.github.io");assert.equal(actual.pathname,"/QuickExpense/index.html");assert.equal(actual.searchParams.get("quick-expense"),"1");assert.equal(actual.searchParams.get("api"),"https://script.google.com/macros/s/TEST/exec");assert.equal(actual.hash,"#qe="+"t".repeat(43));
 }
});
test("Standalone links stay on their own origin and an explicit configured app URL is retained",()=>{
 assert.equal(link("https://sutartech.github.io/QuickExpense/index.html",true).pathname,"/QuickExpense/index.html");
 assert.equal(link("https://quickexpense.example.test/",true).origin,"https://quickexpense.example.test");
 assert.equal(link("https://mytrip.sutartech.com/",false,{QUICK_EXPENSE_APP_URL:"https://quickexpense.example.test/"}).origin,"https://quickexpense.example.test");
});
test("PWA scopes and shortcuts resolve correctly at the custom-domain root",()=>{
 const manifest=JSON.parse(fs.readFileSync(path.join(root,"manifest.webmanifest"),"utf8"));
 const base="https://mytrip.sutartech.com/manifest.webmanifest";
 assert.equal(new URL(manifest.scope,base).href,"https://mytrip.sutartech.com/");
 assert.equal(new URL(manifest.start_url,base).pathname,"/index.html");
 assert.equal(new URL(manifest.shortcuts[0].url,base).pathname,"/quick-expense/index.html");
 for(const icon of manifest.icons)assert.equal(new URL(icon.src,base).origin,"https://mytrip.sutartech.com");
});
