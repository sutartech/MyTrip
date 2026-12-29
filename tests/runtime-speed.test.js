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
  if(phone){const table=d.querySelector('table.expense-register-grid');assert.ok(table);assert.equal(table.querySelectorAll('thead th').length,5);assert.equal(table.querySelectorAll('tbody>tr').length,6);assert.equal(table.querySelectorAll('tbody>tr')[0].querySelectorAll(':scope>td').length,5);}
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
 const c=vm.createContext({state,spent:()=>1000,sortedExpenseRegister:rows=>[...rows].reverse(),journeyFilteredExpenses:rows=>rows,canEditRecords:()=>false,isAdmin:()=>false,savedExpenseClass:()=>'',esc:String,displayDate:String,money:{format:n=>'INR '+n},expenseShareBadge:()=>'',expenseSortControl:()=>'',activeExpenseFilterCount:()=>0,expenseVisibleColumns:()=>[{key:'date',label:'Date'},{key:'amount',label:'Amount'},{key:'reason',label:'Reason'},{key:'payer',label:'Paid by'},{key:'actions',label:'Actions'}],expenseColumnDefinitions:[],expenseColumnStyle:()=>'',expenseColumnLabels:['Expense','Date','Category','Payer','Amount','Actions']});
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

for(const phone of [false,true])test(`Date-first optional expense columns persist without changing totals or an unfinished row (${phone?'phone':'desktop'})`,async()=>{
 const errors=[],vc=new VirtualConsole();vc.on('jsdomError',error=>{if(!/scrollTo|navigation/.test(error.message))errors.push(error.message);});
 const dom=new JSDOM(fs.readFileSync(path.join(root,'index.html'),'utf8'),{url:'https://example.test/',runScripts:'outside-only',pretendToBeVisual:true,virtualConsole:vc});
 const w=dom.window,observers=[],Observer=w.MutationObserver;w.MutationObserver=class extends Observer{constructor(fn){super(fn);observers.push(this);}};
 w.matchMedia=q=>({matches:phone&&/max-width:\s*760px/.test(q),addEventListener(){},addListener(){}});w.scrollTo=()=>{};w.HTMLElement.prototype.scrollIntoView=function(){};
 w.MYTRIP_CONFIG={API_URL:''};const d=w.document;
 const headings=()=>[...d.querySelectorAll(phone?'.expense-register-grid th':'.expense-action-table .expense-table-header>[data-expense-column]')].map(e=>e.dataset.expenseColumn);
 const choice=key=>d.querySelector(`[data-expense-column-choice="${key}"]`);
 const toggle=key=>{const input=choice(key);input.checked=!input.checked;input.dispatchEvent(new w.Event('change',{bubbles:true}));};
 try{
  w.eval(fs.readFileSync(path.join(root,'app.runtime.js'),'utf8'));d.querySelector('#previewDemoButton').click();await tick();d.querySelector('[data-open-admin-trip="GOA26"]').click();await tick();d.querySelector('#mainNav [data-tab="expenses"]').click();await tick();
  assert.deepEqual(headings(),['date','amount','reason','payer','actions']);
  if(phone){const row=d.querySelector('[data-saved-expense-id]');assert.equal(row.querySelector('.expense-bill-payer').textContent,'Paid by '+row.querySelector('[data-expense-column="payer"]').textContent);}
  const filters=d.querySelector('[data-journey-filters]');filters.elements.query.value='₹1,200';filters.elements.query.dispatchEvent(new w.Event('input',{bubbles:true}));await new Promise(r=>setTimeout(r,220));assert.equal(d.querySelectorAll('[data-saved-expense-id]').length,1);assert.equal(d.querySelector('[data-expense-filter-count]').textContent,'(1 active)');
  d.querySelector('[data-journey-clear]').click();await tick();assert.equal(d.querySelectorAll('[data-saved-expense-id]').length,5);assert.equal(d.querySelector('[data-expense-filter-count]').hidden,true);

  const total=d.querySelector('.journey-money-summary').textContent;
  for(const key of ['category','sharing','receipt'])toggle(key);
  assert.deepEqual(headings(),['date','amount','reason','payer','category','sharing','receipt','actions']);
  assert.equal(d.querySelector('.journey-money-summary').textContent,total);
  assert.equal(d.querySelectorAll('[data-saved-expense-id]').length,5);
  const stripes=[...d.querySelectorAll('[data-saved-expense-id]')].map(e=>e.dataset.expenseStripe);assert.deepEqual(stripes,['0','1','0','1','0']);
  d.querySelector('#mainNav [data-tab="overview"]').click();await tick();d.querySelector('#mainNav [data-tab="expenses"]').click();await tick();assert.equal(choice('category').checked,true);assert.equal(headings().length,8);
  const row=d.querySelector('[data-saved-expense-id]'),more=row.querySelector('[data-expense-more]');more.click();assert.equal(more.getAttribute('aria-expanded'),'true');assert.equal(row.querySelector('.expense-more-panel').hidden,false);
  row.querySelector('[data-row-edit-expense]').click();await tick();const form=d.querySelector('[data-expense-row-form]');assert.ok(form);form.elements.label.value='Unfinished edit stays here';assert.equal(choice('category').disabled,true);
  toggle('category');assert.equal(form.elements.label.value,'Unfinished edit stays here');assert.equal(choice('category').checked,true);
  d.querySelector('[data-journey-clear]').click();d.querySelector('[data-journey-day="today"]').click();assert.ok(form.isConnected);assert.equal(form.elements.label.value,'Unfinished edit stays here');

  d.querySelector('[data-cancel-expense-row]').click();await tick();assert.equal(d.querySelector('.journey-money-summary').textContent,total);assert.deepEqual(errors,[]);
 }finally{observers.forEach(observer=>observer.disconnect());w.close();}
});

