'use strict';
const {test}=require('node:test'), assert=require('node:assert/strict'), fs=require('node:fs'), vm=require('node:vm'), path=require('node:path');
const core=require('../family-sharing-core.js');
const privateBackend=process.env.MYTRIP_FAMILY_BACKEND || path.join(__dirname,'../backend/Code.gs');
const groups=[['A husband','A wife'],['B husband','B wife','Child six','Child thirteen']];
const profiles={'child six':{kind:'child',age:6},'child thirteen':{kind:'child',age:13}};
const build=(extra={})=>core.build({amount:2000,rule:'food',groups,profiles,...extra});
test('Requested age boundaries: 0 through 6 are zero, 7 through 11 are 40%, 12+ full',()=>{
 for(const [age,expected] of [[0,0],[6,0],[7,4],[11,4],[12,10],[13,10],[17,10]]) {
  const s=build({groups:[['Adult'],['Child']],profiles:{child:{kind:'child',age}}});
  assert.equal(s.allocations[1].weight,expected);
 }
});
test('Two families with children aged six and thirteen share food 800/1200',()=>assert.deepEqual(build().allocations.map(r=>r.cents),[80000,120000]));
test('Forty percent is an adult-equivalent share rather than a percentage of the bill',()=>{
 const s=build({amount:2200,profiles:{...profiles,'child six':{kind:'child',age:9}}});
 assert.deepEqual(s.allocations.map(r=>r.weight),[20,34]);assert.equal(s.allocations.reduce((sum,r)=>sum+r.cents,0),220000);
});
test('Equal per family ignores children, age and family size',()=>assert.deepEqual(build({rule:'equal',profiles:{'child six':{kind:'child',age:null}}}).allocations.map(r=>r.cents),[100000,100000]));
test('Actual tickets, meals skipped, one family, extras and payer-independent shares',()=>{
 assert.deepEqual(build({rule:'exact',exact:{'a husband':700,'b husband':1300}}).allocations.map(r=>r.cents),[70000,130000]);
 assert.deepEqual(build({excluded:['Child thirteen']}).allocations.map(r=>r.cents),[100000,100000]);
 assert.deepEqual(build({selected:[1]}).allocations.map(r=>r.cents),[200000]);
 assert.deepEqual(build({amount:6500,rule:'equal',extras:{'b husband':500}}).allocations.map(r=>r.cents),[300000,350000]);
});
test('No selection, all-zero food, missing ages, non-matching tickets and excessive extras are blocked',()=>{
 assert.throws(()=>build({selected:[]}),/Choose at least/);
 assert.throws(()=>build({groups:[['Child']],profiles:{child:{kind:'child',age:6}}}),/0%/);
 assert.throws(()=>build({profiles:{'child six':{kind:'child',age:null}}}),/age at trip start/);
 assert.throws(()=>build({rule:'exact',exact:{}}),/add up/);
 assert.throws(()=>build({extras:{'a husband':2001}}),/exceed/);
 assert.throws(()=>core.rules({profiles:{child:{kind:'child',age:6.5}}}),/whole number/);
});
test('Every weighted split conserves all paise, including small and uneven bills',()=>{
 for(let c=1;c<10000;c+=37){const s=build({amount:c/100});assert.equal(s.allocations.reduce((sum,r)=>sum+r.cents,0),c);assert.ok(s.allocations.every(r=>Number.isSafeInteger(r.cents)));}
});
test('Saved snapshots detect corrupt totals and amount changes',()=>{
 const s=build();assert.equal(core.validate(JSON.stringify(s),2000).amountCents,200000);
 assert.throws(()=>core.validate(s,2001),/amount changed/);s.allocations[0].cents++;assert.throws(()=>core.validate(s,2000),/match/);
});
test('Browser and backend embed exactly the same sharing calculator',()=>{
 const engine=fs.readFileSync(path.join(__dirname,'../family-sharing-core.js'),'utf8').trim();
 assert.ok(fs.readFileSync(path.join(__dirname,'../app.js'),'utf8').includes(engine));
 if(fs.existsSync(privateBackend))assert.ok(fs.readFileSync(privateBackend,'utf8').includes(engine));
});
test('Server preserves old amounts before activating new sharing defaults, and rejects stale settings',{skip:!fs.existsSync(privateBackend)&&'Private Apps Script source is supplied separately'},()=>{
 const source=fs.readFileSync(privateBackend,'utf8');
 const trip={splitMembers:groups.map(g=>g.join('+')).join('|')};
 const old=[{id:'old',amount:2000,paidBy:'B wife',sharedBy:''}];
 const c=vm.createContext({console, getTripRow:()=>trip,quickExpenseMemberNames_:()=>groups.flat(),recordsForTrip:sheet=>sheet==='Expenses'?old:[],cleanText:v=>String(v||'')});
 vm.runInContext(source,c);
 c.getTripRow=()=>trip;c.quickExpenseMemberNames_=()=>groups.flat();c.recordsForTrip=sheet=>sheet==='Expenses'?old:[];c.cleanText=v=>String(v||'');
 const input={sharingRules:JSON.stringify({mode:'category',profiles}),splitMembers:trip.splitMembers,expectedSharingRules:'',expectedSplitMembers:trip.splitMembers};
 const update=c.prepareFamilyRulesUpdate_('T1',input,trip);
 assert.deepEqual(Array.from(JSON.parse(update.pending[0].value).allocations,r=>r.cents),[100000,100000]);
 trip.sharingRules=update.rules;
 assert.throws(()=>c.prepareFamilyRulesUpdate_('T1',input,trip),/changed on another device/);
 const record={amount:2000,category:'Food',sharedBy:''};
 assert.deepEqual(Array.from(JSON.parse(c.validateExpenseFamilySnapshot_('T1',record,null)).allocations,r=>r.cents),[80000,120000]);
 assert.throws(()=>c.validateExpenseFamilySnapshot_('T1',{amount:2000,category:'Train / flight'},null),/actual ticket/);
 const saved={...record,sharingSnapshot:JSON.stringify(build())};
 assert.throws(()=>c.validateExpenseFamilySnapshot_('T1',{amount:2100},saved),/amount changed/);
});
