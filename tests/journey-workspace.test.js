"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const source=fs.readFileSync(path.join(__dirname,"../app.js"),"utf8");
function between(a,b){const start=source.indexOf(a),end=source.indexOf(b,start+1);assert.ok(start>=0&&end>start);return source.slice(start,end);}
test("Text, date, payer, category, receipt and sharing filters combine without mutating bills",()=>{
 const expenses=[{id:"a",label:"Dinner",date:"2026-11-20",paidBy:"Sarada",category:"Food",amount:300,receiptUrl:"receipt",sharedBy:"all"},{id:"b",label:"Dinner",date:"2026-11-21",paidBy:"Ravi",category:"Food",amount:500,sharedBy:"all"},{id:"c",label:"Taxi",date:"2026-11-20",paidBy:"Sarada",category:"Travel",amount:100,receiptUrl:"receipt",sharedBy:"one"}];
 const state={expenseTravellerFilter:"Sarada",expenseSharingFilter:"all",expenseFilters:{query:"dinner",from:"2026-11-20",to:"2026-11-20",category:"Food",receipt:"with"}};
 const c=vm.createContext({state,filterExpensesBySharing:rows=>rows.filter(e=>e.sharedBy===state.expenseSharingFilter)});
 vm.runInContext(between("  function journeyFilteredExpenses(","  function journeyExpenseFilters("),c);
 const before=JSON.stringify(expenses);assert.deepEqual(Array.from(c.journeyFilteredExpenses(expenses),e=>e.id),["a"]);assert.equal(JSON.stringify(expenses),before);
 state.expenseFilters.query="<script>";assert.equal(c.journeyFilteredExpenses(expenses).length,0);
});
test("Waiting expense additions are kept outside confirmed totals and do not upload a receipt",async()=>{
 const state={demoMode:false,currentUser:"Sarada",accountUsername:"admin",data:{trip:{tripId:"TRIP"},expenses:[],settlements:[]}};
 let renders=0,closed=0,waiting=0;
 class FormData {constructor(){return new Map(Object.entries({amount:"300",label:"Offline dinner",paidBy:"Sarada",date:"2026-11-20"}));}}
 const c=vm.createContext({state,FormData,uid:()=>"new-bill",canAdd:()=>true,expenseSharedByFromForm:()=>"",isAdmin:()=>true,authPayload:p=>p,api:async()=>({queued:true}),journeyExpenseWaiting:r=>{assert.equal(r.queued,true);waiting++;return true},financialMutationRevision:0,receiptFileByForm:new Map(),toast:()=>{},closeModal:()=>closed++,render:()=>renders++});
 c.window={addEventListener(){}};
 vm.runInContext(between("  function applyFamilyExpense(","  function prepareImportedFamilyExpense(")+between("  // Reuse the reference for an unchanged retry","  async function persistVerifiedSettlement(")+between("  async function saveFormInner(","  function inviteMessage("),c);
 await c.saveFormInner({submitter:null},{dataset:{form:"expense"}});
 assert.equal(state.data.expenses.length,0);assert.equal(waiting,1);assert.equal(closed,0);assert.equal(renders,0);assert.equal(c.financialMutationRevision,0);
});
test("Waiting row corrections leave the original saved bill and balance inputs intact",async()=>{
 const expense={id:"bill",amount:300,label:"Dinner"},state={demoMode:false,data:{expenses:[expense]}};
 const form={dataset:{expenseRowForm:"bill"},querySelector:()=>({disabled:false,textContent:"Save row"})};
 class FormData{constructor(){return new Map([["amount","900"],["label","Correction"]]);}}
 const c=vm.createContext({state,FormData,canEditRecords:()=>true,api:async()=>({queued:true}),authPayload:p=>p,journeyExpenseWaiting:r=>r.queued,financialMutationRevision:0});
 vm.runInContext(between("  async function saveExpenseRow(","  function showDeleteExpenseConfirmation("),c);
 await c.saveExpenseRow({preventDefault(){},target:{closest:()=>form}});assert.equal(expense.amount,300);assert.equal(expense.label,"Dinner");assert.equal(c.financialMutationRevision,0);
});
test("Dashboard and Quick Expense cache the scoped design sheet at the release version",()=>{
 const version=source.match(/const frontendVersion = "([^"]+)"/)[1];
 for(const file of ["index.html","quick-expense/index.html","sw.js"]){assert.ok(fs.readFileSync(path.join(__dirname,"..",file),"utf8").includes(`journey.runtime.css?v=${version}`),file);}
 const build=fs.readFileSync(path.join(__dirname,"../tools/build-separate-quick-app.js"),"utf8");assert.ok(build.includes('${main}journey.runtime.css?v=${version}'));
});