test('Long browser caching is limited to public versioned static assets',()=>{
 const headers=fs.readFileSync(path.join(root,'_headers'),'utf8'),paths=headers.split('\n').filter(line=>line.startsWith('/'));
 assert.deepEqual(paths,['/app.runtime.js','/app.runtime.css','/journey.runtime.css','/fonts/plus-jakarta-sans-latin-v5.woff2','/welcome-v1.webp','/mobile-accessibility.css']);
 assert.equal((headers.match(/immutable/g)||[]).length,6);
 for(const file of ['app.runtime.js','app.runtime.css','journey.runtime.css'])assert.match(fs.readFileSync(path.join(root,'index.html'),'utf8'),new RegExp(file.replaceAll('.','\\.')+'\\?v='+fs.readFileSync(path.join(root,'app.js'),'utf8').match(/const frontendVersion = "([^"]+)"/)[1].replaceAll('.','\\.')));
});

test('The cached opening page contains its public config and needs no config.js network gate',()=>{
 const html=fs.readFileSync(path.join(root,'index.html'),'utf8'),config=fs.readFileSync(path.join(root,'config.js'),'utf8');
 const dom=new JSDOM(html);try{
  const bootstrap=dom.window.document.querySelector('#mytrip-bootstrap-config');assert.ok(bootstrap);assert.equal(bootstrap.textContent.trim(),config.trim());
  assert.equal(dom.window.document.querySelector('script[src^="config.js"],link[rel="preload"][href^="config.js"]'),null);
  assert.equal(new URL(JSON.parse(fs.readFileSync(path.join(root,'manifest.webmanifest'),'utf8')).start_url,'https://example.test/manifest.webmanifest').pathname,'/');
  assert.equal(new URL(JSON.parse(fs.readFileSync(path.join(root,'android/twa-manifest.json'),'utf8')).startUrl,'https://example.test').pathname,'/');
 }finally{dom.window.close();}
});

for(const trigger of ['load','focusin'])test(`Initial page finishes independently of dashboard styles; ${trigger} starts one shared download`,async()=>{
 const dom=new JSDOM(fs.readFileSync(path.join(root,'index.html'),'utf8'),{url:'https://example.test/',runScripts:'outside-only',pretendToBeVisual:true,virtualConsole:new VirtualConsole()});
 const w=dom.window,d=w.document;
 try{
  Object.defineProperty(d,'readyState',{value:'loading',configurable:true});
  const links=[...d.querySelectorAll('link[data-mytrip-style]')];assert.equal(links.length,3);assert.ok(links.every(link=>!link.hasAttribute('href')));
  w.eval(d.querySelector('#mytrip-view-style-loader').textContent);assert.ok(links.every(link=>!link.hasAttribute('href')));
  if(trigger==='load')w.dispatchEvent(new w.Event('load'));else d.querySelector('#loginUsername').dispatchEvent(new w.Event('focusin',{bubbles:true}));
  await tick();assert.ok(links.every(link=>link.hasAttribute('href')));
  const first=w.ensureMyTripStyles();assert.equal(w.ensureMyTripStyles(),first);let finished=false;first.then(()=>finished=true);
  links[0].dispatchEvent(new w.Event('load'));links[1].dispatchEvent(new w.Event('load'));await tick();assert.equal(finished,false);
  links[2].dispatchEvent(new w.Event('load'));await first;assert.equal(finished,true);assert.ok(links.every(link=>link.media==='all'));
 }finally{w.close();}
});

test('Fast demo tap waits for dashboard styling while keeping the opening screen visible',async()=>{
 const dom=new JSDOM(fs.readFileSync(path.join(root,'index.html'),'utf8'),{url:'https://example.test/',runScripts:'outside-only',pretendToBeVisual:true,virtualConsole:new VirtualConsole()});
 const w=dom.window,d=w.document,observers=[],Observer=w.MutationObserver;w.MutationObserver=class extends Observer{constructor(fn){super(fn);observers.push(this);}};
 w.matchMedia=()=>({matches:false,addEventListener(){},addListener(){}});w.scrollTo=()=>{};w.HTMLElement.prototype.scrollIntoView=function(){};w.MYTRIP_CONFIG={API_URL:''};
 try{
  w.eval(d.querySelector('#mytrip-view-style-loader').textContent);w.eval(fs.readFileSync(path.join(root,'app.runtime.js'),'utf8'));
  d.querySelector('#previewDemoButton').click();await tick();assert.equal(d.querySelector('#accessScreen').classList.contains('hidden'),false);assert.equal(d.querySelector('#accountHub').classList.contains('hidden'),true);
  [...d.querySelectorAll('link[data-mytrip-style]')].forEach(link=>link.dispatchEvent(new w.Event('load')));await tick();assert.equal(d.querySelector('#accountHub').classList.contains('hidden'),false);assert.match(d.querySelector('#accountHub').textContent,/Goa Escape/);
 }finally{observers.forEach(observer=>observer.disconnect());w.close();}
});

test('A completed login keeps the welcome screen until styles are ready and clears the password after entering',async()=>{
 const dom=new JSDOM(fs.readFileSync(path.join(root,'index.html'),'utf8'),{url:'https://example.test/',runScripts:'outside-only',pretendToBeVisual:true,virtualConsole:new VirtualConsole()});
 const w=dom.window,d=w.document,observers=[],Observer=w.MutationObserver;w.MutationObserver=class extends Observer{constructor(fn){super(fn);observers.push(this);}};
 w.matchMedia=()=>({matches:false,addEventListener(){},addListener(){}});w.scrollTo=()=>{};w.MYTRIP_CONFIG={API_URL:'https://script.google.com/macros/s/test/exec'};
 let logins=0;w.fetch=async(url,options)=>{const body=JSON.parse(options.body);if(body.action==='login')logins++;return {ok:true,json:async()=>({ok:true,data:body.action==='login'?{backendVersion:'4.33.0',sessionSecret:'test-session-not-a-real-token',account:{username:'test-owner'},accessRole:'administrator',trips:[]}: {}})};};
 try{
  w.eval(d.querySelector('#mytrip-view-style-loader').textContent);w.eval(fs.readFileSync(path.join(root,'app.runtime.js'),'utf8'));
  const form=d.querySelector('#accountLoginForm');form.elements.username.value='test-owner';form.elements.password.value='not-a-real-password';form.dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));await tick();
  assert.equal(logins,1);assert.equal(d.querySelector('#accessScreen').classList.contains('hidden'),false);assert.equal(form.querySelector('[type=submit]').disabled,true);
  [...d.querySelectorAll('link[data-mytrip-style]')].forEach(link=>link.dispatchEvent(new w.Event('load')));await tick();await tick();
  assert.equal(d.querySelector('#accountHub').classList.contains('hidden'),false);assert.equal(form.elements.password.value,'');assert.equal(logins,1);
 }finally{observers.forEach(observer=>observer.disconnect());w.close();}
});

