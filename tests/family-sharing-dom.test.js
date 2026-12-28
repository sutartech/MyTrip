'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {JSDOM,VirtualConsole}=require(path.join(process.env.MYTRIP_TEST_DEPENDENCIES,'jsdom'));
const root=path.join(__dirname,'..'),tick=()=>new Promise(resolve=>setTimeout(resolve,35));
const groups=[['A husband','A wife'],['B husband','B wife','Child six','Child thirteen']];
const profiles={'child six':{kind:'child',age:6},'child thirteen':{kind:'child',age:13}};
async function fixture(phone=false){
 const errors=[],vc=new VirtualConsole();vc.on('jsdomError',e=>{if(!/scrollTo|navigation/.test(e.message))errors.push(e.message);});
 const dom=new JSDOM(fs.readFileSync(path.join(root,'index.html'),'utf8'),{url:'https://example.test/',runScripts:'outside-only',pretendToBeVisual:true,virtualConsole:vc});
 const w=dom.window,observers=[],Observer=w.MutationObserver;w.MutationObserver=class extends Observer{constructor(fn){super(fn);observers.push(this);}};
 w.matchMedia=q=>({matches:phone&&/max-width:\s*760px/.test(q),addEventListener(){},addListener(){}});w.scrollTo=()=>{};w.HTMLElement.prototype.scrollIntoView=function(){};
 w.MYTRIP_CONFIG={API_URL:''};w.fetch=async()=>({ok:false,json:async()=>({})});
 let code=fs.readFileSync(path.join(root,'app.js'),'utf8'),i=code.indexOf('\n})();',code.indexOf('/* MYTRIP FAMILY SHARING CORE END */'));
 code=code.slice(0,i)+'\nwindow.__sharing={state,openSplitMembers,showAddModal,showEditRecord,settleUpPlan,render,prepareExpenseSharing,showExpenseDetails,renderQuickExpensePublic,openFoodRecalculate,quick(info,id=""){quickExpenseInfo=info;quickExpenseEditId=id;}};'+code.slice(i);
 w.eval(code);const d=w.document;d.querySelector('#previewDemoButton').click();await tick();d.querySelector('[data-open-admin-trip="GOA26"]').click();await tick();
 const h=w.__sharing;h.state.data.members=groups.flat().map((name,i)=>({name,id:String(i),role:'Viewer'}));h.state.data.expenses=[];h.state.data.settlements=[];
 h.state.data.trip.splitMembers=groups.map(g=>g.join('+')).join('|');h.state.data.trip.sharingRules=JSON.stringify({version:1,mode:'category',profiles});
 const change=field=>field.dispatchEvent(new w.Event('change',{bubbles:true})),input=field=>field.dispatchEvent(new w.Event('input',{bubbles:true}));
 const submit=form=>form.dispatchEvent(new w.SubmitEvent('submit',{bubbles:true,cancelable:true,submitter:form.querySelector('[type=submit]')}));
 return {w,d,h,errors,change,input,submit,close(){observers.forEach(o=>o.disconnect());w.close();}};
}
for(const phone of [false,true])test(`Food expense, edit, exact tickets and equal-family override (${phone?'phone':'desktop'})`,async()=>{
 const f=await fixture(phone),{w,d,h,change,input,submit}=f;
 try{
  h.showAddModal('expense');let form=d.querySelector('[data-form=expense]');form.elements.amount.value='2000';form.elements.label.value='Shared family dinner';form.elements.category.value='Food';form.elements.paidBy.value='A wife';change(form.elements.category);input(form.elements.amount);
  assert.equal(form.elements.familySplitRule.value,'food');assert.match(form.querySelector('.family-split-live').textContent,/800/);assert.match(form.querySelector('.family-split-live').textContent,/1,200/);
  submit(form);await tick();await tick();assert.equal(h.state.data.expenses.length,1);
  const expense=h.state.data.expenses[0];assert.deepEqual(JSON.parse(expense.sharingSnapshot).allocations.map(r=>r.cents),[80000,120000]);assert.equal(expense.paidBy,'A wife');
  const plan=h.settleUpPlan();assert.deepEqual(Array.from(plan.transfers,t=>[t.from,t.to,t.amount]),[['B husband family','A husband family',1200]]);
  h.state.data.trip.sharingRules=JSON.stringify({version:1,mode:'equal-family',profiles:{}});
  assert.equal(h.settleUpPlan().transfers[0].amount,1200);
  h.showEditRecord('Expenses',expense.id);form=d.querySelector('#editRecordForm');form.elements.label.value='Corrected reason only';submit(form);await tick();await tick();assert.deepEqual(JSON.parse(expense.sharingSnapshot).allocations.map(r=>r.cents),[80000,120000]);
  h.showAddModal('expense');form=d.querySelector('[data-form=expense]');form.elements.amount.value='2000';form.elements.label.value='Equal family dinner';input(form.elements.amount);assert.equal(form.elements.familySplitRule.value,'equal');assert.match(form.querySelector('.family-split-live').textContent,/1,000/);
  form.elements.familySplitRule.value='exact';change(form.elements.familySplitRule);form.elements.familyExact_0.value='700';form.elements.familyExact_1.value='1300';input(form.elements.familyExact_1);assert.ok(!form.querySelector('.family-split-live').classList.contains('family-split-error'));
  submit(form);await tick();await tick();assert.equal(h.state.data.expenses.length,2);assert.deepEqual(JSON.parse(h.state.data.expenses[1].sharingSnapshot).allocations.map(r=>r.cents),[70000,130000]);assert.deepEqual(f.errors,[]);
 }finally{f.close();}
});
test('Family setup adds a child without login, preserves unsaved grouping, and makes age optional only for equal mode',async()=>{
 const f=await fixture(),{h,d,change,submit}=f;
 try{
  h.openSplitMembers();let form=d.querySelector('#splitForm');form.elements.familyMode.value='equal-family';change(form.elements.familyMode);
  form.querySelector('[data-family-new-name]').value='New child';form.querySelector('[data-family-new-parent]').value='B husband';form.querySelector('[data-family-add-guest]').click();await tick();await tick();
  form=d.querySelector('#splitForm');assert.equal(form.elements.familyMode.value,'equal-family');assert.equal(form.querySelector('[name=split][data-name="New child"]').value,'with:B husband');
  assert.equal(form.querySelector('[type=submit]').disabled,false);form.elements.familyMode.value='category';change(form.elements.familyMode);assert.equal(form.querySelector('[type=submit]').disabled,true);assert.match(form.querySelector('#splitError').textContent,/age at trip start/);
  form.elements.familyMode.value='equal-family';change(form.elements.familyMode);submit(form);await tick();await tick();assert.equal(JSON.parse(h.state.data.trip.sharingRules).mode,'equal-family');assert.ok(h.state.data.trip.splitMembers.includes('New child'));assert.deepEqual(f.errors,[]);
 }finally{f.close();}
});
test('Skipping a person, family extras and invalid actual amounts update the visible preview',async()=>{
 const f=await fixture(),{h,d,change,input}=f;
 try{
  h.showAddModal('expense');const form=d.querySelector('[data-form=expense]');form.elements.amount.value='2000';form.elements.category.value='Food';change(form.elements.category);
  const child=form.querySelector('[name=familyIncludedPerson][value="Child thirteen"]');child.checked=false;change(child);assert.match(form.querySelector('.family-split-live').textContent,/1,000/);
  form.elements.familySplitRule.value='equal';change(form.elements.familySplitRule);form.elements.amount.value='6500';form.elements.familyExtra_1.value='500';input(form.elements.familyExtra_1);assert.match(form.querySelector('.family-split-live').textContent,/3,000/);assert.match(form.querySelector('.family-split-live').textContent,/3,500/);
  form.elements.familySplitRule.value='exact';change(form.elements.familySplitRule);assert.match(form.querySelector('.family-split-live').textContent,/remaining to allocate/);assert.deepEqual(f.errors,[]);
 }finally{f.close();}
});
test('Public quick-expense links use the same family rules and preserve snapshots on edit',async()=>{
 const f=await fixture(),{h,d,change,input}=f;
 try{
  const trip=h.state.data.trip;h.quick({trip,members:groups.flat(),pass:{tripWide:true,allowAnyPayer:true,recentLimit:10,editMinutes:30},traveller:{name:'Shared link'},categories:['Food','Train / flight'],recent:[]});h.renderQuickExpensePublic();
  const form=d.querySelector('#quickExpenseForm');form.elements.amount.value='2000';form.elements.category.value='Food';change(form.elements.category);input(form.elements.amount);
  assert.equal(form.elements.familySplitRule.value,'food');assert.match(form.querySelector('.family-split-live').textContent,/800/);assert.deepEqual(f.errors,[]);
 }finally{f.close();}
});