test("Simple Premium budget respects expense access and reports overspending accurately",()=>{
 const c=vm.createContext({canViewExpenses:()=>false,money:{format:n=>"INR "+n}});
 vm.runInContext(between("  function simpleBudgetSummary(","  function renderOverview("),c);
 assert.equal(c.simpleBudgetSummary(100,130),"");
 c.canViewExpenses=()=>true;
 const over=c.simpleBudgetSummary(100,130);assert.ok(over.includes("Over budget")&&over.includes("INR 30")&&over.includes("130%"));
 assert.ok(c.simpleBudgetSummary(0,100).includes("Not set"));
});
test("Simple Premium keeps secondary dashboard information accessible",()=>{
 assert.ok(source.includes("Spending details & traveller balances"));
 assert.ok(source.includes("Trip details & memories"));
 assert.ok(source.includes("Administration & statistics"));
 assert.ok(source.includes("Payment details"));
 assert.ok(source.includes('data-sp-more'));
});

test("Experience redesign makes the library the primary screen and keeps admin tools",()=>{
 assert.ok(source.includes('class="account-hub-shell ex-library"'));
 assert.ok(source.includes('class="ex-library-list"'));
 assert.ok(source.includes('class="ex-library-secondary"'));
 assert.ok(source.includes("Account & profile"));
 assert.ok(source.includes("data-open-admin-trip"));
});
test("Trip notices preserve full escaped content, including mandatory ratings",()=>{
 const state={data:{trip:{announcementStyle:"warning"}}};
 const c=vm.createContext({state,activeTripAnnouncement:()=>"<notice>",ratingTickerText:()=>"Rate now",esc:x=>String(x).replace(/</g,"&lt;"),isAdmin:()=>true});
 vm.runInContext(between("  function tripAnnouncementTicker(","  function quickFindEntries("),c);
 const html=c.tripAnnouncementTicker();assert.ok(html.includes("&lt;notice>")&&html.includes("Rating reminder")&&html.includes("data-announcement")&&html.includes('data-go="help"'));assert.ok(!html.includes("announcement-track"));
});

test("Only active trip announcements are shown, with inclusive dates and no editor for travellers",()=>{
 const trip={tripId:"Example",announcementText:"  Meet at the station  ",announcementStart:"2027-01-10",announcementEnd:"2027-01-12"};
 let today="2027-01-10";
 const state={data:{trip},demoMode:false};
 const c=vm.createContext({state,localDateKey:()=>today,isAdmin:()=>false,esc:String});
 vm.runInContext(between("  function tripSettingOn(","  function quickFindEntries("),c);
 assert.equal(c.tripAnnouncementTicker(),"");
 trip.announcementEnabled="TRUE";
 for(today of ["2027-01-10","2027-01-12"]){
   const html=c.tripAnnouncementTicker();
   assert.match(html,/Meet at the station/);
   assert.doesNotMatch(html,/data-announcement|Demo notice/);
 }
 for(today of ["2027-01-09","2027-01-13"]) assert.equal(c.tripAnnouncementTicker(),"");
 today="2027-01-11";
 trip.announcementText="   ";
 assert.equal(c.tripAnnouncementTicker(),"");
});

