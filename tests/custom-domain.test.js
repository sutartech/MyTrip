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
    const mobile = html.indexOf('href="mobile-accessibility.css?v=3"');
    assert.ok(mobile > html.indexOf('href="journey.css?v='));
    assert.ok(mobile < html.indexOf("</head>"));
  }
  for (const file of ["sw.js","quick-expense/sw.js","tools/separate-quick-app/sw.js","tools/build-separate-quick-app.js"]) assert.ok(read(file).includes("mobile-accessibility.css?v=3"));
  const css = read("mobile-accessibility.css");
  assert.match(css,/prefers-reduced-motion:reduce/);
  assert.match(css,/animation:none!important/);
  assert.match(css,/min-height:44px!important/);
  assert.match(css,/font-size:16px!important/);
});

function refreshHarness() {
  const state = {authenticated:true,demoMode:false,data:{trip:{tripId:"T1"},settlements:[]},accessRole:"administrator",accountUsername:"owner",travellerId:"",pin:"session-A",currentUser:"Owner",loginMode:"trip"};
  const notices=[], calls=[], saved=[];
  let resolve;
  const context=vm.createContext({state, navigator:{onLine:true}, financialMutationRevision:0, apiUrlReady:()=>true,
    toast:(s)=>notices.push(s),api:(action)=>{calls.push(action);return new Promise(r=>{resolve=r})},authPayload:()=>({}), normalize:x=>x,
    cacheTripBundle:()=>{},saveOfflineTripCache:x=>saved.push(x),renderPlanPill:()=>{},loadStickyNotes:()=>{},hydrateShell:()=>{},render:()=>{},renderStickyNotes:()=>{},updatePrintArea:()=>{},migrateCompletedStickyNotes:()=>{},setOfflineState:()=>{},
    pendingDeletes:new Map(),activeRequests:0,flushingQueue:false,readOfflineQueue:()=>[],queueEntryForCurrentAccess:()=>true,flushOfflineQueue:async()=>{},renderOfflineBanner:()=>{}});
  const a=source.indexOf("  let fullTripRefreshRunning = false;"), b=source.indexOf("  function showCreateTrip(",a);
  assert.ok(a>=0&&b>a);
  vm.runInContext(source.slice(a,b),context);
  return {state,context,notices,calls,saved,reply:data=>resolve(data)};
}
test("mobile sync refreshes the trip and saves an offline snapshot",async()=>{
  const h=refreshHarness();const result=h.context.syncCurrentTrip();
  h.reply({trip:{tripId:"T1"},accessRole:"administrator",settlements:[{id:"S1"}]});
  await result;assert.equal(h.state.data.settlements.length,1);assert.equal(h.saved.length,1);assert.equal(h.saved[0].roleOverride,"administrator");assert.deepEqual(h.calls,["getTrip"]);
});
test("a stale refresh cannot cross account or session changes",async()=>{
  const h=refreshHarness();const result=h.context.refreshTrip();h.state.pin="session-B";
  h.reply({trip:{tripId:"T1"},accessRole:"administrator",settlements:[{id:"S1"}]});
  assert.equal(await result,false);assert.equal(h.saved.length,0);assert.equal(h.state.data.settlements.length,0);
});
test("offline and active edit block manual sync without discarding work",async()=>{
  const h=refreshHarness();h.context.navigator.onLine=false;await h.context.syncCurrentTrip();
  h.context.navigator.onLine=true;h.state.expenseRowEditId="E1";await h.context.syncCurrentTrip();
  assert.equal(h.calls.length,0);assert.match(h.notices[0],/offline/i);assert.match(h.notices[1],/edit/i);
});
test("overlapping full refreshes are suppressed",async()=>{
  const h=refreshHarness();const first=h.context.refreshTrip();assert.equal(await h.context.refreshTrip(),false);
  h.reply({trip:{tripId:"T1"},accessRole:"administrator",settlements:[]});assert.equal(await first,true);assert.equal(h.calls.length,1);
});
test("mobile More menu exposes the existing trip sync operation",()=>{
  assert.match(source,/data-mt-action="sync"/);
  assert.match(source,/if \(a === "sync"\) \{ syncCurrentTrip\(\); return; \}/);
  assert.match(source,/more.setAttribute\("aria-current", "page"\)/);
});