function otpLoginFixture(){
 const dom=new JSDOM(fs.readFileSync(path.join(root,'index.html'),'utf8'),{url:'https://example.test/',runScripts:'outside-only',pretendToBeVisual:true,virtualConsole:new VirtualConsole()});
 const w=dom.window,d=w.document,observers=[],Observer=w.MutationObserver,calls=[];
 w.MutationObserver=class extends Observer{constructor(fn){super(fn);observers.push(this);}};
 w.matchMedia=()=>({matches:false,addEventListener(){},addListener(){}});w.scrollTo=()=>{};w.HTMLElement.prototype.scrollIntoView=function(){};
 w.MYTRIP_CONFIG={API_URL:'https://script.google.com/macros/s/test/exec'};
 let now=Date.now(),respond=body=>({ok:true,data:body.action==='requestLoginOtp'?{challengeId:'challenge-one',maskedDestination:'o***@example.test',expiresMinutes:10}:{}});
 w.Date.now=()=>now;
 w.fetch=async(url,options)=>{const body=JSON.parse(options.body);calls.push(body);return {ok:true,json:async()=>await respond(body)};};
 w.eval(fs.readFileSync(path.join(root,'app.runtime.js'),'utf8'));
 return {w,d,calls,handle(fn){respond=fn;},advance(ms){now+=ms;w.dispatchEvent(new w.Event('focus'));},submit(){d.querySelector('#otpLoginForm').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));},close(){observers.forEach(o=>o.disconnect());w.close();}};
}
test('OTP replaces the password form; resend waits one minute, preserves a failed attempt and binds verification to the requested account',async()=>{
 const f=otpLoginFixture(),{w,d,calls}=f;
 try{
  d.querySelector('#loginUsername').value='otp-owner';d.querySelector('#loginPassword').value='not-a-real-password';d.querySelector('#sendLoginOtp').click();await tick();
  assert.equal(calls.filter(x=>x.action==='requestLoginOtp').length,1);assert.equal(d.querySelector('#accountLoginForm').classList.contains('hidden'),true);assert.equal(d.querySelector('#otpLoginForm').classList.contains('hidden'),false);
  assert.equal(d.querySelector('#loginPassword').value,'');assert.equal(d.activeElement,d.querySelector('#loginOtp'));assert.equal(d.querySelector('#loginTitle').textContent,'Check your email');assert.equal(d.querySelector('#resendLoginOtp').disabled,true);
  d.querySelector('#resendLoginOtp').click();await tick();assert.equal(calls.filter(x=>x.action==='requestLoginOtp').length,1);
  f.advance(61000);assert.equal(d.querySelector('#resendLoginOtp').disabled,false);d.querySelector('#loginOtp').value='111111';
  f.handle(()=>({ok:false,error:'The new code could not be sent.'}));d.querySelector('#resendLoginOtp').click();await tick();
  assert.equal(d.querySelector('#loginOtp').value,'111111');assert.match(d.querySelector('#otpLoginError').textContent,/could not be sent/);assert.equal(d.querySelector('#loginOtp').hasAttribute('aria-invalid'),false);
  f.handle(body=>({ok:true,data:body.action==='requestLoginOtp'?{challengeId:'challenge-two',maskedDestination:'o***@example.test',expiresMinutes:10}:{}}));d.querySelector('#resendLoginOtp').click();await tick();
  assert.equal(d.querySelector('#loginOtp').value,'');assert.equal(d.querySelector('#otpLoginError').hidden,true);assert.equal(d.querySelector('#resendLoginOtp').disabled,true);
  d.querySelector('#loginUsername').value='other-account';d.querySelector('#loginOtp').value='123';const before=calls.length;f.submit();await tick();assert.equal(calls.length,before);assert.match(d.querySelector('#otpLoginError').textContent,/6-digit/);
  f.handle(()=>({ok:false,error:'Incorrect or expired OTP.'}));d.querySelector('#loginOtp').value='222222';f.submit();await tick();
  const verification=calls.findLast(x=>x.action==='loginWithOtp');assert.equal(verification.identifier,'otp-owner');assert.equal(verification.challengeId,'challenge-two');assert.equal(d.querySelector('#otpLoginError').hidden,false);assert.equal(d.querySelector('#loginOtp').getAttribute('aria-invalid'),'true');
  d.querySelector('#loginOtp').dispatchEvent(new w.Event('input',{bubbles:true}));assert.equal(d.querySelector('#otpLoginError').hidden,true);
  f.handle(body=>({ok:true,data:body.action==='loginWithOtp'?{sessionSecret:'test-session-only',account:{username:'otp-owner'},accessRole:'administrator',trips:[]}:{}}));f.submit();await tick();await tick();
  assert.equal(d.querySelector('#accountHub').classList.contains('hidden'),false);assert.equal(d.querySelector('#otpLoginForm').classList.contains('hidden'),true);assert.equal(d.querySelector('#loginOtp').value,'');
 }finally{f.close();}
});
test('Back to sign in cancels a pending resend and ignores a late OTP response',async()=>{
 const f=otpLoginFixture(),{d,calls}=f;
 try{
  d.querySelector('#loginUsername').value='otp-owner';d.querySelector('#sendLoginOtp').click();await tick();f.advance(61000);
  let reply;f.handle(()=>new Promise(resolve=>{reply=resolve;}));d.querySelector('#resendLoginOtp').click();await tick();assert.equal(d.querySelector('#resendLoginOtp').disabled,true);
  d.querySelector('#cancelLoginOtp').click();assert.equal(d.querySelector('#accountLoginForm').classList.contains('hidden'),false);assert.equal(d.querySelector('#loginPassword').required,true);assert.equal(d.querySelector('#loginUsername').value,'otp-owner');assert.equal(d.activeElement,d.querySelector('#loginUsername'));
  reply({ok:true,data:{challengeId:'cancelled-challenge',maskedDestination:'o***@example.test'}});await tick();assert.equal(d.querySelector('#otpLoginForm').classList.contains('hidden'),true);assert.equal(d.querySelector('#loginTitle').textContent,'Welcome');assert.equal(d.querySelector('#sendLoginOtp').disabled,false);
  assert.equal(calls.filter(x=>x.action==='requestLoginOtp').length,2);
 }finally{f.close();}
});
test('Incomplete OTP replies stay on the password form and duplicate requests do not send extra emails',async()=>{
 const f=otpLoginFixture(),{w,d,calls}=f;
 try{
  d.querySelector('#loginUsername').value='otp-owner';let reply;f.handle(()=>new Promise(resolve=>{reply=resolve;}));d.querySelector('#sendLoginOtp').click();await tick();
  d.querySelector('#sendLoginOtp').dispatchEvent(new w.Event('click',{bubbles:true}));await tick();assert.equal(calls.length,1);
  reply({ok:true,data:{maskedDestination:'o***@example.test'}});await tick();assert.equal(d.querySelector('#accountLoginForm').classList.contains('hidden'),false);assert.equal(d.querySelector('#otpLoginForm').classList.contains('hidden'),true);assert.match(d.querySelector('#toast').textContent,/incomplete/);
 }finally{f.close();}
});
test('Cancelling OTP verification while dashboard styles load prevents a late sign-in',async()=>{
 const f=otpLoginFixture(),{w,d}=f;
 try{
  d.querySelector('#loginUsername').value='otp-owner';d.querySelector('#sendLoginOtp').click();await tick();let ready;w.ensureMyTripStyles=()=>new Promise(resolve=>{ready=resolve;});
  f.handle(()=>({ok:true,data:{sessionSecret:'test-session-only',account:{username:'otp-owner'},accessRole:'administrator',trips:[]}}));d.querySelector('#loginOtp').value='222222';f.submit();await tick();assert.equal(typeof ready,'function');
  d.querySelector('#cancelLoginOtp').click();ready();await tick();await tick();assert.equal(d.querySelector('#accountHub').classList.contains('hidden'),true);assert.equal(d.querySelector('#accessScreen').classList.contains('hidden'),false);assert.equal(d.querySelector('#accountLoginForm').classList.contains('hidden'),false);
 }finally{f.close();}
});