test("Original MyTrip artwork is retained in both trip libraries and login",()=>{
 const c=vm.createContext({});vm.runInContext(between("  function tripLibraryBrandGraphic(","  function renderAllTrips("),c);
 const graphic=c.tripLibraryBrandGraphic();assert.ok(graphic.includes('welcome-v1.webp')&&graphic.includes('width="1024" height="500"'));
 assert.equal((source.match(/\$\{tripLibraryBrandGraphic\(\)\}/g)||[]).length,2);
 assert.ok(fs.readFileSync(path.join(__dirname,"../index.html"),"utf8").includes('class="mytrip-welcome-graphic"'));
});

test("Original travel banner remains available and its lightweight copy is used for startup",()=>{
 const root=path.join(__dirname,".."), asset="02-MyTrip-Feature-Graphic-1024x500.png";
 const png=fs.readFileSync(path.join(root,asset));
 assert.equal(png.subarray(0,8).toString("hex"),"89504e470d0a1a0a");
 assert.equal(png.toString("ascii",12,16),"IHDR");
 assert.equal(png.readUInt32BE(16),1024);
 assert.equal(png.readUInt32BE(20),500);
 const html=fs.readFileSync(path.join(root,"index.html"),"utf8");
 assert.ok(html.includes('class="mytrip-welcome-graphic" src="./welcome-v1.webp"'));
 const sw=fs.readFileSync(path.join(root,"sw.js"),"utf8");
 assert.ok(sw.includes('"./welcome-v1.webp"'));
});

test("Expense search matches multiple words across fields in any order",()=>{
 const state={expenseFilters:{query:"  RAVI   dinner 500 "}};
 const c=vm.createContext({state,filterExpensesBySharing:rows=>rows});
 vm.runInContext(between("  function journeyFilteredExpenses(","  function journeyExpenseFilters("),c);
 const rows=[{id:"a",label:"Dinner",paidBy:"Ravi",amount:500,date:"2026-11-21"},{id:"b",label:"Dinner",paidBy:"Ravi",amount:300},{id:"c",label:"Taxi",paidBy:"Ravi",amount:500}];
 assert.deepEqual(Array.from(c.journeyFilteredExpenses(rows),e=>e.id),["a"]);
 state.expenseFilters.query="2026-11-21 dinner";assert.deepEqual(Array.from(c.journeyFilteredExpenses(rows),e=>e.id),["a"]);
 state.expenseFilters.query="21 Nov dinner";assert.deepEqual(Array.from(c.journeyFilteredExpenses(rows),e=>e.id),["a"]);
 state.expenseFilters.query="₹500 dinner";assert.deepEqual(Array.from(c.journeyFilteredExpenses(rows),e=>e.id),["a"]);
 rows.push({id:"d",label:"Hotel",amount:12450,date:"2026-11-22"});
 state.expenseFilters.query="₹12,450";assert.deepEqual(Array.from(c.journeyFilteredExpenses(rows),e=>e.id),["d"]);
 state.expenseFilters.query=" ";assert.equal(c.journeyFilteredExpenses(rows).length,4);
});

test("Quick Find opens exact expense details without resetting the current page or filters",()=>{
 const state={data:{expenses:[{id:"E1"},{id:"E2"}]}}, calls=[];
 let allowed=true;
 const c=vm.createContext({state,quickFindVisibleResults:[{target:"expenses",category:"EXPENSE",recordId:"E2"},{target:"expenses",category:"PAGE"},{target:"expenses",category:"EXPENSE",recordId:"missing"}],closeQuickFind:()=>{},canViewExpenses:()=>allowed,showExpenseDetails:id=>calls.push(["detail",id]),setTab:tab=>calls.push(["tab",tab]),toast:msg=>calls.push(["notice",msg])});
 vm.runInContext(between("  function openQuickFindResult(","  function localDateKey("),c);
 c.openQuickFindResult(0);c.openQuickFindResult(1);c.openQuickFindResult(2);allowed=false;c.openQuickFindResult(0);
 assert.deepEqual(calls,[["detail","E2"],["tab","expenses"],["notice","Expense not found"],["notice","Expense access is not available"]]);
});