for(const phone of [false,true])test(`Administrator edits food age bands without changing older bills (${phone?'phone':'desktop'})`,async()=>{
 const f=await fixture(phone),{h,w,d,change,input,submit}=f;
 try{
  const old={id:'before',amount:2000,category:'Food',label:'Earlier dinner',date:'2026-12-18',paidBy:'A wife',sharingSnapshot:JSON.stringify(w.MyTripFamilySharing.build({amount:2000,rule:'food',groups,profiles}))};h.state.data.expenses.push(old);const original=old.sharingSnapshot;
  h.openSplitMembers();let form=d.querySelector('#splitForm');const age=form.querySelectorAll('[data-food-max]'),percent=form.querySelectorAll('[data-food-percent]');age[0].value='5';percent[1].value='50';input(percent[1]);
  assert.equal(form.querySelector('[type=submit]').disabled,false);assert.match(form.querySelector('.family-mode-help').textContent,/50%/);submit(form);await tick();await tick();
  assert.deepEqual(JSON.parse(h.state.data.trip.sharingRules).foodBands,[{maxAge:5,percent:0},{maxAge:11,percent:50},{maxAge:null,percent:100}]);assert.equal(old.sharingSnapshot,original);
  h.showAddModal('expense');form=d.querySelector('[data-form=expense]');form.elements.amount.value='2000';form.elements.category.value='Food';change(form.elements.category);input(form.elements.amount);assert.match(form.querySelector('.family-split-live').textContent,/727.27/);assert.match(form.querySelector('.family-food-rule').textContent,/50%/);
  h.showEditRecord('Expenses',old.id);form=d.querySelector('#editRecordForm');form.elements.label.value='Description only';submit(form);await tick();await tick();assert.equal(old.sharingSnapshot,original);
  h.showEditRecord('Expenses',old.id);form=d.querySelector('#editRecordForm');form.querySelector('[data-current-food-rules]').click();assert.match(form.querySelector('.family-split-live').textContent,/727.27/);assert.equal(old.sharingSnapshot,original);submit(form);await tick();await tick();assert.deepEqual(JSON.parse(old.sharingSnapshot).allocations.map(r=>r.cents),[72727,127273]);assert.deepEqual(f.errors,[]);
 }finally{f.close();}
});
test('Food rule editor validates age order and percentages and supports add/remove/reset',async()=>{
 const f=await fixture(),{h,d,input}=f;
 try{
  h.openSplitMembers();const form=d.querySelector('#splitForm');let age=form.querySelectorAll('[data-food-max]');age[0].value='12';input(age[0]);assert.equal(form.querySelector('[type=submit]').disabled,true);assert.equal(form.querySelector('[data-food-band-error]').hidden,false);
  age[0].value='6';input(age[0]);const pct=form.querySelector('[data-food-percent]');pct.value='101';input(pct);assert.equal(form.querySelector('[type=submit]').disabled,true);pct.value='0';input(pct);
  form.querySelector('[data-food-add]').click();assert.equal(form.querySelectorAll('[data-food-band-row]').length,4);form.querySelector('[data-food-remove="2"]').click();assert.equal(form.querySelectorAll('[data-food-band-row]').length,3);
  form.querySelector('[data-food-percent]').value='20';form.querySelector('[data-food-reset]').click();assert.deepEqual(Array.from(form.querySelectorAll('[data-food-percent]'),x=>x.value),['0','40','100']);assert.equal(form.querySelector('[type=submit]').disabled,false);assert.deepEqual(f.errors,[]);
 }finally{f.close();}
});
test('Selected earlier food bills require review; other bills, actual amounts and repayments are retained',async()=>{
 const f=await fixture(),{h,w,d,change,submit}=f;
 try{
  const original=JSON.stringify(w.MyTripFamilySharing.build({amount:2000,rule:'food',groups,profiles}));
  h.state.data.expenses=[{id:'one',amount:2000,category:'Food',label:'Dinner one',paidBy:'A wife',date:'2026-12-18',sharingSnapshot:original},{id:'two',amount:2000,category:'Food',label:'Dinner two',paidBy:'A wife',date:'2026-12-18',sharingSnapshot:original},{id:'actual',amount:2000,category:'Food',label:'Buffet',paidBy:'A wife',date:'2026-12-18',sharingSnapshot:JSON.stringify(w.MyTripFamilySharing.build({amount:2000,rule:'exact',groups,exact:{'a husband':500,'b husband':1500}}))}];
  h.state.data.settlements=[{id:'paid',fromPerson:'B husband family',toPerson:'A husband family',amount:100}];const repayments=JSON.stringify(h.state.data.settlements),actual=h.state.data.expenses[2].sharingSnapshot;
  h.state.data.trip.sharingRules=JSON.stringify({mode:'category',profiles,foodBands:[{maxAge:5,percent:0},{maxAge:11,percent:50},{maxAge:null,percent:100}]});
  h.openFoodRecalculate();const form=d.querySelector('#foodRecalculateForm');assert.equal(form.querySelectorAll('[name=foodBillId]').length,2);const pick=form.querySelector('[name=foodBillId][value=one]');pick.checked=true;change(pick);assert.match(form.textContent,/Before:/);assert.match(form.textContent,/After:/);assert.equal(form.querySelector('[type=submit]').disabled,true);
  submit(form);await tick();assert.equal(h.state.data.expenses[0].sharingSnapshot,original);
  form.elements.foodReview.checked=true;change(form.elements.foodReview);assert.equal(form.querySelector('[type=submit]').disabled,false);submit(form);await tick();await tick();assert.notEqual(h.state.data.expenses[0].sharingSnapshot,original);assert.equal(h.state.data.expenses[1].sharingSnapshot,original);assert.equal(h.state.data.expenses[2].sharingSnapshot,actual);assert.equal(JSON.stringify(h.state.data.settlements),repayments);assert.equal(h.settleUpPlan().total,6000);assert.deepEqual(f.errors,[]);
 }finally{f.close();}
});
test('Custom food rules are reflected in no-login quick entry and rule changes are administrator-only',async()=>{
 const f=await fixture(),{h,d,change,input}=f;
 try{
  h.state.data.trip.sharingRules=JSON.stringify({mode:'category',profiles,foodBands:[{maxAge:5,percent:0},{maxAge:11,percent:50},{maxAge:null,percent:100}]});
  h.quick({trip:h.state.data.trip,members:groups.flat(),pass:{tripWide:true,allowAnyPayer:true,recentLimit:10,editMinutes:30},traveller:{name:'Shared link'},categories:['Food'],recent:[]});h.renderQuickExpensePublic();let form=d.querySelector('#quickExpenseForm');form.elements.amount.value='2000';input(form.elements.amount);assert.match(form.querySelector('.family-split-live').textContent,/727.27/);
  h.state.accessRole='viewer';h.openSplitMembers();assert.equal(d.querySelector('#splitForm'),null);h.openFoodRecalculate();assert.equal(d.querySelector('#foodRecalculateForm'),null);assert.match(d.querySelector('#toast').textContent,/administrator/);assert.deepEqual(f.errors,[]);
 }finally{f.close();}
});