test('Password recovery keeps errors beside fields, shows both passwords and sends one reset for the requested account',async()=>{
 const f=otpLoginFixture(),{w,d,calls}=f;let reply;
 f.handle(body=>body.action==='requestPasswordResetOtp'?{ok:true,data:{challengeId:'recovery-one',maskedDestination:'r***@example.test',expiresMinutes:10}}:body.action==='resetPasswordWithOtp'?new Promise(resolve=>{reply=resolve;}):{ok:true,data:{}});
 try{
  d.querySelector('#loginUsername').value='recovery-owner';d.querySelector('#forgotPassword').click();await tick();
  const form=d.querySelector('#passwordRecoveryForm');assert.ok(form);assert.equal(d.activeElement,form.elements.otp);
  const toggle=form.querySelector('[data-show-reset-password]');toggle.click();assert.equal(form.elements.newPassword.type,'text');assert.equal(form.elements.confirmPassword.type,'text');assert.equal(toggle.getAttribute('aria-pressed'),'true');toggle.click();assert.equal(form.elements.confirmPassword.type,'password');
  form.elements.otp.value='123456';form.elements.newPassword.value='not-a-real-password';form.elements.confirmPassword.value='different';
  const submit=()=>form.dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));submit();await tick();
  assert.equal(calls.filter(x=>x.action==='resetPasswordWithOtp').length,0);assert.match(d.querySelector('#passwordRecoveryError').textContent,/do not match/);assert.equal(d.activeElement,form.elements.confirmPassword);assert.equal(form.elements.confirmPassword.getAttribute('aria-invalid'),'true');
  form.elements.confirmPassword.value='not-a-real-password';form.elements.confirmPassword.dispatchEvent(new w.Event('input',{bubbles:true}));assert.equal(d.querySelector('#passwordRecoveryError').hidden,true);
  form.elements.otp.value='123';submit();await tick();assert.match(d.querySelector('#passwordRecoveryError').textContent,/6-digit/);assert.equal(calls.filter(x=>x.action==='resetPasswordWithOtp').length,0);
  form.elements.otp.value='123456';d.querySelector('#loginUsername').value='another-account';submit();submit();await tick();
  const reset=calls.filter(x=>x.action==='resetPasswordWithOtp');assert.equal(reset.length,1);assert.equal(reset[0].identifier,'recovery-owner');assert.equal(reset[0].challengeId,'recovery-one');assert.equal(form.getAttribute('aria-busy'),'true');assert.equal(form.elements.newPassword.disabled,true);
  d.querySelector('#closeModal').click();assert.equal(form.isConnected,true,'Reset in progress cannot be accidentally dismissed');
  reply({ok:false,error:'Incorrect OTP. 4 attempts remain.'});await tick();assert.equal(form.elements.newPassword.disabled,false);assert.equal(form.elements.newPassword.value,'not-a-real-password');assert.match(d.querySelector('#passwordRecoveryError').textContent,/Incorrect OTP/);assert.equal(d.activeElement,form.elements.otp);
  submit();await tick();reply({ok:true,data:{sessionSecret:'test-reset-session',account:{username:'recovery-owner'},accessRole:'administrator',trips:[]}});await tick();await tick();
  assert.equal(d.querySelector('#accountHub').classList.contains('hidden'),false);assert.equal(form.isConnected,false);assert.equal(form.elements.newPassword.value,'');assert.equal(d.querySelector('#loginPassword').value,'');
 }finally{f.close();}
});
for(const change of ['account','demo'])test(`A pending recovery request is sent once and cannot reopen a modal after changing ${change}`,async()=>{
 const f=otpLoginFixture(),{w,d,calls}=f;let reply;
 f.handle(body=>body.action==='requestPasswordResetOtp'?new Promise(resolve=>{reply=resolve;}):{ok:true,data:{}});
 try{
  d.querySelector('#loginUsername').value='recovery-owner';d.querySelector('#forgotPassword').click();d.querySelector('#forgotPassword').dispatchEvent(new w.Event('click',{bubbles:true}));await tick();assert.equal(calls.filter(x=>x.action==='requestPasswordResetOtp').length,1);
  if(change==='account')d.querySelector('#loginUsername').value='another-account';else{d.querySelector('#previewDemoButton').click();await tick();}
  reply({ok:true,data:{challengeId:'late-recovery',maskedDestination:'r***@example.test',expiresMinutes:10}});await tick();assert.equal(d.querySelector('#passwordRecoveryForm'),null);assert.equal(d.querySelector('#forgotPassword').disabled,false);
  if(change==='demo')assert.equal(d.querySelector('#accountHub').classList.contains('hidden'),false);
 }finally{f.close();}
});