test("Quick expense suggests recognised categories but preserves explicit choices",()=>{
 const handlers={}, label={value:"",addEventListener:(event,fn)=>handlers.label=fn};
 const category={value:"Stay",options:["Stay","Food","Local travel","Other"].map(value=>({value})),addEventListener:(event,fn)=>handlers.category=fn};
 const c=vm.createContext({});vm.runInContext(between("  function expenseCategoryFromText(","  function importPayerFromText("),c);
 vm.runInContext(between("  function bindQuickExpenseEntry(","  function mtExpenseSheet("),c);
 c.bindQuickExpenseEntry({elements:{label,category}});
 label.value="Lunch";handlers.label();assert.equal(category.value,"Food");
 label.value="Taxi";handlers.label();assert.equal(category.value,"Local travel");
 category.value="Stay";handlers.category();label.value="Dinner";handlers.label();assert.equal(category.value,"Stay");
});

test("Scenic cover themes choose local destination artwork without changing uploaded photos",()=>{
 const c=vm.createContext({});vm.runInContext(between("  function libraryCoverTheme(","  function libraryCover("),c);
 assert.equal(c.libraryCoverTheme({destination:"Goa"}),"coast");
 assert.equal(c.libraryCoverTheme({destination:"Alappuzha"}),"water");
 assert.equal(c.libraryCoverTheme({destination:"Mysuru"}),"heritage");
 assert.equal(c.libraryCoverTheme({destination:"Ooty"}),"mountain");
 assert.equal(c.libraryCoverTheme({destination:"Other"}),"journey");
});
test("One-tap expense presets set a description and category and focus amount without submitting",()=>{
 const label={value:"",addEventListener(){}},category={value:"",addEventListener(){}},amount={focus(){focused++}};
 let clicked,focused=0;
 const button={dataset:{expensePreset:"5"},addEventListener(event,fn){clicked=fn}};
 const c=vm.createContext({});vm.runInContext(between("  function expenseEntryPresets(","  function mtExpenseSheet("),c);
 c.bindQuickExpenseEntry({elements:{label,category,amount},querySelectorAll:()=>[button]});
 clicked();assert.equal(label.value,"Entry tickets");assert.equal(category.value,"Activities");assert.equal(focused,1);
});

test("Recent expense shortcuts are limited to three distinct eligible labels from current trip records",()=>{
 const c=vm.createContext({});vm.runInContext(between("  function expenseEntryPresets(","  function bindQuickExpenseEntry("),c);
 const rows=[{label:"Old meal",category:"Food"},{label:"Parking",category:"Local travel"},{label:"Museum pass",category:"Activities"},{label:"Lunch",category:"Food"},{label:"parking",category:"Local travel"},{label:"Boat hire",category:"Activities"},{label:"Invalid",category:"Unknown"}];
 assert.equal(JSON.stringify(c.recentExpensePresets(rows)),JSON.stringify([["Boat hire","Activities"],["parking","Local travel"],["Museum pass","Activities"]]));
 assert.equal(c.recentExpensePresets([]).length,0);
});

test("Scenic artwork overrides the legacy administrator cover background",()=>{
 const css=fs.readFileSync(path.join(__dirname,"../app.css"),"utf8");
 const old=css.indexOf("html body .trip-library.admin-library .trip-library-card .library-cover{height:148px");
 const fix=css.indexOf('html body .trip-library.admin-library .trip-library-card .library-cover[class*="cover-theme-"]:not(.has-photo){background:var(--scenic-art)');
 assert.ok(old>=0&&fix>old);
});

