// Include in a future app: <script defer src="SutarTech-Daily.js" data-app="your-app" data-endpoint="YOUR_TESTING_EXEC_URL"></script>
(()=>{
 const script=document.currentScript, app=script?.dataset.app, endpoint=script?.dataset.endpoint;
 if(!app||!endpoint)return;
 const key='st.daily.'+app, match=location.hash.match(/^#st-test=([a-f0-9]{64})$/);
 let token=match?.[1];
 try{if(token){history.replaceState(history.state,'',location.pathname+location.search);sessionStorage.setItem(key,token)}else token=sessionStorage.getItem(key)}catch{}
 if(!token)return;
 const host=document.createElement('div'),root=host.attachShadow({mode:'closed'});
 root.innerHTML=`<style>
 :host{font:15px/1.45 system-ui;color:#163452}button,select,textarea{font:inherit;padding:10px;border:1px solid #b4c5d6;border-radius:10px}button{cursor:pointer;background:#104e84;color:white;font-weight:600}button:disabled{opacity:.6}#open{position:fixed;bottom:calc(82px + env(safe-area-inset-bottom));right:10px;z-index:1000;box-shadow:0 3px 12px #11284430;font-size:13px}dialog{color:inherit;width:min(380px,83vw);border:0;border-radius:18px;padding:18px}dialog::backdrop{background:#0b294866}h2{margin:0;font-size:20px}label{display:block;margin:12px 0}select,textarea{box-sizing:border-box;width:100%;display:block;background:white;color:inherit}small{display:block;margin:8px 0}#close,#exit{background:white;color:#104e84}footer{margin-top:14px;display:flex;justify-content:space-between;gap:6px}p{overflow-wrap:anywhere}</style>
 <button id="open">Daily check-in</button><dialog aria-label="Daily testing"><h2>Daily testing</h2><p id="status" role="status"></p><form hidden>
 <label>Feature tested<select required id="area"><option value="">Choose a feature</option></select></label>
 <label>Did it work?<select required id="result"><option value="">Choose a result</option><option>Yes</option><option>Partly</option><option>No</option></select></label>
 <label>Issue or suggestion (optional)<textarea rows="2" maxlength="850"></textarea></label>
 <label><input type="checkbox" required> I tested this app today.</label><small>Your coordinator receives this entry with your registered identity. Leave out private details.</small>
 <button id="save">Submit daily check-in</button></form><footer><button id="exit">End tester session</button><button id="close">Close</button></footer></dialog>`;
 if(document.body)document.body.append(host);
 else document.addEventListener('DOMContentLoaded',()=>{if(token)document.body.append(host)},{once:true});
 const q=s=>root.querySelector(s),modal=q('dialog'),form=q('form'),status=q('#status'),open=q('#open');
 let date,busy=false;
 async function call(action,extra={}){
 const res=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'text/plain;charset=UTF-8'},credentials:'omit',referrerPolicy:'no-referrer',body:JSON.stringify({action,app,token,...extra}),signal:AbortSignal.timeout(25000)});
 const d=await res.json();if(!res.ok||d.ok!==true||d.service!=='daily')throw Error(d.service==='daily'?d.error:'Check-in unavailable. Reopen your latest personal link or contact the coordinator.');return d}
 function done(d){status.textContent='Recorded for '+d.date+' (IST). Thank you.';form.hidden=true;open.textContent='✓ Checked in'}
 open.onclick=async()=>{modal.showModal();if(busy)return;busy=true;form.hidden=true;status.textContent='Checking your campaign…';
 try{const d=await call('dailyStatus');date=d.date;if(d.done)return done(d);
 status.textContent=d.name+' · '+d.campaign+' · '+date+' (IST) · '+d.assignment;
 if(d.open){const area=q('#area');if(area.options.length===1)d.features.forEach(f=>area.add(new Option(f,f)));form.hidden=false;open.textContent='Daily check-in'}}
 catch(e){status.textContent=e.message}finally{busy=false}};
 form.onsubmit=async e=>{e.preventDefault();if(busy)return;busy=true;q('#save').disabled=true;status.textContent='Saving…';
 try{done(await call('dailySubmit',{date,activity:q('#area').value,result:q('#result').value,feedback:q('textarea').value,confirmed:q('input').checked}));form.reset()}
 catch(e){status.textContent='Save unconfirmed. '+e.message}finally{busy=false;q('#save').disabled=false}};
 if(app==='mytrip'){
  const option=document.createElement('section');
  option.innerHTML='<label><input type="checkbox" id="shareUsage"> Share feature activity for this session</label><small>Optional. Your coordinator can see your tester identity, each section selected and its first time each day (IST). No trip details. Clear this box to stop. Check-ins and feedback remain separate.</small><p id="usageNote" role="status"></p>';
  form.after(option);
  const share=q('#shareUsage'),note=q('#usageNote'),seen=new Set();
  share.onchange=()=>{note.textContent=share.checked?'Select a section to record it.':'Activity sharing off.'};
  async function record(event){
   if(!share.checked||!token||!event.isTrusted||document.hidden)return;
   const el=event.target.closest?.('[data-tab],[data-mt-go],#previewDemoButton');
   if(!el||el.disabled)return;
   const feature=el.id==='previewDemoButton'?'demo':el.dataset.tab||el.dataset.mtGo;
   if(!['overview','expenses','people','itinerary','photos','places','experiences','checklist','print','help','demo'].includes(feature))return;
   const day=new Date(Date.now()+19800000).toISOString().slice(0,10),id=day+'-'+feature;
   if(seen.has(id))return;
   seen.add(id);
   try{await call('featureActivity',{date:day,feature,consent:true});if(share.checked)note.textContent='Activity recorded · '+feature+' · '+day}
   catch{seen.delete(id);if(share.checked)note.textContent='Activity not confirmed. Check your connection and campaign dates, then select the section again.'}
  }
  document.addEventListener('click',record,true);
 }
 q('#close').onclick=()=>modal.close();q('#exit').onclick=()=>{try{sessionStorage.removeItem(key)}catch{}token='';modal.close();host.remove()};
})();
