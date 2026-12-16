"use strict";
const {test} = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");
function setup(file, scope) {
  const handlers = {}, store = new Map();
  let online = true, body = "main", status = 200, redirected = false, type = "text/html", failWrite = false, stall = false, calls = 0;
  const abs = key => new URL(typeof key === "string" ? key : key.url, scope).href;
  const cache = {match: async key => store.get(abs(key))?.clone(), put: async (key,response) => {if(failWrite) throw Error("cache write failed"); store.set(abs(key),response.clone());}};
  const self = {location:new URL("sw.js", scope),registration:{scope},addEventListener:(name,fn)=>handlers[name]=fn};
  const fetched = [];
  const fetch = async request => {
    fetched.push(abs(request));
    calls++; if (stall) return new Promise(() => {}); if (!online) throw Error("offline");
    const response = new Response(body,{status,headers:{"content-type":type}});
    if (redirected) Object.defineProperty(response,"redirected",{value:true});
    return response;
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,"..",file),"utf8"),{self,URL,Response,fetch,caches:{open:async()=>cache},setTimeout,clearTimeout});
  return {
    state(next) {({online=online,body=body,status=status,redirected=redirected,type=type,failWrite=failWrite,stall=stall}=next);},
    fetched, get calls(){return calls;},
    async navigate(route, mode="navigate") {
      let pending; const background=[];
      handlers.fetch({request:{url:new URL(route,scope).href,method:"GET",mode},respondWith:p=>pending=p,waitUntil:p=>background.push(p)});
      if (!pending) return null;
      const response=await pending; await Promise.all(background);
      return {body:await response.text(),status:response.status};
    }
  };
}
for(const scope of ["https://mytrip.sutartech.com/","https://sutartech.github.io/MyTrip/"]) {
  for (const previous of ["4.100.27", "4.100.28", "4.100.29", "4.100.30", "4.100.31", "4.100.32", "4.100.33", "4.100.34", "4.100.35", "4.100.36", "4.100.37", "4.100.38", "4.100.39", "4.100.40", "4.100.41", "4.100.42", "4.100.43", "4.100.44", "4.100.45", "4.100.46", "4.100.47", "4.100.48", "4.100.49", "4.100.50", "4.100.51", "4.100.52", "4.100.53"]) test("Android " + previous + " loads the current header and plan actions, including offline: "+scope, async () => {
    const w = setup("sw.js", scope);
    const source = fs.readFileSync(path.join(__dirname, "../app.js"), "utf8");
    const version = source.match(/const frontendVersion = "([^"]+)"/)[1];
    assert.notEqual(version, previous);
    w.state({body:"Android page"}); await w.navigate("index.html?source=android");
    for (const file of ["app.js", "app.css", "journey.css"]) {
      const old = file + "?v=" + previous + (file === "app.css" && previous === "4.100.27" ? "&fix=itinerary-entry" : "");
      const current = file + "?v=" + version;
      w.state({online:true, body:"current " + file, type:file.endsWith(".js") ? "application/javascript" : "text/css"});
      await w.navigate(old, "cors");
      assert.equal(w.fetched.at(-1), new URL(current, scope).href);
      w.state({online:false});
      assert.equal((await w.navigate(current, "cors")).body, "current " + file);
      assert.equal((await w.navigate(old, "cors")).body, "current " + file);
    }
    w.state({online:true, type:"application/javascript"});
    for (const other of ["other/app.js?v=" + previous, "app.js?v=next", "receipt-scan.js?v=" + previous]) {
      await w.navigate(other, "cors");
      assert.equal(w.fetched.at(-1), new URL(other, scope).href);
    }
  });
  test("main and privacy remain isolated: "+scope,async()=>{
    const w=setup("sw.js",scope);
    w.state({body:"dashboard"}); await w.navigate("index.html?source=android");
    w.state({body:"privacy"}); await w.navigate("privacy.html");
    w.state({online:false});
    assert.equal((await w.navigate("")).body,"dashboard");
    assert.equal((await w.navigate("privacy.html")).body,"privacy");
    assert.equal(await w.navigate("unknown.html"),null);
  });
  test("failed or redirected navigation does not replace saved main screen: "+scope,async()=>{
    const w=setup("sw.js",scope);
    w.state({body:"dashboard"}); await w.navigate("");
    w.state({body:"not found",status:404}); assert.equal((await w.navigate("")).body,"dashboard");
    w.state({body:"redirected",status:200,redirected:true}); await w.navigate("");
    w.state({online:false}); assert.equal((await w.navigate("")).body,"dashboard");
  });
  test("Quick Expense installer is isolated: "+scope,async()=>{
    const w=setup("quick-expense/sw.js",scope+"quick-expense/");
    w.state({body:"expense"}); await w.navigate("index.html?quick-expense-home=1");
    w.state({body:"installer"}); await w.navigate("install.html");
    w.state({online:false});
    assert.equal((await w.navigate("")).body,"expense");
    assert.equal((await w.navigate("install.html")).body,"installer");
    assert.equal(await w.navigate("unknown.html"),null);
  });
}