test("Signature trip finances preserve amounts and handle overspending and missing budgets",()=>{
 const c=vm.createContext({money:{format:n=>"₹"+n}});vm.runInContext(between("  function signatureTripFinance(","  function signatureJourneyArt("),c);
 const normal=c.signatureTripFinance({budget:85000,spent:32450});assert.ok(normal.includes("₹52550")&&normal.includes("38% used"));
 const over=c.signatureTripFinance({budget:100,spent:125});assert.ok(over.includes("Over budget")&&over.includes("₹25")&&over.includes("width:100%"));
 assert.ok(c.signatureTripFinance({budget:0,spent:20}).includes("No budget set"));
});

test("Expense preferences isolate trips, accounts, and demo activity",()=>{
 const c=vm.createContext({});vm.runInContext(between("  function expensePreferenceKey(","  function readExpensePreferences("),c);
 const base={data:{trip:{tripId:"GOA26"}},accountUsername:"Alice",accessRole:"traveller"};
 const key=c.expensePreferenceKey(base);assert.ok(key);
 assert.notEqual(key,c.expensePreferenceKey({...base,demoMode:true}));
 assert.notEqual(key,c.expensePreferenceKey({...base,accountUsername:"Bob"}));
 assert.notEqual(key,c.expensePreferenceKey({...base,data:{trip:{tripId:"KER27"}}}));
 assert.equal(c.expensePreferenceKey({...base,accountUsername:""}),"");
});

test("Opening a trip renders Overview even when it is already the selected tab",()=>{
 const calls=[]; const state={tab:"overview"};const el={textContent:""};
 const c=vm.createContext({state,canViewItinerary:()=>true,canViewExperiences:()=>true,canViewPlaces:()=>true,canViewExpenses:()=>true,canViewTravellers:()=>true,canPrintReports:()=>true,persistSession:()=>{},mtFadeView:()=>{},document:{documentElement:{style:{},scrollTo(){}}},window:{scrollTo(){}},$:()=>el,$$:()=>[],labels:{overview:"Overview"},render:()=>calls.push("render"),loadTripSection:tab=>calls.push(tab)});
 vm.runInContext(between("  function setTab(","  function heading("),c);c.setTab("overview");assert.deepEqual(calls,["render","overview"]);
});

test("Expense register offers direct permission-checked edit and expense details place disclosure sections above actions",()=>{
 const rows=between("  function renderExpenseRegisterResults(","  function renderExpenseRegister(phone");
 assert.ok(rows.includes('const editable=canEditRecords("Expenses",expense)')&&rows.includes('data-view-expense')&&rows.includes('actions:`${editable?'));
 const view=between("  function showExpenseDetailsInner(","  async function saveExpenseRow(");
 assert.ok(view.includes('expense-view-scroll')&&view.includes('expense-view-receipt')&&view.includes('expense-view-disclosure'));
 assert.ok(view.indexOf('expense-view-receipt')<view.indexOf('id="editExpenseFromView"'));
 assert.ok(view.includes('canEditRecords("Expenses", expense)'));
});


test("Unchanged expense retry keeps its ID, while changed or separate entries get a new reference",()=>{
 const c=vm.createContext({window:{addEventListener(){}}});
 vm.runInContext(between("  // Reuse the reference for an unchanged retry","  async function persistVerifiedSettlement("),c);
 const form={dataset:{}}, other={dataset:{}};
 assert.equal(c.expenseAttemptId(form,{id:"a",amount:100,label:"Lunch"}),"a");
 assert.equal(c.expenseAttemptId(form,{id:"b",amount:100,label:"Lunch"}),"a");
 assert.equal(c.expenseAttemptId(form,{id:"c",amount:200,label:"Lunch"}),"c");
 assert.equal(c.expenseAttemptId(other,{id:"d",amount:100,label:"Lunch"}),"d");
});

