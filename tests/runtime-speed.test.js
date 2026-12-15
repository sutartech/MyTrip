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
  if(phone){const table=d.querySelector('table.expense-register-grid');assert.ok(table);assert.equal(table.querySelectorAll('thead th').length,7);assert.equal(table.querySelectorAll('tbody>tr').length,6);assert.equal(table.querySelectorAll('tbody>tr')[0].querySelectorAll(':scope>td').length,7);}
  const first=d.querySelector('[data-saved-expense-id]');assert.ok(first.textContent.includes('Saved from Photos'));assert.ok(first.classList.contains('expense-saved-highlight'));
  assert.ok(d.querySelector('#toast').textContent.includes('expense saved'));
  form=await openFromPhotos();form.elements.amount.value='246';form.elements.label.value='Continue entry';form.elements.paidBy.value='Meera';form.elements.date.value='2026-11-21';
  form.dispatchEvent(new w.SubmitEvent('submit',{bubbles:true,cancelable:true,submitter:form.querySelector('[data-again]')}));await tick();await tick();
  const next=d.querySelector('[data-form="expense"]');assert.notEqual(next,form);assert.equal(d.querySelector('#modal').classList.contains('hidden'),false);
  assert.equal(next.elements.amount.value,'');assert.equal(next.elements.label.value,'');assert.equal(next.elements.paidBy.value,'Meera');assert.equal(next.elements.date.value,'2026-11-21');
  assert.equal(d.activeElement,next.elements.amount);assert.ok(d.querySelector('.expense-saved').textContent.includes('saved'));assert.deepEqual(errors,[]);
 }finally{observers.forEach(observer=>observer.disconnect());w.close();}
});

test('Opening the sign-in screen does not start Apps Script or download profile/thumbnail metadata',async()=>{
 const vc=new VirtualConsole(),requests=[];
 const dom=new JSDOM(fs.readFileSync(path.join(root,'index.html'),'utf8'),{url:'https://example.test/',runScripts:'outside-only',pretendToBeVisual:true,virtualConsole:vc});
 const w=dom.window,observers=[],Observer=w.MutationObserver;
 w.MutationObserver=class extends Observer{constructor(fn){super(fn);observers.push(this);}};
 w.matchMedia=()=>({matches:false,addEventListener(){},addListener(){}});w.scrollTo=()=>{};
 w.MYTRIP_CONFIG={API_URL:'https://script.google.com/macros/s/test/exec'};
 w.fetch=async(url,options)=>{requests.push({url:String(url),body:options?.body});return {ok:false,json:async()=>({})};};
 try{w.eval(fs.readFileSync(path.join(root,'app.runtime.js'),'utf8'));await new Promise(resolve=>setTimeout(resolve,1750));assert.deepEqual(requests,[]);assert.equal(w.document.querySelector('#accessScreen').classList.contains('hidden'),false);}
 finally{observers.forEach(observer=>observer.disconnect());w.close();}
});

test('Welcome graphic is substantially smaller and the app uses one local variable font',()=>{
 const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
 assert.ok(fs.statSync(path.join(root,'welcome-v1.webp')).size<fs.statSync(path.join(root,'02-MyTrip-Feature-Graphic-1024x500.png')).size*.2);
 assert.ok(html.includes('fonts/plus-jakarta-sans-latin-v5.woff2'));assert.ok(!html.includes('fonts.googleapis.com'));assert.ok(html.includes('welcome-v1.webp'));
});