test("failed static refresh retains last valid JavaScript",async()=>{
  const w=setup("sw.js","https://mytrip.sutartech.com/");
  w.state({body:"valid js",type:"application/javascript"});
  assert.equal((await w.navigate("app.js","cors")).body,"valid js");
  w.state({body:"server error",status:503,type:"text/html"});
  assert.equal((await w.navigate("app.js","cors")).body,"valid js");
  w.state({online:false});
  assert.equal((await w.navigate("app.js","cors")).body,"valid js");
});
test("HTML or redirected response cannot poison cached stylesheet",async()=>{
  const w=setup("sw.js","https://mytrip.sutartech.com/");
  w.state({body:"valid css",type:"text/css"});
  await w.navigate("app.css?v=1","cors");
  w.state({body:"login html",type:"text/html"});
  assert.equal((await w.navigate("app.css?v=1","cors")).body,"valid css");
  w.state({body:"redirected css",type:"text/css",redirected:true});
  await w.navigate("app.css?v=1","cors");
  w.state({online:false});
  assert.equal((await w.navigate("app.css?v=1","cors")).body,"valid css");
});
test("versioned application asset returns fresh content, tolerates cache write failure",async()=>{
  const w=setup("sw.js","https://mytrip.sutartech.com/");
  w.state({body:"old",type:"text/css"});
  await w.navigate("app.css?v=1","cors");
  w.state({body:"new"});
  assert.equal((await w.navigate("app.css?v=1","cors")).body,"new");
  w.state({online:false});
  assert.equal((await w.navigate("app.css?v=1","cors")).body,"new");
  w.state({online:true,body:"fresh uncached",failWrite:true});
  assert.equal((await w.navigate("other.css","cors")).body,"fresh uncached");
});
test("missing uncached static asset preserves HTTP status",async()=>{
  const w=setup("sw.js","https://mytrip.sutartech.com/");
  w.state({body:"not found",status:404});
  assert.equal((await w.navigate("missing.css","cors")).status,404);
});

test("public deletion page never replaces the offline dashboard",async()=>{
  const w=setup("sw.js","https://mytrip.sutartech.com/");
  w.state({body:"dashboard"});await w.navigate("");
  w.state({body:"deletion instructions"});await w.navigate("account-deletion.html");
  w.state({online:false});
  assert.equal((await w.navigate("")).body,"dashboard");
  assert.equal((await w.navigate("account-deletion.html")).body,"deletion instructions");
});

test("community guidelines have an isolated offline route",async()=>{
  const w=setup("sw.js","https://mytrip.sutartech.com/");
  w.state({body:"dashboard"});await w.navigate("");
  w.state({body:"guidelines"});await w.navigate("community-guidelines.html");
  w.state({online:false});
  assert.equal((await w.navigate("")).body,"dashboard");
  assert.equal((await w.navigate("community-guidelines.html")).body,"guidelines");
});

for (const [file,scope] of [["quick-expense/sw.js","https://sutartech.github.io/MyTrip/quick-expense/"],["tools/separate-quick-app/sw.js","https://sutartech.github.io/QuickExpense/"]]) {
  test("Quick Expense serves fresh scripts and rejects HTML cache poisoning: "+file,async()=>{
    const w=setup(file,scope);
    w.state({body:"old",type:"application/javascript"});
    await w.navigate("standalone.js?v=1","cors");
    w.state({body:"new"});
    assert.equal((await w.navigate("standalone.js?v=1","cors")).body,"new");
    w.state({body:"login page",type:"text/html"});
    assert.equal((await w.navigate("standalone.js?v=1","cors")).body,"new");
    w.state({online:false});
    assert.equal((await w.navigate("standalone.js?v=1","cors")).body,"new");
  });
  test("Quick Expense installer and app shell stay separate: "+file,async()=>{
    const w=setup(file,scope);
    w.state({body:"app"});await w.navigate("");
    w.state({body:"installer"});await w.navigate("install.html");
    w.state({online:false});
    assert.equal((await w.navigate("")).body,"app");
    assert.equal((await w.navigate("install.html")).body,"installer");
    assert.equal(await w.navigate("other.html"),null);
  });
}