function sharedTripTestReply(){return {ok:true,data:{trip:{tripId:'GOA26',name:'Shared test trip',createdBy:'Test organiser',destination:'Goa',startDate:'2026-12-18',endDate:'2026-12-20',budget:1000},accessRole:'traveller',permissions:{},members:[],expenses:[],settlements:[],itinerary:[],checklist:[]}};}
test('Shared trip access shows opening feedback, prevents duplicates and keeps an error for correction before a successful retry',async()=>{
 const f=otpLoginFixture(),{w,d,calls}=f;let reply;
 f.handle(body=>body.action==='getTrip'?new Promise(resolve=>{reply=resolve;}):{ok:true,data:{}});
 try{
  d.querySelector('#sharedTripAccess').open=true;const form=d.querySelector('#joinForm'),submit=()=>form.dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));form.elements.tripId.value='  goa26  ';form.elements.pin.value=' shared-secret ';
  submit();submit();await tick();const requests=calls.filter(x=>x.action==='getTrip');assert.equal(requests.length,1);assert.equal(requests[0].tripId,'GOA26');assert.equal(requests[0].pin,' shared-secret ');assert.equal(form.getAttribute('aria-busy'),'true');assert.equal(form.elements.pin.readOnly,true);assert.match(form.querySelector('[type=submit]').textContent,/Opening/);
  reply({ok:false,error:'The shared trip password is incorrect.'});await tick();assert.equal(form.getAttribute('aria-busy'),'false');assert.equal(form.elements.pin.readOnly,false);assert.equal(form.elements.pin.value,' shared-secret ');assert.equal(d.querySelector('#sharedAccessError').hidden,false);assert.match(d.querySelector('#sharedAccessError').textContent,/incorrect/);
  form.elements.pin.value='correct-shared-secret';form.elements.pin.dispatchEvent(new w.Event('input',{bubbles:true}));assert.equal(d.querySelector('#sharedAccessError').hidden,true);submit();await tick();reply(sharedTripTestReply());await tick();await tick();
  assert.equal(d.querySelector('#dashboard').classList.contains('hidden'),false);assert.equal(d.querySelector('#accountHub').classList.contains('hidden'),true);assert.equal(form.elements.pin.value,'');assert.equal(calls.filter(x=>x.action==='getTrip').length,2);
 }finally{f.close();}
});
test('Closing shared access cancels a late trip response, including while dashboard styles load',async()=>{
 const f=otpLoginFixture(),{w,d}=f;let reply;
 f.handle(body=>body.action==='getTrip'?new Promise(resolve=>{reply=resolve;}):{ok:true,data:{}});
 try{
  const disclosure=d.querySelector('#sharedTripAccess'),form=d.querySelector('#joinForm'),submit=()=>form.dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));disclosure.open=true;form.elements.tripId.value='GOA26';form.elements.pin.value='shared-secret';submit();await tick();disclosure.open=false;await tick();
  assert.equal(form.querySelector('[type=submit]').disabled,false);reply(sharedTripTestReply());await tick();assert.equal(d.querySelector('#dashboard').classList.contains('hidden'),true);
  disclosure.open=true;let ready;w.ensureMyTripStyles=()=>new Promise(resolve=>{ready=resolve;});submit();await tick();reply(sharedTripTestReply());await tick();assert.equal(typeof ready,'function');disclosure.open=false;await tick();ready();await tick();
  assert.equal(d.querySelector('#dashboard').classList.contains('hidden'),true);assert.equal(d.querySelector('#accessScreen').classList.contains('hidden'),false);assert.equal(form.elements.pin.readOnly,false);
 }finally{f.close();}
});
test('Choosing email OTP stops a still-opening shared trip from taking over the login screen',async()=>{
 const f=otpLoginFixture(),{w,d}=f;let reply;
 f.handle(body=>body.action==='getTrip'?new Promise(resolve=>{reply=resolve;}):body.action==='requestLoginOtp'?{ok:true,data:{challengeId:'otp-one',maskedDestination:'o***@example.test',expiresMinutes:10}}:{ok:true,data:{}});
 try{
  d.querySelector('#sharedTripAccess').open=true;const form=d.querySelector('#joinForm');form.elements.tripId.value='GOA26';form.elements.pin.value='shared-secret';form.dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));await tick();
  d.querySelector('#loginUsername').value='otp-owner';d.querySelector('#sendLoginOtp').click();await tick();reply(sharedTripTestReply());await tick();
  assert.equal(d.querySelector('#otpLoginForm').classList.contains('hidden'),false);assert.equal(d.querySelector('#dashboard').classList.contains('hidden'),true);assert.equal(form.elements.pin.readOnly,false);
 }finally{f.close();}
});