test("Newest expense entries appear first regardless of bill date or later edits",()=>{
 const c=vm.createContext({});
 vm.runInContext(between("  function newestExpenseEntries(","  function journeyFilteredExpenses("),c);
 const rows=[
  {id:"legacy1",date:"2026-12-10"},
  {id:"legacy2",date:"2026-12-11"},
  {id:"1797000000000-a",date:"2026-12-13",updatedAt:"2026-12-14T00:00:00Z"},
  {id:"1797100000000-b",date:"2026-11-01"},
  {id:"plan-payment",createdAt:"2026-12-13T23:00:00Z",date:"2026-10-01"}
 ];
 const before=JSON.stringify(rows);
 assert.deepEqual(Array.from(c.newestExpenseEntries(rows),r=>r.id),["plan-payment","1797100000000-b","1797000000000-a","legacy2","legacy1"]);
 assert.equal(JSON.stringify(rows),before);
 assert.deepEqual(Array.from(c.newestExpenseEntries([])),[]);
 assert.ok(source.includes("sortedExpenseRegister(journeyFilteredExpenses(state.data.expenses))"));
 assert.ok(source.includes("const rows=renderedExpenses.map"));
});

test("Active expense filter count includes matching filters even when all rows are visible",()=>{
 const state={expenseFilters:{query:" ",from:"",to:""},expenseSharingFilter:"any",expenseTravellerFilter:""};
 const c=vm.createContext({state});
 vm.runInContext(between("  function activeExpenseFilterCount(","  function journeyExpenseFilters("),c);
 assert.equal(c.activeExpenseFilterCount(),0);
 state.expenseFilters={query:"taxi",from:"2026-11-01",to:"2026-11-30",category:"Travel",receipt:"with"};
 state.expenseTravellerFilter="Alice";state.expenseSharingFilter="set:A";
 assert.equal(c.activeExpenseFilterCount(),6);
 state.expenseFilters={};state.expenseTravellerFilter="";state.expenseSharingFilter="any";
 assert.equal(c.activeExpenseFilterCount(),0);
});

test("Non-register money views do not build unused expense rows or filter data",()=>{
 const state={expenseView:"settle",data:{trip:{budget:100},expenses:[{id:"one",amount:25}]}};
 const c=vm.createContext({state,spent:()=>25,money:{format:n=>"₹"+n},heading:()=>"",expenseViewShortcuts:()=>"",renderSettleUp:()=>"<p>Settlement</p>",renderPostSettlementActions:()=>"",renderCashLedger:()=>"",journeyFilteredExpenses:()=>{throw Error("Unnecessary register rendering");}});
 vm.runInContext(between("  function renderExpenseWorkspace(","  document.addEventListener(\"submit\", event => {\n    if (!event.target.matches(\"[data-journey-filters]\"))"),c);
 assert.ok(c.renderExpenseWorkspace(true).includes("Settlement"));
 assert.ok(c.renderExpenseWorkspace(false).includes("money-summary-budget"));
 assert.ok(!c.renderExpenseWorkspace(true).includes("expense-record-panel"));
});
test("Plan actions follow trip permissions, including read-only access",()=>{
 const c=vm.createContext({esc:String,mtIcon:()=>"",canAdd:()=>false,canViewExpenses:()=>false,isAdmin:()=>false});
 vm.runInContext(between("  function planCardActions(", "  /** One itinerary row,"),c);
 const plan={id:"p1",title:"Beach"};
 assert.equal(c.planCardActions(plan,false,false),"");
 c.canAdd=()=>true;
 const copyOnly=c.planCardActions(plan,false,false);
 assert.match(copyOnly,/data-duplicate-plan/);
 assert.doesNotMatch(copyOnly,/data-edit|data-row-edit-plan|data-toggle-plan-done|data-row-delete-plan|data-plan-pay/);
 c.canViewExpenses=()=>true;
 const member=c.planCardActions(plan,true,false);
 assert.match(member,/data-plan-pay/);
 assert.match(member,/data-row-edit-plan/);
 assert.doesNotMatch(member,/data-row-delete-plan/);
});

test("Expense calculator respects arithmetic and rejects invalid or unusable bill totals",()=>{
 const c=vm.createContext({});
 vm.runInContext(between("  function expenseAmountFromExpression(","  function enhanceExpenseEntry("),c);
 for(const [expression,amount] of [["250+180+70",500],["1,200 + 300 / 2",1350],["(250+180)*2",860],["10-(-2)",12],[".50 + .25",.75],["100/3",33.33]]) {
  assert.equal(c.expenseAmountFromExpression(expression),amount);
 }
 for(const expression of ["","2/0","2**3","1..2","(1+2","0","-5","alert(1)","1e3","1+","1;2"]) assert.throws(()=>c.expenseAmountFromExpression(expression));
});


