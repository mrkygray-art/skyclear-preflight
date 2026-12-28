/* Owner-initiated, one-way booking sync. Never send pilot data or credentials. */
const kyOrigin="https://kydogaerial.com";
let kyPeer=window.opener,kyBusy=false,kyFirst=true,kyGeneration=0,kyFetching=false;
const kyFlag="skyclear.ky.trusted.v2";
let kyTrusted=Store.raw(kyFlag)==="yes";
function kyStatus(text){document.getElementById("kySyncNote").textContent=text}
function kyTrust(value){
  kyTrusted=value;Store.put(kyFlag,value?"yes":null);
  document.getElementById("kyTools").hidden=!value;
}
async function kyApi(action,code){
  const res=await fetch("/api/kydog",{method:"POST",credentials:"same-origin",cache:"no-store",headers:{"Content-Type":"application/json"},body:JSON.stringify({action,code})});
  if(!res.ok)throw Object.assign(Error("sync"),{status:res.status});
  return res.json();
}
function kyConnect(){return kyRefresh()}
async function kyRefresh(probe=false){
  if((!kyTrusted&&!probe)||kyBusy||kyFetching)return;
  const generation=kyGeneration;
  kyFetching=true;
  try{
    const msg=await kyApi("sync");
    if(generation===kyGeneration){
      if(!kyTrusted)kyTrust(true);
      pilotMode(!!msg.pilot);
      if(!msg.pilot)pilotMark((msg.limited?"Single booking only. ":"Bookings only. ")+"Link this device with a pilot code to sync Today, Week and Archive.");
      await kyReceive(msg,generation);
      if(msg.pilot)await pilotSync();
      kyScheduleRender();
    }
  }catch(err){
    if(generation!==kyGeneration)return;
    if(probe&&!kyTrusted)return;
    if(err.status===401){pilotMode(false);kyTrust(false);kyStatus("Automatic flight updates paused.")}
    else kyStatus("Sync unavailable. Saved flights may be out of date. Check KyDog.");
  }finally{kyFetching=false}
}
function kyPlace(row,loc){
  const existing=FL.flights.find(f=>f.kyId===row.id);
  if(existing?.archived)return;
  const mins=Math.round((Date.parse(row.end)-Date.parse(row.start))/60000);
  const start=dtLocal(new Date(row.start));
  const values={name:row.name||"KyDog · "+row.address.slice(0,65),start,durH:String(Math.floor(mins/60)),durM:String(mins%60),
    ftype:"commercial",acId:existing?.acId||S.acId,model:existing?.model||S.model,loc};
  const next=newFlight(values);
  Object.assign(next,{kyId:row.id,kyClient:row.name||existing?.kyClient||"",kyAddress:row.address,kyStamp:JSON.stringify(row)});
  if(existing){
    // A different time or site needs a fresh preflight and authorization review.
    const previous=existing.kyAddress===row.address;
    if(!previous)delete existing.projectAddress;
    delete existing.rec;
    if(previous){next.name=existing.name;next.alt=existing.alt;next.altSrc=existing.altSrc;next.area=existing.area}
    for(const k of ["id","createdAt","purpose","purposeOther","near"])next[k]=existing[k];
    Object.assign(existing,next);
    if(existing.id===FL.activeId){flApply(existing);loadAll()}
  }else FL.flights.push(next);
  return next;
}
function kyDisplay(){
  if(!Store.putJSON(FL_STORE,FL))throw Error("storage");
  window.queuePilotSave?.();
  if(FL_OPEN)flRender();
  kyScheduleRender();
  if(!Store.putJSON("skyclear.scheduled.v1",kyPending))throw Error("storage");
}
function kyCombined(){
  return FL.flights.filter(f=>!f.clearDraft&&(!f.localDraft||!window.sharedPilot)).concat(kyPending.filter(r=>!FL.flights.some(f=>f.kyId===r.id)).map(r=>({...r,kyPendingRow:true,start:dtLocal(new Date(r.start))})));
}
function kyScheduledRow(f){
  const i=kyPending.findIndex(r=>r.id===f.id);
  const time=d=>new Date(d).toLocaleTimeString([],{hour:"numeric",minute:"2-digit"});
  const row=kyPending[i];
  return '<li style="padding:15px;border:1px solid #4286b5;border-radius:12px;background:#102d44;overflow-wrap:anywhere"><b style="color:#69d6ff">Scheduled · '+esc(time(row.start))+' – '+esc(time(row.end))+'</b><h3>'+esc(row.name||"KyDog flight")+'</h3>'+esc(row.address)+'<details><summary style="padding:12px 0;cursor:pointer">Confirm launch location to start preflight</summary><p>Choose only a verified location or enter the exact coordinates.</p><div class="fbtns">'+(row.matches||[]).map((m,j)=>'<button type="button" style="white-space:normal;text-align:left" data-kyrow="'+i+'" data-match="'+j+'">'+esc(m.label)+' · '+m.lat.toFixed(5)+', '+m.lon.toFixed(5)+'</button>').join("")+'<button type="button" data-kyrow="'+i+'">Enter coordinates</button></div></details></li>';
}
document.addEventListener("click",e=>{
  const b=e.target.closest("[data-kyrow]");if(!b||FL_RO)return;
  const row=kyPending[Number(b.dataset.kyrow)];if(!row)return;
  const match=row.matches?.[Number(b.dataset.match)];
  let lat=match?.lat,lon=match?.lon;
  if(!match){
    const value=prompt("Enter verified launch latitude, longitude in decimal degrees.");if(!value)return;
    const parts=value.split(",").map(x=>x.trim());if(parts.length!==2||!parts.every(Boolean))return;
    [lat,lon]=parts.map(Number);
  }
  if(!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180){kyStatus("Enter valid coordinates.");return}
  const {matches,...booking}=row;
  const f=kyPlace(booking,{lat,lon,src:"address",label:row.address||"KyDog site"});
  kyPending=kyPending.filter(r=>r.id!==row.id);kyDisplay();
  if(f)flOpen(f.id);kyStatus("");
});
async function kyReceive(msg,generation){
  if(!Array.isArray(msg.flights)||!Array.isArray(msg.cancelled)||kyBusy)return;
  if(FL_RO){kyStatus("Saved flights are read-only. Sync paused.");return}
  kyBusy=true;
  try{
    const incoming=[],pending=[];
    for(const row of msg.flights){
      if(!row.id||typeof row.address!=="string"||!Number.isFinite(Date.parse(row.start))||!(Date.parse(row.end)>Date.parse(row.start)))continue;
      const old=FL.flights.find(f=>f.kyId===row.id);
      if(old?.archived||old?.kyStamp===JSON.stringify(row)||(!old&&ymd(new Date(row.start))<ymd(new Date())))continue;
      if(old&&old.kyAddress===row.address){
        let last;try{last=JSON.parse(old.kyStamp)}catch{}
        if(last&&Date.parse(last.start)===Date.parse(row.start)&&Date.parse(last.end)===Date.parse(row.end)){
          old.kyClient=row.name||old.kyClient||last.name||"";
          old.kyStamp=JSON.stringify(row);flSave();continue;
        }
      }
      const cached=kyPending.find(p=>p.id===row.id&&p.address===row.address);
      if(cached?.matches?.length)row.matches=cached.matches;
      let loc=old?.kyAddress===row.address?old.loc:null;
      if(!loc&&!row.matches?.length&&row.address.trim()){
        try{
          const result=await fetchJson("/api/geo?q="+encodeURIComponent(row.address),12000);
          if(result.results?.length>1||result.approx)row.matches=result.results;
          const r=result.results?.length===1&&!result.approx?result.results[0]:null;
          if(r&&Number.isFinite(r.lat)&&Number.isFinite(r.lon))loc={lat:r.lat,lon:r.lon,label:row.address,src:"address",geoSrc:r.src};
        }catch{}
      }
      if(loc)incoming.push([row,loc]);else pending.push({...row,name:row.name||kyPending.find(p=>p.id===row.id)?.name});
    }
    if(generation!==kyGeneration)return;
    const cancelled=FL.flights.filter(f=>f.kyId&&!f.archived&&msg.cancelled.includes(f.kyId));
    if(incoming.length||cancelled.length||kyFirst||pending.some(r=>!kyPending.some(p=>JSON.stringify(p)===JSON.stringify(r)))||kyPending.some(p=>msg.cancelled.includes(p.id))){
      kyPending=kyPending.filter(p=>!msg.cancelled.includes(p.id)&&!msg.flights.some(r=>r.id===p.id)).concat(pending);
      const added=incoming.map(args=>kyPlace(...args)).filter(Boolean);
      for(const f of cancelled)flRemove(f.id);
      if(kyFirst&&FL_VIEW==="today"&&(added.length||pending.length))FL_REC=null;
      kyDisplay();
      kyFirst=false;
    }
    
    const needsLocation=pending.filter(r=>ymd(new Date(r.start))===ymd(new Date())).length;
    kyStatus("KyDog checked "+new Date().toLocaleTimeString()+". Verify locations and run preflight checks."+(needsLocation?" Location needed for "+needsLocation+" booking(s) today.":""));
    
  }catch(error){kyStatus(error.message==="storage"?"Flights could not be saved. Check browser storage.":"KyDog sync interrupted. Reconnect to try again.")}
  finally{kyBusy=false}
}
window.addEventListener("message",async e=>{
  if(!kyPeer||e.source!==kyPeer||e.origin!==kyOrigin||e.data?.type!=="ky-pair-v2")return;
  const peer=kyPeer;
  try{
    await kyApi("pair",e.data.code);
    kyGeneration++;kyTrust(true);kyPeer=null;
    peer.postMessage({type:"sky-paired"},kyOrigin);
    kyStatus("Device trusted. Checking flights…");await kyRefresh();
  }catch{kyStatus("Approval failed. Connect again.");peer.postMessage({type:"sky-failed"},kyOrigin)}
});
document.getElementById("kyConnect").onclick=kyConnect;
document.getElementById("kyForget").onclick=async()=>{
  if(!confirm("Disconnect KyDog on this device? Saved local flights will remain."))return;
  kyGeneration++;
  try{await kyApi("forget");pilotMode(false);kyTrust(false);kyStatus("This device is disconnected.")}
  catch{kyStatus("Could not disconnect. Try again or revoke from KyDog Calendar.")}
};
kyTrust(kyTrusted);
if(kyPeer)kyPeer.postMessage({type:"sky-ready"},kyOrigin);
function kyScheduleRender(){
  const panel=document.getElementById("kySchedule");
  const rows=kyCombined().filter(f=>(f.kyId||f.kyPendingRow)&&!f.archived&&flightDay(f)===ymd(new Date())).sort((a,b)=>a.start.localeCompare(b.start));
  const html=rows.map(f=>{
    const stamp=f.kyPendingRow?kyPending.find(r=>r.id===f.id):JSON.parse(f.kyStamp||"{}");
    if(!stamp?.start)return "";
    const fmt=t=>new Date(t).toLocaleTimeString("en-US",{hour:"numeric",minute:"2-digit",timeZone:"America/Los_Angeles"});
    const date=new Date(stamp.start).toLocaleDateString("en-US",{weekday:"short",month:"short",day:"numeric",timeZone:"America/Los_Angeles"});
    return '<article style="padding:16px;margin:8px 0;border:1px solid #4286b5;border-radius:12px;background:#102d44;overflow-wrap:anywhere"><b style="color:#69d6ff">KyDog · '+esc(date)+' · '+fmt(stamp.start)+' – '+fmt(stamp.end)+' PT</b><h3>'+esc(stamp.name||f.kyClient||f.name||"Scheduled flight")+'</h3><p>'+esc(stamp.address||f.kyAddress||"")+'</p><button type="button" data-scheduled="'+esc(f.id)+'">'+(f.kyPendingRow?"Confirm launch location":"Open flight")+'</button></article>';
  }).join("");
  if(panel.innerHTML!==html)panel.innerHTML=html;
}
document.addEventListener("click",e=>{
  const id=e.target.closest("[data-pending-record]")?.dataset.pendingRecord;
  if(id)kyOpenScheduled(id);
  const choice=e.target.closest("details")?.querySelector("[data-kyrow]");
  if(choice&&e.target.closest("summary")){FL_REC=kyPending[Number(choice.dataset.kyrow)]?.id;flRecRender()}
});
document.getElementById("kySchedule").onclick=e=>{
  const id=e.target.closest("[data-scheduled]")?.dataset.scheduled;if(!id)return;
  kyOpenScheduled(id);
};
function kyOpenScheduled(id){
  const f=kyCombined().find(row=>row.id===id);if(!f)return;
  FL_VIEW=flightDay(f)===ymd(new Date())?"today":"week";
  FL_REC=id;
  if(!f.kyPendingRow){flOpen(id);flRender();document.getElementById("flightbar").scrollIntoView({block:"start"});return}
  flRender();
  const idx=kyPending.findIndex(row=>row.id===id);
  const details=document.querySelector('[data-kyrow="'+idx+'"]')?.closest("details");
  if(details){details.open=true;details.scrollIntoView({block:"center"})}
};
kyScheduleRender();
async function kySingle(){
  const invite=location.hash.match(/^#flights:join-([a-f0-9]{64})$/);
  if(invite){
    history.replaceState(null,"",location.pathname+"#flights");
    kyStatus("Checking scheduled flight…");
    try{
      await kyApi("join",invite[1]);kyTrust(true);await kyRefresh();
    }catch{kyStatus("This private link is unavailable or expired.")}
    return;
  }
  const m=location.hash.match(/^#flights:([a-f0-9]{64})$/);
  if(!m)return;
  history.replaceState(null,"",location.pathname+"#flights");
  kyStatus("Loading scheduled flight…");
  try{
    const row=await kyApi("flight",m[1]);
    await kyReceive({flights:[row],cancelled:[]},kyGeneration);
    if(kyPending.some(r=>r.id===row.id)){kyStatus("");requestAnimationFrame(()=>document.querySelector("[data-kyrow]")?.closest("li")?.scrollIntoView({block:"center"}))}
  }catch{kyStatus("This flight link was already used or expired. Check saved flights below.")}
}
document.getElementById("kyLinkForm").onsubmit=e=>{
  e.preventDefault();
  const input=document.getElementById("kyLinkInput");
  const link=new URL(input.value.trim());
  if(link.origin!==location.origin||!/^#flights:join-[a-f0-9]{64}$/.test(link.hash)){
    kyStatus("Paste the private multi-device SkyClear link.");return;
  }
  input.value="";document.getElementById("kyImport").open=false;
  history.replaceState(null,"",location.pathname+link.hash);kySingle();
};
window.addEventListener("hashchange",kySingle);
queueMicrotask(()=>{if(location.hash.startsWith("#flights:"))kySingle();else kyRefresh(true)});
setInterval(()=>{if(!document.hidden&&(kyTrusted||Store.raw(kyFlag)==="yes"))kyRefresh(true)},60000);
document.addEventListener("visibilitychange",()=>{if(!document.hidden&&(kyTrusted||Store.raw(kyFlag)==="yes"))kyRefresh(true)});