test('24-hour inactivity is independent of seven-day account expiry, survives reopening, and cannot be renewed after expiry',()=>{
 const vm=require('node:vm'),src=fs.readFileSync(path.join(root,'app.js'),'utf8');
 const part=(a,b)=>src.slice(src.indexOf(a),src.indexOf(b,src.indexOf(a)+a.length));
 const storage=()=>{const m=new Map();return {getItem:k=>m.get(k)||null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)};};
 const hour=3600000,day=24*hour,start=1800000000000;
 let now=start,logout='';
 const state={authenticated:true,pin:'session:'+'a'.repeat(64),accountUsername:'test',accessRole:'administrator'};
 const c=vm.createContext({state,backendInfo:null,navigator:{onLine:true},api:async()=>({}),Date:{now:()=>now},localStorage:storage(),sessionStorage:storage(),document:{hidden:false},btoa,atob,escape,unescape,encodeURIComponent,decodeURIComponent,clearTimeout(){},setTimeout(){return 1;},toast(){},performLogout(msg){logout=msg;state.authenticated=false;c.clearSession();c.stopIdleTimer();}});
 vm.runInContext(part('  const idleChoices','  let stickyNotes')+part('  let idleTimer','  let stickyMigrationRunning')+part('  function stopIdleTimer','  function offlineTripCacheKey')+part('  function clearSession','  async function resumeSession')+part('  let idleWarningDeadline','  async function clearAppCacheAndReload'),c);
 const get=x=>vm.runInContext(x,c);
 assert.equal(get('idleMinutes'),1440);
 assert.equal(c.startIdleTimer(),true);
 assert.equal(get('idleDeadline'),start+day);
 assert.equal(get('accountSessionExpiresAt'),start+7*day);
 // The unchanged browser token can be recovered after being fully closed.
 now=start+8*hour;assert.equal(c.readSession().pin,state.pin);
 now=start+23*hour;assert.equal(c.readSession().pin,state.pin);
 now=start+24*hour;assert.equal(c.readSession(),null);
 now=start;c.persistSession(true);
 now=start+12*hour;c.startIdleTimer();assert.equal(get('idleDeadline'),start+day);
 c.recordActivity({isTrusted:false});assert.equal(get('idleDeadline'),start+day);
 let pulses=0;c.backendInfo={persistentAccountSessions:true};c.api=async(action,payload)=>{assert.equal(action,'touchAccountSession');assert.equal(payload.password,state.pin);pulses++;};
 c.recordActivity({isTrusted:true});assert.equal(get('idleDeadline'),now+day);assert.equal(pulses,1);
 c.recordActivity({isTrusted:true});assert.equal(pulses,1);
 assert.equal(c.readSession().lastActivityAt,now);
 const saved=c.readSession();c.stopIdleTimer();c.restored=saved;
 get('idleSessionPin=restored.pin; lastActivitySignal=restored.lastActivityAt; accountSessionExpiresAt=restored.accountExpiresAt');
 now+=hour;c.startIdleTimer();assert.equal(get('idleDeadline'),start+36*hour);
 c.applyIdleMinutes(1441);assert.equal(get('idleMinutes'),1440);
 now=start+36*hour;c.recordActivity({isTrusted:true});assert.match(logout,/24 hours of inactivity/);
 assert.equal(c.readSession(),null);
 state.authenticated=true;now=start;logout='';c.startIdleTimer();
 for(let i=1;i<14;i++){now=start+i*12*hour;c.recordActivity({isTrusted:true});assert.equal(state.authenticated,true);}
 assert.equal(get('idleDeadline'),start+7*day);
 now=start+7*day;c.checkIdleTimeout();assert.match(logout,/Session expired/);
 state.authenticated=true;now=start;state.pin='shared-pin';c.startIdleTimer();
 assert.equal(c.localStorage.getItem('mytrip_session_v2'),null);assert.ok(c.sessionStorage.getItem('mytrip_session_v2'));
 c.applyIdleMinutes(60);assert.equal(get('idleDeadline'),now+hour);
 now+=hour;c.checkIdleTimeout();assert.match(logout,/1 hour of inactivity/);
});

