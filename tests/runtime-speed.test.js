"use strict";
const {test}=require('node:test'), assert=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path');
const {JSDOM,VirtualConsole}=require(path.join(process.env.MYTRIP_TEST_DEPENDENCIES,'jsdom'));
const root=path.resolve(__dirname,'..');
const tick=()=>new Promise(resolve=>setTimeout(resolve,30));
test('Compact browser bundle opens demo tabs and saves an expense with selected payer and category',async()=>{
 const errors=[],vc=new VirtualConsole();vc.on('jsdomError',error=>{if(!/scrollTo|navigation/.test(error.message))errors.push(error.message);});
 const dom=new JSDOM(fs.readFileSync(path.join(root,'index.html'),'utf8'),{url:'https://example.test/',runScripts:'outside-only',pretendToBeVisual:true,virtualConsole:vc});
 const w=dom.window, observers=[],Observer=w.MutationObserver;
 w.MutationObserver=class extends Observer{constructor(fn){super(fn);observers.push(this);}};
 w.matchMedia=()=>({matches:false,addEventListener(){},addListener(){}});w.scrollTo=()=>{};
 w.MYTRIP_CONFIG={API_URL:''};w.fetch=async()=>({ok:false,json:async()=>({})});
 try {
  w.eval(fs.readFileSync(path.join(root,'app.runtime.js'),'utf8'));
  const d=w.document;d.querySelector('#previewDemoButton').click();await tick();
  d.querySelector('[data-open-admin-trip="GOA26"]').click();await tick();
  for(const tab of ['itinerary','expenses','overview']) {d.querySelector(`#mainNav [data-tab="${tab}"]`).click();await tick();assert.ok(d.querySelector('#view').textContent.trim());}
  d.querySelector('#mainNav [data-tab="expenses"]').click();await tick();d.querySelector('[data-add="expense"]').click();await tick();
  const form=d.querySelector('[data-form="expense"]');assert.ok(form);
  form.elements.amount.value='125';form.elements.label.value='Runtime speed lunch';
  form.elements.paidBy.value='Anita';form.elements.category.value='Food';
  form.dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));await tick();await tick();
  assert.ok(d.querySelector('#view').textContent.includes('Runtime speed lunch'));assert.ok(d.querySelector('#view').textContent.includes('Anita'));
  assert.deepEqual(errors,[]);
 } finally {observers.forEach(observer=>observer.disconnect());w.close();}
});