test("trip snapshots are scoped to the signed-in account and browser session",()=>{
  const storage=()=>Object.assign(Object.create(null),{setItem(k,v){this[k]=String(v)},getItem(k){return this[k]||null},removeItem(k){delete this[k]}});
  const localStorage=storage(),sessionStorage=storage();
  const state={accountUsername:"Owner"};
  localStorage.setItem("mytrip_cache_v1_T1","old private data");
  localStorage.setItem("mytrip_last_trip_v1","old private data");
  localStorage.setItem("mytrip_offline_queue_v1","pending");
  const c=vm.createContext({localStorage,sessionStorage,state});
  vm.runInContext(extract("offlineTripCacheKey","  function clearSession()"),c);
  assert.equal(localStorage.getItem("mytrip_cache_v1_T1"),null);
  assert.equal(localStorage.getItem("mytrip_last_trip_v1"),null);
  c.saveOfflineTripCache({data:{trip:{tripId:"T1"}},name:"Owner"});
  assert.equal(c.readOfflineTripCache("T1").owner,"owner");
  assert.equal(localStorage.getItem("mytrip_cache_v2_T1"),null);
  state.accountUsername="Other";
  assert.equal(c.readOfflineTripCache("T1"),null);
  state.accountUsername="Owner";c.clearOfflineTripCaches();
  assert.equal(c.readOfflineTripCache("T1"),null);
  assert.equal(localStorage.getItem("mytrip_offline_queue_v1"),"pending");
});
test("both repair paths preserve unsynchronised entries",()=>{
  assert.match(source,/key !== offlineQueueKey && !keep.has\(key\)/);
  assert.match(read("repair.html"),/var KEEP = \[[^\]]*"mytrip_offline_queue_v1"/);
  assert.match(source,/pendingDeletes.size \|\| activeRequests \|\| flushingQueue/);
});
test("privacy policy is discoverable on the sign-in and mobile menu",()=>{
  assert.match(read("index.html"),/href="\.\/privacy.html"/);
  assert.match(source,/href="\.\/privacy.html"[^>]*><span>Privacy policy/);
});

test("public deletion request page and privacy contacts are reachable from app",()=>{
  const policy=read("privacy.html"), deletion=read("account-deletion.html");
  assert.doesNotMatch(policy,/your-email@gmail\.com/);
  for(const email of ["privacy@sutartech.com","mytrip@sutartech.com","support@sutartech.com"]) assert.ok(policy.includes(email));
  assert.match(deletion,/mailto:privacy@sutartech\.com\?subject=/);
  assert.match(deletion,/does not itself delete an account/);
  assert.match(read("index.html"),/href="\.\/account-deletion.html"/);
  assert.match(source,/href="\.\/account-deletion.html"/);
  assert.match(read("sw.js"),/"account-deletion.html": "\.\/account-deletion.html"/);
});

test("safety reporting prepares an encoded email without credentials",()=>{
  const context=vm.createContext({encodeURIComponent});
  vm.runInContext(extract("safetyReportMailto","  function openSafetyReport("),context);
  const url=new URL(context.safetyReportMailto("Photo","P&1","T1","Spam or fraud","A & B?"));
  assert.equal(url.protocol,"mailto:");
  assert.equal(url.pathname,"mytrip@sutartech.com");
  assert.equal(url.searchParams.get("subject"),"MyTrip safety report");
  assert.match(url.searchParams.get("body"),/Record ID: P&1/);
  assert.match(url.searchParams.get("body"),/A & B\?/);
  for(const kind of ["Photo","Experience","Traveller","Other"]) assert.ok(source.includes('data-safety-kind="'+kind+'"'));
  assert.match(source,/No report is submitted automatically/);
  assert.match(read("index.html"),/community-guidelines\.html/);
  assert.match(read("community-guidelines.html"),/Personal blocking and centralised report tracking are not yet available/);
});

