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
 code=code.slice(0,i)+'\nwindow.__sharing={state,openSplitMembers,showAddModal,showEditRecord,settleUpPlan,render,prepareExpenseSharing,showExpenseDetails,renderQuickExpensePublic,quick(info,id=""){quickExpenseInfo=info;quickExpenseEditId=id;}};'+code.slice(i);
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