for (const scope of ["https://mytrip.sutartech.com/", "https://sutartech.github.io/MyTrip/"]) {
 test("Saved shell and immutable assets do not wait for a stalled network: " + scope, async () => {
  const w = setup("sw.js", scope);
  await w.navigate("");
  const version = fs.readFileSync(path.join(__dirname,"../app.js"),"utf8").match(/const frontendVersion = "([^"]+)"/)[1];
  const script = "app.runtime.js?v=" + version;
  w.state({type:"application/javascript",body:"compact release"}); await w.navigate(script,"cors");
  const calls = w.calls;
  w.state({stall:true});
  let timer;
  try {
   const results = await Promise.race([Promise.all([w.navigate("?source=android"),w.navigate(script,"cors")]),new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error("cached startup waited for network")),100);})]);
   assert.equal(results[0].body,"main"); assert.equal(results[1].body,"compact release"); assert.equal(w.calls,calls);
  } finally {clearTimeout(timer);}
 });
}
test("An incomplete release cannot activate a mixed shell and script version", async () => {
 const handlers = {}; let activated = false;
 const self = {location:new URL("https://mytrip.sutartech.com/sw.js"),registration:{scope:"https://mytrip.sutartech.com/"},addEventListener:(name,fn)=>handlers[name]=fn,skipWaiting:async()=>{activated=true;}};
 const cache = {put:async()=>{},add:async()=>{}};
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,"../sw.js"),"utf8"), {self,URL,Response,Request,caches:{open:async()=>cache,keys:async()=>[]},fetch:async url=>new Response(String(url).endsWith("index.html") ? "<html>previous release</html>" : "asset",{headers:{"content-type":String(url).includes(".js?")?"application/javascript":String(url).includes(".css?")?"text/css":"text/html"}}),setTimeout,clearTimeout});
 let installation; handlers.install({waitUntil:p=>installation=p});
 await assert.rejects(installation,/version mismatch/); assert.equal(activated,false);
});

for(const stale of [false,true]) test('Worker installation reuses only matching-version runtime bytes: '+(stale?'reject stale banner':'reuse cached release'),async()=>{
 const version=fs.readFileSync(path.join(__dirname,'../app.js'),'utf8').match(/const frontendVersion = "([^"]+)"/)[1];
 const scope='https://mytrip.sutartech.com/',old=new Map(),current=new Map(),handlers={},fetches=[];
 const abs=key=>new URL(typeof key==='string'?key:key.url,scope).href;
 const runtime=['app.runtime.js','app.runtime.css','journey.runtime.css'].map(f=>f+'?v='+version);
 for(const f of runtime)old.set(abs(f),new Response('/*! MyTrip runtime v'+(stale?'0.0.0':version)+' */\nasset',{headers:{'content-type':f.includes('.js?')?'application/javascript':'text/css'}}));
 old.set(abs('fonts/plus-jakarta-sans-latin-v5.woff2'),new Response('font',{headers:{'content-type':'font/woff2'}}));
 const cacheFor=store=>({match:async key=>store.get(abs(key))?.clone(),put:async(key,response)=>store.set(abs(key),response.clone()),add:async()=>{}});
 let activated=false;
 const self={location:new URL('sw.js',scope),registration:{scope},addEventListener:(name,fn)=>handlers[name]=fn,skipWaiting:async()=>{activated=true;}};
 const fetch=async url=>{fetches.push(String(url));return new Response(String(url).endsWith('index.html')?runtime.map(f=>'<link href="'+f+'">').join(''):'/*! MyTrip runtime v'+version+' */\nnew asset',{headers:{'content-type':String(url).endsWith('index.html')?'text/html':String(url).includes('.js?')?'application/javascript':'text/css'}});};
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../sw.js'),'utf8'),{self,URL,Response,Request,fetch,caches:{keys:async()=>['mytrip-static-previous'],open:async name=>cacheFor(name==='mytrip-static-previous'?old:current)},setTimeout,clearTimeout});
 let installation;handlers.install({waitUntil:p=>installation=p});await installation;
 assert.equal(activated,true);assert.equal(fetches.filter(url=>url.includes('.runtime.')).length,stale?3:0);
 for(const f of runtime)assert.ok((await current.get(abs(f)).text()).startsWith('/*! MyTrip runtime v'+version+' */'));
});

test('The active worker identifies its exact release without a network request',()=>{
 const handlers={},source=fs.readFileSync(path.join(__dirname,'../sw.js'),'utf8');let reply;
 vm.runInNewContext(source,{self:{addEventListener:(name,fn)=>handlers[name]=fn},URL,setTimeout,clearTimeout});
 handlers.message({data:{type:'MYTRIP_RELEASE'},ports:[{postMessage:value=>reply=value}]});
 assert.equal(reply.version,source.match(/mytrip-static-v([\d.]+)/)[1]);
});

test('A saved versioned mobile stylesheet opens without a network revalidation',async()=>{
 const w=setup('sw.js','https://mytrip.sutartech.com/');
 w.state({body:'body{color:teal}',type:'text/css'});await w.navigate('mobile-accessibility.css?v=5','cors');const before=w.calls;
 w.state({online:false});assert.equal((await w.navigate('mobile-accessibility.css?v=5','cors')).body,'body{color:teal}');assert.equal(w.calls,before);
});
