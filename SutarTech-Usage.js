/* SutarTech shared app testing client v4. No form values or trip content collected. */
(()=>{
 'use strict';
 const script=document.currentScript,app=script?.dataset.app||'mytrip',endpoint=script?.dataset.endpoint;
 if(!endpoint)return;
 const storageKey='st.usage.'+app,leaseKey=storageKey+'.lease';
 const tokenPattern=/^[a-f0-9]{64}$/;
 let saved={};try{saved=JSON.parse(localStorage.getItem(storageKey)||'{}')}catch{}
 const fragment=location.hash.match(/^#st-test=([a-f0-9]{64})$/);
 let token=fragment?.[1]||saved.token||'';
 if(!tokenPattern.test(token))token='';
 if(fragment)history.replaceState(history.state,'',location.pathname+location.search);
 // Compatibility with existing tester invitations that were saved for this tab.
 if(!token)try{const old=sessionStorage.getItem('st.daily.'+app);if(tokenPattern.test(old||''))token=old}catch{}
 const host=document.createElement('div'),root=host.attachShadow({mode:'closed'});
 root.innerHTML=`<style>:host{font:14px/1.5 system-ui;color:#173452}button,input,select{font:inherit;border:1px solid #b6c9dc;border-radius:9px;padding:10px}button{cursor:pointer;background:#155f98;color:white;font-weight:650}button:disabled{opacity:.55}#open{position:fixed;right:10px;bottom:calc(86px + env(safe-area-inset-bottom));z-index:1000;padding:7px 12px;font-size:12px;box-shadow:0 2px 8px #1233}dialog{color:inherit;border:0;border-radius:16px;padding:20px;width:min(390px,84vw)}dialog::backdrop{background:#142c4766}input,select{width:100%;box-sizing:border-box}h2{margin:0;font-size:20px}footer{display:flex;gap:8px;flex-wrap:wrap;margin-top:14px}.secondary{color:#174b78;background:white}[hidden]{display:none!important}small{display:block;color:#52667a;margin:10px 0}a{color:#125f99}</style>
 <button id="open" aria-label="App testing settings" hidden>Testing</button><dialog aria-label="App testing"><h2>App testing</h2><p id="status" role="status">Verify your current tester email once. Later openings are recorded automatically.</p><form id="enroll"><label>Tester email<input id="testerEmail" type="email" autocomplete="email" required placeholder="Email selected by your coordinator"></label><label><input id="testerConsent" type="checkbox" required style="width:auto"> Share my app openings, active time and sections used with the testing coordinator.</label><p><button>Send verification code</button></p></form><form id="verify" hidden><label>6-digit code<input id="testerCode" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" required maxlength="6"></label><p><button>Verify & start monitoring</button></p></form><form id="pick" hidden><label>Current campaign<select id="testerCampaign"></select></label><p><button>Start monitoring</button></p></form><details id="privateLink"><summary>Use a private tester invitation instead</summary><form id="join"><label>Paste your personal app invitation link<input id="invite" type="text" autocomplete="off" required placeholder="Your coordinator’s private app link"></label><p><button>Connect tester</button></p></form></details><small>Your coordinator receives your tester identity, sections used, estimated active minutes and last activity. Sharing pauses in the background or after 60 seconds without interaction. No trip details or text you enter are collected.</small><button id="start" hidden>Start usage sharing</button><button id="stop" class="secondary" hidden>Stop sharing and forget tester</button><small>Activity is separate from Google Play opt-in and reviews.</small><footer><button class="secondary" id="close">Close</button><a href="https://sutartech.github.io/admin/testing/register.html" target="_blank" rel="noopener noreferrer">Owner testing dashboard ↗</a></footer></dialog>`;
 document.body.append(host);
 const q=s=>root.querySelector(s),modal=q('dialog'),status=q('#status');
 // The administrator opts in on this installation. Connected testers retain
 // their consent controls even when the enrollment button is disabled.
 const entry=document.getElementById('accessScreen');
 const showSettings=()=>{
  const welcome=!!entry&&!entry.hidden&&!entry.classList.contains('hidden');
  q('#open').hidden=welcome||(!token&&window.MyTripTestingTab?.enabled!==true);
  if(q('#open').hidden&&!token&&modal.open)modal.close();
 };
 if(entry)new MutationObserver(showSettings).observe(entry,{attributes:true,attributeFilter:['class','hidden']});
 window.addEventListener('mytrip:testing-tab-change',showSettings);
 showSettings();
 let connecting=false;
 let sharing=!!(token&&saved.token===token&&saved.consent),ready=false,busy=false,day='',session='',entries={app:0},last=performance.now(),lastInput=last,feature='app',elapsed=0,lastSent=0,nextTry=0;
 const uuid=()=>crypto.randomUUID().replace(/-/g,'');
 const istDay=()=>new Date(Date.now()+19800000).toISOString().slice(0,10);
 const persist=()=>{try{localStorage.setItem(storageKey,JSON.stringify({token,consent:sharing}))}catch{}};
 async function call(action,extra={}){
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),20000);
  try{const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'text/plain;charset=UTF-8'},credentials:'omit',referrerPolicy:'no-referrer',body:JSON.stringify({action,app,token,...extra}),signal:controller.signal});const d=await response.json();if(!response.ok||d.ok!==true||d.service!=='usage')throw Error(d.service==='usage'?d.error:'The coordinator needs to update the Testing Manager backend.');return d}finally{clearTimeout(timer)}
 }
 function ui(){q('#join').hidden=!!token;q('#start').hidden=!token||sharing;q('#stop').hidden=!token;q('#open').textContent=sharing?'Testing • sharing':'Testing';q('#enroll').hidden=!!token;q('#privateLink').hidden=!!token;if(token){q('#verify').hidden=true;q('#pick').hidden=true}showSettings()}
 function resetSession(){ready=false;day=istDay();session=uuid();entries={app:0};elapsed=0;lastSent=0;last=performance.now();lastInput=last}
 async function connect(){
  if(!token||connecting)return;connecting=true;status.textContent='Checking your campaign…';
  try{const d=await call('usageStatus');if(!d.open){sharing=false;persist();status.textContent=d.name+' · '+d.campaign+' · outside campaign dates.';ui();connecting=false;return}
   status.textContent=d.name+' · '+d.campaign+' · '+d.track+' testing. '+(sharing?'Usage sharing is on.':'Tap Start usage sharing once.');
   if(sharing){resetSession();await pulse(true)}
  }catch(e){ready=false;status.textContent=e.message;nextTry=Date.now()+60000}finally{connecting=false}ui();
 }
 function ownsLease(){
  try{const value=JSON.parse(localStorage.getItem(leaseKey)||'null');if(value&&value.id!==session&&Date.now()-value.time<6000)return false;localStorage.setItem(leaseKey,JSON.stringify({id:session,time:Date.now()}))}catch{}return true;
 }
 function tick(){
  const now=performance.now(),delta=now-last;last=now;
  if(!sharing||!ready||document.hidden||!document.hasFocus()||modal.open||now-lastInput>60000||delta<0||delta>5000)return;
  if(!ownsLease())return;
  const value=delta/1000;entries[feature]=(entries[feature]||0)+value;elapsed+=value;
 }
 async function pulse(initial=false){
  if(busy||!sharing||!token||Date.now()<nextTry)return;
  if(day!==istDay()){resetSession();initial=true}
  busy=true;
  try{const values=Object.entries(entries).map(([feature,seconds])=>({feature,seconds:initial?0:Math.floor(seconds)}));await call('usagePulse',{consent:true,date:day,session,entries:values});ready=true;lastSent=elapsed;status.textContent='Usage synced · '+new Date().toLocaleTimeString('en-IN',{timeZone:'Asia/Kolkata'})+' IST. Sharing pauses when inactive.';nextTry=0}
  catch(e){status.textContent='Usage sync pending. '+e.message;nextTry=Date.now()+30000;if(initial)ready=false;if(/not selected/.test(e.message)){sharing=false;ready=false;persist();ui()}}
  finally{busy=false}
 }
 let challenge='',proof='',verifying=false;
 async function finishEnrollment(d){
  if(d.campaigns){proof=d.proof;q('#verify').hidden=true;q('#pick').hidden=false;const select=q('#testerCampaign');select.replaceChildren();d.campaigns.forEach(c=>select.add(new Option(c.name+' · '+c.track,c.id)));status.textContent='Choose your current campaign.';return}
  if(!tokenPattern.test(d.token||''))throw Error('Verification response incomplete.');
  token=d.token;sharing=true;persist();ui();await connect();if(ready)modal.close();
 }
 q('#enroll').onsubmit=async e=>{e.preventDefault();if(verifying)return;verifying=true;const button=q('#enroll button');button.disabled=true;status.textContent='Requesting your verification code…';try{const d=await call('usageEnrollRequest',{email:q('#testerEmail').value.trim(),consent:q('#testerConsent').checked});challenge=d.challenge;status.textContent=d.message;q('#verify').hidden=false;q('#testerCode').focus()}catch(e){status.textContent=e.message}finally{verifying=false;button.disabled=false}};
 q('#verify').onsubmit=async e=>{e.preventDefault();if(verifying)return;verifying=true;const button=q('#verify button');button.disabled=true;try{await finishEnrollment(await call('usageEnrollVerify',{challenge,code:q('#testerCode').value.trim()}))}catch(e){status.textContent=e.message}finally{verifying=false;button.disabled=false}};
 q('#pick').onsubmit=async e=>{e.preventDefault();if(verifying)return;verifying=true;try{await finishEnrollment(await call('usageEnrollChoose',{proof,campaign:q('#testerCampaign').value}))}catch(e){status.textContent=e.message}finally{verifying=false}};
 q('#open').onclick=()=>{tick();modal.showModal();ui();if(token&&!ready)connect()};q('#close').onclick=()=>{modal.close();last=lastInput=performance.now()};
 q('#join').onsubmit=async e=>{e.preventDefault();let candidate='';try{const url=new URL(q('#invite').value);const expected=new URL(endpoint);if((url.origin===location.origin&&url.pathname===location.pathname)||(app==='mytrip'&&((url.origin==='https://sutartech.github.io'&&/^\/MyTrip\/(?:index\.html)?$/.test(url.pathname))||(url.origin==='https://mytrip.sutartech.com'&&/^\/(?:index\.html)?$/.test(url.pathname)))))candidate=url.hash.match(/^#st-test=([a-f0-9]{64})$/)?.[1]||'';if(url.origin===expected.origin&&url.pathname===expected.pathname)candidate=url.searchParams.get('t')||''}catch{}
  if(!tokenPattern.test(candidate)){status.textContent='Paste the full personal app link or tester link supplied by your coordinator.';return}token=candidate;sharing=false;persist();ui();await connect();
 };
 q('#start').onclick=async()=>{sharing=true;persist();ui();await connect();if(ready)modal.close()};
 q('#stop').onclick=()=>{tick();sharing=false;ready=false;token='';try{localStorage.removeItem(storageKey);localStorage.removeItem(leaseKey);sessionStorage.removeItem('st.daily.'+app)}catch{}status.textContent='Sharing stopped. Reconnect with your personal link to resume.';ui()};
 const featureList=new Set(['overview','expenses','people','itinerary','photos','places','experiences','checklist','print','help','demo']);
 for(const type of ['pointerdown','keydown','scroll','touchstart'])document.addEventListener(type,e=>{if(!e.isTrusted)return;tick();lastInput=performance.now();if(type==='pointerdown'){const el=e.target.closest?.('[data-tab],[data-mt-go],#previewDemoButton');const next=el?.id==='previewDemoButton'?'demo':el?.dataset.tab||el?.dataset.mtGo;if(featureList.has(next))feature=next}},{capture:true,passive:true});
 document.addEventListener('visibilitychange',()=>{tick();last=performance.now();if(document.hidden&&elapsed>lastSent)pulse();else if(!document.hidden){lastInput=last;if(sharing&&!ready)connect()}});
 window.addEventListener('focus',()=>{last=lastInput=performance.now()});
 window.addEventListener('storage',e=>{if(e.key===storageKey){let other={};try{other=JSON.parse(e.newValue||'{}')}catch{}if(!other.consent||other.token!==token){sharing=false;ready=false;ui()}}});
 setInterval(()=>{tick();if(sharing&&day!==istDay())pulse(true);if(sharing&&!ready&&Date.now()>=nextTry)connect()},1000);
 setInterval(()=>{if(ready&&elapsed>lastSent)pulse()},30000);
 // A final cumulative pulse is safe to retry: the server upserts this session.
 window.addEventListener('pagehide',()=>{tick();if(sharing&&ready&&elapsed>lastSent)try{fetch(endpoint,{method:'POST',headers:{'Content-Type':'text/plain;charset=UTF-8'},credentials:'omit',referrerPolicy:'no-referrer',keepalive:true,body:JSON.stringify({action:'usagePulse',app,token,consent:true,date:day,session,entries:Object.entries(entries).map(([feature,seconds])=>({feature,seconds:Math.floor(seconds)}))})}).catch(()=>{})}catch{}});
 ui();if(token){connect();if(fragment&&!sharing)modal.showModal()}
})();