test('Signed-in traveller can add an email, retry an incorrect OTP and see verified status without signing out',async()=>{
 const f=otpLoginFixture(),{w,d,calls}=f;
 const token='session:'+'a'.repeat(64),profile={travellerId:'TESTUSER',name:'Test Traveller',email:'',emailVerified:false,otpEnabled:false};
 const flags=Object.fromEntries([...fs.readFileSync(path.join(root,'app.js'),'utf8').matchAll(/info\.(\w+) !== true/g)].map(m=>[m[1],true]));
 try{
  f.handle(body=>({ok:true,data:body.action==='login'?{sessionSecret:token,account:{username:'TESTUSER'},traveller:profile,accessRole:'traveller',trips:[]}:body.action==='ping'?{...flags,version:'4.36.2',selfEmailVerification:true}:body.action==='requestSelfEmailOtp'?{challengeId:'challenge-1',maskedDestination:'t***@example.test'}:{}}));
  d.querySelector('#loginUsername').value='TESTUSER';d.querySelector('#loginPassword').value='test-password';
  d.querySelector('#accountLoginForm').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));await tick();await tick();
  assert.match(d.querySelector('.account-identity-card').textContent,/Test Traveller/);
  d.querySelector('[data-verify-my-email]').click();
  const form=d.querySelector('#selfEmailVerificationForm');assert.ok(form);
  assert.equal(form.querySelector('.email-otp-stage').hidden,true);
  form.elements.email.value='test@example.test';
  const submit=()=>form.dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));
  submit();await tick();await tick();
  assert.equal(calls.find(x=>x.action==='requestSelfEmailOtp').email,'test@example.test');
  assert.equal(calls.find(x=>x.action==='requestSelfEmailOtp').password,token);
  assert.equal(form.querySelector('.email-otp-stage').hidden,false);
  assert.equal(form.elements.email.readOnly,true);
  assert.equal(d.querySelector('.self-email-verified'),null);
  f.handle(()=>({ok:false,error:'Incorrect code. 4 attempts remain.'}));form.elements.otp.value='111111';submit();await tick();
  assert.match(form.querySelector('.email-verify-message').textContent,/Incorrect code/);
  assert.equal(form.isConnected,true);
  f.handle(body=>({ok:true,data:body.action==='verifySelfEmailOtp'?{account:{...profile,email:'test@example.test',emailVerified:true}}:{}}));
  form.elements.otp.value='123456';submit();await tick();await tick();
  assert.equal(calls.findLast(x=>x.action==='verifySelfEmailOtp').challengeId,'challenge-1');
  assert.match(d.querySelector('.self-email-verified').textContent,/Email verified/);
  assert.match(d.querySelector('.account-identity-text').textContent,/test@example.test/);
  assert.equal(d.querySelector('#accessScreen').classList.contains('hidden'),true);
  assert.equal(d.querySelector('[data-verify-my-email]'),null);
 }finally{f.close();}
});