test('Live expense search updates only results, keeps typing focus and ignores a search after tab navigation',async()=>{
 const errors=[],vc=new VirtualConsole();vc.on('jsdomError',error=>{if(!/scrollTo|navigation/.test(error.message))errors.push(error.message);});
 const dom=new JSDOM(fs.readFileSync(path.join(root,'index.html'),'utf8'),{url:'https://example.test/',runScripts:'outside-only',pretendToBeVisual:true,virtualConsole:vc});
 const w=dom.window,observers=[],Observer=w.MutationObserver;
 w.MutationObserver=class extends Observer{constructor(fn){super(fn);observers.push(this);}};
 w.matchMedia=q=>({matches:/max-width:\s*760px/.test(q),addEventListener(){},addListener(){}});w.scrollTo=()=>{};w.HTMLElement.prototype.scrollIntoView=function(){};
 w.MYTRIP_CONFIG={API_URL:''};w.fetch=async()=>({ok:false,json:async()=>({})});
 try{
  w.eval(fs.readFileSync(path.join(root,'app.runtime.js'),'utf8'));const d=w.document;
  d.querySelector('#previewDemoButton').click();await tick();d.querySelector('[data-open-admin-trip="GOA26"]').click();await tick();d.querySelector('#mtTabbar [data-tab=expenses]').click();await tick();
  const input=d.querySelector('[data-journey-filters] input[name=query]'),summary=d.querySelector('.journey-money-summary'),header=d.querySelector('.topbar');input.focus();input.value='taxi';input.dispatchEvent(new w.Event('input',{bubbles:true}));await new Promise(resolve=>setTimeout(resolve,230));
  assert.equal(d.querySelector('[data-journey-filters] input[name=query]'),input);assert.equal(d.activeElement,input);assert.equal(d.querySelector('.journey-money-summary'),summary);assert.equal(d.querySelector('.topbar'),header);
  assert.equal(d.querySelectorAll('.expense-register-grid tbody>tr').length,1);assert.match(d.querySelector('.expense-register-grid').textContent,/Airport taxi/);assert.match(summary.textContent,/32,450/);
  input.value='late search';input.dispatchEvent(new w.Event('input',{bubbles:true}));d.querySelector('#mtTabbar [data-tab=itinerary]').click();await new Promise(resolve=>setTimeout(resolve,230));
  assert.ok(d.querySelector('.plan-record-panel'));assert.equal(d.querySelector('.expense-register-results'),null);assert.deepEqual(errors,[]);
 }finally{observers.forEach(observer=>observer.disconnect());w.close();}
});

test('Large expense registers render 25 rows at a time while totals include every matching bill',()=>{
 const vm=require('node:vm'),source=fs.readFileSync(path.join(root,'app.js'),'utf8');
 const fn=source.slice(source.indexOf('  function renderExpenseRegisterResults('),source.indexOf('  function renderExpenseRegister(phone'));
 const expenses=Array.from({length:1000},(_,i)=>({id:String(i),label:'Bill '+i,amount:1,date:'2026-12-15',paidBy:'A',category:'Food'}));
 const state={data:{expenses},expenseRenderLimit:25};
 const c=vm.createContext({state,spent:()=>1000,sortedExpenseRegister:rows=>[...rows].reverse(),journeyFilteredExpenses:rows=>rows,canEditRecords:()=>false,isAdmin:()=>false,savedExpenseClass:()=>'',esc:String,displayDate:String,money:{format:n=>'INR '+n},expenseShareBadge:()=>'',expenseSortControl:()=>'',activeExpenseFilterCount:()=>0,expenseColumnStyle:()=>'',expenseColumnLabels:['Expense','Date','Category','Payer','Amount','Actions']});
 vm.runInContext(fn,c);let html=c.renderExpenseRegisterResults(true);
 assert.equal((html.match(/data-saved-expense-id=/g)||[]).length,25);assert.ok(html.includes('INR 1000'));assert.ok(html.includes('975 remaining'));assert.ok(html.indexOf('Bill 999')<html.indexOf('Bill 998'));
 state.expenseRenderLimit=50;html=c.renderExpenseRegisterResults(true);assert.equal((html.match(/data-saved-expense-id=/g)||[]).length,50);assert.ok(html.includes('950 remaining'));
 assert.equal(state.data.expenses.length,1000);
});

test('First cache installation does not restart the already loaded application',async()=>{
 const dom=new JSDOM(fs.readFileSync(path.join(root,'index.html'),'utf8'),{url:'https://example.test/',runScripts:'outside-only',pretendToBeVisual:true,virtualConsole:new VirtualConsole()});
 const w=dom.window,handlers={},observers=[],Observer=w.MutationObserver;let messages=0;
 w.MutationObserver=class extends Observer{constructor(fn){super(fn);observers.push(this);}};
 w.matchMedia=()=>({matches:false,addEventListener(){},addListener(){}});w.scrollTo=()=>{};w.MYTRIP_CONFIG={API_URL:''};
 w.requestIdleCallback=fn=>fn();
 Object.defineProperty(w.navigator,'serviceWorker',{value:{controller:null,register:async()=>({update:async()=>{}}),addEventListener:(name,fn)=>{handlers[name]=fn;}}});
 try{
  w.eval(fs.readFileSync(path.join(root,'app.runtime.js'),'utf8'));await tick();
  w.navigator.serviceWorker.controller={postMessage:()=>{messages++;}};
  assert.equal(typeof handlers.controllerchange,'function');await handlers.controllerchange();
  assert.equal(messages,0);assert.equal(w.sessionStorage.getItem('mytrip_sw_reloaded_4.100.55'),null);
 }finally{observers.forEach(observer=>observer.disconnect());w.close();}
});