for(const phone of [false,true])test(`Expense controls, layout and calculator preserve the underlying bill (${phone?'phone':'desktop'})`, async()=>{
 const f=await fixture(phone),{h,w,d,change,submit}=f;
 try {
  h.state.data.expenses=[{id:'recent-fixture',date:'2026-11-19',label:'Special cafe bill',amount:120,paidBy:groups[0][0],category:'Food'}];
  h.showAddModal('expense');
  const form=d.querySelector('[data-form=expense]'),q=s=>form.querySelector(s),fields=form.elements;
  const category=name=>q('[data-bill-category="'+name+'"]').click();
  const shares=()=>Array.from(form.querySelectorAll('.bill-shares b'),item=>item.textContent);
  assert.equal(form.dataset.expenseBaseline,JSON.stringify(Array.from(new w.FormData(form)).filter(([,v])=>typeof v==='string')));
  assert.equal(q('.entry-choice-strip').hidden,false);
  assert.equal(form.querySelectorAll('.entry-choice-strip button:not([hidden])').length,4);
  assert.ok(q('.bill-more-payers'));
  const categoryButtons=[...form.querySelectorAll('[data-bill-category]')].map(b=>b.dataset.billCategory);
  assert.equal(new Set(categoryButtons).size,categoryButtons.length);
  assert.deepEqual(categoryButtons.slice(0,6),['Food','Stay','Cab / fuel / toll','Train','Flight','Other']);
  for(const option of fields.category.options)if(option.value)assert.ok(categoryButtons.includes(option.value),option.value);
  assert.equal(q('.bill-category-hint').hidden,false);
  q('[data-expense-preset="1"]').click();
  q('.entry-calculator summary').click();
  for(const key of ['3','0','0','×','2'])Array.from(form.querySelectorAll('.bill-keypad button')).find(b=>b.textContent===key).click();
  assert.equal(fields.amount.value,'');
  q('[data-use-calculation]').click();
  assert.equal(fields.amount.value,'600');
  assert.equal(q('.quick-expense-save').textContent,'Save expense · ₹600');
  assert.deepEqual(shares(),['₹240','₹360']);
  d.querySelector('.bill-settings').click();
  const layout=d.querySelector('.bill-layout form');
  layout.elements.payer.value='auto';layout.elements.limit.value='6';layout.elements.again.checked=false;layout.elements.address.checked=true;submit(layout);
  assert.equal(q('.entry-choice-strip').hidden,false);
  assert.equal(q('[data-again]').hidden,true);
  assert.equal(fields.label.value,'Lunch');assert.equal(fields.amount.value,'600');
  d.querySelector('.bill-settings').click();
  const compact=d.querySelector('.bill-layout form');
  compact.elements.categories.value='menu';compact.elements.presets.checked=false;compact.elements.recent.checked=false;submit(compact);
  assert.equal(q('.bill-options').hidden,true);assert.equal(q('.bill-category-hint').hidden,true);
  assert.equal(fields.category.closest('label').hidden,false);
  assert.equal(q('.expense-preset-strip').hidden,true);assert.equal(q('.expense-recent-presets').hidden,true);
  assert.equal(fields.label.value,'Lunch');assert.equal(fields.amount.value,'600');
  d.querySelector('.bill-settings').click();
  const colorful=d.querySelector('.bill-layout form');
  colorful.elements.categories.value='buttons';colorful.elements.presets.checked=true;colorful.elements.recent.checked=true;submit(colorful);
  assert.equal(q('.bill-options').hidden,false);assert.equal(q('.bill-category-hint').hidden,false);
  assert.equal(q('.expense-preset-strip').hidden,false);assert.equal(q('.expense-recent-presets').hidden,false);
  q('[data-entry-payer="B wife"]').click();
  assert.equal(fields.paidBy.value,'B wife');
  for(const name of ['Stay','Cab / fuel / toll']){
   category(name);assert.equal(fields.familySplitRule.value,'equal');assert.deepEqual(shares(),['₹300','₹300']);
  }
  for(const name of ['Train','Flight']){
   category(name);assert.equal(fields.familySplitRule.value,'exact');assert.equal(q('.family-actual-fields').hidden,false);
   assert.equal(q('.compact-share-status').hidden,false);assert.match(q('.compact-share-status').textContent,/remaining to allocate/i);
  }
  fields.familyExact_0.value='100';fields.familyExact_1.value='500';change(fields.familyExact_1);
  assert.deepEqual(shares(),['₹100','₹500']);assert.equal(q('.compact-share-status').hidden,true);
  category('Other');assert.equal(fields.category.value,'Other');assert.equal(fields.category.closest('label').hidden,true);
  category('Food');assert.equal(q('.family-actual-fields').hidden,true);
  assert.deepEqual(shares(),['₹240','₹360']);
  h.showAddModal('expense');
  assert.equal(d.querySelector('.entry-choice-strip').hidden,false);
  d.querySelector('.bill-settings').click();
  const reset=d.querySelector('.bill-layout form');
  reset.querySelector('[data-reset]').click();submit(reset);
  assert.equal(d.querySelector('.entry-choice-strip').hidden,false);
  assert.ok(d.querySelector('.bill-more-payers'));
  assert.equal(d.querySelector('[data-again]').hidden,false);
  h.state.accessRole='editor';h.state.permissions.addExpense=true;h.showAddModal('expense');
  assert.ok(d.querySelector('[data-form=expense]'));assert.equal(d.querySelector('.bill-settings'),null);
  assert.deepEqual(f.errors,[]);
 }finally{f.close();}
});