test("tester invitation accepts only official MyTrip join URLs",()=>{
  const c=vm.createContext({URL});
  vm.runInContext(extract("inviteCodeFromLink","  function openTesterInvitation("),c);
  for(const url of ["https://mytrip.sutartech.com/?join=abc","https://mytrip.sutartech.com/index.html?join=abc","https://sutartech.github.io/MyTrip/?join=abc"]) assert.equal(c.inviteCodeFromLink(url),"abc");
  for(const url of ["https://example.com/?join=abc","https://mytrip.sutartech.com/quick-expense/?join=abc","https://play.google.com/apps/testing/com.sutartech.mytrip","https://mytrip.sutartech.com/?trip=T1","https://x:y@mytrip.sutartech.com/?join=abc"]) assert.equal(c.inviteCodeFromLink(url),"");
});
test("invitation registration uses a distinct form and explicit approval",()=>{
  assert.match(source,/id="inviteRegistrationForm"/);
  assert.match(source,/api\("joinTripByInvite", \{ code,/);
  assert.match(source,/fd.has\("acceptGuidelines"\)/);
  assert.match(source,/!inviteQuery.get\("join"\) && !inviteQuery.get\("trip"\)/);
  assert.match(read("index.html"),/id="joinTesterButton"/);
  assert.match(read("index.html"),/id="joinForm"/);
  assert.match(source,/MyTrip – Closed Testing 2026/);
  assert.match(source,/createClosedTestTrip/);
});

test("tester shortcuts appear before sign-in; existing buttons occur only once",()=>{
  for(const path of ["index.html","quick-expense/index.html"]){
    const h=read(path);
    for(const id of ["joinTesterButton","previewDemoButton","testerFeedbackButton"]){
      assert.equal(h.split('id="'+id+'"').length,2);
      assert.ok(h.indexOf('id="'+id+'"')<h.indexOf('id="accountLoginForm"'));
    }
  }
  assert.match(read("mobile-accessibility.css"),/\.access-shell>\.access-art\{display:none!important\}/);
});
test("tester feedback email encodes content and does not claim submission",()=>{
  const c=vm.createContext({encodeURIComponent,frontendVersion:"4.100.11"});
  vm.runInContext(extract("testerFeedbackMailto","  function openTesterFeedback("),c);
  const u=new URL(c.testerFeedbackMailto("4","Sync & offline","A & B?"));
  assert.equal(u.pathname,"mytrip@sutartech.com");
  assert.match(u.searchParams.get("body"),/4\/5/);
  assert.match(u.searchParams.get("body"),/A & B\?/);
  assert.match(source,/Feedback is not sent automatically/);
  assert.match(source,/if \(state.demoMode\) return openTesterFeedback/);
});

test("quick tester feedback has five neutral rating options and a private Play route",()=>{
  const start=source.indexOf("  function openTesterFeedback(");
  const end=source.indexOf("  function openTesterInvitation(",start);
  const body=source.slice(start,end);
  assert.match(body,/\[1,2,3,4,5\]/);
  assert.match(body,/initialRating = ""/);
  assert.match(body,/name="rating"/);
  assert.match(body,/Send via email/);
  assert.match(body,/location.href = href/);
  assert.match(body,/play.google.com\/store\/apps\/details\?id=com.sutartech.mytrip/);
  assert.match(body,/Public reviews are not required/);
});

test("feedback category follows current feature and remains editable",()=>{
  const c=vm.createContext({});
  vm.runInContext(extract("testerFeedbackCategory","  function currentTesterCategory("),c);
  assert.equal(c.testerFeedbackCategory("itinerary"),"Trip planning");
  assert.equal(c.testerFeedbackCategory("expenses","settle"),"Settlements");
  assert.equal(c.testerFeedbackCategory("expenses","expenses"),"Expenses and splitting");
  assert.equal(c.testerFeedbackCategory("hub"),"Demo and navigation");
  assert.equal(c.testerFeedbackCategory("unknown"),"Overall / general");
  assert.match(source,/select name="area" required/);
  assert.match(source,/testerFeedbackMailto\(rating, area, comment\)/);
  assert.match(source,/categories.includes\(area\)/);
});
test("demo feedback is available in hub and trip screens without real account writes",()=>{
  for(const p of ["index.html","quick-expense/index.html"]){
    const h=read(p);
    assert.match(h,/id="demoHubFeedback" class="demo-feedback-bar" hidden/);
    assert.match(h,/id="demoTripFeedback" class="demo-feedback-bar" hidden/);
  }
  assert.match(source,/bar.hidden = !state.demoMode/);
  assert.match(source,/if \(!state.demoMode\) return;\s*openTesterFeedback/);
  assert.match(source,/demo-feedback-end/);
  assert.match(source,/updateDemoFeedbackBars\(\);\s*loadStickyNotes/);
  assert.match(source,/updateDemoFeedbackBars\(\);\s*closeModal\(\); updateVersionLabels/);
});