test('Traveller account settings expose membership, security and creator tools, with searchable trip status filters',async()=>{
 const f=otpLoginFixture(),{w,d,calls}=f;
 const token='session:'+'b'.repeat(64),profile={travellerId:'TESTUSER',name:'Test Traveller',email:'test@example.test',emailVerified:true,otpEnabled:false,plan:'pro',planExpires:'2099-12-31',tripCreationLimit:5,createdTripCount:2,tripCreationRemaining:3};
 const today=new Date(),date=(delta)=>{const t=new Date(today);t.setDate(t.getDate()+delta);return t.getFullYear()+'-'+String(t.getMonth()+1).padStart(2,'0')+'-'+String(t.getDate()).padStart(2,'0');};
 const trip=(tripId,name,destination,start,end)=>({tripId,name,destination,startDate:date(start),endDate:date(end),enabled:true,permissions:{},travellerCount:3});
 const trips=[trip('GOA1','Goa Vacation','Goa',-10,-5),trip('MY2','Mysore Adventure','Mysore',-1,1),trip('KL3','Kerala Holiday','Kochi',2,5)];
 try{
  f.handle(body=>({ok:true,data:body.action==='login'?{sessionSecret:token,account:{username:'TESTUSER'},traveller:profile,accessRole:'traveller',trips}:body.action==='listMyTrips'?{traveller:profile,trips}:{}}));
  d.querySelector('#loginUsername').value='TESTUSER';d.querySelector('#loginPassword').value='test-password';d.querySelector('#accountLoginForm').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));await tick();await tick();
  const panel=d.querySelector('.account-settings-panel');assert.ok(panel);assert.equal(panel.open,false);
  panel.open=true;assert.match(panel.textContent,/MyTrip Pro/);assert.match(panel.textContent,/2 of 5 trips created/);assert.match(panel.textContent,/Verified/);assert.match(panel.textContent,/Not enabled/);
  assert.ok(panel.querySelector('[data-change-my-pw]'));assert.ok(panel.querySelector('[data-photo-upload]'));assert.ok(panel.querySelector('.account-organiser-tools [data-owner-reset-pw]'));
  const previousReads=calls.filter(x=>x.action==='listMyTrips').length;
  const cards=()=>[...d.querySelectorAll('[data-traveller-library-status]')].filter(c=>!c.hidden);
  assert.equal(cards().length,3);d.querySelector('[data-traveller-library-filter=ongoing]').click();
  assert.equal(cards().length,1);assert.match(cards()[0].textContent,/Mysore/);
  const search=d.querySelector('#travellerTripSearch');
  search.value='goa';search.dispatchEvent(new w.Event('input',{bubbles:true}));assert.equal(cards().length,0);assert.equal(d.querySelector('[data-traveller-no-results]').hidden,false);
  d.querySelector('[data-traveller-no-results] button').click();assert.equal(cards().length,3);assert.equal(search.value,'');
  search.value='KL3';search.dispatchEvent(new w.Event('input',{bubbles:true}));assert.equal(cards().length,1);assert.match(cards()[0].textContent,/Kerala/);
  d.querySelector('[data-clear-traveller-search]').click();assert.equal(cards().length,3);
  assert.equal(calls.filter(x=>x.action==='listMyTrips').length,previousReads);
 }finally{f.close();}
});

test('Successful personal password change requires a new sign-in without storing the password as a session',async()=>{
 const f=otpLoginFixture(),{w,d,calls}=f,token='session:'+'c'.repeat(64);
 const profile={travellerId:'TESTUSER',name:'Test Traveller',email:'',emailVerified:false};
 try{
  f.handle(body=>({ok:true,data:body.action==='login'?{sessionSecret:token,account:{username:'TESTUSER'},traveller:profile,accessRole:'traveller',trips:[]}:body.action==='changeMyPassword'?{ok:true}:{}}));
  d.querySelector('#loginUsername').value='TESTUSER';d.querySelector('#loginPassword').value='test-password';d.querySelector('#accountLoginForm').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));await tick();await tick();
  d.querySelector('.account-settings-panel').open=true;d.querySelector('[data-change-my-pw]').click();
  const form=d.querySelector('#myPwForm');assert.ok(form);form.elements.current.value='test-password';form.elements.p1.value='NewPassword9!';form.elements.p2.value='NewPassword9!';
  form.dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));await tick();await tick();
  assert.equal(calls.filter(x=>x.action==='changeMyPassword').length,1);
  assert.equal(d.querySelector('#accessScreen').classList.contains('hidden'),false);
  assert.equal(w.localStorage.getItem('mytrip_session_v2'),null);assert.equal(w.sessionStorage.getItem('mytrip_session_v2'),null);
  assert.equal(d.querySelector('#loginPassword').value,'');
 }finally{f.close();}
});