test('Shared quick links with legacy travel categories support both ticket types and a live save total',async()=>{
 const f=await fixture(true),{h,d,input}=f;
 try {
  h.quick({trip:h.state.data.trip,members:groups.flat(),pass:{tripWide:true,allowAnyPayer:true,recentLimit:10},traveller:{name:'Shared link'},categories:['Food','Train / flight'],recent:[]});h.renderQuickExpensePublic();
  const form=d.querySelector('#quickExpenseForm');
  assert.equal(form.dataset.expenseBaseline,JSON.stringify(Array.from(new f.w.FormData(form)).filter(([,v])=>typeof v==='string')));
  form.elements.amount.value='750.25';input(form.elements.amount);
  assert.equal(form.querySelector('.quick-expense-save strong').textContent,'₹750.25');
  for(const name of ['Train','Flight']){
   form.querySelector('[data-bill-category="'+name+'"]').click();assert.equal(form.elements.category.value,name);
   assert.equal(form.elements.familySplitRule.value,'exact');
  }
  assert.equal(form.querySelector('.bill-settings'),null);
  assert.deepEqual(f.errors,[]);
 }finally{f.close();}
});


test('Show Address is opt-in, opens from a stop and hides private notes',async()=>{
 const f=await fixture(true),{h,d,submit}=f;
 try{
  const q=s=>d.querySelector(s);
  q('#mainNav [data-tab=itinerary]').click();await tick();
  assert.equal(q('[data-stop-details]'),null);
  q('[data-bill-settings]').click();
  const layout=q('.bill-layout form');layout.elements.address.checked=true;submit(layout);await tick();
  const button=q('#view [data-stop-details]');assert.ok(button);
  const item=h.state.data.itinerary.find(r=>String(r.id)===button.dataset.stopDetails);
  item.notes='This is private';
  button.click();
  assert.ok(q('.trip-stop-view'));q('[data-address]').click();
  assert.equal(q('[data-stop-big]').hidden,false);
  assert.ok(q('[data-stop-big]').textContent.includes(item.place));
  assert.doesNotMatch(q('[data-stop-big]').textContent,/This is private/);
  assert.deepEqual(f.errors,[]);
 }finally{f.close();}
});


