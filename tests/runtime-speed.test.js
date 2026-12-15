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
 w.HTMLElement.prototype.scrollIntoView=function(){};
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

for (const phone of [false,true]) test(`Save from Photos opens and highlights the new bill; save-and-add retains payer/date (${phone?'phone':'desktop'})`,async()=>{
 const errors=[],vc=new VirtualConsole();vc.on('jsdomError',error=>{if(!/scrollTo|navigation/.test(error.message))errors.push(error.message);});
 const dom=new JSDOM(fs.readFileSync(path.join(root,'index.html'),'utf8'),{url:'https://example.test/',runScripts:'outside-only',pretendToBeVisual:true,virtualConsole:vc});
 const w=dom.window,observers=[],Observer=w.MutationObserver;
 w.MutationObserver=class extends Observer{constructor(fn){super(fn);observers.push(this);}};
 w.matchMedia=q=>({matches:phone&&/max-width:\s*760px/.test(q),addEventListener(){},addListener(){}});w.scrollTo=()=>{};
 w.HTMLElement.prototype.scrollIntoView=function(){};
 w.MYTRIP_CONFIG={API_URL:''};w.fetch=async()=>({ok:false,json:async()=>({})});
 const d=w.document,submit=form=>form.dispatchEvent(new w.SubmitEvent('submit',{bubbles:true,cancelable:true,submitter:form.querySelector('.quick-expense-save')}));
 const openFromPhotos=async()=>{
  d.querySelector('#mainNav [data-tab="photos"]').click();await tick();
  if(phone)d.querySelector('[data-mt-plus]').click();
  else {d.querySelector('#globalQuickAdd').click();d.querySelector('button[data-quick-add="expense"]').click();}
  await tick();return d.querySelector('[data-form="expense"]');
 };
 try {
  w.eval(fs.readFileSync(path.join(root,'app.runtime.js'),'utf8'));
  d.querySelector('#previewDemoButton').click();await tick();d.querySelector('[data-open-admin-trip="GOA26"]').click();await tick();
  d.querySelector('#mainNav [data-tab="expenses"]').click();await tick();
  const filters=d.querySelector('[data-journey-filters]');filters.elements.query.value='no bill matches this';
  filters.dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));await tick();
  const sort=d.querySelector('[data-expense-sort]');sort.value='amount-desc';sort.dispatchEvent(new w.Event('change',{bubbles:true}));await tick();
  let form=await openFromPhotos();form.elements.amount.value='137';form.elements.label.value='Saved from Photos';form.elements.paidBy.value='Anita';
  submit(form);await tick();await tick();
  assert.equal(d.querySelector('#modal').classList.contains('hidden'),true);
  assert.equal(d.querySelector('#mainNav [data-tab="expenses"]').getAttribute('aria-current'),'page');
  assert.equal(d.querySelector('[data-expense-view]').dataset.expenseView,'expenses');
  assert.equal(d.querySelector('[data-journey-filters]').elements.query.value,'');assert.equal(d.querySelector('[data-expense-sort]').value,'newest');
  const first=d.querySelector('[data-saved-expense-id]');assert.ok(first.textContent.includes('Saved from Photos'));assert.ok(first.classList.contains('expense-saved-highlight'));
  assert.ok(d.querySelector('#toast').textContent.includes('expense saved'));
  form=await openFromPhotos();form.elements.amount.value='246';form.elements.label.value='Continue entry';form.elements.paidBy.value='Meera';form.elements.date.value='2026-11-21';
  form.dispatchEvent(new w.SubmitEvent('submit',{bubbles:true,cancelable:true,submitter:form.querySelector('[data-again]')}));await tick();await tick();
  const next=d.querySelector('[data-form="expense"]');assert.notEqual(next,form);assert.equal(d.querySelector('#modal').classList.contains('hidden'),false);
  assert.equal(next.elements.amount.value,'');assert.equal(next.elements.label.value,'');assert.equal(next.elements.paidBy.value,'Meera');assert.equal(next.elements.date.value,'2026-11-21');
  assert.equal(d.activeElement,next.elements.amount);assert.ok(d.querySelector('.expense-saved').textContent.includes('saved'));assert.deepEqual(errors,[]);
 }finally{observers.forEach(observer=>observer.disconnect());w.close();}
});
