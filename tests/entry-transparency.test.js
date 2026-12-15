"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const source=fs.readFileSync(path.join(__dirname,"../app.js"),"utf8");
function section(a,b){const start=source.indexOf("  function "+a+"("),end=source.indexOf("\n  function "+b+"(",start);assert.ok(start>=0&&end>start);return source.slice(start,end);}
function fixture(){
 const groups=[["Sarada","Sarada spouse"],["Sidharth","Sidharth spouse"],["Simadri","Simadri spouse"]];
 const expenses=[{amount:3000,sharedBy:""},{amount:600,sharedBy:"Sarada|Sidharth"},{amount:900,sharedBy:"Sidharth|Simadri"},{amount:1200,sharedBy:"Simadri|Sarada"},{amount:300,sharedBy:"Sarada"},{amount:400,sharedBy:"Sidharth"},{amount:500,sharedBy:"Simadri"}].map((r,i)=>({...r,id:String(i),paidBy:"Simadri"}));
 const state={currentUser:"Sarada",data:{trip:{splitMembers:groups.map(x=>x.join("+")).join("|")},expenses,settlements:[]}};
 const esc=v=>String(v??"").replace(/[&<>'"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;","'":"&#39;",'"':"&quot;"}[c]));
 class FormData {constructor(form){this.form=form}getAll(key){return this.form.values?.[key]||[]}}
 const c=vm.createContext({state,shareUnits:()=>groups,quickExpenseShareGroups:()=>groups,esc,money:new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",minimumFractionDigits:0,maximumFractionDigits:2}),avatarSlot:()=>"<i>Person</i>",FormData});
 vm.runInContext(section("expenseShareUnits","openSplitMembers")+section("quickExpenseShareFields","quickExpensePayerField"),c);return{c,groups,state};
}
test("Actual family names replace letter aliases in labels and tables",()=>{const{c}=fixture();const m=c.expenseSharingModel();assert.deepEqual(Array.from(m.others,x=>x.label),["Sarada + Sidharth","Sidharth + Simadri","Simadri + Sarada","Sarada only","Sidharth only","Simadri only"]);const html=c.renderFamilyDivision(m,false);assert.ok(html.includes("Sarada family")&&!html.includes("<b>A</b>"));assert.match(c.expenseShareBadge({sharedBy:""}),/All shared/);});
test("Name-based sharing retains exact family allocations",()=>{const{c}=fixture();const m=c.expenseSharingModel();assert.equal(m.totalCents,690000);assert.equal(m.common.cents,300000);assert.deepEqual(Array.from(m.families,x=>x.totalCents),[220000,215000,255000]);});
test("Common sharing control is closed, defaults to all, and retains edit selections",()=>{const{c,groups}=fixture();let html=c.quickExpenseShareFields({},groups);assert.equal((html.match(/ checked/g)||[]).length,3);assert.ok(!/<details[^>]+ open/.test(html));assert.ok(html.includes("All shares"));html=c.quickExpenseShareFields({sharedBy:"Sarada|Simadri"},groups);assert.equal((html.match(/ checked/g)||[]).length,2);assert.ok(html.includes("Sarada + Simadri"));});
test("Account sharing is serialized without silently changing old forms",()=>{const{c,groups}=fixture();assert.equal(c.expenseSharedByFromForm({querySelector:()=>true,values:{sharedUnit:["1"]}},groups),"Sidharth|Sidharth spouse");assert.equal(c.expenseSharedByFromForm({querySelector:()=>true,values:{sharedUnit:["0","1","2"]}},groups),"");assert.throws(()=>c.expenseSharedByFromForm({querySelector:()=>true,values:{sharedUnit:[]}},groups),/at least one/);assert.equal(c.expenseSharedByFromForm({querySelector:()=>null},groups),null);});
test("Who-paid totals deduplicate saved records and respect provisional scope",()=>{const{c}=fixture();const rows=[{id:"x",paidBy:"Sarada",amount:100.01},{id:"x",paidBy:"Sarada",amount:100.01},{id:"y",paidBy:" sarada ",amount:0.02},{id:"q",paidBy:"Sidharth",amount:999,queued:true}];const paid=c.expensePaidTotals(rows);assert.equal(paid.length,1);assert.equal(paid[0].cents,10003);assert.equal(paid[0].count,2);assert.equal(c.expensePaidTotals(rows,true).length,2);});
test("No-login summary renders only the existing visible history and escapes names",()=>{const{c}=fixture();const html=c.renderQuickExpensePaidView({recent:[{id:"visible",paidBy:"<script>payer</script>",amount:42}]});assert.ok(html.includes("history limit applies"));assert.ok(!html.includes("Simadri"));assert.ok(html.includes("&lt;script&gt;")&&!html.includes("<script>"));});
test("Expense-view shortcuts and the common account form are wired",()=>{const{c}=fixture();assert.equal((c.expenseViewShortcuts().match(/data-expense-jump=/g)||[]).length,6);assert.equal((c.expenseViewShortcuts(true).match(/data-expense-jump=/g)||[]).length,3);assert.ok(source.includes('if (type === "expense") showModal("Add expense", mtExpenseSheet());'));assert.ok(source.includes("expenseSharedByFromForm(form)")&&source.includes("expenseSharedByFromForm(editForm)"));});

test("Payer drilldown keeps saved bills unique and marks provisional totals",()=>{const{c}=fixture();const rows=[{id:"one",paidBy:"Sarada",label:"Lunch",amount:100.01,sharedBy:"Sarada|Sidharth"},{id:"one",paidBy:"Sarada",label:"Duplicate",amount:100.01},{id:"pending",paidBy:"Sarada",label:"Taxi",amount:50,queued:true}];const html=c.renderExpensePaidBreakdown(rows);assert.ok(html.includes("Lunch")&&html.includes("Taxi")&&!html.includes("Duplicate"));assert.ok(html.includes("Sarada + Sidharth"));assert.ok(html.includes("totals are provisional"));const quick=c.renderExpensePaidBreakdown(rows,true);assert.ok(!quick.includes("Taxi")&&!quick.includes("provisional"));});
test("Sharing guide explains equal-family rules and escapes configured names",()=>{const{c,groups}=fixture();const html=c.renderSharingGuide(groups);assert.ok(html.includes("one equal share")&&html.includes("Sarada spouse")&&html.includes("one-paise remainder"));assert.ok(!/<details[^>]+ open/.test(html));assert.ok(c.renderSharingGuide([["<script>x</script>"]]).includes("&lt;script&gt;"));});

test("All seven sharing combinations have distinct badge keys using actual family names",()=>{const{c}=fixture();const rows=[{sharedBy:""},{sharedBy:"Sarada|Sidharth"},{sharedBy:"Sidharth|Simadri"},{sharedBy:"Simadri|Sarada"},{sharedBy:"Sarada"},{sharedBy:"Sidharth"},{sharedBy:"Simadri"}];const keys=rows.map(row=>c.expenseShareBadge(row).match(/data-sharing-key="([^"]+)"/)[1]);assert.equal(new Set(keys).size,7);assert.deepEqual(keys,["all","set:A_B","set:B_C","set:A_C","set:A","set:B","set:C"]);for(const row of rows.slice(1))assert.ok(!c.expenseShareBadge(row).includes('<b>A + B</b>'));});

test("Family setup follows relatives, protects recorded repayments and rejects ambiguous names", () => {
  const { c } = fixture(), choose = (name, value="own") => ({name,value});
  const groups = [choose("A"), choose("B","with:A"), choose("C","with:B"), choose("D","none")];
  assert.equal(c.resolveTripShares(groups,[],[],[]).value, "A+B+C");
  assert.equal(c.resolveTripShares([choose("A"),choose("B")],[],[],[]).value, "");
  assert.match(c.resolveTripShares([choose("Ann"),choose("ANN")],[],[],[]).error,/distinct name/);
  assert.match(c.resolveTripShares([choose("A+B")],[],[],[]).error,/traveller names/);
  const paid = [{fromPerson:"A family",toPerson:"C",amount:300}];
  assert.match(c.resolveTripShares([choose("A"),choose("B")],[],[["A","B"]],paid).error,/saved repayment/);
  assert.equal(c.resolveTripShares([choose("A"),choose("B","with:A")],[],[["A","B"]],paid).value,"A+B");
});

test("Family and individual shares reconcile to paise even with a non-sharing payer", () => {
  const { c } = fixture(), groups = [["Anita","Neha"],["Meera"],["Rohan"]], names = [...groups.flat(),"Vikram"];
  const expenses = [{amount:100.01,paidBy:"Vikram"}, {amount:120.01,paidBy:"NEHA",sharedBy:"Anita|Meera"}, {amount:9.99,paidBy:"Anita",sharedBy:"Rohan"}];
  const report = c.expenseSharingModel(expenses,c.expenseSharingUnits(groups));
  const rows = c.familyPayments(report,names,expenses);
  assert.deepEqual(Array.from(rows, r => [r.name, r.paid, r.share]), [["Anita family",13000,9335],["Meera",0,9334],["Rohan",0,4332],["Vikram",10001,0]]);
  assert.equal(rows.reduce((s,r)=>s+r.paid,0),report.totalCents);
  assert.equal(rows.reduce((s,r)=>s+r.share,0),report.totalCents);
  assert.throws(()=>c.expenseSharedByFromForm({querySelector:()=>true,values:{sharedUnit:["1"]},dataset:{shareGroups:"[]"}},groups),/settings changed/);
});

test("Balance cards conceal current repayments until settlement is visible and escape family names",()=>{
 const {c}=fixture();c.settleShown=()=>true;
 vm.runInContext(section("moneyBalanceCards","renderMoneyOverview"),c);
 const plan={people:[{name:"<Family>",members:["Sarada","Sarada spouse"],lead:"Sarada",paid:6000,owed:5000,net:1000,shares:true}]};
 const hidden=c.moneyBalanceCards(plan,false), shown=c.moneyBalanceCards(plan,true);
 assert.ok(!hidden.includes("money-net")&&!hidden.includes("To receive")&&!hidden.includes("₹1,000"));
 assert.ok(hidden.includes("₹6,000")&&hidden.includes("₹5,000"));
 assert.ok(shown.includes("To receive")&&shown.includes("₹1,000"));
 assert.ok(shown.includes("&lt;Family&gt;")&&!shown.includes("<Family>"));
 assert.ok(shown.includes("Who paid in this family"));
 c.settleShown=()=>false;
 const during=c.moneyBalanceCards(plan,false);
 assert.ok(!during.includes("Expense share")&&!during.includes("₹5,000")&&!during.includes("money-net"));
 assert.ok(during.includes("₹6,000")&&during.includes("after the trip"));
});