test('Category-specific reasons, selected payer and readable date remain in sync',async()=>{
 const f=await fixture(true),{h,d,w,change,input,submit}=f;
 try{
  h.showAddModal('expense');
  const form=d.querySelector('[data-form=expense]'),q=s=>form.querySelector(s),fields=form.elements;
  const reasons=()=>Array.from(form.querySelectorAll('[data-bill-reason]'),b=>b.textContent);
  const pick=category=>q('[data-bill-category="'+category+'"]').click();
  pick('Stay');assert.deepEqual(reasons(),['Hotel','Resort','Homestay','Extra bed']);
  q('[data-bill-reason=Hotel]').click();assert.equal(fields.label.value,'Hotel');
  pick('Food');assert.equal(fields.label.value,'');assert.deepEqual(reasons(),['Breakfast','Lunch','Dinner','Snacks']);
  fields.label.value='Lunch with friends';input(fields.label);pick('Flight');assert.equal(fields.label.value,'Lunch with friends');
  q('[data-bill-reason=Tickets]').click();assert.equal(fields.category.value,'Flight');assert.equal(fields.familySplitRule.value,'exact');
  fields.paidBy.value='Child thirteen';change(fields.paidBy);
  assert.equal(q('[data-entry-payer="Child thirteen"]').hidden,false);
  assert.equal(q('[data-entry-payer="Child thirteen"]').getAttribute('aria-pressed'),'true');
  assert.equal(form.querySelectorAll('.entry-choice-strip button:not([hidden])').length,4);
  assert.equal(q('.bill-all-names').textContent,'All 6');
  fields.date.value='2026-11-20';change(fields.date);assert.match(q('.bill-date-value').textContent,/20 Nov 2026/);
  d.querySelector('.bill-settings').click();
  let layout=d.querySelector('.bill-layout form');layout.elements.payer.value='menu';submit(layout);
  assert.equal(q('.entry-choice-strip').hidden,true);assert.equal(fields.paidBy.value,'Child thirteen');
  assert.deepEqual(f.errors,[]);
 }finally{f.close();}
});
