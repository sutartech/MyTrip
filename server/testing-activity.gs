/* MyTrip testing activity. Requires the existing MyTrip authentication helpers.
 * No public data API: all reports, consent and ingest routes authenticate server-side.
 * Times are client-reported estimates, never proof of Play testing eligibility. */
const MTA_HEADERS = {
  TestingPeople: ['accountId','name','tester','coordinator','consentAt','updatedAt'],
  TestingSessions: ['key','accountId','day','sessionId','first','last','seconds','features','updatedAt'],
  TestingNotes: ['accountId','note','by','updatedAt'],
  TestingAudit: ['at','by','action','target']
};
const MTA_FEATURES = ['overview','itinerary','expenses','places','experiences','photos','people','checklist','documents','print','help','library'];
function mtaSheets_(){
  const book=getSpreadsheet();
  Object.keys(MTA_HEADERS).forEach(function(n){let s=book.getSheetByName(n); const h=MTA_HEADERS[n]; if(!s){s=book.insertSheet(n);s.getRange(1,1,1,h.length).setValues([h]);s.setFrozenRows(1);}else if(s.getRange(1,1,1,h.length).getDisplayValues()[0].join('|')!==h.join('|'))throw Error('Testing register headers need attention: '+n);});
}
function mtaRows_(n){const s=getSpreadsheet().getSheetByName(n); if(!s||s.getLastRow()<2)return [];return s.getRange(2,1,s.getLastRow()-1,MTA_HEADERS[n].length).getDisplayValues().map(function(r,i){let o={_row:i+2};MTA_HEADERS[n].forEach(function(k,j){o[k]=r[j]});return o});}
function mtaPut_(n,o,row){const s=getSpreadsheet().getSheetByName(n),v=MTA_HEADERS[n].map(function(k){const x=String(o[k]===undefined?'':o[k]);return /^\s*[=+@-]/.test(x)?"'"+x:x;});s.getRange(row||s.getLastRow()+1,1,1,v.length).setNumberFormat('@').setValues([v]);}
function mtaActor_(p){
 const username=String(p.username||''),secret=String(p.password||p.pin||'');
 // Accept only the existing expiring login session, never a claimed role or client account ID.
 if(!/^session:[a-f0-9]{64}$/i.test(secret))throw Error('Sign in to MyTrip again.');
 try {verifyGlobalAdministrator(username,secret);return {id:getGlobalAdminUsername(),name:'Administrator',owner:true};}catch(e){}
 const t=verifyTravellerAccount(username,secret);return {id:t.travellerId,name:t.name,owner:false};
}
function mtaPerson_(id){return mtaRows_('TestingPeople').find(function(p){return p.accountId===id})||{accountId:id,tester:'false',coordinator:'false',consentAt:''};}
function mtaOwner_(a){if(!a.owner)throw Error('Only the Administrator can manage tester and coordinator access.');}
function mtaManager_(a){if(!a.owner&&mtaPerson_(a.id).coordinator!=='true')throw Error('Testing coordinator access is not enabled for this account.');}
function mtaDay_(t){return Utilities.formatDate(new Date(t),'Asia/Kolkata','yyyy-MM-dd');}
function mtaAudit_(a,action,target){mtaPut_('TestingAudit',{at:new Date().toISOString(),by:a.id,action:action,target:target});}
function mtaRetention_(){
 const props=PropertiesService.getScriptProperties(),today=mtaDay_(Date.now());if(props.getProperty('MYTRIP_TESTING_CLEANED')===today)return;
 const cutoff=Date.now()-90*86400000;
 ['TestingSessions','TestingNotes','TestingAudit'].forEach(function(n){const s=getSpreadsheet().getSheetByName(n); mtaRows_(n).filter(function(r){return Date.parse(r.updatedAt||r.at)<cutoff}).reverse().forEach(function(r){s.deleteRow(r._row)});});
 props.setProperty('MYTRIP_TESTING_CLEANED',today);
}
function testingRoute_(p){
 const a=mtaActor_(p),action=String(p.action);
 return withLock(function(){
 mtaSheets_();mtaRetention_();let person=mtaPerson_(a.id);
 if(action==='testingStatus')return {enrolled:person.tester==='true',consented:!!person.consentAt,manager:a.owner||person.coordinator==='true'};
 if(action==='testingConsent'){
   if(person.tester!=='true')throw Error('Ask the Administrator to enrol your named account first.');
   person.consentAt=p.enabled===true?new Date().toISOString():'';person.updatedAt=new Date().toISOString();mtaPut_('TestingPeople',person,person._row);mtaAudit_(a,p.enabled===true?'consent':'withdraw',a.id);return {enabled:!!person.consentAt};
 }
 if(action==='testingSetPerson'){
  mtaOwner_(a);const id=normaliseTravellerId(p.accountId),t=getTravellerAccount(id,false);if(!isTravellerActive(t))throw Error('Choose an active traveller account.');
  const x=mtaPerson_(id),was=x.tester==='true';x.name=String(t.name||id).slice(0,100);x.tester=p.tester===true?'true':'false';x.coordinator=p.coordinator===true?'true':'false';if(!was||x.tester!=='true')x.consentAt='';x.updatedAt=new Date().toISOString();mtaPut_('TestingPeople',x,x._row);mtaAudit_(a,'access:tester='+x.tester+',coordinator='+x.coordinator,id);return {saved:true};
 }
 if(action==='testingRoster'){mtaOwner_(a);return {people:mtaRows_('TestingPeople').map(function(x){return {id:x.accountId,name:x.name,tester:x.tester==='true',coordinator:x.coordinator==='true',consented:!!x.consentAt}}),accounts:objectsFromSheet('TravellerAccounts').filter(isTravellerActive).map(function(x){return {id:x.travellerId,name:x.name}})};}
 if(action==='testingNote'){
  mtaManager_(a);const id=normaliseTravellerId(p.accountId);if(mtaPerson_(id).tester!=='true')throw Error('Tester is not enrolled.');const note=String(p.note||'').trim().slice(0,500),old=mtaRows_('TestingNotes').find(function(x){return x.accountId===id});mtaPut_('TestingNotes',{accountId:id,note:note,by:a.id,updatedAt:new Date().toISOString()},old&&old._row);mtaAudit_(a,'note',id);return {saved:true};
 }
 if(action==='testingReport'){
  mtaManager_(a);const end=mtaDay_(Date.now()),start=mtaDay_(Date.now()-13*86400000);const rows=mtaRows_('TestingSessions').filter(function(x){return x.day>=start&&x.day<=end});
  return {owner:a.owner,today:end,start:start,timezone:'Asia/Kolkata',estimated:true,people:mtaRows_('TestingPeople').filter(function(x){return x.tester==='true'}).map(function(x){return {id:x.accountId,name:x.name,consented:!!x.consentAt}}),sessions:rows.map(function(x){return {accountId:x.accountId,day:x.day,sessionId:x.sessionId,first:x.first,last:x.last,seconds:Number(x.seconds),features:x.features.split(',').filter(Boolean)}}),notes:mtaRows_('TestingNotes').map(function(x){return {accountId:x.accountId,note:x.note,by:x.by,updatedAt:x.updatedAt}})};
 }
 if(action==='testingIngest'){
  if(person.tester!=='true'||!person.consentAt)throw Error('Testing activity sharing is disabled.');
  if(!Array.isArray(p.batches)||!p.batches.length||p.batches.length>10)throw Error('Invalid activity batch.');
  const rows=mtaRows_('TestingSessions'),now=Date.now();
  // Validate the complete batch before making any writes.
  const clean=p.batches.map(function(b){
   const sid=String(b.sessionId||''),first=Date.parse(b.first),last=Date.parse(b.last),seconds=Number(b.seconds);
   if(!/^[a-f0-9-]{20,64}$/i.test(sid)||!Number.isFinite(first)||!Number.isFinite(last)||first>last||last>now+300000||first<now-7*86400000||mtaDay_(first)!==mtaDay_(last)||!Number.isInteger(seconds)||seconds<0||seconds>86400||seconds>Math.ceil((last-first)/1000)+2||!Array.isArray(b.features)||b.features.length>16||b.features.some(function(f){return MTA_FEATURES.indexOf(f)<0}))throw Error('Invalid activity sample.');
   const day=mtaDay_(first),key=a.id+'|'+day+'|'+sid;return {key:key,accountId:a.id,day:day,sessionId:sid,first:new Date(first).toISOString(),last:new Date(last).toISOString(),seconds:seconds,features:[...new Set(b.features)].join(','),updatedAt:new Date(now).toISOString()};
  });
  clean.forEach(function(b){let old=rows.find(function(x){return x.key===b.key});if(old){b.first=old.first<b.first?old.first:b.first;b.last=old.last>b.last?old.last:b.last;b.seconds=Math.max(Number(old.seconds),b.seconds);b.features=[...new Set((old.features+','+b.features).split(',').filter(Boolean))].join(',');mtaPut_('TestingSessions',b,old._row);Object.assign(old,b);}else{if(rows.filter(function(x){return x.accountId===a.id&&x.day===b.day}).length>=100)throw Error('Daily session limit reached.');mtaPut_('TestingSessions',b);rows.push(Object.assign({_row:getSpreadsheet().getSheetByName('TestingSessions').getLastRow()},b));}});return {saved:true};
 }
 throw Error('Unsupported testing action.');
 });
}

// Run once from the owner editor. Does not enrol anyone or grant coordinator access.
function setupTestingActivity(){
 const active=Session.getActiveUser().getEmail(),effective=Session.getEffectiveUser().getEmail();
 if(!active||active!==effective)throw Error('Run setup from the owner editor.');
 return withLock(function(){mtaSheets_();mtaRetention_();if(!ScriptApp.getProjectTriggers().some(function(t){return t.getHandlerFunction()==='cleanupMyTripTesting'}))ScriptApp.newTrigger('cleanupMyTripTesting').timeBased().everyDays(1).atHour(3).create();console.log('Testing activity ready. Enrol named testers and coordinators from the Administrator dashboard.');return {ready:true};});
}
function cleanupMyTripTesting(){return withLock(function(){mtaSheets_();mtaRetention_();});}
