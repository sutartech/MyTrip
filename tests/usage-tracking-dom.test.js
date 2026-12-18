const assert=require('node:assert/strict'),fs=require('fs'),vm=require('vm');
(async()=>{
 const {JSDOM}=require(process.env.MYTRIP_TEST_DEPENDENCIES ? require('node:path').join(process.env.MYTRIP_TEST_DEPENDENCIES,'jsdom') : 'jsdom');
 const dom=new JSDOM('<body></body>',{url:'https://sutartech.github.io/MyTrip/#st-test='+'a'.repeat(64),runScripts:'outside-only'}),w=dom.window;
 const original=w.Element.prototype.attachShadow;w.Element.prototype.attachShadow=function(o){return original.call(this,{...o,mode:'open'})};
 const script=w.document.createElement('script');script.dataset.app='mytrip';script.dataset.endpoint='https://usage.example.test/exec';Object.defineProperty(w.document,'currentScript',{value:script});
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true};w.HTMLDialogElement.prototype.close=function(){this.open=false};
 let time=0,hidden=false;const timers=[],calls=[];Object.defineProperty(w.performance,'now',{value:()=>time});Object.defineProperty(w.document,'hidden',{get:()=>hidden});w.document.hasFocus=()=>true;
 w.setInterval=(fn,delay)=>{timers.push({fn,delay});return timers.length};w.setTimeout=()=>1;w.clearTimeout=()=>{};
 w.crypto.randomUUID=require('node:crypto').randomUUID;
 w.fetch=async(u,options)=>{const p=JSON.parse(options.body);calls.push(p);return {ok:true,json:async()=>p.action==='usageStatus'?{ok:true,service:'usage',open:true,name:'Tester',campaign:'Internal',track:'internal'}:{ok:true,service:'usage'}}};
 vm.runInContext(fs.readFileSync(require('node:path').join(__dirname,'../SutarTech-Usage.js'),'utf8'),dom.getInternalVMContext());
 const flush=async()=>{for(let i=0;i<100;i++)await Promise.resolve()};await flush();const root=w.document.querySelector('div').shadowRoot;
 assert(root.querySelector('dialog').open);assert(!calls.some(p=>p.action==='usagePulse'));
 root.querySelector('#start').click();await flush();assert(calls.some(p=>p.action==='usagePulse'));assert(!root.querySelector('dialog').open);
 const tick=timers.find(t=>t.delay===1000).fn,pulse=timers.find(t=>t.delay===30000).fn;
 for(let i=0;i<31;i++){time+=1000;tick()}pulse();await flush();assert.equal(calls.at(-1).entries[0].seconds,31);
 hidden=true;for(let i=0;i<10;i++){time+=1000;tick()}pulse();await flush();assert.equal(calls.at(-1).entries[0].seconds,31);
 hidden=false;for(let i=0;i<60;i++){time+=1000;tick()}pulse();await flush();assert(calls.at(-1).entries[0].seconds<=60);
 assert(JSON.parse(w.localStorage.getItem('st.usage.mytrip')).consent);
 root.querySelector('#open').click();root.querySelector('#stop').click();assert.equal(w.localStorage.getItem('st.usage.mytrip'),null);
 const count=calls.length;time+=1000;tick();pulse();await flush();assert.equal(calls.length,count);
 dom.window.close();console.log('PASS client DOM: explicit consent, duration, hidden/idle pause, persistent settings and stop/forget.');
 const second=new JSDOM('<body><section id="accessScreen"><button id="previewDemoButton">Try Demo</button></section></body>',{url:'https://sutartech.github.io/MyTrip/',runScripts:'outside-only'}),v=second.window;
 const source=v.document.createElement('script');source.dataset.app='mytrip';source.dataset.endpoint='https://usage.example.test/exec';Object.defineProperty(v.document,'currentScript',{value:source});
 const attach=v.Element.prototype.attachShadow;v.Element.prototype.attachShadow=function(o){return attach.call(this,{...o,mode:'open'})};v.HTMLDialogElement.prototype.showModal=function(){this.open=true};v.HTMLDialogElement.prototype.close=function(){this.open=false};v.crypto.randomUUID=require('node:crypto').randomUUID;v.setInterval=()=>1;
 const sent=[];v.fetch=async(u,o)=>{const p=JSON.parse(o.body);sent.push(p);return {ok:true,json:async()=>p.action==='usageEnrollRequest'?{ok:true,service:'usage',challenge:'c'.repeat(64),message:'Code sent if current.'}:p.action==='usageEnrollVerify'?{ok:true,service:'usage',token:'d'.repeat(64)}:p.action==='usageStatus'?{ok:true,service:'usage',open:true,name:'Current tester',campaign:'Current test',track:'closed'}:{ok:true,service:'usage'}}};
 vm.runInContext(fs.readFileSync(require('node:path').join(__dirname,'../SutarTech-Usage.js'),'utf8'),second.getInternalVMContext());
 const ui=v.document.querySelector('div').shadowRoot;assert(ui.querySelector('#open').hidden,'Testing settings do not alter the welcome screen');v.document.getElementById('previewDemoButton').click();assert(!ui.querySelector('dialog').open,'Demo never opens a monitoring prompt');assert.equal(sent.length,0);v.document.getElementById('accessScreen').classList.add('hidden');await flush();assert.equal(ui.querySelector('#open').hidden,true,'Entering the app keeps Testing hidden by default');
 v.MyTripTestingTab={enabled:true};v.dispatchEvent(new v.Event('mytrip:testing-tab-change'));assert.equal(ui.querySelector('#open').hidden,false,'Administrator can show the tab');assert.equal(sent.length,0,'Showing the tab never starts monitoring');
 v.MyTripTestingTab={enabled:false};v.dispatchEvent(new v.Event('mytrip:testing-tab-change'));assert.equal(ui.querySelector('#open').hidden,true,'Administrator can hide it again');
 v.MyTripTestingTab={enabled:true};v.dispatchEvent(new v.Event('mytrip:testing-tab-change'));ui.querySelector('#open').click();assert(ui.querySelector('dialog').open,'Monitoring remains available by an explicit optional action');
 ui.querySelector('#testerEmail').value='current@example.test';ui.querySelector('#testerConsent').checked=true;await ui.querySelector('#enroll').onsubmit({preventDefault(){}});assert.equal(sent[0].action,'usageEnrollRequest');assert.equal(sent[0].consent,true);
 ui.querySelector('#testerCode').value='123456';await ui.querySelector('#verify').onsubmit({preventDefault(){}});await flush();assert(sent.some(p=>p.action==='usagePulse'));assert.equal(JSON.parse(v.localStorage.getItem('st.usage.mytrip')).token,'d'.repeat(64));assert(!ui.querySelector('dialog').open);assert.equal(ui.querySelector('#feedback'),null);
 v.MyTripTestingTab={enabled:false};v.dispatchEvent(new v.Event('mytrip:testing-tab-change'));assert.equal(ui.querySelector('#open').hidden,false,'Connected tester retains access to Stop sharing');ui.querySelector('#stop').click();assert.equal(ui.querySelector('#open').hidden,true,'Forgetting tester restores the hidden default');second.window.close();console.log('PASS tester setup: unobstructed welcome/demo, no automatic email, optional verification and remembered automatic sharing.');

 const path=require('node:path'),{VirtualConsole}=require(process.env.MYTRIP_TEST_DEPENDENCIES ? path.join(process.env.MYTRIP_TEST_DEPENDENCIES,'jsdom') : 'jsdom');
 const third=new JSDOM(fs.readFileSync(path.join(__dirname,'../index.html'),'utf8'),{url:'https://mytrip.sutartech.com/',runScripts:'outside-only',pretendToBeVisual:true,virtualConsole:new VirtualConsole()}),a=third.window,observers=[],Observer=a.MutationObserver;
 a.MutationObserver=class extends Observer{constructor(fn){super(fn);observers.push(this)}};a.matchMedia=()=>({matches:false,addEventListener(){},addListener(){}});a.scrollTo=()=>{};a.HTMLElement.prototype.scrollIntoView=function(){};a.MYTRIP_CONFIG={API_URL:''};a.fetch=async()=>({ok:false,json:async()=>({})});
 try{
  let appSource=fs.readFileSync(path.join(__dirname,'../app.js'),'utf8'),at=appSource.indexOf('\n})();',appSource.indexOf('/* MYTRIP FAMILY SHARING CORE END */'));
  appSource=appSource.slice(0,at)+'\nwindow.__testingTab={state,renderAllTrips,showTestingTabSetting};'+appSource.slice(at);a.eval(appSource);
  const d=a.document,wait=()=>new Promise(resolve=>setTimeout(resolve,40)),h=a.__testingTab;
  assert.equal(a.MyTripTestingTab.enabled,false);d.querySelector('#previewDemoButton').click();await wait();assert.equal(a.MyTripTestingTab.enabled,false,'Demo does not activate Testing');
  d.querySelector('#testingTabSetting').click();let form=d.querySelector('#testingTabForm');assert(form,'Library administrator control opens the editor');form.elements.enabled.checked=true;form.dispatchEvent(new a.Event('submit',{bubbles:true,cancelable:true}));assert.equal(a.MyTripTestingTab.enabled,true);assert.equal(a.localStorage.getItem('mytrip_testing_tab_v1'),null,'Demo does not write the real setting');
  d.querySelector('#hubSignOut').click();assert.equal(a.MyTripTestingTab.enabled,false,'Sign-out clears the demo override');
  h.state.demoMode=false;h.state.accountUsername='administrator';h.renderAllTrips([], '', false);d.querySelector('#testingTabSetting').click();form=d.querySelector('#testingTabForm');form.elements.enabled.checked=true;form.dispatchEvent(new a.Event('submit',{bubbles:true,cancelable:true}));assert.equal(a.localStorage.getItem('mytrip_testing_tab_v1'),'on');assert.equal(a.MyTripTestingTab.enabled,true);
  d.querySelector('#testingTabSetting').click();form=d.querySelector('#testingTabForm');form.elements.enabled.checked=false;form.querySelector('[data-cancel]').click();assert.equal(a.localStorage.getItem('mytrip_testing_tab_v1'),'on','Cancel preserves the saved choice');
  d.querySelector('#hubSignOut').click();h.state.accessRole='traveller';h.showTestingTabSetting();assert.equal(d.querySelector('#testingTabForm'),null,'Traveller cannot change the setting');assert.match(d.querySelector('#toast').textContent,/administrator/);
  // A new page in the same installation adopts the saved administrator choice.
  a.eval(appSource);assert.equal(a.MyTripTestingTab.enabled,true,'Saved preference survives application reload');
  a.__testingTab.state.authenticated=true;a.__testingTab.state.accessRole='administrator';a.__testingTab.showTestingTabSetting();form=d.querySelector('#testingTabForm');form.elements.enabled.checked=false;form.dispatchEvent(new a.Event('submit',{bubbles:true,cancelable:true}));assert.equal(a.localStorage.getItem('mytrip_testing_tab_v1'),'off');assert.equal(a.MyTripTestingTab.enabled,false);
  console.log('PASS administrator controls: hidden default, enable/disable, cancel, persistence, demo isolation and traveller restriction.');
 }finally{observers.forEach(o=>o.disconnect());third.window.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