test("Expense register sorting keeps newest as default, preserves rows and puts missing dates last",()=>{
 const c=vm.createContext({state:{}});
 vm.runInContext(between("  function sortedExpenseRegister(","  function expenseSortControl(")+between("  function newestExpenseEntries(","  function journeyFilteredExpenses("),c);
 const rows=[{id:"a",date:"2026-11-20",amount:20,paidBy:"Zoe"},{id:"b",date:"2026-11-19",amount:300,paidBy:"Anita"},{id:"c",amount:2,paidBy:"Meera"}],before=JSON.stringify(rows);
 const ids=mode=>Array.from(c.sortedExpenseRegister(rows,mode),r=>r.id);
 assert.deepEqual(ids(undefined),["c","b","a"]);
 assert.deepEqual(ids("amount-desc"),["b","a","c"]);
 assert.deepEqual(ids("date-asc"),["b","a","c"]);
 assert.deepEqual(ids("date-desc"),["a","b","c"]);
 assert.deepEqual(ids("payer"),["b","c","a"]);
 assert.equal(JSON.stringify(rows),before);
});

test("Non-expense forms show saving state, block repeated submit and restore controls on completion",async()=>{
 const attributes={}, button={disabled:false,textContent:"Save plan",setAttribute:(k,v)=>attributes[k]=v,removeAttribute:k=>delete attributes[k]};
 const formAttributes={}, form={dataset:{form:"plan"},isConnected:true,querySelector:()=>button,querySelectorAll:()=>[button],setAttribute:(k,v)=>formAttributes[k]=v,removeAttribute:k=>delete formAttributes[k]};
 let release,calls=0;
 const c=vm.createContext({saveFormInner:()=>{calls++;return new Promise(resolve=>release=resolve);}});
 vm.runInContext(between("  async function saveForm(","  async function saveFormInner("),c);
 const event={preventDefault(){},currentTarget:form,submitter:button};
 const saving=c.saveForm(event);await c.saveForm(event);
 assert.equal(calls,1);assert.equal(button.disabled,true);assert.equal(button.textContent,"Saving…");assert.equal(formAttributes["aria-busy"],"true");
 release();await saving;
 assert.equal(button.disabled,false);assert.equal(button.textContent,"Save plan");assert.equal(formAttributes["aria-busy"],undefined);
});

test("Spending insights group every actual bill by the register's exact category, date and payer values",()=>{
 const expenses=[{id:"a",category:"Food",date:"2026-11-19",paidBy:"Sarada",amount:600.11},{id:"b",category:"Food",date:"2026-11-20",paidBy:"Ravi",amount:99.89},{id:"c",category:"Stay",date:"2026-11-19",paidBy:"Sarada",amount:3000},{id:"d",amount:10}];
 const c=vm.createContext({});
 vm.runInContext(between("  const SPEND_COLORS =","  function insightGroupLabel("),c);
 for(const mode of ["category","day","payer"]){
   const groups=c.spendingInsightGroups(expenses,mode);
   assert.equal(groups.reduce((n,g)=>n+g.cents,0),371000);
   assert.equal(groups.reduce((n,g)=>n+g.count,0),4);
 }
 assert.deepEqual(Array.from(c.spendingInsightGroups(expenses,"category"),g=>[g.value,g.cents,g.count]),[["Stay",300000,1],["Food",70000,2],["Other",1000,1]]);
 assert.deepEqual(Array.from(c.spendingInsightGroups(expenses,"day"),g=>g.value),["2026-11-20","2026-11-19",""]);
 assert.equal(c.spendingInsightGroups(expenses,"payer")[0].cents,360011);
});
