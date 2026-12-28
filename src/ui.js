/* ===== SkyClear UI ===== */
const LIMITS={wind:17,gust:22,minVis:3,tempLo:40,tempHi:95};
const DEV_FIXED_LOCATION=false; // false: ask the device GPS on load, fall back to the first preset (LAX). true: always start on the first preset.
const WX_PROXY="/api/wx"; // server-side relay (api/wx.js on Vercel). Browsers cannot call aviationweather.gov directly (CORS).
const MANUAL=[
 {g:"Pilot confirmations",items:[
  ["cert","Remote Pilot Certificate (Part 107) in my possession","Carry it on the flight. Show it to the FAA or law enforcement on request."],
  ["trn","Recurrent training current (every 24 calendar months)","Free online course at faasafety.gov."],
  ["fit","Fit to fly (IMSAFE)","Illness, medication, stress, alcohol, fatigue, eating."]]},
 {g:"Registration and Remote ID confirmations",items:[
  ["reg","Drone registered in FAA DroneZone, number marked on the outside of the aircraft","Part 107 aircraft use the commercial registration. It lasts 3 years."],
  ["rid","Remote ID broadcast is on and working","Standard Remote ID, or a broadcast module attached to the aircraft."],
  ["ridm","Remote ID serial or session ID matches the registration record","The ID in the broadcast must match what DroneZone shows."]]},
 {g:"Aircraft",items:[
  ["batt","Batteries charged and healthy, spares ready",""],
  ["prop","Propellers, frame, gimbal and arms inspected",""],
  ["fw","Firmware, SD card, compass and GPS lock confirmed","Wait for a solid satellite count before launch."],
  ["rth","Return-to-home altitude set above obstacles, failsafe checked",""]]},
 {g:"Operation",items:[
  ["tfr","TFRs checked for this location and time","SkyClear checks FAA TFRs within 10 miles for your planned time (see Airspace on the Pre-flight tab). The FAA data may be incomplete: recheck tfr.faa.gov or B4UFLY."],
  ["sua","Restricted, warning, MOA and prohibited areas checked on the chart","Shown shaded on the sectional. None are modeled in this preview."],
  ["notam","NOTAMs reviewed for the area and time","Use the FAA NOTAM search for the launch point."],
  ["area","Launch area surveyed for obstacles, wires and people",""],
  ["ppl","No flight over uninvolved people, area kept clear","Unless the operation qualifies under the over-people rules."],
  ["los","Visual line of sight kept, visual observer briefed if used",""],
  ["perm","Landowner permission and state or local rules checked","Parks, schools and private property often have their own rules."],
  ["plan","Flight plan and emergency landing area agreed",""]]}
];
const RIDNAME={std:"Standard Remote ID",mod:"Broadcast module",fria:"FRIA"};
const MANUAL_IDS=MANUAL.flatMap(g=>g.items.map(i=>i[0]));

const $=s=>document.querySelector(s);
const esc=t=>String(t==null?"":t).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const ICON={pass:"✓",caution:"!",fail:"✕",hold:"…"};
const fmt1=n=>n.toFixed(1);
const p=n=>String(n).padStart(2,"0");
const tfmt=d=>d?d.toLocaleTimeString([], {hour:"numeric",minute:"2-digit"}):"n/a";

const S={
  loc:{lat:PRESETS[0].lat,lon:PRESETS[0].lon,acc:null,alt:null,src:"preset",label:PRESETS[0].name,presetElev:PRESETS[0].elev},
  area:null,radius:5,wxSel:0,manual:{},pedit:{pilot:false,aircraft:false,rid:false},laanc:"",laancAlt:"",laancFrom:"",laancTo:"",phone:"",email:"",reqOpen:null,req:{start:"",durH:"1",durM:"0",alt:"",altSrc:"",altAsk:null,purpose:"",purposeOther:"",near:""},ftype:"",pilot:"",cert:"",certDate:"",trnDate:"",model:"",acId:"",acMk:"",acMdl:"",acQ:"",acForm:null,reg:"",regExp:"",ridType:"",ridId:"",
  scanAt:new Date(),scanId:newId(),
  gps:{state:"idle",msg:""},
  wx:{mode:"loading",at:null,stations:[],metar:{},taf:{},err:""},
  elev:{ft:null,src:""},place:{text:"",src:""},faa:{state:"none",surface:[],grid:null},
  token:0
};
function newId(){const d=new Date();return "SC-"+String(d.getFullYear()).slice(2)+p(d.getMonth()+1)+p(d.getDate())+"-"+p(d.getHours())+p(d.getMinutes())+"-"+Math.floor(Math.random()*65536).toString(16).toUpperCase().padStart(4,"0")}

/* ---- network helpers ---- */
async function fetchTxt(url,ms){
  const ac=new AbortController();const to=setTimeout(()=>ac.abort(),ms||7000);
  try{const r=await fetch(url,{signal:ac.signal});if(!r.ok)throw new Error("HTTP "+r.status);return await r.text()}finally{clearTimeout(to)}
}
async function fetchJson(url,ms){return JSON.parse(await fetchTxt(url,ms))}

function awc(kind,qs){return WX_PROXY?WX_PROXY+"?path="+kind+"&"+qs:"https://aviationweather.gov/api/data/"+kind+"?"+qs}

/* ---- derived ---- */
function derived(){
  const list=around(S.loc.lat,S.loc.lon);
  const nearB=list.find(a=>a.cls==="B"),nearC=list.find(a=>a.cls==="C"),nearD=list.find(a=>a.cls==="D");
  const towered=list.filter(a=>a.twr).slice(0,3);
  const inRadius=list.filter(a=>a.dist<=S.radius);
  const wxStations=list.filter(a=>a.icao&&a.wx).slice(0,3);
  const sun=sunTimes(S.loc.lat,S.loc.lon,new Date());
  return {list,nearB,nearC,nearD,towered,inRadius,wxStations,sun};
}
/* METAR age (roadmap 4): over 75 min old = stale (amber), over 2 h = red. */
const WX_STALE_MIN=75,WX_OLD_MIN=120;
function obsInfo(icao){
  // live, or a live report kept on screen while a refresh is loading (its age must stay visible)
  const o=(S.wx.mode==="live"||S.wx.mode==="loading")&&S.wx.obs&&S.wx.obs[icao];if(!o||!isFinite(o.obsTime))return null;
  const at=new Date(o.obsTime*1000),min=Math.max(0,Math.round((Date.now()-at.getTime())/60000));
  return {at,min,k:min>WX_OLD_MIN?"old":min>WX_STALE_MIN?"stale":"ok"};
}
const zfmt=d=>d?p(d.getUTCHours())+p(d.getUTCMinutes())+"Z":"n/a";
const agoTxt=m=>m<60?m+" min ago":Math.floor(m/60)+" h "+(m%60)+" min ago";
const stamp=d=>d?tfmt(d)+" local · "+zfmt(d):"not loaded";
function currentWx(D){
  const st=D.wxStations[Math.min(S.wxSel,D.wxStations.length-1)];if(!st)return null;
  const raw=S.wx.metar[st.icao];if(!raw)return {st,m:null};
  return {st,m:decodeMetar(raw),raw,tafRaw:S.wx.taf[st.icao]};
}
// Use terrain at the pin. Never substitute the GPS sensor height or an airport elevation.
function groundElev(){const v=elevView(S.elev);return {ft:v.ft,src:v.k==="ok"?S.elev.src:v.k==="unk"?"unknown: "+S.elev.err:"loading",k:v.k,txt:v.txt}}
function elevHTML(){const v=elevView(S.elev);return v.k==="ok"?esc(v.txt):v.k==="unk"?`<span class="elev-unk">Unknown</span> <button type="button" class="elevretry" data-elevretry="1">Retry</button>`:`<span class="muted">Loading…</span>`}
// Terrain is stable. Reuse only successful results at the exact same pin in this page.
const elevationCache=new Map(),elevationRequests=new Map();
async function elevationAt(L){
  const key=L.lon+","+L.lat;
  if(elevationCache.has(key))return elevationCache.get(key);
  if(elevationRequests.has(key))return elevationRequests.get(key);
  const lookup=(async()=>{
    let ft,backup=false;
    try{
      const j=await fetchJson("https://epqs.nationalmap.gov/v1/json?x="+L.lon+"&y="+L.lat+"&units=Feet&wkid=4326&includeDate=false",10000);
      ft=parseElev(j);
      if(ft==null)throw new Error("no value");
    }catch{
      // A slow response for a previous location must not spend a backup request.
      if(S.loc.src==="pending"||S.loc.lon!==L.lon||S.loc.lat!==L.lat)throw new Error("location changed");
      backup=true;
      const j=await fetchJson("/api/elevation?lat="+L.lat.toFixed(5)+"&lon="+L.lon.toFixed(5),10000);
      ft=parseElev(j);
      if(ft==null)throw new Error("no value");
    }
    const result={ft:Math.round(ft),backup,src:backup?"Open Topo Data (USGS NED 10 m backup)":"USGS Elevation Point Query Service",at:new Date()};
    elevationCache.set(key,result);
    if(elevationCache.size>32)elevationCache.delete(elevationCache.keys().next().value);
    return result;
  })().finally(()=>elevationRequests.delete(key));
  elevationRequests.set(key,lookup);
  return lookup;
}
async function loadElev(){
  const tok=S.token,L=S.loc;
  if(L.src==="pending")return;
  const retry=!!S.elev.err;
  S.elev={ft:null,src:""};
  if(retry)render();
  try{
    const result=await elevationAt(L);
    if(tok!==S.token||S.loc!==L)return;
    S.elev=result;
  }catch(e){
    if(tok!==S.token||S.loc!==L)return;
    S.elev={ft:null,src:"",err:e.name==="AbortError"?"timed out":e.message==="no value"?"no value returned":/^HTTP [0-9]{3}$/.test(e.message)?e.message:"not reachable"};
  }
  render();
}
document.addEventListener("click",e=>{const b=e.target.closest("[data-elevretry]");if(b){b.disabled=true;b.textContent="Retrying…";loadElev()}});

/* ---- checks ---- */
/* GPS rule (roadmap 1). Weak accuracy alone never blocks:
   - fail: no usable fix, or the fix is older than GPS_MAX_AGE
   - caution: accuracy worse than GPS_GOOD_M (likely Wi-Fi/network location), or the accuracy circle
     crosses an approximate ring edge, an FAA airspace boundary or a LAANC grid cell edge,
     or the FAA boundary check could not run
   - pass: a close fix whose accuracy circle stays inside one airspace and one grid ceiling */
const GPS_GOOD_M=GPS_WARN_M,GPS_MAX_AGE=5*60000; // 30 m since review fix 6 (was 50)
function ringEdges(D,acc){const out=[];D.list.forEach(a=>{const r=a.cls==="B"?6:a.cls==="C"?RING.C:a.cls==="D"?RING.D:null;if(r==null)return;const m=Math.abs(a.nm-r)*NM*1609.344;if(m<=acc)out.push(a.id+" ring edge "+Math.round(m)+" m away")});return out}
function gpsCheck(D){
  const L=S.loc,acc=L.acc;
  if(acc==null||!isFinite(acc)||!isFinite(L.lat)||!isFinite(L.lon))return {s:"fail",d:"No usable GPS fix. Press Use my GPS again, drop a pin, or type coordinates."};
  const age=L.fixAt?Date.now()-L.fixAt:0;
  if(age>GPS_MAX_AGE)return {s:"fail",d:"This GPS fix is "+Math.round(age/60000)+" min old. Press Use my GPS again at the launch point."};
  const hint=" Approximate location. Drop a pin on your launch spot.";
  const why=ringEdges(D,acc),E=S.faa.edge;
  if(E&&E.checked){if(E.air)why.push("an FAA airspace boundary ("+E.air+")");if(E.grid)why.push("a LAANC grid edge (ceilings "+E.ceilings.join(" / ")+" ft within your accuracy)")}
  if(why.length)return {s:"caution",d:"Your ±"+Math.round(acc)+" m accuracy circle crosses "+why.join("; ")+". You could be on either side."+hint,src:"FAA layers"+(E&&E.checked?" · checked within ±"+Math.round(acc)+" m":"")};
  if(acc>GPS_GOOD_M)return {s:"caution",d:"Accuracy ±"+Math.round(acc)+" m is typical of a computer or indoor phone (Wi-Fi or network location)."+hint};
  if(!E||!E.checked)return {s:"caution",d:S.faa.state==="none"?"Checking FAA airspace near your position…":"The FAA boundary check within your accuracy did not run. Drop a pin to confirm the launch spot."};
  return {s:"pass",d:"Your ±"+Math.round(acc)+" m accuracy circle stays inside one airspace and one LAANC grid ceiling."};
}
// The LAANC grid ceiling to fly by: the point value, or the lowest cell inside a GPS accuracy circle that crosses a grid edge.
function effGrid(){const g=S.faa.grid,E=S.faa.edge;if(S.loc.src==="gps"&&E&&E.checked&&E.grid&&E.gridMin!=null)return g==null?E.gridMin:Math.min(g,E.gridMin);return g}
/* Ceiling to fly by (roadmap 2). Source: FAA UAS Facility Map (FAA AIS ArcGIS org, verified 2026-11-25).
   k: "ok" (ft known) · "zero" (grid 0 = no automatic LAANC) · "checking" (FAA layer still loading)
      · "nogrid" (controlled airspace but no UAS Facility Map cell here) · "unk" (FAA lookup failed). */
const faaWhy=()=>S.faa.reason?" ("+S.faa.reason+")":"";
function gridCellsTxt(){const c=S.faa.cells||[];if(!c.length)return "";return c.map(x=>x.ceil+" ft"+(x.apts.length?" ("+x.apts.map(a=>a.id+" "+a.name+(a.laanc?"":", LAANC not enabled")).join("; ")+")":"")).join(" · ")+(c.length>1?". The lowest is used.":"")}
function ceilState(controlled){
  const sv=savedAt(S.loc.lat,S.loc.lon);
  if(S.faa.state==="none")return {k:"checking",ft:null,sv};
  const liveUsable=S.faa.state==="live"&&!S.faa.gridErr;
  if(liveUsable){
    const g=S.faa.gridErr?null:effGrid();let use=g,src="live",mm=null;
    // In controlled airspace a live "no grid" means no automatic LAANC at all, which is stricter than any saved value: keep it.
    if(sv.k==="ok"&&g==null&&controlled)mm={live:null,saved:sv.ceil};
    else if(sv.k==="ok"&&(g==null||sv.ceil<g)){mm={live:g,saved:sv.ceil};use=sv.ceil;src="saved-lower"}
    else if(sv.k==="ok"&&g!=null&&sv.ceil!==g)mm={live:g,saved:sv.ceil};
    else if(sv.k==="nogrid"&&g!=null)mm={live:g,saved:null};
    if(controlled){if(use==null)return {k:"nogrid",ft:null,src,mm,sv};if(use<=0)return {k:"zero",ft:0,src,mm,sv};return {k:src==="live"?"ok":"saved",ft:Math.min(400,use),src,mm,sv}}
    if(use!=null&&src!=="live")return {k:use<=0?"zero":"saved",ft:Math.min(400,Math.max(0,use)),src,mm,sv};
    return {k:"ok",ft:use!=null?Math.min(400,use):400,src,mm,sv};
  }
  // live lookup failed: saved data is the fallback, always shown as saved (amber)
  if(sv.k==="ok")return sv.ceil<=0?{k:"zero",ft:0,src:"saved",sv}:{k:"saved",ft:Math.min(400,sv.ceil),src:"saved",sv};
  return {k:"unk",ft:null,src:null,sv};
}
function ceilSrcTxt(CS){
  const old=(savedAgeDays()||0)>SAVED_MAX_DAYS?" (OLDER THAN "+SAVED_MAX_DAYS+" DAYS)":"";
  if(CS.src==="live")return "Live FAA data";
  if(CS.src==="saved-lower")return "Saved FAA data, lower than live"+old;
  if(CS.src==="saved")return "Saved FAA data"+old;
  return "";
}
function ceilNotes(CS){
  const n=[];
  if(CS.src==="saved")n.push("From "+savedTag()+". Confirm in your LAANC app. The live FAA lookup failed"+faaWhy()+".");
  if(CS.mm)n.push("Live FAA data ("+(CS.mm.live==null?"no grid":CS.mm.live+" ft")+") and "+savedTag()+" ("+(CS.mm.saved==null?"no grid":CS.mm.saved+" ft")+") differ here; "+(CS.src==="saved-lower"?"using the lower, "+CS.mm.saved+" ft.":CS.mm.live==null?"using the live result (no automatic LAANC here).":"using the lower, the live value."));
  if((CS.src==="saved"||CS.src==="saved-lower")&&(savedAgeDays()||0)>SAVED_MAX_DAYS)n.push("The saved FAA data is more than "+SAVED_MAX_DAYS+" days old.");
  if(CS.k==="unk"&&CS.sv&&CS.sv.k==="outside")n.push("This spot is outside the saved FAA data area, so there is no fallback.");
  return n;
}
/* TFRs (TFR import brief, 2026-11-26): /api/tfr returns FAA TFRs within TFR_AWARE_MI of the spot, per area
   with distance, altitude limits and whether it is active during the planned flight window.
   - NO-GO: inside an area active during the flight that reaches down to drone altitude (400 ft AGL).
   - Caution: any TFR within TFR_NOTE_MI (also named in the status banner), inside one that starts later or
     only above 400 ft, data older than TFR_STALE_MIN or the last fetch failed, or no data at all.
   - Within TFR_AWARE_MI but beyond TFR_NOTE_MI: listed so the pilot knows ("No TFRs found in our data
     within 5 mi · 1 within 10 mi"). Never a plain "all clear".
   The supplemental NOTAM check runs only when requested. */
const TFR_AWARE_MI=10,TFR_NOTE_MI=5,TFR_STALE_MIN=15;
const altTxt=l=>l?(l.ft===0&&l.ref==="AGL"?"surface":l.ft.toLocaleString()+" ft "+(l.ref==="unknown"?"(reference not listed)":l.ref)):"not listed";
// UTC time with its UTC date, then local time with its local date (they can differ by a day)
const tdate=x=>{const d=new Date(x);return zfmt(d)+" "+d.toLocaleDateString([], {month:"short",day:"numeric",timeZone:"UTC"})+" ("+d.toLocaleTimeString([], {hour:"numeric",minute:"2-digit"})+" "+d.toLocaleDateString([], {month:"short",day:"numeric"})+" local)"};
function areaWhen(a){const s=a.schedule;if(!s)return "times not listed";
  const span=(s.from?"from "+tdate(s.from)+" ":"")+(s.to?"until "+tdate(s.to):"until further notice");
  return (s.daily?"daily "+s.daily.start+"–"+s.daily.end+"Z, ":"")+span}
function areaLowAgl(a,ge){const l=a.lower;if(!l)return 0;if(l.ref==="AGL")return l.ft;if(l.ref==="MSL"&&ge.ft!=null)return l.ft-ge.ft;return 0} // unknown = assume surface (cautious)
const tfrAgeMin=T=>T&&T.fetchedAt?Math.max(0,Math.round((Date.now()-T.fetchedAt.getTime())/60000)):null;
function tfrUpdated(T){const m=tfrAgeMin(T);return m==null?"":"Updated "+(m<1?"just now":m+" min ago")}
function tfrIsStale(T){return T&&(T.stale||T.error||(tfrAgeMin(T)||0)>TFR_STALE_MIN)}
function tfrName(t){return (t.name||String(t.description||"").trim()||"TFR "+t.notamId)}
// Per-TFR summary for the flight window
function tfrSummary(t,ge){
  const act=t.areas.filter(a=>a.activeDuringFlight),insideAct=act.filter(a=>a.inside),reach=insideAct.filter(a=>areaLowAgl(a,ge)<=400);
  const a0=t.areas.slice().sort((x,y)=>x.mi-y.mi)[0];
  return {t,mi:t.mi,inside:t.inside,blocking:reach.length>0,insideNotActive:t.inside&&!insideAct.length,insideAbove:insideAct.length>0&&!reach.length,
    desc:tfrName(t)+" ("+String(t.type||"TFR").toLowerCase()+", "+altTxt(a0.lower)+" to "+altTxt(a0.upper)+", "+areaWhen(a0)+(t.areas.length>1?"; "+t.areas.length+" areas":"")+")"};
}
function tfrCheck(ge){
  const T=S.tfr;
  if(!T||T.state==="none")return {s:"caution",v:"Checking FAA TFRs…",d:""};
  if(T.skipped)return {s:"caution",v:"Not checked",d:T.reason};
  if(T.state==="error")return {s:"caution",v:"Not checked",d:"The FAA TFR data could not be loaded ("+T.reason+"). Check tfr.faa.gov or B4UFLY before flying."};
  const sum=T.matches.map(t=>tfrSummary(t,ge)),age=tfrUpdated(T),stale=tfrIsStale(T);
  const staleTxt=stale?" WARNING: this TFR data is "+(T.error?"not current (the last FAA fetch failed: "+T.error+")":"more than "+TFR_STALE_MIN+" minutes old")+".":"";
  const unk=T.unknownArea.length?" "+T.unknownArea.length+" nationwide or special TFRs have no mapped area, so SkyClear can't place them; read them on tfr.faa.gov.":"";
  const far=sum.filter(x=>!x.inside&&x.mi>TFR_NOTE_MI),near=sum.filter(x=>!x.inside&&x.mi<=TFR_NOTE_MI);
  const farTxt=far.length?" Further out, within "+TFR_AWARE_MI+" mi: "+far.map(x=>x.desc+", "+x.mi+" mi").join("; ")+".":"";
  const tail=" "+age+"."+staleTxt+unk;
  const b=sum.find(x=>x.blocking);
  if(b)return {s:"fail",v:"Inside an active TFR",d:"You are inside "+b.desc+" during your planned flight. Do not fly unless the TFR allows your operation."+farTxt+tail};
  const ins=sum.find(x=>x.inside);
  if(ins){const nx=ins.t.areas.map(a=>a.nextStart).filter(Boolean).sort()[0];
    return {s:"caution",v:ins.insideAbove?"Under a TFR (starts above 400 ft AGL)":"Inside a TFR that is not active during your flight",d:"You are inside "+ins.desc+"."+(ins.insideNotActive&&nx?" It next starts "+tdate(nx)+".":"")+" Check the times and altitudes on tfr.faa.gov."+farTxt+tail};}
  if(near.length)return {s:"caution",v:"TFR "+near[0].mi+" mi away",d:"Within "+TFR_NOTE_MI+" mi: "+near.map(x=>x.desc+", "+x.mi+" mi").join("; ")+". Stay clear."+farTxt+tail};
  const v="No TFRs found in our data within "+TFR_NOTE_MI+" mi"+(far.length?" · "+far.length+" within "+TFR_AWARE_MI+" mi ("+far[0].mi+" mi)":"");
  return {s:stale||T.unknownArea.length?"caution":"pass",v,d:"Checked "+T.total+" active and upcoming FAA TFR"+(T.total===1?"":"s")+" for your planned flight time."+farTxt+tail};
}
// For the status banner (explainStatus): nearest TFR within TFR_NOTE_MI that is not already the NO-GO reason
function tfrBannerNote(){
  const T=S.tfr;if(!T||T.state!=="live")return null;const ge=groundElev();
  const s=T.matches.map(t=>tfrSummary(t,ge)).filter(x=>!x.blocking&&(x.inside||x.mi<=TFR_NOTE_MI)).sort((a,b)=>a.mi-b.mi)[0];
  return s?{name:tfrName(s.t),mi:s.mi,inside:s.inside,above:s.insideAbove}:null;
}
// For the status banner: TFR data that is old, failed to refresh, or could not be loaded
function tfrStaleNote(){const T=S.tfr;if(!T||T.state==="none")return null;
  if(T.state==="error")return {notChecked:true};
  return tfrIsStale(T)?{min:tfrAgeMin(T),failed:!!T.error}:null}
function tfrPlan(){
  const L=S.loc,r=S.req;
  if(L.src==="pending")return {reason:"Choose a launch location first."};
  const w=tfrWindow(parseDT(r.start)?.getTime(),Number(r.durH)*60+Number(r.durM),Date.now());
  if(w.reason)return w;
  return {url:"/api/tfr?lat="+L.lat.toFixed(4)+"&lon="+L.lon.toFixed(4)+"&r="+TFR_AWARE_MI+"&from="+w.from+"&to="+w.to};
}
// Share in-flight work and keep a small per-page cache. Never write flight coordinates to storage.
const tfrCache=new Map(),tfrPending=new Map(),TFR_CACHE_MS=300000;
async function tfrRead(url,list=false){
  const hit=tfrCache.get(url);
  if(hit&&Date.now()<hit.until)return {...hit.value,cached:true};
  if(tfrPending.has(url))return tfrPending.get(url);
  const job=(async()=>{
    const ac=new AbortController(),timer=setTimeout(()=>ac.abort(),25000);
    try{
      const res=await fetch(url,{signal:ac.signal}),j=await res.json().catch(()=>null);
      if(!res.ok||!(list?j?.list&&Array.isArray(j.items):j?.checked&&Array.isArray(j.matches)))
        throw new Error(j?.error||"server HTTP "+res.status);
      const value={...j,state:"live",at:new Date(),fetchedAt:j.fetchedAt?new Date(j.fetchedAt):null,unknownArea:j.unknownArea||[]};
      const until=Math.min(Date.now()+TFR_CACHE_MS,Number(value.fetchedAt)+TFR_CACHE_MS);
      if(!tfrIsStale(value)&&until>Date.now()){
        tfrCache.set(url,{value,until});
        if(tfrCache.size>20)tfrCache.delete(tfrCache.keys().next().value);
      }
      return value;
    }catch(e){return {state:"error",reason:e.name==="AbortError"?"timed out":String(e.message||e)}}
    finally{clearTimeout(timer)}
  })();
  tfrPending.set(url,job);
  try{return await job}finally{tfrPending.delete(url)}
}
let TFR_TOK=0,TFR_DEB=0;
function scheduleTfr(manual=false){
  clearTimeout(TFR_DEB);
  const tok=++TFR_TOK,plan=tfrPlan();
  S.tfr=plan.reason?{state:"error",skipped:true,reason:plan.reason}:{state:"none"};
  if(plan.reason)return;
  const run=async()=>{
    const current=tfrPlan();
    if(current.reason){S.tfr={state:"error",skipped:true,reason:current.reason}}
    else{
      const result=await tfrRead(current.url);
      if(tok!==TFR_TOK)return;
      const after=tfrPlan();
      S.tfr=after.reason?{state:"error",skipped:true,reason:after.reason}:result;
    }
    render();mapUpdate(false);
  };
  if(manual)run();else TFR_DEB=setTimeout(run,700);
}
function tfrWindowChanged(manual=false){scheduleTfr(manual);render();mapUpdate(false)}
document.addEventListener("click",e=>{
  if(e.target.closest("[data-check-tfr]"))tfrWindowChanged(true);
  if(e.target.closest("[data-state-tfr]"))loadStateTfrs();
});
/* All California TFRs (Ky, 2026-12-07): a small Pre-flight section listing every TFR the FAA files under CA, plus the
   nationwide ("USA") ones, nearest first. Reference only: it never changes a check row or the status (tfrCheck does that).
   Border TFRs are filed under one state only, so one just across the line can be missing here; the radius check still sees it.
   Fails visibly: no data = "TFR data unavailable", never an empty list. */
const TFR_LIST_STATE="CA",TFR_LIST_STATE_NAME="California",TFR_LIST_SHOW=5;
let TFRL_TOK=0,TFRL_OPEN=false;
async function loadStateTfrs(){
  const L=S.loc,tok=++TFRL_TOK;
  if(L.src==="pending")return;
  S.tfrList={state:"loading"};render();
  const result=await tfrRead("/api/tfr?state="+TFR_LIST_STATE+"&lat="+L.lat.toFixed(3)+"&lon="+L.lon.toFixed(3),true);
  if(tok!==TFRL_TOK)return;
  S.tfrList=result;render();
}
function stateTfrHTML(){
  const T=S.tfrList,head=sub=>`<h2>${TFR_LIST_STATE_NAME} TFRs<small>${sub}</small></h2>`;
  const links=`<a href="https://tfr.faa.gov/tfr3/?page=list" target="_blank" rel="noopener">FAA TFR list ↗</a> · <a href="https://www.faa.gov/uas/getting_started/b4ufly" target="_blank" rel="noopener">B4UFLY ↗</a>`;
  const button=`<button type="button" data-state-tfr ${S.loc.src==="pending"?"disabled":""}>Check California TFRs</button>`;
  if(!T)return `<section class="grp" id="sec-catfr">${head("on request")}<p class="pad">${button} The nearby flight check runs separately.</p></section>`;
  if(T.state==="loading")return `<section class="grp" id="sec-catfr">${head("loading")}<p class="pad muted">Loading ${TFR_LIST_STATE_NAME} TFRs from the FAA list…</p></section>`;
  if(T.state==="error")return `<section class="grp" id="sec-catfr">${head("not loaded")}${button}<p class="pad tfr-stale"><b>TFR data unavailable</b> (${esc(T.reason)}). This is not the same as "no TFRs". Check ${links} before flying.</p></section>`;
  const stale=tfrIsStale(T),upd=tfrUpdated(T);
  const rank=x=>x.state==="USA"?1e6:x.mi==null?1e5:x.mi;
  const items=T.items.slice().sort((a,b)=>rank(a)-rank(b)||String(a.description).localeCompare(String(b.description)));
  const dist=x=>x.state==="USA"?"Nationwide":x.mi==null?(x.mapped?"—":"No map shape"):x.mi===0?"You are inside":x.mi+" mi";
  const typ=t=>{t=String(t||"TFR");return t.charAt(0)+t.slice(1).toLowerCase()};
  const row=x=>`<tr><td class="n"><a href="${esc(x.link)}" target="_blank" rel="noopener">${esc(x.notamId)} ↗</a></td><td>${esc(typ(x.type))}</td><td>${esc(String(x.description||"").trim()||"No description in the FAA list")}</td><td class="n">${esc(dist(x))}</td></tr>`;
  const tbl=rows=>`<div class="scroll"><table class="tb"><thead><tr><th>NOTAM</th><th>Type</th><th>Where and when (FAA text)</th><th>From you</th></tr></thead><tbody>${rows.map(row).join("")}</tbody></table></div>`;
  const first=items.slice(0,TFR_LIST_SHOW),rest=items.slice(TFR_LIST_SHOW);
  const body=items.length?tbl(first)+(rest.length?`<details class="tfrmore" id="catfrmore"${TFRL_OPEN?" open":""}><summary>Show all ${items.length}</summary>${tbl(rest)}</details>`:"")
    :`<p class="pad">The FAA list has no ${TFR_LIST_STATE_NAME} or nationwide TFRs right now. That is not a clearance to fly: check ${links}.</p>`;
  return `<section class="grp" id="sec-catfr">${head(items.length+" in the FAA list · "+esc(upd||"time unknown")+(stale?" · STALE":""))}
   <p class="pad muted">Every TFR the FAA files under ${TFR_LIST_STATE_NAME}, plus nationwide ones, nearest to your spot first. For reference: the TFR row under Airspace is what checks your flight. A TFR just across the state line is filed under the other state and won't show here.</p>
   ${body}${button}
   <div class="tfrlinks"><p>${stale?`<b class="tfr-stale">WARNING: this list is ${T.error?"not current (the last FAA fetch failed: "+esc(T.error)+")":"more than "+TFR_STALE_MIN+" minutes old"}.</b> `:""}${esc(TFR_DISCLAIMER)} Verify with official FAA sources before flight: ${links} · <a href="https://notams.aim.faa.gov/notamSearch/" target="_blank" rel="noopener">FAA NOTAM Search ↗</a></p></div></section>`;
}
document.addEventListener("toggle",e=>{if(e.target&&e.target.id==="catfrmore")TFRL_OPEN=e.target.open},true);

/* The supplemental NOTAM check (TFRs + drone notices from NMS) never changes the GO / HOLD / NO-GO call.
   Fail safe: no answer, an incomplete answer or a server error = "Couldn't check TFRs. Verify with official FAA
   sources." (never "No TFRs", never green). Old saved data shows its age and a warning. "Last updated" is always
   shown in the pilot's local time. The server allows one refresh per 5 minutes for everyone (NMS limits). */
const NMS_COULDNT="Couldn't check TFRs. Verify with official FAA sources.";
const nmsQuery=()=>tfrPlan().url?.replace("/api/tfr?","/api/airspace-check?");
document.addEventListener("click",e=>{if(e.target.closest("[data-notam-check]"))loadNms()});
async function loadNms(){
  const query=nmsQuery();if(!query||S.nms?.state==="loading")return;
  S.nms={state:"loading",query};
  render();
  let j=null;
  try{
    const r=await fetch(query,{method:"POST",headers:{"X-SkyClear-NOTAM-Check":"1"},signal:AbortSignal.timeout(120000)});
    j=await r.json().catch(()=>null);
    if(!r.ok||!j||j.checked!==true||!Array.isArray(j.matches))throw new Error(j?.reason||j?.error||"server HTTP "+r.status);
    S.nms={state:"live",query,j};
  }catch(e){S.nms={state:"error",query,reason:e?.name==="TimeoutError"?"the check timed out":String(e?.message||e),j}}
  render();
}
// "Dec 22, 3:41 PM PST": local date + time + zone
function nmsWhen(iso){const d=iso?new Date(iso):null;if(!d||!isFinite(d))return "unknown";
  return d.toLocaleDateString([], {month:"short",day:"numeric"})+", "+tfmt(d)+" "+tzLabel(d).split(" (")[0]}
function nmsHTML(){
  const N=S.nms&&S.nms.query===nmsQuery()?S.nms:null, j=N?.j;
  const faa=`<p><small>Confirm with official FAA sources: <a href="https://notams.aim.faa.gov/notamSearch/" target="_blank" rel="noopener">FAA NOTAM Search ↗</a> · <a href="https://tfr.faa.gov/" target="_blank" rel="noopener">FAA TFR list ↗</a> · <a href="https://www.faa.gov/uas/getting_started/b4ufly" target="_blank" rel="noopener">B4UFLY ↗</a> · <a href="tel:+18009927433">1-800-WX-BRIEF</a></small></p></div>`;
  const head=`<div class="nmsbox"><p><b>Supplemental NOTAM check</b> · TFRs and drone notices${j?.testData?` <span class="nmstag">TEST DATA · not for flight decisions</span>`:""}</p>`;
  const wait=j?.nextRefreshAt&&Date.parse(j.nextRefreshAt)>Date.now()?j.nextRefreshAt:null;
  const btn=`<button type="button" data-notam-check ${nmsQuery()&&N?.state!=="loading"?"":"disabled"}>${N?"Check again":"Check NOTAMs"}</button>${wait?` <small>New data from the NOTAM service is fetched at most every 5 minutes; next after ${esc(tfmt(new Date(wait)))}.</small>`:""}`;
  const upd=`<p>Last updated: <b>${j?.lastUpdated?esc(nmsWhen(j.lastUpdated)):"never"}</b></p>`;
  if(!N)return head+btn+faa;
  if(N.state==="loading")return head+`<p role="status">Checking airspace notices…</p>`+faa;
  if(N.state==="error")return head+`<p role="status"><b class="tfr-stale">${esc(NMS_COULDNT)}</b></p><p><small>Reason: ${esc(N.reason)}</small></p>`+upd+btn+faa;
  const lim=a=>(a.lower?altTxt(a.lower):"floor not listed")+" to "+(a.upper?altTxt(a.upper):"top not listed");
  const kindTxt=k=>k==="tfr"?"TFR":"Drone activity";
  const when=m=>m.upcoming?` · <b>Starts ${esc(nmsWhen(m.startsAt))}</b>`:"";
  const review=m=>m.needsReview?` · <b class="tfr-stale">Needs review</b> (${esc(m.reviewReason||"could not be read")})`:"";
  const row=m=>`<li><b>${kindTxt(m.kind)} ${esc(m.number)}${m.kind==="uas"?" ("+esc(m.location)+")":""}</b> · ${m.inside?"you are inside":m.mi+" mi"}${when(m)}${review(m)} · ${m.areas.map(a=>esc(lim(a))+(a.activeDuringFlight?"":" · not active during your flight")).join("; ")}<br><small>${esc(m.text.slice(0,180))}${m.text.length>180?"…":""}</small></li>`;
  const urow=u=>`<li><b>${kindTxt(u.kind)} ${esc(u.number)} ${esc(u.location)}</b>${u.roughMi!=null?" · roughly "+u.roughMi+" mi":""}${when(u)} · <b class="tfr-stale">Needs review</b> (${esc(u.reviewReason)}${u.notes?.length?": "+esc(u.notes.join("; ")):""})</li>`;
  const needs=[...(j.unknownArea||[])];
  const unread=j.unreadable||[];
  const empty=!j.matches.length&&!needs.length&&!unread.length;
  const nReview=j.matches.filter(m=>m.needsReview).length+needs.length+unread.length;
  return head+
   (j.stale?`<p role="status"><b class="tfr-stale">${esc(j.warning||"Using saved data. It may be out of date.")} Verify with official FAA sources.</b></p>`:"")+
   (j.refreshNote&&j.stale?`<p><small>${esc(j.refreshNote)}</small></p>`:"")+
   upd+
   (empty?`<p>${j.stale?"No matching TFRs found in the saved data.":"No matching TFRs found in this check."} This does not mean it is safe or legal to fly.</p>`
     :`<p>${j.matches.length} within ${TFR_AWARE_MI} mi${nReview?" · "+nReview+(nReview===1?" needs":" need")+" review":""}</p>`)+
   (j.matches.length?`<ul>${j.matches.map(row).join("")}</ul>`:"")+
   (needs.length?`<p>Needs review: SkyClear could not place these on the map. Check them yourself.</p><ul>${needs.map(urow).join("")}</ul>`:"")+
   (j.otherStateHidden?`<p><small>${j.otherStateHidden} notice${j.otherStateHidden>1?"s":""} SkyClear could not place ${j.otherStateHidden>1?"are":"is"} in another state, so ${j.otherStateHidden>1?"they are":"it is"} not listed.</small></p>`:"")+
   (j.unknownNoLocationMore?`<p><small>${j.unknownNoLocationMore} more notices have no readable location; search FAA NOTAM Search.</small></p>`:"")+
   (unread.length?`<p><b class="tfr-stale">Needs review:</b> ${unread.length} notice${unread.length>1?"s":""} could not be read: ${unread.slice(0,5).map(u=>esc((u.number||"number unknown")+" "+(u.location||""))).join(" · ")}</p>`:"")+
   btn+`<p><small>${esc(j.disclaimer)}</small></p>`+faa;
}

const TFR_DISCLAIMER="TFR data from tfr.faa.gov may be incomplete; the FAA says not to rely on it alone for flight planning.";
function tfrLinksHTML(){
  const T=S.tfr,stale=T&&T.state==="live"&&tfrIsStale(T);
  return `<div class="tfrlinks"><button type="button" data-check-tfr ${T?.state==="none"||T?.skipped?"disabled":""}>Check TFRs</button> <span role="status">${T?.state==="none"?"Checking nearby restrictions…":T?.skipped?esc(T.reason):T?.cached?"Using the recent check for this location and time.":"Nearby results are reused for up to five minutes."}</span><p>${T&&T.state==="live"?`<b class="${stale?"tfr-stale":""}">TFRs: ${esc(tfrUpdated(T))}${stale?" · STALE":""}</b> · `:T&&T.state==="error"?`<b class="tfr-stale">TFRs not checked</b> · `:""}${esc(TFR_DISCLAIMER)} Check before you fly:
   <a href="https://tfr.faa.gov/" target="_blank" rel="noopener">FAA TFR list ↗</a> · <a href="https://notams.aim.faa.gov/notamSearch/" target="_blank" rel="noopener">FAA NOTAM Search ↗</a> · <a href="https://www.faa.gov/uas/getting_started/b4ufly" target="_blank" rel="noopener">B4UFLY ↗</a> · <a href="tel:+18009927433">1-800-WX-BRIEF</a></p>
   ${T&&T.matches&&T.matches.length?`<p>TFRs within ${TFR_AWARE_MI} mi: ${T.matches.map(t=>`<a href="${esc(t.link)}" target="_blank" rel="noopener">${esc(t.notamId)} ${esc(tfrName(t))} (${t.inside?"you are inside":t.mi+" mi"}) ↗</a>`).join(" · ")}</p>`:""}</div>`;
}
function buildChecks(D){
  const C=[];const add=(group,id,label,status,value,detail,src)=>C.push({group,id,label,status,value,detail:detail||"",src:src||""});
  const L=S.loc,now=new Date();
  // location
  if(L.src==="gps"){const g=gpsCheck(D);add("Location","gps","GPS position",g.s,L.lat.toFixed(4)+", "+L.lon.toFixed(4)+"  ±"+Math.round(L.acc)+" m",g.d,"Device GPS"+(g.src?" · "+g.src:""))}
  else if(L.pin)add("Location","gps","Position",L.pinOk?"pass":"caution",L.lat.toFixed(4)+", "+L.lon.toFixed(4)+(L.pinOk?"  pin confirmed":"  pin not confirmed"),L.pinOk?"You confirmed this pin is your launch spot.":"Check the pin is exactly on your launch spot, then press Confirm pin under the map.","Dropped pin");
  else if(L.src==="address")add("Location","gps","Position","caution",L.lat.toFixed(4)+", "+L.lon.toFixed(4),"Looked up from an address: "+(L.label||"")+". An address point can be off by a building or more, so check the pin on the map, and use the GPS button at the launch point.","Address lookup · "+(L.geoSrc||""));
  else add("Location","gps","Position","caution",L.lat.toFixed(4)+", "+L.lon.toFixed(4),"Entered by hand or picked from a preset, not read from a GPS. Use the GPS button when you are at the launch point.","Manual entry");
  const CH=chartAt(L.lat,L.lon),cd=new Date(CH.to+"T23:59:59"),cf=new Date(CH.from+"T00:00:00");
  const okc=now>=cf&&now<=cd;
  if(typeof NASR_EFF!=="undefined"){const ne=new Date(NASR_EFF+"T00:00:00"),nx=new Date(ne.getTime()+28*86400000),okn=now>=ne&&now<nx;
    add("Location","nasr","Airport data currency",okn?"pass":"caution","FAA NASR · effective "+NASR_EFF,okn?"Airport frequencies and classes come from this 28-day FAA cycle.":now<ne?"This FAA data cycle starts "+NASR_EFF+"; the frequencies shown are the upcoming ones.":"This FAA data cycle has ended. Regenerate src/airports_nasr.js from the current NASR edition.","FAA NASR")}
  {const ad=savedAgeDays();if(SAVED&&!SAVED.err){add("Location","saved","Saved ceiling data",ad!=null&&ad<=SAVED_MAX_DAYS?"pass":"caution","FAA UAS Facility Map export · effective "+(SAVED.effTxt||"unknown")+(ad!=null?" ("+ad+" days ago)":""),ad!=null&&ad<=SAVED_MAX_DAYS?"Used only when the live FAA lookup fails, and as a cross-check (the lower ceiling wins).":"Older than "+SAVED_MAX_DAYS+" days. Tap Refresh below to update this device, or rebuild data/uasfm_ca_lv.json with tools/build_uasfm.py for every device. The live FAA lookup still comes first.",SAVED.src==="device"?"Refreshed on this device":"data/uasfm_ca_lv.json");C[C.length-1].act="uasfm"}
    else if(SAVED&&SAVED.err)add("Location","saved","Saved ceiling data","caution","Not loaded","The saved FAA ceiling file could not be loaded ("+SAVED.err+"), so there is no fallback if the live lookup fails.","data/uasfm_ca_lv.json")}
  add("Location","chart","Chart currency",okc?"pass":"caution",CH.name+" · valid "+CH.from+" to "+CH.to,okc?"The map chart here is the current FAA edition.":"The chart on the map here is not the current edition. Check the current FAA chart before you fly.","Uploaded sectional");
  // airspace
  const hits=approxAir(D.list);let controlled=false,clsTxt,clsStatus,clsDetail,src;
  if(S.faa.state==="live"){
    controlled=S.faa.surface.length>0;
    clsTxt=controlled?S.faa.surface.map(f=>"Class "+f.cls+(f.name?" · "+f.name:"")).join(" · "):"No controlled surface airspace";
    clsStatus=controlled&&authNow(ceilState(controlled)).state!=="ok"?"caution":"pass";clsDetail=controlled?"The FAA airspace layer reports controlled airspace reaching the ground here. Authorization is required.":"The FAA airspace layer shows no controlled airspace at the surface here.";src="FAA airspace layer · live";
  } else {
    controlled=hits.length>0;const order={B:0,C:1,D:2};hits.sort((a,b)=>order[a.cls]-order[b.cls]);
    if(controlled){clsTxt=hits.map(h=>"Class "+h.cls+" ("+h.a.id+")").join(" · ");clsStatus=authNow(ceilState(controlled)).state!=="ok"?"caution":"pass";clsDetail="Approximate: you are "+hits.map(h=>h.why).join("; ")+". Treat this as controlled airspace and request authorization.";}
    else{clsTxt="No controlled surface area in the approximate model";clsStatus="caution";clsDetail="Rings are approximate. Confirm on the sectional chart or the FAA UAS Facility Map before flying.";}
    src="Approximate rings from the chart airport list";
  }
  enforceRequestLimit(ceilState(controlled));
  add("Airspace","class","Airspace at launch point",clsStatus,clsTxt,clsDetail,src);
  if(controlled){
    const au=authNow(ceilState(controlled)),have=au.state==="ok";
    add("Airspace","laanc","Authorization (LAANC)",have?"pass":"hold",have?"Auth "+au.num+" · up to "+au.alt+" ft until "+fmtTimeLocal(au.to):au.state==="expired"?"Expired at "+fmtTimeLocal(au.to):au.state==="incomplete"?"Add approved altitude and time":au.state==="window"?"Doesn't cover the flight time":au.state==="low"?"Approved altitude too low":au.state==="plan"?"Complete planned altitude and time":"Needed before launch",
      ((()=>{const c=ceilState(controlled);return c.ft!=null?"Facility-map grid ceiling here: "+c.ft+" ft AGL ("+ceilSrcTxt(c).toLowerCase()+"). ":"Look up the grid ceiling in your LAANC app. "})())+"Request authorization in a LAANC app, then enter the number, approved altitude and time window in the LAANC request section.","FAA UAS Facility Map / LAANC");
  }
  {const ge1=groundElev(),tc=tfrCheck(ge1);add("Airspace","tfr","TFR (temporary flight restrictions)",tc.s,tc.v,tc.d,S.tfr&&S.tfr.state==="live"?"FAA tfr.faa.gov · "+tfrUpdated(S.tfr).toLowerCase():"FAA tfr.faa.gov");}
  // Review fix 2: the drawn flight area feeds the call (a caution, never a silent pass)
  if(S.area&&faValidate(S.area).ok){const RC=reqCeil(ceilState(controlled)),au=authNow(ceilState(controlled)).state==="ok",t=areaCeilTxt(RC);
    let st="pass",d="Every grid cell the area touches was checked. The LAANC request is checked against this lowest value.";
    if(RC.k==="unk"){st="caution";d="Part of the area couldn't be checked, so a lower ceiling there can't be ruled out. Check the FAA UAS Facility Map for the whole area."}
    else if(RC.k==="zero"&&!au){st="caution";d="Part of the area has a 0 ft LAANC ceiling: no automatic LAANC there (further coordination or a waiver). Keep the area out of those cells or get an authorization that covers them."}
    else if(!controlled&&RC.cells.some(c=>c.k==="ok")){st="caution";d="Your launch point is outside controlled airspace, but part of the area is inside a LAANC grid (lowest "+RC.lowestKnown+" ft). Flying there needs FAA authorization: keep the area outside the grid or request LAANC."}
    else if(controlled&&RC.k==="ok"&&RC.ft<(Number.isFinite(ceilState(controlled).ft)?ceilState(controlled).ft:RC.ft))d="Part of the area has a lower ceiling than the launch point ("+ceilState(controlled).ft+" ft). Plan for "+RC.ft+" ft AGL.";
    add("Airspace","area","Flight area",st,t,d,(FA_LIVE.state==="live"?"FAA UAS Facility Map · live":"FAA UAS Facility Map · saved")+" · "+RC.n+" cells")}
  add("Airspace","notam","NOTAMs","caution","Not checked by SkyClear","SkyClear's NOTAM check is in testing on the FAA's pre-production data and is not used here yet. Search the FAA NOTAM Search for the launch area and nearby airports before flying.","FAA NOTAM Search");
  const near=D.list.filter(a=>a.dist<=3);
  add("Airspace","apt","Airports within 3 mi",near.length&&!controlled?"caution":"pass",near.length?near.map(a=>a.id+" "+fmt1(a.dist)+" mi").join(" · "):"None",near.length?"Manned aircraft may be low and close. "+(controlled?"Your authorization covers the controlled airspace, not the traffic.":"Consider calling the airport operator."):"No charted airports inside the 3 mi ring.","Chart airport list");
  // altitude
  const ge=groundElev();const gridUse=effGrid();const CS=ceilState(controlled),cap=CS.ft;
  add("Altitude","elev","Ground elevation (MSL)",ge.ft==null?"caution":"pass",ge.txt,
    (ge.k==="unk"?"USGS and backup elevation unavailable ("+S.elev.err+"), so heights above sea level (MSL) are unavailable. Press Retry in Where you are, or Refresh. ":"")+(S.loc.alt!=null&&ge.ft!=null?"Device GPS reports "+Math.round(S.loc.alt*3.281)+" ft. ":"")+"AGL is height above the ground at your feet. MSL is height above sea level.",ge.src);
  const haveAuth=authNow(CS).state==="ok";
  if(CS.k==="checking")add("Altitude","ceil","Maximum legal altitude","caution","Checking the FAA UAS Facility Map…","","FAA UAS Facility Map");
  else if(CS.k==="nogrid")add("Altitude","ceil","Maximum legal altitude","caution","No UAS Facility Map grid here","The FAA lookup worked but has no LAANC grid cell at this point inside controlled airspace, so LAANC can't approve it automatically. Use an FAA authorization from DroneZone; do not assume 400 ft.","FAA UAS Facility Map");
  else if(CS.k==="unk")add("Altitude","ceil","Maximum legal altitude","caution","Ceiling not confirmed","The FAA data could not be loaded"+faaWhy()+". Do not assume 400 ft: check the FAA UAS Facility Map or your LAANC app, or press Refresh. "+ceilNotes(CS).join(" "),"FAA UAS Facility Map");
  else if(CS.k==="saved")add("Altitude","ceil","Maximum legal altitude","caution",cap+" ft AGL"+(ge.ft!=null?" = "+(ge.ft+cap)+" ft MSL":"")+" ("+ceilSrcTxt(CS).toLowerCase()+")",ceilNotes(CS).join(" ")+(CS.sv&&CS.sv.k==="ok"?" Saved square: "+facTxt(CS.sv.fac)+".":""),ceilSrcTxt(CS));
  else if(CS.k==="zero")add("Altitude","ceil","Automatic LAANC grid",haveAuth?"caution":"fail","0 ft AGL · no automatic LAANC",(haveAuth?"The LAANC grid is 0 ft here. Fly only as your FAA authorization allows.":"No positive altitude is eligible for automatic LAANC. Part 107 Further Coordination (72 hours minimum) or other applicable FAA airspace authorization is required.")+(gridCellsTxt()?" Grid: "+gridCellsTxt():"")+" "+ceilNotes(CS).join(" "),ceilSrcTxt(CS)||"FAA UAS Facility Map");
  else add("Altitude","ceil","Maximum legal altitude","pass",cap+" ft AGL"+(ge.ft!=null?" = "+(ge.ft+cap)+" ft MSL":""),gridUse!==S.faa.grid?"Limited by the lowest LAANC grid cell inside your GPS accuracy circle ("+(S.faa.grid==null?"no grid value":S.faa.grid+" ft")+" at the exact point). Drop and confirm a pin to use the exact cell.":gridUse!=null&&gridUse<400?"Limited by the LAANC grid: "+gridCellsTxt():(S.faa.cells&&S.faa.cells.length?"LAANC grid: "+gridCellsTxt():"No UAS Facility Map grid here; outside controlled airspace the standard limit applies.")+" 400 ft AGL is the Part 107 limit (or within 400 ft of a structure).",(gridUse!=null?ceilSrcTxt(CS)+" · 14 CFR 107.51":"14 CFR 107.51")+(CS.mm?" · "+ceilNotes(CS).join(" "):""));
  // Review fix 1: requested altitude vs the ceiling (a caution until an authorization covers it; unknown/no grid is the ceiling row's job)
  if(controlled){const a=altNow(CS);if(a.k==="over")add("Altitude","alt","Requested altitude",haveAuth?"pass":"caution",a.alt+" ft AGL · ceiling "+a.ft+" ft",haveAuth?"Your LAANC authorization covers this altitude.":a.txt+" Lower the altitude, or plan for a Further Coordination request (Part 107 only, not instant).","LAANC request · FAA UAS Facility Map");
    else if(a.k==="ok")add("Altitude","alt","Requested altitude","pass",a.alt+" ft AGL · ceiling "+a.ft+" ft",a.txt,"LAANC request · FAA UAS Facility Map")}
  // weather
  const W=currentWx(D);
  if(W&&W.m){
    const m=W.m,sta=W.st.icao,ago=S.wx.mode==="live"?"live":"SAMPLE";
    const src="METAR "+sta+" · "+ago;
    const oi=obsInfo(sta);
    if(S.wx.mode==="live")add("Weather","wxage","Report age",oi?(oi.k==="old"?"fail":oi.k==="stale"?"caution":"pass"):"caution",oi?"Observed "+zfmt(oi.at)+" · "+agoTxt(oi.min):"Observation time not reported",oi&&oi.k!=="ok"?"This METAR is "+(oi.k==="old"?"over 2 hours":"over 75 minutes")+" old. Press Refresh, try another station, or get a current briefing before flying.":"METARs are issued about once an hour.",src);
    const sp=m.wind?m.wind.spd:null,gs=m.wind&&m.wind.gust?m.wind.gust:null;
    add("Weather","wind","Wind",sp==null?"caution":sp>LIMITS.wind?"fail":sp>=LIMITS.wind*0.8?"caution":"pass",m.wind?(m.wind.dir==="VRB"?"Variable":m.wind.dir+"°")+" at "+sp+" kt":"Not reported","Aircraft limit set to "+LIMITS.wind+" kt sustained (about 20 mph).",src);
    add("Weather","gust","Gusts",sp==null?"caution":gs==null?"pass":gs>LIMITS.gust?"fail":gs>=LIMITS.gust*0.8?"caution":"pass",sp==null?"Wind not reported":gs==null?"None reported":gs+" kt","Aircraft limit set to "+LIMITS.gust+" kt gusts.",src);
    const v=m.vis;add("Weather","vis","Visibility",v==null?"caution":v<LIMITS.minVis?"fail":v<5?"caution":"pass",v==null?"Not reported":(v>=10?"10+":v)+" SM","Part 107 minimum is 3 statute miles.",src);
    const cap2=cap;let cs="pass",cv=m.sky.length?"":"No ceiling",cd="";
    if(m.ceiling){const room=m.ceiling-500;cv="Ceiling "+m.ceiling.toLocaleString()+" ft AGL";if(room<=0){cs="fail";cd="Leaves no room for the required 500 ft below clouds."}else if(room<cap2){cs="caution";cd="Stay under "+room+" ft AGL to keep 500 ft below the clouds."}else cd="500 ft below clouds holds up to your maximum altitude."} else cd="No broken or overcast layer reported.";
    add("Weather","cloud","Cloud clearance",cs,cv,cd,src);
    const tf=m.temp==null?null:Math.round(m.temp*9/5+32);
    add("Weather","temp","Temperature",tf==null?"caution":tf<LIMITS.tempLo||tf>LIMITS.tempHi?"caution":"pass",tf==null?"Not reported":tf+" °F ("+m.temp+" °C)",tf!=null&&(tf<LIMITS.tempLo||tf>LIMITS.tempHi)?"Outside the typical battery range of "+LIMITS.tempLo+" to "+LIMITS.tempHi+" °F.":"Within battery range.",src);
    const wxs=m.wx.join(" ");const wet=/(RA|DZ|SN|PL|SG|IC|UP|GR|GS|TS|FC)/.test(wxs);const bad=/(TS|FC|GR|GS|\+)/.test(wxs);
    add("Weather","precip","Precipitation",wet?(bad?"fail":"caution"):"pass",wet?m.wx.join(" "):"None reported",wet?"Most consumer drones are not rated for rain or snow.":"",src);
  } else add("Weather","wx","Weather report","caution","Not loaded","Press Refresh to pull METAR and TAF.","");
  // Daylight applies to the full planned flight, not the time of this scan.
  const planned=reqPlan(CS),light=plannedLight(L.lat,L.lon,planned.start,planned.durMin);
  const lightDetail=light.k==="day"?"The planned flight window is in daylight.":light.k==="twilight"?"The planned flight includes civil twilight. Anti-collision lights visible for 3 statute miles are required.":light.k==="night"?"The planned flight includes night. Verify night training and anti-collision lighting visible for 3 statute miles.":"Confirm the planned flight date, time and duration.";
  add("Weather","sun","Planned daylight",light.k==="day"?"pass":"caution",light.k==="day"?"Daylight":light.k==="twilight"?"Civil twilight":light.k==="night"?"Night / partly night":"Sun times unconfirmed",lightDetail,"Computed for planned flight window");
  if(planned.start-now>60*60000)add("Weather","forecast","Planned weather","caution","Forecast review required","The METAR describes current conditions, not the future flight window. Review the TAF / forecast and recheck conditions before launch.","METAR / TAF");
  return {C,controlled};
}
function overall(C){
  const f=C.filter(c=>c.status==="fail"),h=C.filter(c=>c.status==="hold"),w=C.filter(c=>c.status==="caution");
  const left=MANUAL_IDS.filter(id=>!S.manual[id]).length;
  if(f.length)return {k:"stop",t:"No-go",d:f.length+" blocking condition"+(f.length>1?"s":"")+": "+f.map(c=>c.label.toLowerCase()).join(", ")+"."};
  if(h.length)return {k:"hold",t:"Hold",d:"Authorization is needed before launch. Enter the LAANC authorization number below."};
  if(left)return {k:"info",t:"Incomplete",d:left+" pilot confirmation"+(left>1?"s":"")+" remaining."+(w.length?" "+w.length+" caution"+(w.length>1?"s":"")+" noted.":"")};
  if(w.length)return {k:"warn",t:"Go with cautions",d:w.length+" caution"+(w.length>1?"s":"")+": "+w.map(c=>c.label.toLowerCase()).join(", ")+"."};
  return {k:"go",t:"Go",d:"All checks passed and the pilot confirmed every item."};
}

// Swap the freshly rendered copy of a field for the live one the pilot is typing in (attributes from the new copy, so
// disabled/placeholder/min/max stay current; the live value and caret win). Same element type only.
function keepField(old){
  const n=document.getElementById(old.id);if(!n||n===old)return;
  if(old.tagName==="SELECT"||n.tagName!==old.tagName||n.type!==old.type){n.focus({preventScroll:true});return} // a dropdown may have new choices: use the new one
  [...old.attributes].forEach(a=>{if(!n.hasAttribute(a.name))old.removeAttribute(a.name)});
  [...n.attributes].forEach(a=>{if(a.name!=="value"&&old.getAttribute(a.name)!==a.value)old.setAttribute(a.name,a.value)});
  // The focused number field survives a render. Apply any cap to that node too.
  if(old.id==="reqAlt"&&(n.disabled||+old.value>+n.max||capNotice))old.value=n.value;
  n.replaceWith(old);old.focus({preventScroll:true});
}

let PILOT_STALE=false;
document.addEventListener("focusout",e=>{if(PILOT_STALE&&$("#pilotdyn")&&$("#pilotdyn").contains(e.target))setTimeout(()=>{if(PILOT_STALE)render()},0)});

/* ---- graphics ---- */
function altViz(){
  const ge=groundElev(),CS=ceilState(LAST.controlled),cap=CS.ft==null?0:CS.ft,k=70/400,gy=104,top=gy-400*k,cy=gy-cap*k;
  const capTxt=CS.k==="ok"?cap+" ft AGL max":CS.k==="saved"?cap+" ft AGL (saved data)":CS.k==="zero"?"0 ft: no automatic LAANC":CS.k==="nogrid"?"no grid here":"ceiling not confirmed",capCol=CS.k==="ok"?"#3fcf8e":CS.k==="saved"?"#f5b83d":CS.k==="zero"?"#ff6161":"#f5b83d";
  return `<svg viewBox="0 0 300 130" role="img" aria-label="Altitude diagram"><rect x="0" y="${gy}" width="300" height="26" fill="#27405a"/>
  <text x="8" y="${gy+17}" font-size="11" fill="${ge.ft==null?"#f5b83d":"#e8f0f7"}" font-family="IBM Plex Mono,monospace">Ground ${ge.ft==null?ge.txt.toLowerCase()+" (MSL unavailable)":ge.ft+" ft MSL"}</text>
  <line x1="0" y1="${top}" x2="300" y2="${top}" stroke="#8fa6ba" stroke-dasharray="4 4"/><text x="8" y="${top-4}" font-size="10" fill="#8fa6ba" font-family="IBM Plex Mono,monospace">400 ft AGL standard limit</text>
  ${CS.k==="ok"||CS.k==="saved"?`<rect x="190" y="${cy}" width="40" height="${gy-cy}" fill="#3fcf8e" fill-opacity=".25" stroke="#3fcf8e"/>`:""}<line x1="150" y1="${cy}" x2="300" y2="${cy}" stroke="${capCol}" stroke-width="2"${CS.k==="ok"?"":' stroke-dasharray="3 3"'}/>
  <text x="152" y="${cy+(cap<150?-5:14)}" font-size="11" fill="${capCol}" font-family="IBM Plex Mono,monospace">${capTxt}</text>
  ${ge.ft!=null&&(CS.k==="ok"||CS.k==="saved")?`<text x="236" y="${gy-6}" font-size="10" fill="#e8f0f7" font-family="IBM Plex Mono,monospace">${ge.ft+cap} MSL</text>`:""}</svg>`;
}

/* ---- render pieces ---- */
function rowHTML(c){return `<div class="row"><div class="chip s-${c.status}" aria-label="${c.status}">${ICON[c.status]}</div><div><div class="l">${esc(c.label)}</div><div class="v">${esc(c.value)}</div>${c.detail?`<div class="d">${esc(c.detail)}</div>`:""}<div class="src">${esc(c.src)}</div>${c.act==="uasfm"?savedRefreshHTML():""}</div></div>`}
function pill(c){return `<span class="cat cat-${c}">${c}</span>`}
function classPill(a){return a.cls?`<span class="cls cls-${a.cls}">Class ${a.cls}</span>`:`<span class="cls cls-0">No tower</span>`}
function wherePanel(D){
  const L=S.loc,ge=groundElev(),s=D.sun,n=D.list[0];
  const kv=(k,v)=>`<div class="kv"><span>${k}</span><b>${v}</b></div>`;
  const place=S.place.text||(n.id+" "+fmt1(n.dist)+" mi "+compass(bearing(n.lat,n.lon,L.lat,L.lon))+" of the airport");
  return `<section class="grp" id="sec-where"><h2>Where you are standing<small>${L.src==="gps"?"GPS fix":L.src==="preset"?"preset location":L.src==="address"?"address lookup":"manual position"}</small></h2>
  ${gpsAccHTML("where")}<div class="kvs">
   ${kv("Position",L.lat.toFixed(5)+", "+L.lon.toFixed(5))}
   ${kv("Degrees",dms(L.lat,"N","S")+"<br>"+dms(L.lon,"E","W"))}
   ${kv("Near",esc(place))}
   ${kv("Ground elevation",ge.ft==null?elevHTML():ge.ft+" ft MSL<small>"+esc(ge.src)+"</small>")}
   ${kv("GPS accuracy",L.acc==null?"n/a":"±"+Math.round(L.acc)+" m"+(L.alt!=null?"<small>device altitude "+Math.round(L.alt*3.281)+" ft</small>":""))}
   ${kv("Chart",CHART.name+"<small>"+CHART.from+" to "+CHART.to+"</small>")}
   ${kv("Sunrise / sunset",tfmt(s.sunrise)+" / "+tfmt(s.sunset)+"<small>civil twilight ends "+tfmt(s.civilEnd)+"</small>")}
   ${kv("Nearest tower",esc(D.towered[0].id)+" · "+fmt1(D.towered[0].dist)+" mi "+compass(D.towered[0].brg))}
  </div></section>`;
}
function aroundPanel(D){
  const tile=(label,a)=>a?`<div class="tile"><div class="tl">${label}</div><div class="tn">${esc(a.id)} · ${esc(a.name)}</div><div class="tv">${fmt1(a.dist)} mi <small>${fmt1(a.nm)} NM · ${compass(a.brg)} (${Math.round(a.brg)}°)</small></div>${ringInfo(a)?`<div class="td">${a.nm<=ringInfo(a).r?"Inside the approximate surface area":"About "+fmt1(Math.max(0,(a.nm-ringInfo(a).r)*NM))+" mi to the approximate edge"}</div>`:`<div class="td">Class B tiers reach about 30 NM. Check floors on the chart.</div>`}</div>`:`<div class="tile"><div class="tl">${label}</div><div class="tn">None on this chart</div></div>`;
  const rows=D.inRadius.map(a=>`<tr><td><b>${esc(a.id)}</b></td><td>${esc(a.name)}</td><td>${classPill(a)}</td><td class="n">${fmt1(a.dist)} mi<small>${fmt1(a.nm)} NM</small></td><td class="n">${compass(a.brg)} ${Math.round(a.brg)}°</td></tr>`).join("");
  return `<section class="grp" id="sec-around"><h2>Around you<small>${S.radius} mile radius</small></h2>
  <div class="seg" role="group" aria-label="Radius">${[3,5,10].map(r=>`<button data-r="${r}" aria-pressed="${S.radius===r}">${r} mi</button>`).join("")}</div>
  <p class="d2 pad">The map above shows these on the sectional chart. Shaded circles are approximations of the surface areas. Real shapes are irregular, so the chart and the FAA map decide.</p>
  <div class="tiles">${tile("Nearest Class B (Bravo)",D.nearB)}${tile("Nearest Class C (Charlie)",D.nearC)}${tile("Nearest Class D (Delta)",D.nearD)}</div>
  ${aroundHereTiles()}
  <div class="scroll"><table class="tb"><thead><tr><th>ID</th><th>Airport</th><th>Class</th><th>Distance</th><th>Bearing</th></tr></thead><tbody>${rows||`<tr><td colspan="5" class="muted">No charted airports inside ${S.radius} miles.</td></tr>`}</tbody></table></div></section>`;
}
function aptSrc(a){return a.src==="chart"?"Source: "+esc(CHART.name):"Source: FAA NASR, effective "+esc(typeof NASR_EFF!=="undefined"?NASR_EFF:"n/a")}
function facilitiesPanel(D){
  const cards=D.towered.map(a=>`<div class="fac"><div class="fh"><b>${esc(a.id)}</b> ${esc(a.name)} ${classPill(a)}<span class="fd">${fmt1(a.dist)} mi ${compass(a.brg)}</span></div>
   <dl><dt>Tower hours</dt><dd>${esc(a.hrs||"not listed")}</dd><dt>Tower</dt><dd>${esc(a.twr)}</dd><dt>Ground</dt><dd>${esc(a.gnd||"not listed")}</dd>${a.cd?`<dt>Clearance</dt><dd>${esc(a.cd)}</dd>`:""}<dt>ATIS</dt><dd>${esc(a.atis||(a.wx&&/\d/.test(a.wx)?a.wx:"not listed"))}</dd><dt>Approach</dt><dd>${esc(a.app||"not listed")}</dd>${a.ctaf?`<dt>CTAF</dt><dd>${esc(a.ctaf)}</dd>`:""}</dl><div class="fsrc">${aptSrc(a)}</div></div>`).join("");
  return `<section class="grp" id="sec-towers"><h2>Nearby towers and frequencies<small>3 nearest, for reference</small></h2><div class="facs">${cards}</div>
  <p class="foot2">Frequencies come from the margin tables of the ${CHART.name} (${CHART.from} to ${CHART.to}) for the airports SkyClear read off that chart, and from FAA NASR airport data (effective ${typeof NASR_EFF!=="undefined"?NASR_EFF:"n/a"}) for the rest. Tower hours are local time, and outside those hours the airspace may revert to Class E or G. Drone pilots do not check in with a tower or an FAA office. Request authorization through LAANC where the airspace needs it.</p></section>`;
}
function bdRows(items){return items.map(i=>`<tr><td class="tk">${esc(i.tok)}</td><td class="lb">${esc(i.label)}</td><td>${esc(i.text)}</td></tr>`).join("")}
function wxPanel(D){
  const mode=S.wx.mode,st=D.wxStations;
  const tabs=st.map((a,i)=>{const oi=obsInfo(a.icao);return `<button data-w="${i}" aria-pressed="${i===S.wxSel}">${esc(a.icao)}<small>${fmt1(a.dist)} mi${oi?` · <span class="age-${oi.k}">${oi.min<60?oi.min+"m":Math.floor(oi.min/60)+"h"+(oi.min%60?p(oi.min%60):"")}</span>`:""}</small></button>`}).join("");
  const W=currentWx(D);let body="";
  const banner=mode==="live"?`<div class="srcbar live">Live · aviationweather.gov · fetched ${tfmt(S.wx.at)}</div>`:mode==="loading"?`<div class="srcbar">Loading METAR and TAF…</div>`:`<div class="srcbar sample">Sample text. Live METAR and TAF need the weather proxy turned on (Requirements tab, Data sources).${S.wx.err?" ("+esc(S.wx.err)+")":""}</div>`;
  if(W&&W.m){
    const m=W.m;
    body+=`<div class="wxh"><b>${esc(W.st.icao)}</b> ${esc(W.st.name)} ${pill(m.cat)}</div>
    ${(()=>{const oi=obsInfo(W.st.icao);return oi?`<div class="obs obs-${oi.k}">Observed ${zfmt(oi.at)} (${tfmt(oi.at)} local) · <b>${agoTxt(oi.min)}</b>${oi.k==="old"?" · OLD, over 2 hours":oi.k==="stale"?" · STALE, over 75 min":""}</div>`:S.wx.mode==="live"?`<div class="obs obs-stale">Observation time not reported</div>`:""})()}
    <div class="lbl">METAR, standard format</div><pre class="raw">${esc(W.raw)}</pre>
    <div class="lbl">METAR, element by element</div><div class="scroll"><table class="bd">${bdRows(m.items)}</table></div>`;
    if(W.tafRaw){const t=decodeTaf(W.tafRaw);
      const ti=S.wx.tafAt&&S.wx.tafAt[W.st.icao];
      body+=`<div class="lbl">TAF, standard format</div>${ti?`<div class="obs">Issued ${zfmt(ti)} (${tfmt(ti)} local) · ${agoTxt(Math.max(0,Math.round((Date.now()-ti.getTime())/60000)))}</div>`:""}<pre class="raw">${esc(W.tafRaw)}</pre><div class="lbl">TAF, element by element</div>`;
      body+=`<div class="scroll"><table class="bd">${bdRows(t.head)}</table></div>`;
      t.groups.forEach(g=>{body+=`<div class="gh">${esc(g.head)} ${pill(g.cat)}</div><div class="scroll"><table class="bd">${bdRows(g.items)}</table></div>`});
    } else body+=`<p class="muted pad">No TAF is issued for this station.</p>`;
  } else body+=`<p class="muted pad">No report loaded yet.</p>`;
  return `<section class="grp"><h2>METAR and TAF<small>3 nearest reporting stations</small></h2>${banner}<div class="seg" role="group" aria-label="Station">${tabs}<button id="wxrefresh" class="rf">Refresh</button></div>${body}</section>`;
}

// Quick-reference tile under the status banner: the actual METAR reading from the matching weather check row (never a regulation).
function qrefTile(C,id,label,loading){
  const r=C.find(x=>x.id===id);
  if(!r)return `<div class="qref"><span>${label}</span><b class="qwarn">${loading?"Loading…":"Not reported"}</b><small>${loading?"Getting the latest METAR":"No METAR for this spot yet"}</small></div>`;
  const cls=r.status==="fail"?" qstop":r.status==="caution"?" qwarn":"";
  return `<div class="qref"><span>${label}</span><b class="${cls.trim()}">${esc(r.value||"Not reported")}</b><small>${esc((r.status!=="pass"&&r.detail?r.detail+" ":"")+r.src)}</small></div>`}
// Match the displayed overlay, independent of GPS accuracy adjustments and flight area.
function pinGridTile(sv){
  const known=sv.k==="ok";
  const value=known?sv.ceil+" ft AGL":sv.k==="loading"?"Loading…":sv.k==="nogrid"?"No grid":"Unavailable";
  const note=known?"Saved FAA map ("+(SAVED.effTxt||"date unknown")+"). "+(sv.ceil===0?"No automatic LAANC.":"Authorization still required in controlled airspace."):
    sv.k==="loading"?"Loading FAA map":sv.k==="outside"?"Outside saved map":"Check your LAANC app";
  return `<div class="qref" id="pinGrid"><span>Grid ceiling at pin</span><b class="${!known?"qwarn":sv.ceil===0?"qstop":""}">${value}</b><small>${esc(note)}</small></div>`;
}
// A request estimate only. This intentionally ignores the Further Coordination override.
function normalAdvice(CS,controlled){
  const L=S.loc,F=S.faa,T=S.tfr,A=S.area;
  const stop=(msg,label="Review required")=>({label,msg,review:true});
  if(L.src==="pending")return stop("Choose a launch point.","Set location");
  if(F.state!=="live"||F.gridErr)return stop("FAA airspace or grid data is not confirmed. Review the airspace and refresh; do not assume a zero-foot or 400-foot limit.","Grid unconfirmed");
  if(!controlled)return stop("No controlled surface airspace reported at the pin. Check the entire flight area and other restrictions.","LAANC not indicated at pin");
  const rc=reqCeil(CS),grid=requestGuard(CS).grid;
  if(grid===0){
    const confirmed=CS.src==="live"&&!CS.mm&&!rc.saved&&(!A||FA_LIVE.state==="live");
    const facilityAvailable=F.cells?.length&&F.cells.every(c=>c.apts?.length&&c.apts.every(a=>a.laanc));
    const start=parseDT(S.req.start)||defaultStart(),lead=furtherCoordinationLead(start,new Date());
    const auth=authNow(CS);
    if(auth.state==="ok")return {heading:"Airspace authorization",label:"0 ft automatic grid",msg:"An authorization is entered. Verify its approved area, altitude, time and conditions; the grid itself does not grant permission.",review:true,action:"Review entered authorization"};
    const label=confirmed&&facilityAvailable&&S.ftype!=="recreational"?"Further Coordination required":"No automatic approval";
    const msg=(confirmed?"FAA grid: 0 ft AGL. ":"Applicable grid: 0 ft AGL; verify the saved/area result in an FAA-approved provider. ")+"No positive altitude can be auto-approved. "+
      (S.ftype==="recreational"?"LAANC Further Coordination is for Part 107 only. Choose another location or consult the FAA for your operation.":facilityAvailable?
      (lead?"Part 107: prepare a Further Coordination request; FAA review and approval are required.":"Part 107: Further Coordination requires at least 72 hours' notice. Reschedule this flight unless you already have a covering authorization."):
      "Confirm Further Coordination availability with the FAA-approved provider or apply through FAA DroneZone.")+
      " Do not fly without authorization.";
    return {heading:"Airspace authorization required",label,msg,review:true,action:"Review authorization options",reschedule:!lead&&S.ftype!=="recreational"};
  }
  if(grid==null||F.grid==null)return stop("The grid does not cover the full plan or the ceiling is unknown. Verify the grid and authorization through an FAA-approved provider.","Grid or area unconfirmed");
  if(F.cells?.some(c=>c.apts?.some(a=>!a.laanc)))return stop("Confirm LAANC availability with the controlling facility.");
  if(A&&(FA_LIVE.state!=="live"||rc.cells.some(c=>c.src==="saved")))return stop("Confirm live grid coverage across the drawn area.");
  if(A&&faFarthestM(A,L.lat,L.lon)>TFR_AWARE_MI*1609.344)return stop("The area extends beyond the TFR search radius.");
  const plan=tfrPlan();
  if(plan.reason)return stop(plan.reason);
  if(T?.state!=="live"||!T.fetchedAt||tfrIsStale(T))return stop(T?.state==="none"?"Checking TFRs…":"Check TFRs under Airspace for current data.");
  const ring=A&&faRing(A);
  for(const t of T.matches)for(const a of t.areas){
    if(a.activeDuringFlight===false)continue;
    const poly=a.polygon?.coordinates?.[0];
    const overlap=ring&&(!poly||faRingsOverlap(ring,poly.map(([lon,lat])=>[lat,lon])));
    const close=L.src==="gps"&&a.mi*1609.344<=L.acc+9;
    if((a.inside||close||overlap)&&!(a.lower?.ref==="AGL"&&a.lower.ft>400))
      return stop("Active TFR at or near the planned flight. Review restrictions before requesting.");
  }
  const notes=[];
  if(L.src==="gps"&&(!F.edge?.checked||F.edge.air||L.stale||L.acc>GPS_WARN_M))notes.push("Confirm the GPS pin.");
  if(L.pin&&!L.pinOk)notes.push("Confirm the map pin.");
  if(CS.mm||rc.saved)notes.push("Verify the grid in your LAANC app.");
  if(T.unknownArea?.length)notes.push(T.unknownArea.length+" unmapped notices. Review FAA notices.");
  if(T.matches.some(t=>t.mi<=TFR_NOTE_MI))notes.push("Review nearby TFRs.");
  const max=Math.min(grid,+S.laancAlt>0&&S.laanc?+S.laancAlt:grid);
  const entered=Number(S.req.alt);
  const ft=entered>0?Math.min(entered,max):max;
  const label=(notes.length?"Provisional ":"")+ft+" ft AGL";
  return {ft,label,msg:(A?"Area":"Pin")+" limit "+grid+" ft AGL. "+notes.join(" ")+" Authorization required.",review:!!notes.length};
}
document.addEventListener("click",e=>{
  if(!e.target.closest('#pfAdvice a, .readyActions [data-goto="pilot:laanc"]'))return;
  S.reqOpen=true;
  const section=$("#reqsec");
  if(section)section.open=true;
},true);
function showAdvice(CS,controlled){
  const el=$("#pfAdvice"),a=normalAdvice(CS,controlled);
  el.className=a.review?"review":"";
  const ground=groundElev(),hasAltitude=Number.isFinite(a.ft);
  const msl=ground.k==="loading"?"MSL loading…":mslTxt(a.ft,ground.ft);
  const altitude=hasAltitude?a.label+" · "+msl:a.label;
  const source=!hasAltitude?"":ground.k==="ok"?(S.elev.backup?"Open Topo Data backup":"USGS")+" ground at pin "+ground.ft+" ft MSL. ":ground.k==="unk"?"Both elevation sources unavailable. ":"";
  const retry=hasAltitude&&ground.k==="unk"?'<button type="button" class="elevretry" data-elevretry="1">Retry elevation</button>':"";
  const html=`<strong>${esc(a.heading||"Standard LAANC request")}</strong><b>${esc(altitude)}</b>${retry}<span>${esc(source+a.msg)}</span>${controlled&&S.loc.src!=="pending"?`<a href="#pilot:laanc" data-goto="pilot:laanc">${esc(a.action||"Review request altitude")}</a>`:""}${a.reschedule?'<a href="#pfStart" data-ready-focus="pfStart">Change flight time</a>':""}`;
  if(el.innerHTML!==html)el.innerHTML=html;
}
// Read-only projection of this scan. No lookups, flight writes or separate readiness score.
function readinessTime(){
  const age=S.scanAt?Math.max(0,Math.floor((Date.now()-S.scanAt.getTime())/60000)):null;
  $("#readyTime").textContent=S.loc.src==="pending"?"":age==null?"No scan yet":
    (age>=60?"Rescan needed · ":"")+"Last scan "+(age?agoTxt(age):"just now");
}
function readinessSummary(C,ov,controlled,CS,ge,loading,X){
  const pending=S.loc.src==="pending",call=$("#readyCall"),body=$("#readyChecks");
  const scanning=loading||S.faa.state==="none"||S.tfr?.state==="none";
  const waiting=scanning&&(loading||ov.k!=="stop");
  call.textContent=pending?"Set location":waiting?"Scanning":ov.t;
  call.className="ready-"+(pending||waiting?"info":({stop:"fail",hold:"hold",warn:"caution",go:"pass",info:"info"})[ov.k]);
  readinessTime();
  $("#readyMore").hidden=pending||loading;
  if(pending){body.innerHTML="";return}
  const by=id=>C.find(c=>c.id===id),L=S.loc,T=S.tfr,live=S.faa.state==="live";
  const tile=(name,value,tone="",note="")=>`<div><span>${esc(name)}</span><b class="ready-${tone}">${esc(value)}</b>${note?`<small>${esc(note)}</small>`:""}</div>`;
  const classes=[...new Set((S.faa.surface||[]).map(s=>s.cls))].join(" / ");
  const air=live?(classes?"Class "+classes:"No controlled surface reported"):S.faa.state==="none"?"Checking…":"Unconfirmed";
  const auth=authNow(CS),authText={ok:"Entered · "+auth.alt+" ft",none:"Required",incomplete:"Incomplete",plan:"Complete planned flight",low:"Altitude too low",window:"Time mismatch",expired:"Expired"};
  const rc=reqCeil(CS),known=Number.isFinite(rc.ft)&&(controlled||S.faa.grid!=null||rc.basis==="area"&&rc.cells.some(c=>c.k==="ok"));
  const gps=L.src==="gps",position=gps?(Number.isFinite(L.acc)?"±"+Math.round(L.acc)+" m":"Unknown"):L.pin?(L.pinOk?"Pin confirmed":"Confirm pin"):L.src==="address"?"Address pin":L.src==="preset"?"Preset":"Manual pin";
  const wx=C.filter(c=>c.group==="Weather"&&c.id!=="sun"),wind=by("wind"),gust=by("gust");
  const wxLive=S.wx.mode==="live"&&!!wind,bad=wx.some(c=>c.status==="fail"),warn=wx.some(c=>c.status==="caution");
  const future=!!by("forecast"),wxText=loading?"Loading…":!wxLive?(wind?"Sample only":"Unavailable"):future?"Forecast review required":bad?"Outside limits now":warn?"Review conditions":"Within limits now";
  const tfr=by("tfr"),unknown=T?.unknownArea?.length||0,stale=T?.state==="live"&&tfrIsStale(T);
  const tv=T?.state!=="live"?(T?.state==="none"?"Checking…":"Not checked"):
    tfr.status==="fail"?"Active restriction":stale?"Stale data":!T.matches.length?"No mapped matches":tfr.value;
  const notes=stale?"Recheck before flight":T?.state==="live"?(unknown?unknown+" unmapped · review":tfrUpdated(T)):"";
  const source=rc.basis==="area"?"Lowest in area":"At launch";
  const grid=known?rc.ft+" ft AGL":CS.k==="checking"?"Checking…":CS.k==="nogrid"?"No grid":"Unconfirmed";
  const tiles=[
    tile("Ground here",ge.ft==null?ge.txt:ge.ft+" ft MSL",ge.ft==null?"caution":"",ge.ft==null?"":S.elev.backup?"Backup terrain":"USGS"),
    tile("Airspace",air,live?"":"caution",live?"At launch":"Verify airspace"),
    tile("Grid ceiling",grid,!known||rc.saved||CS.mm?"caution":rc.ft===0?"fail":"",known?source+(rc.saved||CS.src?.startsWith("saved")?" · saved":""):""),
    tile("LAANC",!live?"Verify airspace":controlled?authText[auth.state]:"Not indicated",!live?"caution":controlled?by("laanc")?.status:"",controlled&&live&&auth.state==="ok"?"Check approval area":""),
    tile(gps?"GPS accuracy":"Launch point",position,by("gps")?.status,by("gps")?.status==="fail"?"Refresh GPS":""),
    tile("TFRs",tv,tfr.status==="fail"?"fail":stale||unknown?"caution":tfr.status,notes),
    tile("NOTAMs","Manual check","caution","FAA NOTAM Search"),
    tile("Weather",wxText,!wxLive?"caution":bad?"fail":warn||future?"caution":"pass",wxLive?wind.src+(future?" · current, not planned conditions":""):""),
    tile("Planned daylight",by("sun")?.value||"Unconfirmed",by("sun")?.status||"caution","Selected flight time"),
    tile("Wind",wxLive?wind.value:"No live wind",!wxLive||wind.value==="Not reported"?"caution":
      [wind,gust].some(c=>c?.status==="fail")?"fail":gust?.status==="caution"?"caution":wind.status,wxLive&&gust?"Gusts · "+gust.value:""),
    tile("Visibility",wxLive?by("vis")?.value:"No live report",!wxLive?"caution":
      [by("vis"),by("cloud")].some(c=>c?.status==="fail")?"fail":by("cloud")?.status==="caution"?"caution":by("vis")?.status,wxLive?"Clouds · "+by("cloud")?.value:"")
  ];
  const actions=[];
  function link(text,path){actions.push(`<a data-goto="${path}" href="#${path.replace("pre:","preflight:")}">${esc(text)}</a>`)}
  if(by("gps")?.status!=="pass"){
    const expired=gps&&by("gps").status==="fail";
    actions.push(expired?'<a href="#gps" data-ready-focus="gps">Refresh GPS</a>':
      `<a href="#pinbtn" data-ready-focus="${L.pin?"pinok":"pinbtn"}">Confirm launch point</a>`);
  }
  if(X.fixLink&&["pilot","aircraft","rid"].includes(X.fixLink.section))link(X.fixLink.label,"pilot:"+X.fixLink.section);
  if(controlled&&auth.state!=="ok")link("Review LAANC","pilot:laanc");
  if(!live||tfr.status!=="pass"||unknown||stale)link("Review airspace and TFRs","pre:airspace");
  if(!loading&&(!wxLive||bad||warn||future))link("Review weather","pre:weather");
  const left=MANUAL_IDS.filter(id=>!S.manual[id]).length;
  if(left)link("Checklist ("+left+" left)","pilot:checklist");
  actions.push('<a href="https://notams.aim.faa.gov/notamSearch/" target="_blank" rel="noopener">Verify NOTAMs ↗</a>');
  const message=ov.k==="stop"&&!loading?X.action:T?.skipped?T.reason:scanning?"":
    ov.k==="hold"&&auth.state==="none"?"Obtain airspace authorization and enter the approved altitude and time under Pilot & LAANC.":X.action;
  const blockers=C.filter(c=>c.status==="fail"||c.status==="hold");
  const reasons=blockers.length?`<div class="readyBlockers"><strong>Why you cannot launch yet</strong><ul>${blockers.map(c=>`<li>${esc(c.label)}: ${esc(c.value)}</li>`).join("")}</ul></div>`:"";
  const html=`${reasons}${message&&!blockers.length?`<p class="readyMessage">${esc(message)}</p>`:""}<div class="readyActions"><strong>Outstanding actions</strong>${actions.join("")}</div><div class="readyGrid">${tiles.join("")}</div>`;
  if(body.innerHTML!==html)body.innerHTML=html;
}
document.addEventListener("click",e=>{
  const a=e.target.closest("[data-ready-focus]");
  if(!a)return;
  e.preventDefault();
  const target=document.getElementById(a.dataset.readyFocus);
  if(target){target.scrollIntoView({block:"center"});target.focus({preventScroll:true});}
});
/* ---- main render ---- */
let LAST={};
function render(){
  drTrack();faLiveQuery();
  const D=derived();const {C,controlled}=buildChecks(D);const ov=overall(C);LAST={D,C,ov,controlled};
  const loading=S.wx.mode==="loading";
  const ge0=groundElev(),CS0=ceilState(controlled),gridOk=CS0.k==="ok"||CS0.k==="zero"||CS0.k==="saved",cap0=CS0.ft;
  const flyTxt=CS0.k==="ok"||CS0.k==="saved"?cap0+" ft AGL":CS0.k==="zero"?"0 ft AGL":CS0.k==="checking"?"Checking…":CS0.k==="nogrid"?"No grid here":"Not confirmed",flyCls=CS0.k==="ok"&&!CS0.mm?"":CS0.k==="zero"?" ceil-zero":" ceil-unk",flySrc=ceilSrcTxt(CS0);
  const savedNote=ceilNotes(CS0).length&&CS0.k!=="unk"?`<p class="altwarn">${esc(ceilNotes(CS0).join(" "))}</p>`:"";
  const altNote0=CS0.k==="zero"?`<p class="altwarn zero">No automatic LAANC here: further coordination or waiver needed. The FAA LAANC grid is 0 ft at this spot.</p>`:CS0.k==="nogrid"?`<p class="altwarn">No UAS Facility Map grid here, inside controlled airspace: LAANC can't approve this spot automatically. Use an FAA authorization from DroneZone; do not assume 400 ft.</p>`:CS0.k==="unk"?`<p class="altwarn">Ceiling not confirmed. The FAA data could not be loaded${esc(faaWhy())}. Do not assume 400 ft; use the altitude in your LAANC approval, or press Refresh.${CS0.sv&&CS0.sv.k==="outside"?" This spot is outside the saved FAA data area, so there is no fallback.":""}</p>`:"";
  const altl=`<div class="altline"><div class="flyup${flyCls}"><span>Planning limit</span><b>${flyTxt}</b>${flySrc?`<small class="flysrc">${esc(flySrc)}</small>`:""}${flyReqHTML(controlled,CS0)}</div>${pinGridTile(CS0.sv)}<div><span>Above sea level (for charts)</span><b${ge0.ft==null?' class="elev-unk"':""}>${ge0.ft==null?"MSL unavailable":cap0==null?"? ft MSL":(ge0.ft+cap0)+" ft MSL"}</b></div><div><span>Ground here</span><b>${ge0.ft==null?elevHTML():ge0.ft+" ft MSL"}</b>${S.elev.backup?"<small>Open Topo Data · backup</small>":""}</div><div class="authl ${controlled?"need":"none"}"><span>Authorization</span><b>${controlled?(S.laanc?"LAANC "+esc(S.laanc.toUpperCase()):"LAANC needed"):"None needed"}</b></div>${qrefTile(C,"vis","Visibility",loading)}${qrefTile(C,"cloud","Cloud clearance",loading)}</div>${altNote0}${savedNote}`;
  showAdvice(CS0,controlled);terrainRender();
  const plan=reqPlan(CS0);
  const outlook=bestFlightWindows({wx:S.wx,stations:D.wxStations,loc:S.loc,minutes:plan.durMin,altitude:plan.alt,limits:LIMITS,aircraft:acSelected()});
  const best=$("#bestFlight");
  best.hidden=S.loc.src==="pending";
  const brief=bestTimeHTML(outlook,true);
  if(best.innerHTML!==brief)best.innerHTML=brief;
  laancNow(loading,controlled,cap0,gridOk,ge0,CS0);resWxLink(D);howUpdate();
  {const pf=$("#pfStart");if(pf&&document.activeElement!==pf)pf.value=S.req.start||""}
  {const ad=$("#addr"),fid=FL.activeId||"",v=flActive()?projectDetails(flLive(flActive())).address:"";if(ad&&(ad.dataset.fid!==fid||ad.dataset.v!==v)&&(document.activeElement!==ad||ad.dataset.fid!==fid)){ad.value=v;ad.dataset.fid=fid;ad.dataset.v=v}}
  flNowRender();
  {const pc=$("#pfClient"),fid=FL.activeId||"";if(pc&&(document.activeElement!==pc||pc.dataset.fid!==fid)){const v=projectDetails(flActive()).client;if(pc.value!==v)pc.value=v;pc.dataset.fid=fid}}
  {const nd=$("#neardyn");if(nd)nd.innerHTML=wherePanel(D)+aroundPanel(D)+facilitiesPanel(D)+stateTfrHTML()}
  {const wd=$("#wxdyn");if(wd){const a=document.activeElement,keep=a&&a.id==="wxhdg"?[a.selectionStart,a.selectionEnd]:null;wd.innerHTML=wxTabHTML(D,outlook);if(keep){const h=$("#wxhdg");h.focus();h.setSelectionRange(keep[0],keep[1])}}}
  const X=explainStatus(statusState(D,C,ov,controlled));
  readinessSummary(C,ov,controlled,CS0,ge0,loading,X);
  $("#readyDetail").innerHTML=loading||S.loc.src==="pending"?"":`<div class="banner b-${ov.k}"><div class="big">${esc(X.status)}</div><div class="btxt"><p class="bact">${esc(X.action)}</p>${X.why?`<p class="bwhy"><b>Why:</b> ${esc(X.why)}</p>`:""}${X.fixLink?`<button type="button" class="bfix" data-goto="${X.fixLink.tab}:${X.fixLink.section}">${esc(X.fixLink.label)} →</button>`:""}</div></div>`+altl;
  $("#badge").textContent=S.wx.mode==="live"?"Live weather":S.wx.mode==="loading"?"Loading":"Preview · sample weather";
  $("#badge").className="badge "+(S.wx.mode==="live"?"ok":"");
  // Page order matches the section links (PRE_NAV): one Weather section (summary card + checks), then the aircraft section.
  let html=(typeof faSectionHTML==="function"?faSectionHTML():"");
  const GID={Weather:"sec-weather",Airspace:"sec-airspace",Altitude:"sec-altitude",Location:"sec-chart"};
  ["Weather","Airspace","Altitude","Location"].forEach(g=>{
    const rows=C.filter(c=>c.group===g);if(!rows.length)return;
    let body=g==="Weather"?wxCompactHTML(D):"";
    if(g==="Altitude")body+=`<div class="viz"><div>${altViz()}</div><div><div class="l">Height above ground and above sea level</div><p class="d2">The aircraft altitude readout is usually height above the takeoff point. Add ground elevation to compare with MSL charts.</p></div></div>`;
    body+=rows.map(rowHTML).join("");
    if(g==="Airspace")body+=tfrLinksHTML()+nmsHTML();
    html+=`<section class="grp" id="${GID[g]}"><h2>${g==="Location"?"Position and chart":g}<small>${rows.filter(c=>c.status==="pass").length}/${rows.length} clear</small></h2>${body}</section>`;
    if(g==="Weather")html+=acWxHTML(D); // aircraft vs weather: advisory, not in C, never changes the status
  });
  const done=MANUAL_IDS.filter(id=>S.manual[id]).length;
  const today=new Date();today.setHours(0,0,0,0);
  const addM=(ds,n)=>{if(!ds)return null;const d=new Date(ds+"T00:00:00");if(isNaN(d))return null;d.setMonth(d.getMonth()+n);return d};
  const dstat=(d,okTxt)=>d?(d<today?`<small class="bad">Expired ${d.toLocaleDateString()}</small>`:`<small class="ok">${okTxt} ${d.toLocaleDateString()}</small>`):"";
  const trnDue=addM(S.trnDate,24)&&(()=>{const d=addM(S.trnDate,25);d.setDate(1);d.setDate(0);return d})(); // end of 24th calendar month
  const regEnd=S.regExp?new Date(S.regExp+"T00:00:00"):null;
  const fld=(id,label,ph,val,extra)=>`<div><label for="${id}">${label}</label><input id="${id}" value="${esc(val)}" placeholder="${ph}" autocomplete="off" ${extra||""}>`;
  // The Pre-flight checklist lives on the Pilot & LAANC tab (pilotHTML). Pre-flight shows a short pointer to it.
  {const left=MANUAL_IDS.length-done;html+=`<section class="grp" id="sec-checklist"><h2>Pre-flight checklist<small>${done}/${MANUAL_IDS.length} confirmed</small></h2><p class="pad">${left?`${left} item${left>1?"s":""} still to confirm. `:"All items confirmed. "}<a href="#pilot:checklist" data-goto="pilot:checklist">Open the checklist on the Pilot &amp; LAANC tab →</a></p></section>`;}
  // Keep the field being typed in. render() rebuilds #groups and #pilotdyn on every keystroke; putting the caret back by number
  // fails for email, number and date fields (the browser won't report it), so typing came out backwards ("002" for 200).
  // Instead the live element itself is moved into the new HTML: value, caret, date segment and keyboard state stay as they are.
  // Date and date-time fields reset to their first part (month) whenever they are re-focused, and they report a value as soon
  // as it is valid (typing "2" in the year gives year 2), so the Pilot & LAANC sections are not rebuilt while one has focus:
  // they catch up when the pilot leaves the field (focusout below). The value is still saved on every keystroke.
  const ae0=document.activeElement,holdPilot=!!(ae0&&/^(date|datetime-local|time|month|week)$/.test(ae0.type)&&$("#pilotdyn")&&$("#pilotdyn").contains(ae0));
  const ae=document.activeElement,keepEl=ae&&ae.id&&/^(INPUT|SELECT|TEXTAREA)$/.test(ae.tagName)&&(($("#groups")||{contains:()=>false}).contains(ae)||($("#pilotdyn")||{contains:()=>false}).contains(ae))?ae:null;
  const CSx=ceilState(controlled),sy=window.scrollY;$("#groups").innerHTML=html;if(holdPilot)PILOT_STALE=true;else{PILOT_STALE=false;$("#pilotdyn").innerHTML=pilotHTML(D,controlled,CSx)}if(PRE_JUMP&&!$("#flightcol").hidden)preGo(PRE_JUMP,false);else window.scrollTo(0,sy);updateTabBar(ov,controlled,CSx);
  if(keepEl)keepField(keepEl);
  const pk=$("#pinok");if(pk)pk.hidden=!(S.loc.pin&&!S.loc.pinOk);
  preNavUpdate();
  renderCard();
  flSync();flRender();
}
/* Pre-flight record summary for the AirHub Portal (airspacelink.com) description box (Ky, 2026-12-03). */
function ahAutoNear(){const L=S.loc;if(L.src==="address"&&L.label){const n=nearFromLabel(L.label);if(n)return n}
  const pl=placeNear(L.lat,L.lon,()=>{if(LAST&&LAST.D)render()});return pl&&pl.city?pl.city:""}
function ahData(){
  const L=S.loc,CS=ceilState(LAST.controlled),pl=reqPlan(CS),end=new Date(pl.start.getTime()+pl.durMin*60000),sun=sunTimes(L.lat,L.lon,pl.start);
  return airhubSummary({ftype:S.ftype,purpose:pl.purpose,model:S.model,reg:S.reg,ridType:S.ridType,ridId:S.ridId,light:lightTxt(pl.start,end,sun.sunrise,sun.sunset),
    alt:pl.alt,near:String(S.req.near||"").trim()||ahAutoNear(),lat:L.lat,lon:L.lon,pilot:S.pilot,cert:S.cert,area:S.area});
}
function ahHTML(){
  if(!LAST.controlled)return "";const a=ahData();
  return `<section class="ahsum" id="ahsum" aria-label="Pre-flight record summary"><h4>Pre-flight record summary</h4>
   <p class="ahlead">For the description box in the AirHub Portal (airspacelink.com). Copy it, then paste it there.</p>
   <div class="ahtext" id="ahtext">${esc(a.text)}</div>
   ${a.missing.length?`<p class="ahmiss">Not filled in yet: ${esc(a.missing.join(", "))}. <a href="#pilot:laanc" data-goto="pilot:laanc">Fill in on Pilot &amp; LAANC →</a></p>`:""}
   <div class="actions"><button id="ahcopy" type="button">Copy summary</button></div></section>`;
}
function ahCopy(){const txt=ahData().text,b=$("#ahcopy"),done=()=>{const x=$("#ahcopy");if(x){x.textContent="Copied";setTimeout(()=>{const y=$("#ahcopy");if(y)y.textContent="Copy summary"},1600)}},
  sel=()=>{const t=$("#ahtext");if(!t)return;const rg=document.createRange();rg.selectNodeContents(t);const s=getSelection();s.removeAllRanges();s.addRange(rg);if(b)b.textContent="Selected: press Ctrl+C"};
  try{navigator.clipboard.writeText(txt).then(done).catch(sel)}catch(e){sel()}}
function renderCard(){
  const {D,C,ov}=LAST;const t=S.scanAt,L=S.loc;
  const local=t.getFullYear()+"-"+p(t.getMonth()+1)+"-"+p(t.getDate())+" "+p(t.getHours())+":"+p(t.getMinutes());
  const utc=p(t.getUTCHours())+":"+p(t.getUTCMinutes())+"Z";
  const cls={go:"c-go",warn:"c-warn",stop:"c-stop",hold:"c-hold",info:"c-info"}[ov.k];
  const done=MANUAL_IDS.filter(id=>S.manual[id]).length;const ge=groundElev();const W=currentWx(D);
  const rows=C.map(c=>`<tr><td class="m-${c.status}">${ICON[c.status]}</td><td>${esc(c.label)}</td><td class="v">${esc(c.value)}</td></tr>`).join("");
  const sample=S.wx.mode!=="live";
  $("#card").innerHTML=`<div class="sample ${sample?"":"liveb"}">${sample?"Preview · sample weather · not a real flight record":"Live weather · pilot self-certified record"}</div>
  <div class="head"><h3>Pre-flight<br>record</h3><div class="id">${S.scanId}<br><span id="valid"></span></div></div>
  <div class="st ${cls}">${S.wx.mode==="loading"?"Scanning…":ov.t}</div>
  <dl class="meta">
   ${(()=>{const f=typeof flActive==="function"&&flActive();return f?`<dt>Flight</dt><dd>${esc(flName(f))} · ${esc(flWhen(f))}</dd>`:""})()}<dt>Pilot</dt><dd>${esc(S.pilot||"not entered")}</dd><dt>${esc(certLabel(S.cert,S.ftype))}</dt><dd>${esc(S.cert||"not entered")}</dd><dt>Aircraft</dt><dd>${esc(S.model||"not entered")}</dd>${(()=>{const a=acWxLine(LAST.D);return a?`<dt>Aircraft vs weather</dt><dd>${esc(a.txt)}<br><small>${esc(a.ac)} · advisory, not part of the status</small></dd>`:""})()}<dt>Registration</dt><dd>${esc(S.reg||"not entered")}${S.regExp?" (exp "+esc(S.regExp)+")":""}</dd><dt>Remote ID</dt><dd>${esc(RIDNAME[S.ridType]||"not entered")}${S.ridId?" · "+esc(S.ridId):""}</dd>
   <dt>Position</dt><dd>${L.lat.toFixed(5)}, ${L.lon.toFixed(5)} (${posSrc(L)})</dd>
   <dt>Scanned</dt><dd>${local} local · ${utc}</dd>
   <dt>Ground / max</dt><dd>${ge.ft==null?ge.txt+" (MSL unavailable)":ge.ft+" ft MSL"} / ${(()=>{const c=ceilState(LAST.controlled);return c.k==="ok"?c.ft+" ft AGL":c.k==="saved"?c.ft+" ft AGL (saved FAA data)":c.k==="zero"?"0 ft AGL (no automatic LAANC)":c.k==="nogrid"?"no grid here":"not confirmed"})()}${(()=>{const RC=reqCeil(ceilState(LAST.controlled));return RC.basis==="area"?" · flight area: "+esc(areaCeilTxt(RC)):""})()}</dd>
   <dt>Nearest Class B</dt><dd>${D.nearB?D.nearB.id+" "+fmt1(D.nearB.dist)+" mi "+compass(D.nearB.brg):"n/a"}</dd>
   <dt>Authorization</dt><dd>${LAST.controlled?esc((()=>{const a=authNow(ceilState(LAST.controlled));return a.state==="ok"?"LAANC "+a.num+" · up to "+a.alt+" ft AGL · until "+fmtTimeLocal(a.to):a.state==="none"?"required, not yet entered":a.state==="expired"?"LAANC "+a.num+" EXPIRED at "+fmtTimeLocal(a.to):"LAANC "+a.num+" (does not cover this flight yet)"})()):"not required"}</dd>
   ${LAST.controlled?`<dt>LAANC request</dt><dd>${esc((()=>{const CS=ceilState(LAST.controlled),pl=reqPlan(CS);return (S.ftype?(S.ftype==="recreational"?"Recreational":"Commercial (Part 107)")+" · ":"")+fmtTimeLocal(pl.start)+" · "+Math.floor(pl.durMin/60)+" h "+pl.durMin%60+" min · "+(isFinite(pl.alt)?pl.alt+" ft AGL":"altitude not set")+(pl.purpose?" · "+pl.purpose:"")})())}</dd>`:""}
   <dt>Weather</dt><dd>${W&&W.m?esc(W.st.icao)+" "+W.m.cat+(sample?" (sample)":""):"n/a"}</dd>
   <dt>Data times</dt><dd class="dtimes">${srcTimes(W).map(x=>esc(x[0])+": "+esc(x[1])).join("<br>")}</dd>
   ${S.area&&faValidate(S.area).ok?`<dt>Flight area</dt><dd>${esc(faSummary(S.area))} · perimeter ${esc(faFmtLen(faMetrics(S.area).perimFt))}</dd>`:""}<dt>Pilot checks</dt><dd>${done} of ${MANUAL_IDS.length} confirmed</dd></dl>
  <table aria-label="Check results">${rows}</table>
  <div class="foot"><div class="qr">QR to verify page in live build</div><div class="hash"><small>Record fingerprint (SHA-256)</small><span id="hash">…</span><small style="margin-top:4px">Any change to the record changes this code.</small></div></div>
  <div class="actions"><button id="copy">Copy record text</button></div><div class="copybox" id="copybox"></div>
  <div class="legal">Pilot self-certified record. It is not an FAA authorization or approval. The remote pilot in command stays responsible for compliance with 14 CFR Part 107 and for confirming every source before flight.</div>${ahHTML()}`;
  const rec={area:S.area&&faValidate(S.area).ok?faGeoJSON(S.area).geometry:undefined,id:S.scanId,scanned:t.toISOString(),status:ov.t,pilot:S.pilot||null,cert:S.cert||null,reg:S.reg||null,regExp:S.regExp||null,model:S.model||null,ridType:S.ridType||null,ridId:S.ridId||null,trnDate:S.trnDate||null,laanc:S.laanc||null,lat:L.lat,lon:L.lon,src:L.src,metar:W&&W.raw||null,checks:C.map(c=>[c.id,c.status,c.value]),manual:MANUAL_IDS.map(id=>[id,!!S.manual[id]])};
  sha(JSON.stringify(rec)).then(h=>{const e=$("#hash");if(e)e.textContent=h.slice(0,32).toUpperCase().replace(/(.{8})/g,"$1 ").trim()});
  $("#copy").onclick=()=>copyText(ov,local,utc,W,D);tick();
  try{flRecRender()}catch(e){}
}
async function sha(txt){try{const b=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(txt));return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,"0")).join("")}catch(e){let h=5381;for(const ch of txt)h=((h<<5)+h+ch.charCodeAt(0))>>>0;return h.toString(16).padStart(8,"0").repeat(8)}}
let LAST_MIN=-1;
function tick(){readinessTime();const mm=Math.floor(Date.now()/60000);if(mm!==LAST_MIN){const first=LAST_MIN<0;LAST_MIN=mm;if(!first&&S.wx.mode==="live")render();else if(LAST.D){
    // Keep elapsed time and stale flags current even when weather is offline.
    const {D,C,ov,controlled}=LAST,CS=ceilState(controlled);
    showAdvice(CS,controlled);
    readinessSummary(C,ov,controlled,CS,groundElev(),S.wx.mode==="loading",explainStatus(statusState(D,C,ov,controlled)));
  }}if(S.loc.src==="gps"&&S.loc.fixAt&&!S.loc.stale&&Date.now()-S.loc.fixAt>GPS_MAX_AGE){S.loc.stale=true;render()}const e=$("#valid");if(!e)return;const mins=60-Math.floor((Date.now()-S.scanAt.getTime())/60000);e.textContent=mins>0?"valid "+mins+" min":"EXPIRED, rescan"}
setInterval(tick,15000);
function srcTimes(W){
  const oi=W&&W.st?obsInfo(W.st.icao):null;
  const c=S.faa.cells||[],eff=[...new Set(c.map(x=>x.eff).filter(Boolean))].join(", "),CSr=ceilState(LAST.controlled),svr=CSr.sv||{};
  const savedLine=svr.k==="ok"?svr.ceil+" ft · "+svr.fac.map(f=>f[0]).join(", ")+" · "+savedTag()+((savedAgeDays()||0)>SAVED_MAX_DAYS?" (older than "+SAVED_MAX_DAYS+" days)":""):svr.k==="nogrid"?"no grid in "+savedTag():svr.k==="outside"?"outside the saved data area":"not loaded";
  const gridTxt=S.faa.state==="none"?"loading":S.faa.state==="error"||S.faa.gridErr?"not confirmed"+faaWhy():c.length?Math.min(...c.map(x=>x.ceil))+" ft"+(c.length>1?" (lowest of "+c.length+" cells)":"")+" · "+[...new Set(c.flatMap(x=>x.apts.map(a=>a.id)))].join(", ")+" · FAA UAS Facility Map, map effective "+eff+", fetched "+stamp(S.faa.at)+(S.faa.viaRelay?" via SkyClear relay":""):"no UAS Facility Map grid here · checked "+stamp(S.faa.at);
  return [["LAANC grid used",CSr.ft!=null?CSr.ft+" ft AGL · "+(ceilSrcTxt(CSr)||"FAA"):CSr.k==="nogrid"?"no grid here":"not confirmed"],["LAANC grid (live)",gridTxt],["LAANC grid (saved)",savedLine],["METAR",S.wx.mode==="live"?(oi?"observed "+stamp(oi.at)+" ("+agoTxt(oi.min)+")":"time not reported")+", fetched "+stamp(S.wx.at):S.wx.mode==="loading"?"loading":"SAMPLE, not live"],
    ["Airspace",S.faa.state==="live"?"FAA Class Airspace layer, fetched "+stamp(S.faa.at)+(S.faa.viaRelay?" via SkyClear relay":""):S.faa.state==="error"?"FAA, could not load at "+stamp(S.faa.at)+faaWhy():"loading"],
    ["Ground elevation",S.elev.at?S.elev.src+", fetched "+stamp(S.elev.at):S.elev.err?"Unknown: backup "+S.elev.err+" (MSL heights unavailable)":"not loaded"],
    ["Obstacles",S.obs&&S.obs.state==="live"?"FAA Digital Obstacle File, current "+S.obs.currency+", "+obsSummaryLine():S.obs&&S.obs.state==="outside"?"outside SkyClear's obstacle data":S.obs&&S.obs.state==="error"?"not loaded":"loading"],
    ["TFR",S.tfr&&S.tfr.state==="live"?"FAA tfr.faa.gov (may be incomplete), "+S.tfr.total+" TFR"+(S.tfr.total===1?"":"s")+" checked, "+(S.tfr.matches.length?S.tfr.matches.length+" within "+TFR_AWARE_MI+" mi":"none found within "+TFR_AWARE_MI+" mi")+", "+tfrUpdated(S.tfr).toLowerCase()+(tfrIsStale(S.tfr)?" (STALE)":""):S.tfr&&S.tfr.state==="error"?"not checked ("+S.tfr.reason+")":"loading"],
    ["NOTAMs","not checked by SkyClear (NOTAM check in testing)"]];
}
function posSrc(L){return L.src==="gps"?"GPS ±"+Math.round(L.acc)+" m":L.pin?(L.pinOk?"pin, confirmed":"pin, not confirmed"):L.src}
function projectDetails(f){
  if(!f)return {client:"",address:""};
  let source;
  try{source=JSON.parse(f.kyStamp||"{}")}catch{}
  const client=f.clientName??f.kyClient??source?.name??(f.kyId&&!f.name?.startsWith("KyDog · ")?f.name:"");
  const address=f.projectAddress??f.kyAddress??(f.loc?.src==="address"?f.loc.label:"");
  const clean=v=>String(v||"").replace(/[\r\n]+/g," ").trim();
  return {client:clean(client),address:clean(address)};
}
function projectLines(f){
  const {client,address}=projectDetails(f);
  return [client&&"Client: "+client,address&&"Project address: "+address].filter(Boolean);
}
function recLines(ov,local,utc,W,D){ // the plain-text pre-flight record (Copy record text, the Flights tab record and its PDF)
  const L=S.loc,CS=ceilState(LAST.controlled),pl=reqPlan(CS);
  // The authorization comes first: it is what an officer or FAA inspector asks for (Ky, 2026-12-27).
  const au=recAuthLines(authNow(CS),{controlled:LAST.controlled,airspaceLive:S.faa.state==="live",alt:pl.alt,fmt:fmtTimeLocal});
  if(LAST.controlled)au.push("LAANC request: "+fmtTimeLocal(pl.start)+", "+pl.durMin+" min, "+(isFinite(pl.alt)?pl.alt+" ft AGL":"altitude not set")+(pl.purpose?", "+pl.purpose:""));
  const lines=["PRE-FLIGHT RECORD "+(S.wx.mode==="live"?"":"(PREVIEW, SAMPLE WEATHER) ")+S.scanId,...au,"","Status: "+ov.t,...projectLines(flActive()),"Pilot: "+(S.pilot||"-")+" | "+certLabel(S.cert,S.ftype)+": "+(S.cert||"-"),"Aircraft: "+(S.model||"-")+" | Reg: "+(S.reg||"-")+(S.regExp?" (exp "+S.regExp+")":"")+" | Remote ID: "+(RIDNAME[S.ridType]||"-")+" "+(S.ridId||""),...(()=>{const a=acWxLine(D);return a?["Aircraft vs weather (advisory, not part of the status): "+a.txt+" ["+a.ac+"]"]:[]})(),"Position: "+L.lat.toFixed(5)+", "+L.lon.toFixed(5)+" ("+posSrc(L)+") | Scanned "+local+" local ("+utc+")","Nearest Class B: "+(D.nearB?D.nearB.id+" "+fmt1(D.nearB.dist)+" mi":"n/a"),""].concat(LAST.C.map(c=>"["+c.status.toUpperCase()+"] "+c.label+": "+c.value));
  if(W&&W.raw){lines.push("","METAR: "+W.raw);if(W.tafRaw)lines.push("TAF: "+W.tafRaw.replace(/\n\s*/g," "))}
  if(S.area&&faValidate(S.area).ok)lines.push("","Flight area: "+faSummary(S.area));
  lines.push("","Data times:");srcTimes(W).forEach(x=>lines.push("  "+x[0]+": "+x[1]));
  lines.push("","Pilot checks: "+MANUAL_IDS.filter(id=>S.manual[id]).length+"/"+MANUAL_IDS.length);
  return lines}
function copyText(ov,local,utc,W,D){
  const lines=recLines(ov,local,utc,W,D);lines.push("Fingerprint: "+($("#hash")?$("#hash").textContent:""));
  const txt=lines.join("\n"),box=$("#copybox");const show=()=>{box.style.display="block";box.textContent=txt};
  try{navigator.clipboard.writeText(txt).then(()=>{$("#copy").textContent="Copied";setTimeout(()=>{const b=$("#copy");if(b)b.textContent="Copy record text"},1600)}).catch(show)}catch(e){show()}
}

/* ---- data loading ---- */
async function loadAll(){
  const tok=++S.token;S.scanAt=new Date();S.scanId=newId();
  ++TFRL_TOK;S.tfrList=null;scheduleTfr();S.obs={state:"none"};FA_LIVE.sig="";
  S.wx.mode="loading";S.elev={ft:null,src:""};S.place={text:"",src:""};S.faa={state:"none",surface:[],grid:null};
  const D=derived();render();mapUpdate(true);
  const L=S.loc;
  const ids=D.wxStations.map(a=>a.icao);
  const jobs=[];
  jobs.push((async()=>{
    try{
      const [mj,tj]=await Promise.all([fetchJson(awc("metar","ids="+ids.join(",")+"&format=json"),9000),fetchJson(awc("taf","ids="+ids.join(",")+"&format=json"),9000).catch(()=>[])]);
      if(tok!==S.token)return;
      const metar={},taf={},obs={};
      (Array.isArray(mj)?mj:[]).forEach(o=>{const s=o.icaoId;if(s&&o.rawOb&&!metar[s]){metar[s]=o.rawOb;obs[s]=o}});
      const tafAt={};(Array.isArray(tj)?tj:[]).forEach(o=>{const s=o.icaoId;if(s&&o.rawTAF&&!taf[s]){taf[s]=o.rawTAF;const d=o.issueTime?new Date(o.issueTime):null;if(d&&!isNaN(d))tafAt[s]=d}});
      if(!Object.keys(metar).length)throw new Error("no METAR returned");
      S.wx={mode:"live",at:new Date(),stations:ids,metar,taf,obs,tafAt,err:""};
    }catch(e){
      if(tok!==S.token)return;
      const metar={},taf={};ids.forEach(i=>{const s=sampleWx(i);metar[i]=s.metar;taf[i]=s.taf});
      S.wx={mode:"sample",at:new Date(),stations:ids,metar,taf,err:e&&e.name==="AbortError"?"timed out":"blocked or offline"};
    }
    render();
  })());
  jobs.push(loadElev());
  jobs.push((async()=>{try{const j=await fetchJson("https://api.weather.gov/points/"+L.lat.toFixed(4)+","+L.lon.toFixed(4));if(tok!==S.token)return;const r=j.properties.relativeLocation.properties;S.place={text:r.city+", "+r.state,src:"NWS"};render()}catch(e){}})());
  jobs.push((async()=>{
    try{
      const q=(svc,fields,r,geom)=>"https://services6.arcgis.com/ssFJjBXIUyZDrSYZ/arcgis/rest/services/"+svc+"/FeatureServer/0/query?where=1%3D1&geometry="+L.lon+"%2C"+L.lat+"&geometryType=esriGeometryPoint&inSR=4326&spatialRel=esriSpatialRelIntersects"+(r?"&distance="+r+"&units=esriSRUnit_Meter":"")+"&outFields="+fields+(geom?"&returnGeometry=true&outSR=4326&geometryPrecision=6":"&returnGeometry=false")+"&f=json";
      // Direct to the FAA (CORS allowed), one retry, then the backup relay /api/laanc. Errors keep their reason.
      const why=e=>e&&e.name==="AbortError"?"timed out":e&&/^HTTP /.test(e.message)?"FAA server "+e.message:e instanceof SyntaxError?"bad response":"network error";
      const faa=async(layer,svc,fields,r,geom)=>{let e1;
        for(const ms of [9000,13000]){try{const j=await fetchJson(q(svc,fields,r,geom),ms);if(!Array.isArray(j.features))throw new Error("no features");return j}catch(e){e1=e}}
        try{const j=await fetchJson("/api/laanc?layer="+layer+"&lat="+L.lat.toFixed(6)+"&lon="+L.lon.toFixed(6)+(r?"&r="+r:""),15000);if(!Array.isArray(j.features))throw new Error("no features");j.viaRelay=true;return j}
        catch(e2){const err=new Error(why(e1));err.reason=why(e1)+(e2&&/^HTTP/.test(e2.message)?"; backup relay "+e2.message:"; backup relay "+why(e2));throw err}};
      let a;try{a=await faa("airspace","Class_Airspace","CLASS,NAME,LOWER_VAL,ICAO_ID")}catch(e){if(tok!==S.token)return;S.faa={state:"error",surface:[],grid:null,cells:[],reason:e.reason||String(e.message||e),at:new Date()};render();return}
      if(tok!==S.token)return;
      const relevantAir=x=>x&&["B","C","D","E"].includes(String(x.CLASS).toUpperCase());
      if(a.features.some(f=>!f.attributes||relevantAir(f.attributes)&&faaFeet(f.attributes.LOWER_VAL)==null))throw new Error("FAA airspace lower altitude missing");
      const surface=a.features.map(f=>f.attributes).filter(x=>x.CLASS&&["B","C","D","E"].includes(String(x.CLASS).toUpperCase())&&(faaFeet(x.LOWER_VAL)!=null&&faaFeet(x.LOWER_VAL)<=0)).map(x=>({cls:String(x.CLASS).toUpperCase(),name:x.NAME||x.ICAO_ID||""}));
      // LAANC grid: every cell at this point (overlapping facility grids happen); fly by the LOWEST ceiling
      let grid=null,gridErr=false,cells=[],reason="",viaRelay=!!a.viaRelay;
      try{const g=await faa("grid","FAA_UAS_FacilityMap_Data","CEILING,UNIT,MAP_EFF,ARPT_COUNT,APT1_FAAID,APT1_NAME,APT1_LAANC,APT2_FAAID,APT2_NAME,APT2_LAANC,APT3_FAAID,APT3_NAME,APT3_LAANC,APT4_FAAID,APT4_NAME,APT4_LAANC,APT5_FAAID,APT5_NAME,APT5_LAANC,AIRSPACE_1,AIRSPACE_2,AIRSPACE_3");
        viaRelay=viaRelay||!!g.viaRelay;
        if(g.features.some(f=>!f.attributes||faaGridFeet(f.attributes.CEILING)==null))throw new Error("FAA grid ceiling missing or invalid");
        cells=g.features.map(f=>{const x=f.attributes,apts=[];for(let i=1;i<=5;i++){if(x["APT"+i+"_FAAID"])apts.push({id:x["APT"+i+"_FAAID"],name:x["APT"+i+"_NAME"]||"",laanc:x["APT"+i+"_LAANC"]===1})}
          return {ceil:faaGridFeet(x.CEILING),unit:x.UNIT||"Feet",eff:x.MAP_EFF||"",apts,air:[x.AIRSPACE_1,x.AIRSPACE_2,x.AIRSPACE_3].filter(Boolean)}}).filter(c=>isFinite(c.ceil));
        if(cells.length)grid=Math.min(...cells.map(c=>c.ceil));
      }catch(e){gridErr=true;reason=e.reason||String(e.message||e)}
      if(tok!==S.token)return;S.faa={state:"live",surface,grid,gridErr,reason,cells,viaRelay,edge:null,at:new Date()};render();
      // GPS: does anything different lie inside the accuracy circle? (one airspace query + one grid query)
      if(L.src==="gps"&&L.acc>0){
        try{
          const r=Math.min(Math.round(L.acc),2000);
          const [an,gn]=await Promise.all([faa("airspace","Class_Airspace","CLASS,NAME,LOWER_VAL",r),faa("grid","FAA_UAS_FacilityMap_Data","CEILING",r,true)]);
          if(tok!==S.token)return;
          if(!an.features||!gn.features||an.features.some(f=>!f.attributes||relevantAir(f.attributes)&&faaFeet(f.attributes.LOWER_VAL)==null)||gn.features.some(f=>!f.attributes||faaGridFeet(f.attributes.CEILING)==null))throw new Error("incomplete boundary data");
          const key=x=>x.cls+"|"+x.name;
          const near=an.features.map(f=>f.attributes).filter(x=>x.CLASS&&["B","C","D","E"].includes(String(x.CLASS).toUpperCase())&&faaFeet(x.LOWER_VAL)!=null&&faaFeet(x.LOWER_VAL)<=0).map(x=>({cls:String(x.CLASS).toUpperCase(),name:x.NAME||x.ICAO_ID||""}));
          const here=new Set(surface.map(key)),diff=near.filter(x=>!here.has(key(x)));
          const ceil=[...new Set(gn.features.map(f=>faaGridFeet(f.attributes.CEILING)).filter(n=>n!=null))].sort((a,b)=>a-b);
          const gridX=ceil.length>1||(ceil.length===1&&grid!==ceil[0])||(grid!=null&&!ceil.length);
          const cells={};gn.features.forEach(f=>{const rg=f.geometry&&f.geometry.rings&&f.geometry.rings[0],ft=faaGridFeet(f.attributes.CEILING);if(!rg||rg.length<4||!Number.isFinite(ft))return;const pts=rg.slice(0,-1),k=Math.floor(pts.reduce((t,p)=>t+p[0],0)/pts.length*120)+","+Math.floor(pts.reduce((t,p)=>t+p[1],0)/pts.length*120);cells[k]=cells[k]==null?ft:Math.min(cells[k],ft)});
          S.faa.edge={checked:true,air:diff.length?[...new Set(diff.map(x=>"Class "+x.cls+(x.name?" "+x.name:"")))].join(", "):"",grid:gridX,ceilings:ceil,gridMin:ceil.length?ceil[0]:null,cells};
        }catch(e){if(tok!==S.token)return;S.faa.edge={checked:false}}
        render();
      }
    }catch(e){if(tok!==S.token)return;S.faa={state:"error",surface:[],grid:null,cells:[],reason:String(e&&e.message||e),at:new Date()};render()}
  })());
  loadObstacles();
  await Promise.all(jobs);
}
function syncPreset(){const sel=$("#preset");if(!sel)return;const x=S.loc.src==="preset"&&PRESETS.find(z=>z.name===S.loc.label);sel.value=x?x.k:"";}
function setLoc(lat,lon,src,label,extra){coordinationScope=null;capNotice="";S.loc=Object.assign({lat,lon,acc:null,alt:null,src,label,presetElev:null},extra||{});$("#lat").value=lat.toFixed(5);$("#lon").value=lon.toFixed(5);S.wxSel=0;syncPreset();loadAll()}
function useGps(auto){
  const flight=FL.activeId;
  const st=$("#gpsmsg");
  if(!navigator.geolocation){st.textContent="This browser has no GPS access. Pick a preset or type coordinates.";return}
  st.textContent="Waiting for GPS…";
  try{navigator.geolocation.getCurrentPosition(pos=>{if(flight!==FL.activeId)return;const c=pos.coords;st.textContent="GPS fix ±"+Math.round(c.accuracy)+" m"+(c.accuracy>GPS_GOOD_M?". "+gpsAccWarn(c.accuracy).txt:"");setLoc(c.latitude,c.longitude,"gps","My position",{acc:c.accuracy,alt:c.altitude,fixAt:pos.timestamp||Date.now()})},err=>{if(flight!==FL.activeId)return;st.textContent=(auto?"Showing "+S.loc.label+" (default). ":"")+(err.code===1?"GPS is blocked or was refused here.":"No GPS fix.")+" Pick a preset, tap the map, or type coordinates."},{enableHighAccuracy:true,timeout:12000,maximumAge:0})}
  catch(e){st.textContent="GPS is not available here. Pick a preset or type coordinates."}
}


/* ---- map (Leaflet) ---- */
let MAP=null,MAPL=null,PIN=false,CHARTL=null,CHARTS=[],YOU=null;
function mapInit(){
  if(typeof L==="undefined"){$("#map").innerHTML='<p class="muted pad">The map library did not load.</p>';return}
  MAP=L.map("map",{zoomControl:true,minZoom:7,maxZoom:17,zoomSnap:0.5,attributionControl:true}).setView([S.loc.lat,S.loc.lon],12);
  L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}",{maxZoom:19,attribution:"Tiles © Esri"}).addTo(MAP);
  // FAA Phoenix Sectional (east of 116 W, 31.3 to 35.7 N), at the bottom: LA and Las Vegas sit on top where they overlap.
  const PHT=L.tileLayer("p/{z}/{x}/{y}.webp?e="+CHART.from,{tileSize:512,zoomOffset:-1,minNativeZoom:10,maxNativeZoom:12,maxZoom:17,opacity:.85,bounds:L.latLngBounds([[31.25,-116.0],[35.8,-108.7]]),errorTileUrl:"data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw=="}).addTo(MAP);
  // FAA Las Vegas Sectional (east of 118 W, north to 40 N), under the LA chart where they overlap.
  const LVT=L.tileLayer("v/{z}/{x}/{y}.webp?e="+CHART.from,{tileSize:512,zoomOffset:-1,minNativeZoom:10,maxNativeZoom:12,maxZoom:17,opacity:.85,bounds:L.latLngBounds([[35.6,-118.0],[40.13,-110.7]]),errorTileUrl:"data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw=="}).addTo(MAP);
  // Full FAA Los Angeles Sectional, cut from the FAA's own georeferenced GeoTIFF (legend, tables and Basin inset removed).
  CHARTL=L.tileLayer("l/{z}/{x}/{y}.webp?e="+CHART.from,{tileSize:512,zoomOffset:-1,minNativeZoom:10,maxNativeZoom:12,maxZoom:17,opacity:.85,bounds:L.latLngBounds([[31.99,-122.41],[36.2,-114.5]]),errorTileUrl:"data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw=="}).addTo(MAP);
  const SFT=L.tileLayer("s/{z}/{x}/{y}.webp?e="+CHART.from,{tileSize:512,zoomOffset:-1,minNativeZoom:10,maxNativeZoom:12,maxZoom:17,opacity:.85,bounds:L.latLngBounds([[36,-125],[40.35,-118]]),errorTileUrl:"data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw=="}).addTo(MAP);
  const SDT=L.tileLayer("d/{z}/{x}/{y}.webp?e="+CHART.from,{tileSize:512,zoomOffset:-1,minNativeZoom:9,maxNativeZoom:13,maxZoom:17,opacity:.85,bounds:L.latLngBounds([[32.49,-117.99],[33.62,-116.29]]),errorTileUrl:"data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw=="}).addTo(MAP);
  CHARTS=[PHT,LVT,CHARTL,SFT,SDT];
  MAP.attributionControl.addAttribution("Charts: FAA Los Angeles, San Francisco, Las Vegas and Phoenix VFR Sectionals, San Diego VFR Terminal Area Chart");
  L.control.scale({imperial:true,metric:false,position:"bottomleft"}).addTo(MAP);
  MAPL=L.layerGroup().addTo(MAP);
  MAP.createPane("ceilPane");MAP.getPane("ceilPane").style.zIndex=350;MAP.getPane("ceilPane").style.pointerEvents="none";
  $("#ceilvis").onchange=e=>setCeilLayer(e.target.checked);
  MAP.on("zoomend",ceilLegend);
  const ceilOn=()=>CEILL&&MAP.hasLayer(CEILL)&&MAP.getZoom()>=CEIL_MINZOOM;
  MAP.on("mousemove",e=>{if(!ceilOn()||PIN){if(CEILTIP){MAP.closeTooltip(CEILTIP);CEILTIP=null}return}const r=savedAt(e.latlng.lat,e.latlng.lng);if(r.k!=="ok"){if(CEILTIP){MAP.closeTooltip(CEILTIP);CEILTIP=null}return}
    CEILTIP=CEILTIP||L.tooltip({direction:"top",offset:[0,-6]});CEILTIP.setLatLng(e.latlng).setContent(r.ceil+" ft · "+esc(r.fac.map(f=>f[0]).join(", "))+" · saved");if(!MAP.hasLayer(CEILTIP))CEILTIP.addTo(MAP)});
  MAP.on("mouseout",()=>{if(CEILTIP){MAP.closeTooltip(CEILTIP);CEILTIP=null}});
  MAP.createPane("obsPane");MAP.getPane("obsPane").style.zIndex=450;MAP.getPane("obsPane").style.pointerEvents="none";
  MAP.on("click",e=>{if(PIN)return;const ob=obsHit(e.containerPoint);if(ob)obsOpen(ob)});
  MAP.on("zoomend",obsLegend);
  // small screens: the zoom buttons would cover the top of an open details box, so hide them while one is open
  MAP.on("popupopen",()=>MAP.getContainer().classList.add("popup-open"));MAP.on("popupclose",()=>MAP.getContainer().classList.remove("popup-open"));
  MAP.on("click",e=>{if(PIN||!ceilOn()||obsHit(e.containerPoint))return;L.popup({maxWidth:260}).setLatLng(e.latlng).setContent(`<div class="apop">${ceilInfoAt(e.latlng)}</div>`).openOn(MAP)});
  MAP.on("zoomend",aptLabels);aptLabels();loadAirports();
  MAP.on("click",e=>{if(!PIN)return;setPin(false);setLoc(e.latlng.lat,e.latlng.lng,"manual","Dropped pin",{pin:true,pinOk:false});$("#gpsmsg").textContent="Pin dropped. If it sits exactly on your launch spot, press Confirm pin under the map."});
  $("#pinok").onclick=()=>{if(!S.loc.pin)return;S.loc.pinOk=true;$("#gpsmsg").textContent="Pin confirmed as your launch spot.";render()};
  $("#chartop").oninput=e=>{CHARTS.forEach(c=>c.setOpacity(e.target.value/100));$("#chartopv").textContent=e.target.value+"%"};
  $("#tfrvis").onchange=e=>{S.tfrVis=e.target.checked;mapUpdate(false)};
  $("#obsvis").onchange=e=>{S.obsVis=e.target.checked;if(!S.obsVis)MAP.closePopup();obsRedraw()};
  $("#chartvis").onchange=e=>{CHARTS.forEach(c=>{if(e.target.checked)c.addTo(MAP);else MAP.removeLayer(c)})};
  $("#recenter").onclick=()=>mapUpdate(true);
  $("#pinbtn").onclick=()=>setPin(!PIN);
  faInit();
  setTimeout(()=>{MAP.invalidateSize();mapUpdate(true)},150);
  mapUpdate(true);
}
function setPin(on){PIN=on;const b=$("#pinbtn");b.setAttribute("aria-pressed",on);b.textContent=on?"Tap the map or drag the pin…":"Drop pin";$("#map").classList.toggle("pinning",on);if(MAP)mapUpdate(false)}
/* Review fix 6: GPS accuracy worse than 30 m -> amber note next to the launch point, the neighbouring LAANC cell(s) within the accuracy
   radius with their ceilings (live FAA cell shapes from the accuracy-circle query, else the saved grid), and a button to adjust the pin. */
function nbrCeilFt(key){const E=S.faa.edge;if(E&&E.checked&&E.cells&&E.cells[key]!=null)return {ft:E.cells[key],src:"live"};
  if(SAVED&&!SAVED.err){const i=key.indexOf(","),x=+key.slice(0,i)/120,y=+key.slice(i+1)/120,[w,s,e,n]=SAVED.box;if(x>=w&&x<e&&y>=s&&y<n){const v=SAVED.c[key];return v?{ft:v[0],src:"saved"}:{ft:null,src:"saved",nogrid:true}}}
  return {ft:null,src:null}}
function gpsAccHTML(where){const L=S.loc;if(L.src!=="gps")return "";const w=gpsAccWarn(L.acc);if(!w)return "";
  const dirs={N:"north",S:"south",E:"east",W:"west",NE:"northeast",NW:"northwest",SE:"southeast",SW:"southwest"};
  // compare with the cell the pin itself is in (the status already flies by the lowest cell inside the accuracy circle)
  const ownFt=S.faa.state==="live"&&!S.faa.gridErr&&S.faa.grid!=null?S.faa.grid:nbrCeilFt(Math.floor(L.lon*120)+","+Math.floor(L.lat*120)).ft;
  const nb=nearCellEdges(L.lat,L.lon,L.acc).map(c=>{const v=nbrCeilFt(c.key);
    return "The LAANC grid cell to the "+dirs[c.dir]+" is "+c.distM+" m away (inside your ±"+w.acc+" m): "+(v.ft!=null?v.ft+" ft AGL"+(ownFt!=null?(v.ft===ownFt?", the same as your pin's cell":v.ft<ownFt?", LOWER than the "+ownFt+" ft at your pin. SkyClear uses the lower value until you confirm the pin":", higher than the "+ownFt+" ft at your pin"):""):v.nogrid?"no grid":"not checked")+(v.src==="saved"?" (saved FAA data)":"")+"."});
  return `<div class="gpsacc" id="${where}GpsAcc" role="status"><b>${esc(w.txt)}</b>${nb.map(t=>`<span>${esc(t)}</span>`).join("")}<button type="button" data-pinadjust="1">Adjust pin on map</button></div>`}
function pinAdjust(){goTo("pre","map");setTimeout(()=>{setPin(true);const m=$(".mapbox");if(m)m.scrollIntoView({behavior:"smooth",block:"start"});const g=$("#gpsmsg");if(g)g.textContent="Drag the pin to your launch spot, or tap the map where you are. Then press Confirm pin."},50)}
document.addEventListener("click",e=>{if(e.target.closest("[data-pinadjust]"))pinAdjust()});
function mapUpdate(fit){
  if(!MAP)return;
  const Lc=S.loc,D=derived(),MI=1609.344,ll=[Lc.lat,Lc.lon];
  MAPL.clearLayers();
  // approximate controlled-airspace rings
  D.list.forEach(ap=>{
    if(ap.dist>S.radius+30)return;
    const ri=ringInfo(ap);
    if(ap.cls==="B"){L.circle([ap.lat,ap.lon],{radius:6*NM*MI,color:"#7b5cff",weight:2,dashArray:"6 5",fillColor:"#7b5cff",fillOpacity:.08,interactive:false}).addTo(MAPL)}
    else if(ri){const col=ap.cls==="C"?"#c04bff":"#1a9bff";L.circle([ap.lat,ap.lon],{radius:ri.r*NM*MI,color:col,weight:2,fillColor:col,fillOpacity:.1,interactive:false}).addTo(MAPL)}
    if(!AIRL&&ap.dist<=Math.max(S.radius*2.5,12)){ // fallback until the FAA airport layer has loaded
      L.marker([ap.lat,ap.lon],{interactive:true,keyboard:false,icon:L.divIcon({className:"apt",html:'<span class="apd"></span><span class="apl">'+esc(ap.id)+"</span>",iconSize:[16,16],iconAnchor:[8,8]})}).bindTooltip(esc(ap.id)+" · "+esc(ap.name)+(ap.cls?" · Class "+ap.cls:" · no tower")+" · "+fmt1(ap.dist)+" mi",{direction:"top"}).addTo(MAPL)}
  });
  // TFRs near the position (from the FAA TFR shapes)
  // TFRs: one layer per distinct shape (areas with the same shape, like a VIP's A and E rings, share one layer and one
  // button, and the box lists each area's times). Active during the planned flight: thick dashed edge with a fill; not
  // active: dotted edge, lighter fill. A "TFR" button (44 px) sits at the centre of each shape. Tapping the button or the
  // area highlights the whole shape (solid thick edge), zooms to fit it and opens the details.
  if(S.tfrVis!==false&&S.tfr&&S.tfr.matches)S.tfr.matches.forEach(t=>{
    const groups=new Map();
    t.areas.forEach(a=>{if(!a.polygon)return;const k=JSON.stringify(a.polygon.coordinates[0].filter((_,i)=>i%8===0).map(c=>[+c[0].toFixed(3),+c[1].toFixed(3)]));if(!groups.has(k))groups.set(k,[]);groups.get(k).push(a)});
    // Nested shapes (a VIP's inner core and outer ring share a centre): the smallest keeps its button at the centre,
    // a larger one with nearly the same centre puts its button at the top of its outline so both stay tappable.
    const placed=[],gl=[...groups.values()].map(areas=>({areas,b:L.geoJSON(areas[0].polygon).getBounds(),info:shapeInfo(areas[0].polygon.coordinates[0])}));
    const rn=ringNames(gl.map(g=>g.info));gl.forEach((g,i)=>{g.ring=rn[i];g.desc=tfrShapeDesc(g)});
    gl.forEach(g=>{g.others=gl.filter(o=>o!==g).map(o=>o.desc.short+" ("+areaList(o.areas)+")")});
    gl.slice().sort((x,y)=>(x.b.getNorth()-x.b.getSouth())-(y.b.getNorth()-y.b.getSouth())).forEach(g=>{const {areas,b}=g;
      let at=b.getCenter();
      if(placed.some(q=>distMi(q.lat,q.lng,at.lat,at.lng)<1))at=L.latLng(b.getNorth(),at.lng);
      placed.push(at);
      const a=areas[0],close=areas.some(x=>x.inside||x.mi<=TFR_NOTE_MI),col=close?"#ff3b3b":"#ff9a3b",act=areas.some(x=>x.activeDuringFlight);
      const base=act?{color:col,weight:3,opacity:1,dashArray:"10 6",fillColor:col,fillOpacity:close?.14:.07}:{color:col,weight:3,opacity:.9,dashArray:"3 7",fillColor:col,fillOpacity:.04};
      const lyr=L.geoJSON(a.polygon,{style:base,interactive:true}),ctr=at;
      const open=at=>{lyr.setStyle({weight:5,opacity:1,dashArray:null,fillOpacity:.18});lyr.bringToFront();
        MAP.fitBounds(lyr.getBounds(),{padding:[40,40],maxZoom:13,animate:false});
        const W=MAP.getSize().x,pop=L.popup({maxWidth:Math.min(330,W-70),minWidth:Math.min(290,W-70),maxHeight:Math.max(240,MAP.getSize().y-80)});
        g.refresh=()=>{gl.forEach(o=>o.desc=tfrShapeDesc(o));gl.forEach(o=>{o.others=gl.filter(q=>q!==o).map(q=>q.desc.short+" ("+areaList(q.areas)+")")});if(MAP.hasLayer(pop))pop.setContent(tfrPopup(t,areas,g))};
        gl.forEach(o=>o.desc=tfrShapeDesc(o));gl.forEach(o=>{o.others=gl.filter(q=>q!==o).map(q=>q.desc.short+" ("+areaList(q.areas)+")")});
        pop.setLatLng(at||ctr).setContent(tfrPopup(t,areas,g)).on("remove",()=>lyr.setStyle(base)).openOn(MAP)};
      lyr.on("click",e=>{L.DomEvent.stopPropagation(e);const ob=obsHit(e.containerPoint);if(ob){obsOpen(ob);return}open(e.latlng)});
      lyr.bindTooltip("TFR "+esc(t.notamId)+" · "+esc(tfrName(t))+" · "+esc(areas.map(x=>x.name).filter(Boolean).join(" + "))+" · tap to show the area",{sticky:true}).addTo(MAPL);
      L.marker(ctr,{keyboard:true,title:"TFR "+t.notamId+" "+areas.map(x=>x.name).filter(Boolean).join(" and "),icon:L.divIcon({className:"tfrbtn"+(act?"":" tfr-off")+(close?"":" tfr-far"),html:'<span>TFR</span>',iconSize:[44,44],iconAnchor:[22,22]})})
        .on("click",e=>{L.DomEvent.stopPropagation(e);open(null)})
        .on("add",function(){const el=this.getElement();if(el)el.addEventListener("keydown",k=>{if(k.key==="Enter"||k.key===" "){k.preventDefault();k.stopPropagation();open(null)}})}).addTo(MAPL);
    });
  });
  // search radius
  L.circle(ll,{radius:S.radius*MI,color:"#0a7d4d",weight:2,dashArray:"2 6",fill:false,interactive:false}).addTo(MAPL);
  if(S.loc.acc)L.circle(ll,{radius:S.loc.acc,color:"#1f6fe5",weight:1,fillColor:"#1f6fe5",fillOpacity:.15,interactive:false}).addTo(MAPL);
  L.circleMarker(ll,{radius:8,color:"#fff",weight:3,fillColor:"#12b76a",fillOpacity:1,interactive:false}).addTo(MAPL);
  if(PIN)L.marker(ll,{draggable:true,keyboard:false,title:"Drag to your launch spot",icon:L.divIcon({className:"pindrag",html:"<i></i>",iconSize:[44,44],iconAnchor:[22,22]})})
    .on("dragend",e=>{const p=e.target.getLatLng();setPin(false);setLoc(p.lat,p.lng,"manual","Dropped pin",{pin:true,pinOk:false});$("#gpsmsg").textContent="Pin moved. If it sits exactly on your launch spot, press Confirm pin under the map."}).addTo(MAPL);
  else L.circleMarker(ll,{radius:22,stroke:false,fillColor:"#12b76a",fillOpacity:.001,className:"pintap"}).bindTooltip("You · tap for details").bindPopup(pinPopup,{maxWidth:280}).addTo(MAPL);
  if(fit){const dy=S.radius*1.15/69.0,dx=dy/Math.cos(toRad(Lc.lat));MAP.fitBounds([[Lc.lat-dy,Lc.lon-dx],[Lc.lat+dy,Lc.lon+dx]],{animate:false,maxZoom:15})}
}
/* ---- Phase 1 map details (Ky's Phase 1 design, 2026-12-01): tap your pin or a TFR for what applies there.
   Read-only: these boxes show what the checks already found; they never change the call. ---- */
function ceilHereTxt(CS){
  if(!LAST.controlled)return CS.k==="checking"?"Checking…":"400 ft AGL (Part 107 limit; no controlled airspace at the surface)";
  return CS.k==="checking"?"Checking…":CS.k==="ok"?CS.ft+" ft AGL (live FAA data)":CS.k==="saved"?CS.ft+" ft AGL (saved FAA data, confirm in your LAANC app)":CS.k==="zero"?"0 ft: no automatic LAANC here":CS.k==="nogrid"?"No UAS Facility Map grid here":"Not confirmed";
}
function pinPopup(){
  const C=LAST.C||[],row=id=>C.find(c=>c.id===id),cl=row("class"),au=row("laanc"),tf=row("tfr"),CS=ceilState(LAST.controlled);
  const li=(k,v)=>`<div class="pp"><span>${k}</span><b>${v}</b></div>`;
  return `<div class="ppop"><div class="pph">Your position</div><div class="ppc">${S.loc.lat.toFixed(5)}, ${S.loc.lon.toFixed(5)}</div>
   ${li("Airspace",esc(cl?cl.value:"Checking…"))}${li("LAANC ceiling",esc(ceilHereTxt(CS)))}${au?li("Authorization",esc(au.value)):""}${li("TFRs",esc(tf?tf.value:"Checking…"))}${li("Obstacles",esc(obsSummaryLine()))}
   <div class="ppn">From the same checks as the banner. Advisory only.</div></div>`;
}
// "Area B and Area F"
const areaList=areas=>{const n=areas.map(x=>x.name).filter(Boolean);return n.length?n.join(n.length===2?" and ":", "):"one area"};
// Nearest town to a point from the National Weather Service (same API as the place name), cached per rounded point.
const PLACES=new Map();
function placeNear(lat,lon,then){const k=lat.toFixed(2)+","+lon.toFixed(2);if(PLACES.has(k)){const v=PLACES.get(k);return v&&v.then?null:v}
  PLACES.set(k,fetch("https://api.weather.gov/points/"+lat.toFixed(4)+","+lon.toFixed(4)).then(r=>r.ok?r.json():null).then(j=>{const r=j&&j.properties&&j.properties.relativeLocation&&j.properties.relativeLocation.properties;PLACES.set(k,r?{city:r.city+", "+r.state,mi:(r.distance&&r.distance.value||0)/1609.344}:false);if(then)then()}).catch(()=>{PLACES.set(k,false)}));return null}
// Where a TFR shape is, in plain words: ring or area, inner/outer, around which airport, how far it reaches.
function tfrShapeDesc(g){
  const I=g.info||{},kind=I.circle?"ring":"area",nm=r=>Math.round(r/1.15078),ap=I.lat!=null?around(I.lat,I.lon)[0]:null;
  const at=ap&&ap.dist<=2,apTxt=ap?esc(ap.id)+" ("+esc(niceAptName?niceAptName(ap.name):ap.name)+")":"";
  const town=!at&&I.lat!=null?placeNear(I.lat,I.lon,()=>g.refresh&&g.refresh()):null;
  const where=!ap?"":at?"around "+apTxt:town?"centered near "+esc(town.city)+(town.mi>=2?" (about "+Math.round(town.mi)+" mi away)":""):"centered about "+fmt1(ap.dist)+" mi "+compass16(bearing(ap.lat,ap.lon,I.lat,I.lon))+" of "+apTxt;
  const size=I.circle?"reaching about "+Math.round(I.rMi)+" mi ("+nm(I.rMi)+" NM) from "+(at?"the airport":"its center"):I.maxMi?"roughly "+Math.round(I.maxMi*2)+" mi across":"";
  const name=(g.ring?g.ring+" ":"")+kind;
  return {kind,at,ap,short:"the "+name+" "+where,long:"the "+name+" "+where+(size?", "+size:"")};
}
// Local time, e.g. "Fri, Dec 4, 1:30 PM"
const tLocal=d=>d.toLocaleString([], {weekday:"short",month:"short",day:"numeric",hour:"numeric",minute:"2-digit"});
function whenTxt(x){
  const s=x.schedule||{},f=s.from?new Date(s.from):null,to=s.to?new Date(s.to):null;
  if(s.daily){const z=hm=>{const [h,m]=hm.split(":").map(Number),d=new Date();d.setUTCHours(h,m,0,0);return d.toLocaleTimeString([], {hour:"numeric",minute:"2-digit"})};
    const [sh,sm]=s.daily.start.split(":").map(Number),[eh,em]=s.daily.end.split(":").map(Number);let dm=(eh*60+em)-(sh*60+sm);if(dm<=0)dm+=1440;
    return "Every day "+z(s.daily.start)+" to "+z(s.daily.end)+" ("+durTxt(dm*60000)+")"+(f?", from "+f.toLocaleDateString([], {month:"short",day:"numeric"}):"")+(to?" to "+to.toLocaleDateString([], {month:"short",day:"numeric"}):" until further notice")}
  if(f&&to){const same=f.toDateString()===to.toDateString();return tLocal(f)+" to "+(same?to.toLocaleTimeString([], {hour:"numeric",minute:"2-digit"}):tLocal(to))+" ("+durTxt(to-f)+")"}
  if(f)return "From "+tLocal(f)+" until further notice";
  if(!f&&!to)return "In effect now, until further notice (no end time listed)";
  return "Until "+tLocal(to)+" (start time not listed)";
}
function tfrPopup(t,areas,g){
  if(!Array.isArray(areas))areas=[areas];g=g||{desc:{kind:"area",long:"",at:false},others:[]};
  const a=areas[0],T=tfrPlainTitle(tfrName(t),t.type),D=g.desc,act=areas.some(x=>x.activeDuringFlight),inside=areas.some(x=>x.inside);
  const nexts=areas.map(x=>x.nextStart).filter(Boolean).sort(),nx=nexts[0]?new Date(nexts[0]):null;
  const low=a.lower,lowAgl=low?(low.ref==="AGL"?low.ft:low.ref==="MSL"&&groundElev().ft!=null?low.ft-groundElev().ft:0):0;
  const altTxtPlain=`From ${a.lower&&a.lower.ft===0&&a.lower.ref==="AGL"?"the surface":esc(altTxt(a.lower))} up to ${esc(altTxt(a.upper))}. `+(lowAgl<=400?"That covers every altitude a drone can fly here.":"It starts above drone altitude (400 ft above the ground).");
  const why=T.vip&&T.place?(D.at?`For a VIP visit, a ring centered on an airport usually protects the VIP's landing and takeoff there, on the way to ${esc(T.place)}.`:`For a VIP visit, a ring away from the airport usually covers the visit site in or near ${esc(T.place)}.`):"";
  const row=(k,v)=>`<div class="tx"><span>${k}</span><div>${v}</div></div>`;
  return `<div class="ppop tfrx"><div class="pph">TFR ${esc(t.notamId)}</div><div class="ppc">${esc(T.text)}${T.vip?"":" · "+esc(String(t.type||"").toLowerCase())}</div>
   <div class="txstat ${act?"tx-on":"tx-off"}">${act?"<b>ACTIVE during your planned flight.</b> Don't fly in it unless the TFR allows your operation.":"Not active during your planned flight."+(nx?" Next: <b>"+esc(tLocal(nx))+"</b> (in "+durTxt(nx-Date.now())+").":"")}</div>
   ${row("This "+D.kind,esc(D.long.replace(/^the /,"The "))+".")}
   ${why?row("Why here",why):""}
   ${row("When",areas.map(x=>`<div class="txw">${esc(whenTxt(x))}${areas.length>1&&x.name?` <small>(FAA ${esc(x.name)})</small>`:""}</div>`).join(""))}
   ${row("Altitudes",altTxtPlain)}
   ${row("You",inside?"<b>You are inside this "+D.kind+".</b>":"About "+a.mi+" mi outside it.")}
   ${row("FAA areas",areas.length>1?`The FAA lists this ${D.kind} as ${esc(areaList(areas))}: the same ${D.kind}, used at ${areas.length} different times.`:`The FAA calls this ${D.kind} ${esc(areaList(areas))}. A TFR can have several areas, each with its own shape and times.`)}
   ${g.others&&g.others.length?row("Rest of this TFR",esc(g.others.join("; ").replace(/^t/,"T"))+". Tap their TFR buttons for details."):""}
   <div class="ppn"><a href="${esc(t.link)}" target="_blank" rel="noopener">Read the full notice on tfr.faa.gov ↗</a> Check it before you fly.</div></div>`;
}
function aroundHereTiles(){
  const T=S.tfr,CS=ceilState(LAST.controlled);let tv,td;
  if(!T||T.state==="none"){tv="Checking…";td="Reading the FAA TFR list."}
  else if(T.state==="error"){tv="Not checked";td=T.skipped?esc(T.reason):"The FAA TFR data couldn't be loaded. Check tfr.faa.gov."}
  else{const ins=T.matches.filter(m=>m.inside),n5=T.matches.filter(m=>!m.inside&&m.mi<=TFR_NOTE_MI),n10=T.matches.filter(m=>!m.inside&&m.mi>TFR_NOTE_MI);
    tv=ins.length?"Inside "+ins.length:n5.length?n5.length+" within "+TFR_NOTE_MI+" mi":n10.length?n10.length+" within "+TFR_AWARE_MI+" mi":"None found";
    td=(T.matches.length?"Nearest: "+esc(tfrName(T.matches[0]))+(T.matches[0].inside?", you are inside":", "+T.matches[0].mi+" mi")+". ":"No TFRs found in our data within "+TFR_AWARE_MI+" mi. ")+esc(tfrUpdated(T))+(tfrIsStale(T)?" · STALE":"")+". Tap a TFR on the map for details."}
  const tile=(l,v,d)=>`<div class="tile"><div class="tl">${l}</div><div class="tv">${v}</div><div class="td">${d}</div></div>`;
  return `<h3 class="ath">At this point</h3><div class="tiles">${tile("TFRs",esc(tv),td)}${tile("Ceiling here",esc(ceilHereTxt(CS)),LAST.controlled?"From the FAA UAS Facility Map. LAANC authorization is still required.":"Outside controlled airspace the Part 107 400 ft limit applies.")}${obsTile()}</div>`;
}
/* ---- Obstacles on the map (Phase 1 step 2). Data: data/dof (tools/dof/make_dof.py), one file per 0.25° square,
   only the squares near the pin are downloaded. Ky's decisions: a note only, never changes the call; the count and
   list follow the Around you radius (3/5/10 mi). Drawn on a canvas layer from zoom OBS_MINZOOM; taps are matched to
   the nearest triangle (and win over a TFR or ceiling square underneath). ---- */
const OBS_MINZOOM=12,OBS_CYCLE_DAYS=70; // FAA cycle is 56 days; allow for publication lag before calling it old
let OBS_IDX=null,OBS_TOK=0,OBSL=null,OBSSEL=null;const OBS_CELLS=new Map();
async function obsIndex(){if(!OBS_IDX)OBS_IDX=fetch("data/dof/index.json").then(r=>{if(!r.ok)throw new Error("obstacle index HTTP "+r.status);return r.json()}).catch(e=>{OBS_IDX=null;throw e});return OBS_IDX}
function obsCurrencyDate(idx){const m=String(idx&&idx.currency||"").match(/^(\d\d)\/(\d\d)\/(\d\d)$/);return m?new Date(2000+ +m[3],+m[1]-1,+m[2]):null}
async function loadObstacles(){
  const tok=++OBS_TOK,L=S.loc,r=S.radius;
  try{
    const idx=await obsIndex();const [a,b,c,d]=idx.box;
    if(L.lat<a||L.lat>b||L.lon<c||L.lon>d){if(tok===OBS_TOK){S.obs={state:"outside",currency:idx.currency};render();obsRedraw()}return}
    const dy=(r+0.5)/69,dx=dy/Math.cos(L.lat*Math.PI/180),keys=[],have=new Set(idx.cells);
    for(let y=Math.floor((L.lat-dy)*4);y<=Math.floor((L.lat+dy)*4);y++)for(let x=Math.floor((L.lon-dx)*4);x<=Math.floor((L.lon+dx)*4);x++){const k=y+"_"+x;if(have.has(k))keys.push(k)}
    await Promise.all(keys.filter(k=>!OBS_CELLS.has(k)).map(k=>fetch("data/dof/c/"+k+".json").then(x=>{if(!x.ok)throw new Error("obstacle data HTTP "+x.status);return x.json()}).then(j=>OBS_CELLS.set(k,j))));
    if(tok!==OBS_TOK)return;
    const rows=[].concat(...keys.map(k=>OBS_CELLS.get(k)||[]));
    S.obs={state:"live",list:obsNear(rows,idx.types,L.lat,L.lon,r),r,currency:idx.currency,at:obsCurrencyDate(idx)};
  }catch(e){if(tok!==OBS_TOK)return;S.obs={state:"error",reason:String(e&&e.message||e)}}
  render();obsRedraw();
}
const obsOld=O=>O&&O.at&&(Date.now()-O.at.getTime())/86400000>OBS_CYCLE_DAYS;
const obsOn=()=>S.obsVis!==false;
function obsRedraw(){if(!MAP)return;if(!OBSL)OBSL=makeObsLayer();if(obsOn()){if(!MAP.hasLayer(OBSL))OBSL.addTo(MAP);OBSL.redraw()}else if(MAP.hasLayer(OBSL))MAP.removeLayer(OBSL);obsLegend()}
function makeObsLayer(){
  const Layer=L.GridLayer.extend({createTile(coords){
    const t=document.createElement("canvas"),sz=this.getTileSize();t.width=sz.x;t.height=sz.y;
    const O=S.obs;if(!O||O.state!=="live"||coords.z<OBS_MINZOOM)return t;
    const g=t.getContext("2d"),o=coords.scaleBy(sz);
    for(const ob of O.list){const p=MAP.project([ob.lat,ob.lon],coords.z).subtract(o);if(p.x<-12||p.y<-12||p.x>sz.x+12||p.y>sz.y+12)continue;
      const h=ob.agl>=200?9:7; // taller ones a little bigger
      g.beginPath();g.moveTo(p.x,p.y-h);g.lineTo(p.x+h*.9,p.y+h*.7);g.lineTo(p.x-h*.9,p.y+h*.7);g.closePath();
      g.fillStyle="#1b2230";g.fill();g.lineWidth=1.6;g.strokeStyle="#ffffff";g.stroke()}
    return t;}});
  return new Layer({pane:"obsPane",tileSize:256,minZoom:OBS_MINZOOM,maxZoom:18,updateWhenZooming:false});
}
// Nearest obstacle triangle within 16 px of a map tap, or null.
function obsHit(cp){
  const O=S.obs;if(!MAP||!obsOn()||!O||O.state!=="live"||MAP.getZoom()<OBS_MINZOOM)return null;
  let best=null,bd=16;for(const ob of O.list){const p=MAP.latLngToContainerPoint([ob.lat,ob.lon]),d=p.distanceTo(cp);if(d<bd){bd=d;best=ob}}
  return best;
}
function obsPopup(ob){
  const li=(k,v)=>`<div class="pp"><span>${k}</span><b>${v}</b></div>`;
  return `<div class="ppop"><div class="pph">Obstacle · ${esc(ob.type)}</div><div class="ppc">${ob.lat.toFixed(5)}, ${ob.lon.toFixed(5)}${ob.qty>1?" · "+ob.qty+" structures":""}</div>
   ${li("Height",ob.agl.toLocaleString()+" ft AGL ("+ob.amsl.toLocaleString()+" ft MSL)")}${li("Distance",fmt1(ob.mi)+" mi "+compass16(ob.brg)+" of your position")}
   ${li("Lighting",esc(OBS_LIGHT[ob.lt]||"not listed"))}${li("FAA status",ob.ver?"verified":"not verified")}${li("Position accuracy",ob.acc?"±"+ob.acc.toLocaleString()+" ft":"unknown")}
   <div class="ppn">FAA Digital Obstacle File, current ${esc(S.obs.currency||"")}. Trees and most cranes aren't in the file. Advisory only.</div></div>`;
}
function obsOpen(ob,ll){
  if(OBSSEL)MAP.removeLayer(OBSSEL);
  OBSSEL=L.circleMarker([ob.lat,ob.lon],{radius:13,color:"#1f8bff",weight:3,fill:false,interactive:false}).addTo(MAP);
  L.popup({maxWidth:290}).setLatLng([ob.lat,ob.lon]).setContent(obsPopup(ob)).on("remove",()=>{if(OBSSEL){MAP.removeLayer(OBSSEL);OBSSEL=null}}).openOn(MAP);
}
function obsLegend(){const el=$("#obslegend");if(!el)return;const on=obsOn()&&MAP;el.hidden=!on;if(!on)return;
  const O=S.obs;el.innerHTML=`<span><i class="lg-obs"></i>Obstacle (FAA Digital Obstacle File${O&&O.currency?", current "+esc(O.currency):""})</span><span>${MAP.getZoom()<OBS_MINZOOM?"<b>Zoom in to see obstacles.</b> ":""}Tap a triangle for its type and height. Trees and most cranes aren't included.</span>`}
function obsSummaryLine(){const O=S.obs;if(!O||O.state==="none")return "Checking…";if(O.state==="error")return "Not loaded";if(O.state==="outside")return "Outside SkyClear's obstacle data";
  const s=obsSummary(O.list);return s.count?s.count+" within "+O.r+" mi · tallest "+s.tallest.agl+" ft AGL ("+s.tallest.type+")":"None in the FAA file within "+O.r+" mi"}
function obsTile(){
  const O=S.obs,tile=(v,d)=>`<div class="tile"><div class="tl">Obstacles</div><div class="tv">${v}</div><div class="td">${d}</div></div>`;
  if(!O||O.state==="none")return tile("Checking…","Reading the FAA obstacle file.");
  if(O.state==="error")return tile("Not loaded","SkyClear couldn't load its obstacle data ("+esc(O.reason)+"). Look around the launch site.");
  if(O.state==="outside")return tile("Not covered","This spot is outside SkyClear's obstacle data (the chart area). Look around the launch site.");
  const s=obsSummary(O.list);
  return tile(s.count?s.count+" within "+O.r+" mi":"None within "+O.r+" mi",(s.count?"Tallest: "+s.tallest.agl+" ft AGL "+esc(s.tallest.type)+", "+fmt1(s.tallest.mi)+" mi "+compass16(s.tallest.brg)+". Nearest: "+esc(s.nearest.type)+", "+s.nearest.agl+" ft AGL, "+fmt1(s.nearest.mi)+" mi. ":"")+"Trees and cranes are not in the FAA file. "+(obsOld(O)?`<b class="age-stale">FAA file dated ${esc(O.currency)} is older than its 56-day cycle.</b>`:"FAA file current "+esc(O.currency)+".")+" A note only; it doesn't change the call.");
}
function obsBannerNote(){const O=S.obs;if(!O||O.state!=="live")return null;const s=obsSummary(O.list);if(!s.count)return null;
  return {count:s.count,r:O.r,agl:s.tallest.agl,type:s.tallest.type,mi:fmt1(s.tallest.mi),dir:compass16(s.tallest.brg)}}
function mapSize(){if(MAP)setTimeout(()=>MAP.invalidateSize(),50)}

/* ---- airports on the map: every public-use airport, click/tap for details ----
   Source: FAA airport data (US_Airport layer, same FAA ArcGIS org as the airspace layers).
   Frequencies: SkyClear's chart list (tower, ground, ATIS, approach) for the airports it has;
   otherwise the FAA Services/Frequencies layers, which carry weather and ATIS frequencies only.
   Tower and CTAF frequencies are never guessed: the popup points to the Chart Supplement. */
const FAA_ARC="https://services6.arcgis.com/ssFJjBXIUyZDrSYZ/arcgis/rest/services/";
let AIRL=null,APTS=[],APTS_OK=false;const APT_INFO={};
const FREQNAME={"ATIS":"ATIS","ATIS-ARR":"ATIS arrival","ATIS-DEP":"ATIS departure","ASOS":"ASOS weather","AWOS1":"AWOS weather","AWOS2":"AWOS weather","AWOS3":"AWOS weather","AWOS3P":"AWOS weather","AWOS3PT":"AWOS weather","AWOS3T":"AWOS weather","AWOSAV":"AWOS weather","FSS":"Flight Service","RCAG":"Center (RCAG)","RCOM":"Flight Service (RCO)","TWEB":"TWEB"};
async function loadAirports(){
  // Every public-use airport in SkyClear's list (FAA NASR + the chart list); no extra network request.
  APTS=AIRPORTS.map(x=>({gid:null,id:x.id,icao:x.icao,name:x.name,city:x.city||"",elev:x.elev!=null?x.elev:null,mil:null,lat:x.lat,lon:x.lon,loc:x}));
  APTS_OK=true;drawAirports();
}
function drawAirports(){
  if(!MAP)return;if(AIRL)AIRL.clearLayers();else AIRL=L.layerGroup().addTo(MAP);
  APTS.forEach(a=>{
    const cls=a.loc&&a.loc.cls?" · Class "+a.loc.cls:"";
    L.marker([a.lat,a.lon],{keyboard:false,title:a.id+" "+a.name,icon:L.divIcon({className:"apt",html:'<span class="apd"></span><span class="apl">'+esc(a.id)+"</span>",iconSize:[16,16],iconAnchor:[8,8]})})
      .bindTooltip(esc(a.id)+" · "+esc(a.name)+cls+" · click for details",{direction:"top"})
      .bindPopup(()=>aptPopup(a),{maxWidth:Math.max(200,Math.min(320,MAP.getSize().x-110)),minWidth:Math.max(200,Math.min(240,MAP.getSize().x-110)),autoPanPaddingTopLeft:[52,10],autoPanPaddingBottomRight:[10,10]})
      .on("popupopen",e=>aptDetails(a,e.popup))
      .addTo(AIRL);
  });
  mapUpdate(false); // drop the fallback markers drawn before the FAA list arrived
}
function aptPopup(a){
  const L0=S.loc,d=distMi(L0.lat,L0.lon,a.lat,a.lon),brg=compass(bearing(L0.lat,L0.lon,a.lat,a.lon)),loc=a.loc,I=APT_INFO[a.id]||{};
  const r=(k,v)=>`<tr><th>${k}</th><td>${v}</td></tr>`;
  let rows=r("Distance",fmt1(d)+" mi "+brg+" of you <small>("+fmt1(d/NM)+" NM)</small>");
  rows+=r("Field elevation",a.elev!=null?Math.round(a.elev)+" ft MSL":"<span class=\"unk\">not confirmed</span>");
  rows+=r("Airspace at field",I.cls===undefined?"<span class=\"muted\">checking FAA layer…</span>":I.cls===null?"<span class=\"unk\">not checked (FAA layer unavailable)</span>":esc(I.cls));
  const nl="<span class=\"muted\">not listed</span>";
  if(loc&&loc.twr){
    rows+=r("Tower hours",esc(loc.hrs||"not listed"))+r("Tower",esc(loc.twr))+r("Ground",loc.gnd?esc(loc.gnd):nl)+(loc.cd?r("Clearance",esc(loc.cd)):"")+r("ATIS",loc.atis?esc(loc.atis):nl)+(loc.app?r("Approach",esc(loc.app)):"")+(loc.ctaf?r("CTAF",esc(loc.ctaf)+(loc.hrs&&loc.hrs!=="Continuous"?" <small>when the tower is closed</small>":"")):"");
  }else if(loc){
    rows+=r("Tower","<span class=\"muted\">none (non-towered)</span>")+r("CTAF",loc.ctaf?esc(loc.ctaf):nl)+(loc.unicom?r("UNICOM",esc(loc.unicom)):"");
  }
  if(loc)rows+=r("Weather station",loc.wx?esc(loc.wx):nl)+(loc.clsHrs?r("Airspace hours",esc(loc.clsHrs)):"");
  const src=loc?(loc.src==="chart"?"Frequencies: "+esc(CHART.name)+" ("+esc(CHART.from)+" to "+esc(CHART.to)+").":"Frequencies and airport data: FAA NASR, effective "+esc(typeof NASR_EFF!=="undefined"?NASR_EFF:"n/a")+"."):"";
  const links=[a.icao?`<a href="https://aviationweather.gov/data/metar/?ids=${encodeURIComponent(a.icao)}" target="_blank" rel="noopener">METAR / TAF ↗</a>`:"",`<a href="https://www.faa.gov/air_traffic/flight_info/aeronav/digital_products/dafd/" target="_blank" rel="noopener">Chart Supplement ↗</a>`].filter(Boolean).join(" · ");
  return `<div class="apop"><div class="aph"><b>${esc(a.id)}</b>${a.icao&&a.icao!==a.id?` <small>${esc(a.icao)}</small>`:""} ${loc?classPill(loc):""}</div><div class="apn">${esc(a.name)}${a.city?` <small>· ${esc(a.city.replace(/\b\w+/g,w=>w[0]+w.slice(1).toLowerCase()))}</small>`:""}${a.mil&&a.mil!=="CIVIL"?` <small>· ${esc(a.mil.toLowerCase())}</small>`:""}</div><table>${rows}</table><div class="apl2">${links}</div><div class="aps">${src} Check the Chart Supplement before contacting a facility.</div></div>`;
}
async function aptDetails(a,popup){
  const I=APT_INFO[a.id]=APT_INFO[a.id]||{},refresh=()=>{if(popup.isOpen())popup.setContent(aptPopup(a))};
  const jobs=[];
  if(I.cls===undefined)jobs.push((async()=>{try{
    const j=await fetchJson(FAA_ARC+"Class_Airspace/FeatureServer/0/query?where=1%3D1&geometry="+a.lon+"%2C"+a.lat+"&geometryType=esriGeometryPoint&inSR=4326&spatialRel=esriSpatialRelIntersects&outFields=CLASS,NAME,LOWER_VAL&returnGeometry=false&f=json",9000);
    if(!j.features)throw 0;
    const s=[...new Set(j.features.map(f=>f.attributes).filter(x=>x.CLASS&&["B","C","D","E"].includes(String(x.CLASS).toUpperCase())&&Number(x.LOWER_VAL)<=0).map(x=>"Class "+String(x.CLASS).toUpperCase()+(x.NAME?" ("+x.NAME+")":"")))];
    I.cls=s.length?s.join(", "):"Class G at the surface (no controlled surface area)";
  }catch(e){I.cls=null}refresh()})());
  if(false)jobs.push((async()=>{try{
    if(!a.gid){I.freq=[];return refresh()}
    const sv=await fetchJson(FAA_ARC+"Services/FeatureServer/0/query?where="+encodeURIComponent("REF_ID='"+a.gid+"'")+"&outFields=GLOBAL_ID,TYPE_CODE,WKHR_CODE,WKHR_RMK&f=json",9000);
    if(!sv.features)throw 0;
    const svc=sv.features.map(f=>f.attributes);
    if(!svc.length){I.freq=[];return refresh()}
    const fr=await fetchJson(FAA_ARC+"Frequencies/FeatureServer/0/query?where="+encodeURIComponent("SERVICE_ID IN ("+svc.map(s=>"'"+s.GLOBAL_ID+"'").join(",")+")")+"&outFields=SERVICE_ID,FREQ_TRANS&f=json",9000);
    if(!fr.features)throw 0;
    I.freq=svc.map(s=>{const f=fr.features.map(x=>x.attributes).filter(x=>x.SERVICE_ID===s.GLOBAL_ID).map(x=>x.FREQ_TRANS).filter(x=>x!=null).map(x=>String(+Number(x).toFixed(3)));if(!f.length)return null;
      const hrs=s.WKHR_CODE==="H24"?" (24 h)":s.WKHR_RMK?" ("+s.WKHR_RMK+")":"";return (FREQNAME[s.TYPE_CODE]||s.TYPE_CODE)+": "+f.join(", ")+hrs}).filter(Boolean);
  }catch(e){I.freq=null}refresh()})());
  await Promise.all(jobs);
}
function aptLabels(){if(MAP)$("#map").classList.toggle("apt-nolabel",MAP.getZoom()<9)}

/* ---- Saved FAA ceiling data (data/uasfm_ca_lv.json) ----
   Ky's export of the FAA UAS FacilityMap Data, compressed by tools/build_uasfm.py.
   Grid squares are 1/120 degree; key = floor(lon*120)+","+floor(lat*120); value = [ceilingFt, facIdx...].
   Coverage is the export's rectangle (computed from the data on load); outside it = not confirmed.
   Use: the LIVE FAA lookup comes first. Saved data is the fallback (amber) and a cross-check:
   if both exist and differ, the LOWER ceiling is used with a mismatch note. Never called live. */
const SAVED_URL="data/uasfm_ca_lv.json",SAVED_MAX_DAYS=30;
let SAVED=null; // {eff:Date, effTxt, fac, c, box:[w,s,e,n], src:"shipped"|"device", at} or {err}
function savedFrom(j,src){
  if(!j||j.cell!==120||!j.c||!j.fac)throw new Error("unexpected file");
  let w=1e9,s=1e9,e=-1e9,n=-1e9;for(const k in j.c){const i=k.indexOf(","),x=+k.slice(0,i),y=+k.slice(i+1);if(x<w)w=x;if(y<s)s=y;if(x>e)e=x;if(y>n)n=y}
  const effTxt=Array.isArray(j.mapEff)?j.mapEff.join(", "):String(j.mapEff||"");const m=/^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(effTxt);
  return {eff:m?new Date(+m[3],+m[1]-1,+m[2]):null,effTxt,fac:j.fac,c:j.c,box:[w/120,s/120,(e+1)/120,(n+1)/120],src,at:j.refreshedAt?new Date(j.refreshedAt):null};
}
/* Two copies can exist: the file shipped with the app, and one the Refresh button built on this device (Store.KEYS.uasfm).
   The device copy is used when its FAA map date is the same or newer; a newer shipped file wins after you redeploy. */
async function loadSaved(){
  let ship=null,err="";
  try{ship=savedFrom(await fetchJson(SAVED_URL,15000),"shipped")}catch(e){err=String(e&&e.message||e)}
  let dev=null;try{const d=Store.json(Store.KEYS.uasfm,null);if(d)dev=savedFrom(d,"device")}catch(e){dev=null}
  const t=o=>o&&o.eff?o.eff.getTime():0;
  SAVED=dev&&(!ship||t(dev)>=t(ship))?dev:ship||{err};
  render();if(CEILL&&MAP&&MAP.hasLayer(CEILL))CEILL.redraw();
}
function savedAt(lat,lon){
  if(!SAVED)return {k:"loading"};if(SAVED.err)return {k:"error"};
  const [w,s,e,n]=SAVED.box;if(lon<w||lon>=e||lat<s||lat>=n)return {k:"outside"};
  const v=SAVED.c[Math.floor(lon*120)+","+Math.floor(lat*120)];if(!v)return {k:"nogrid"};
  return {k:"ok",ceil:v[0],fac:v.slice(1).map(i=>SAVED.fac[i]||["?",""])};
}
const savedAgeDays=()=>SAVED&&SAVED.eff?Math.floor((Date.now()-SAVED.eff.getTime())/86400000):null;
const savedTag=()=>"saved FAA data effective "+(SAVED&&SAVED.effTxt||"unknown");
const facTxt=f=>f.map(x=>x[0]+(x[1]?" "+x[1]:"")).join("; ");

/* ---- Refresh the saved ceiling data on this device (Ky, 2026-12-08) ----
   Pages through the FAA UAS Facility Map service for the saved data's rectangle (2,000 squares per call), rebuilds the grid with
   the same rules as tools/build_uasfm.py (core.js uasfm*), checks it, then keeps it in Store.KEYS.uasfm. Only this device changes;
   to update the file every device gets, run tools/build_uasfm.py and deploy. A failed or odd-looking refresh changes nothing. */
const UASFM_BOX=[-124.367,32.517,-114.467,42.1];
const UASFM_FIELDS=[["CEILING","MAP_EFF"].concat([1,2,3,4,5].flatMap(i=>["APT"+i+"_ICAO","APT"+i+"_FAAID","APT"+i+"_NAME"])).join(","),
  ["CEILING","MAP_EFF"].concat([1,2,3,4,5].flatMap(i=>["APT"+i+"_FAAID","APT"+i+"_NAME"])).join(",")];
let REF={state:"idle",msg:""};
function savedRefreshHTML(){const run=REF.state==="running";
  return `<span class="uasfmref"><button type="button" class="elevretry" data-uasfmrefresh="1" title="Downloads the FAA grid for California and Nevada (several MB). Use Wi-Fi if you can."${run?" disabled":""}>${run?"Refreshing…":"Refresh ceiling data"}</button><span class="uasfmmsg" role="status" data-uasfmmsg>${esc(REF.msg||"")}</span></span>`}
function refPaint(){
  document.querySelectorAll("[data-uasfmmsg]").forEach(el=>{el.textContent=REF.msg||""});
  document.querySelectorAll("[data-uasfmrefresh]").forEach(b=>{const run=REF.state==="running";b.disabled=run;b.textContent=run?"Refreshing…":"Refresh ceiling data"});
}
async function refreshSaved(){
  if(REF.state==="running")return;
  if(typeof navigator!=="undefined"&&navigator.onLine===false){REF={state:"error",msg:"No connection. Try again when you are online."};refPaint();return}
  REF={state:"running",msg:"Contacting the FAA…"};refPaint();
  try{
    const bx=SAVED&&!SAVED.err?SAVED.box:UASFM_BOX,ins=1/240; // inset half a square so only squares inside the rectangle come back
    const env=[bx[0]+ins,bx[1]+ins,bx[2]-ins,bx[3]-ins].map(v=>v.toFixed(6)).join("%2C");
    let fi=0;
    const urlFor=off=>FAA_ARC+"FAA_UAS_FacilityMap_Data/FeatureServer/0/query?where=1%3D1&geometry="+env+"&geometryType=esriGeometryEnvelope&inSR=4326&spatialRel=esriSpatialRelIntersects&outFields="+UASFM_FIELDS[fi]+"&returnGeometry=true&outSR=4326&geometryPrecision=6&orderByFields=OBJECTID&resultOffset="+off+"&resultRecordCount=2000&f=json";
    const acc=uasfmNew();
    // The FAA service has a shared limit (about 6,000 request units a minute for everyone). When it says so, wait the time it asks for
    // (default 60 s), show a countdown, and carry on with the same page; squares already downloaded are kept.
    const sleep=ms=>new Promise(z=>setTimeout(z,ms));
    const limited=m=>/too many requests|quota exceeded|request units|HTTP 429/i.test(m);
    const getPage=async off=>{
      let last,waits=0;
      for(let a=0;a<3;a++){
        try{
          const r=await fetchJson(urlFor(off),30000);
          if(r&&r.error){const m=String(r.error.message||r.error.code||"FAA error")+" "+JSON.stringify(r.error.details||"");
            if(limited(m)){const w=+(/retry after (\d+) sec/i.exec(m)||[])[1]||60;const e=new Error("rate");e.wait=Math.min(Math.max(w,5),120);throw e}
            if(off===0&&fi<UASFM_FIELDS.length-1&&/field|invalid/i.test(m)){fi++;a--;continue}throw new Error(m.trim())}
          if(!r||!Array.isArray(r.features))throw new Error("unexpected FAA response");
          return r;
        }catch(e){
          const w=e&&e.wait||(limited(String(e&&e.message))?60:0);
          if(w){if(++waits>6)throw new Error("the FAA kept limiting requests, so the refresh stopped. Try again in a few minutes");
            for(let t=w;t>0;t--){REF.msg="The FAA is limiting requests. Waiting "+t+" s, then continuing ("+acc.total.toLocaleString("en-US")+" squares so far)…";refPaint();await sleep(1000)}
            a--;continue}
          last=e;if(off===0&&fi<UASFM_FIELDS.length-1&&/HTTP 400/.test(String(e&&e.message)))fi++;await sleep(700*(a+1))}
      }
      throw last;
    };
    let off=0,done=false;
    for(let page=0;page<80&&!done;page++){
      const r=await getPage(off);uasfmAdd(acc,r.features);off+=r.features.length;
      done=!r.exceededTransferLimit||!r.features.length;
      REF.msg="Downloading FAA squares… "+acc.total.toLocaleString("en-US");refPaint();
      if(!done)await sleep(3000); // about 15 pages a minute, under the FAA limit
    }
    if(!done)throw new Error("the FAA kept sending pages (stopped at "+acc.total.toLocaleString("en-US")+" squares)");
    const doc=uasfmFinish(acc,"FAA UAS Facility Map service"),cur=SAVED&&!SAVED.err?{n:Object.keys(SAVED.c).length,eff:SAVED.eff}:null,chk=uasfmCheck(doc,acc,cur);
    if(!chk.ok)throw new Error(chk.reason);
    doc.refreshedAt=new Date().toISOString();
    const kept=Store.putJSON(Store.KEYS.uasfm,doc);
    SAVED=savedFrom(doc,"device");
    if(typeof FA_MEMO!=="undefined")FA_MEMO={k:"",v:null};
    const effTxt=SAVED.effTxt;
    REF={state:"ok",msg:"Updated: FAA map effective "+effTxt+", "+chk.n.toLocaleString("en-US")+" squares"+(kept?", saved on this device.":". This device could not store it, so it lasts until you close SkyClear.")};
    render();howUpdate();ceilLegend();if(CEILL&&MAP&&MAP.hasLayer(CEILL))CEILL.redraw();
  }catch(e){
    REF={state:"error",msg:"Not updated: "+String(e&&e.name==="AbortError"?"the FAA took too long":e&&e.message||e)+". The data you had is unchanged."};
    refPaint();
  }
}
document.addEventListener("click",e=>{if(e.target.closest("[data-uasfmrefresh]"))refreshSaved()});

/* ---- Ceiling grid map layer (off by default) ---- */
let CEILL=null;const CEIL_MINZOOM=10;
const ceilColor=c=>c<=0?"#e5484d":c<=100?"#f5a524":c<=250?"#f2d43d":c<=350?"#8fd694":"#2fa866";
function makeCeilLayer(){
  const Layer=L.GridLayer.extend({createTile(coords){
    const t=document.createElement("canvas"),sz=this.getTileSize();t.width=sz.x;t.height=sz.y;
    if(!SAVED||SAVED.err||coords.z<CEIL_MINZOOM)return t;
    const g=t.getContext("2d"),o=coords.scaleBy(sz),nw=MAP.unproject(o,coords.z),se=MAP.unproject(o.add(sz),coords.z);
    const x0=Math.floor(nw.lng*120),x1=Math.floor(se.lng*120),y0=Math.floor(se.lat*120),y1=Math.floor(nw.lat*120);
    if((x1-x0+1)*(y1-y0+1)>40000)return t;
    const big=coords.z>=13;g.font="600 11px IBM Plex Mono,monospace";g.textAlign="center";g.textBaseline="middle";
    for(let x=x0;x<=x1;x++)for(let y=y0;y<=y1;y++){const v=SAVED.c[x+","+y];if(!v)continue;
      const a=MAP.project([ (y+1)/120, x/120],coords.z).subtract(o),b=MAP.project([y/120,(x+1)/120],coords.z).subtract(o);
      const col=ceilColor(v[0]);g.fillStyle=col+"55";g.fillRect(a.x,a.y,b.x-a.x,b.y-a.y);g.strokeStyle=col;g.lineWidth=1;g.strokeRect(a.x+.5,a.y+.5,b.x-a.x-1,b.y-a.y-1);
      if(big&&b.x-a.x>26){g.fillStyle="#111";g.fillText(String(v[0]),(a.x+b.x)/2,(a.y+b.y)/2)}}
    return t;}});
  return new Layer({pane:"ceilPane",tileSize:256,minZoom:CEIL_MINZOOM,maxZoom:17,updateWhenZooming:false});
}
function ceilInfoAt(ll){
  const r=savedAt(ll.lat,ll.lng);
  if(r.k==="ok")return `<b>${r.ceil} ft AGL</b> LAANC grid${r.ceil===0?" (no automatic LAANC)":""}<br>${esc(facTxt(r.fac))}<br><small>From ${esc(savedTag())}. Confirm in your LAANC app.</small>`;
  if(r.k==="nogrid")return `No UAS Facility Map square here<br><small>In ${esc(savedTag())}.</small>`;
  if(r.k==="outside")return `Outside the saved FAA data area: not confirmed`;
  return `Saved FAA data not loaded`;
}
function setCeilLayer(on){
  if(!MAP)return;if(!CEILL)CEILL=makeCeilLayer();
  if(on){CEILL.addTo(MAP)}else{MAP.removeLayer(CEILL);if(CEILTIP)MAP.closeTooltip(CEILTIP)}
  ceilLegend();
}
let CEILTIP=null;
function ceilLegend(){
  const el=$("#ceillegend");if(!el)return;const on=CEILL&&MAP&&MAP.hasLayer(CEILL);el.hidden=!on;if(!on)return;
  const age=savedAgeDays(),old=age!=null&&age>SAVED_MAX_DAYS;
  el.innerHTML=[[0,"0 ft"],[100,"50–100"],[250,"150–250"],[350,"300–350"],[400,"400"]].map(([c,t])=>`<span><i style="background:${ceilColor(c)}"></i>${t}</span>`).join("")+
   `<span class="${old?"cl-old":""}">Ceiling grid from ${esc(savedTag())}${old?" · OLDER THAN "+SAVED_MAX_DAYS+" DAYS":""}. ${MAP.getZoom()<CEIL_MINZOOM?"<b>Zoom in to see the squares.</b> ":""}Tap a square for its ceiling.</span>${savedRefreshHTML()}`;
}

/* ---- tabs ---- */
function showTab(){
  const R=parseHash(location.hash),t=R.tab;
  $("#view-pre").hidden=!(t==="pre"||t==="pilot");$("#flightcol").hidden=t!=="pre";$("#pilotcol").hidden=t!=="pilot";
  if(t!=="near")window.closeAircraftSpotter?.();
  $("#view-near").hidden=t!=="near";$("#view-fl").hidden=t!=="fl";$("#view-req").hidden=t!=="req";$("#view-res").hidden=t!=="res";$("#view-wx").hidden=t!=="wx";$("#view-help").hidden=t!=="help";
  {const hb=$("#helpbtn");if(hb)hb.setAttribute("aria-pressed",t==="help"?"true":"false");document.body.classList.toggle("tab-help",t==="help")}
  document.body.classList.toggle("tab-pilot",t==="pilot");
  document.querySelectorAll(".tabs [data-tab]").forEach(b=>{const on=b.dataset.tab===t;b.setAttribute("aria-current",on?"page":"false");b.setAttribute("aria-selected",on?"true":"false");b.tabIndex=on?0:-1});
  $(".locbar").style.display=t==="pre"?"":"none";$("#gpsmsg").style.display=t==="pre"?"":"none";$("#addrlist").style.display=t==="pre"?"":"none";
  (t==="pre"?$("#readyAdvice"):$("#adviceHome")).append($("#pfAdvice"));
  if(t==="pre")mapSize();
  const target=R.section&&(t==="pre"?preTarget(R.section):document.getElementById(t==="near"?"sec-"+R.section:(t==="help"?"help-":"psec-")+R.section));
  if(target){const bar=document.querySelector(".tabbar");requestAnimationFrame(()=>window.scrollTo(0,target.getBoundingClientRect().top+scrollY-(bar?bar.offsetHeight:0)-(t==="pre"?preNavH():0)-8))}
  else window.scrollTo(0,0);
  if(t==="pre")requestAnimationFrame(preSpy);
}
/* ---- Pre-flight section links (Ky, 2026-12-03): one row pinned under the tab bar, the current section highlighted as you
   scroll, short labels on phones, edge fades when there is more to swipe. Hash routes #preflight:<key> (PRE_SECTIONS). ---- */
const PRE_NAV=[["map","banner","Status & map","Map"],["area","sec-area","Flight area","Area"],["weather","sec-weather","Weather","Weather"],["aircraft","sec-acwx","Your aircraft vs weather","Aircraft"],
  ["airspace","sec-airspace","Airspace","Airspace"],["altitude","sec-altitude","Altitude","Altitude"],["chart","sec-chart","Position and chart","Chart"]];
function preTarget(k){const n=PRE_NAV.find(x=>x[0]===k);return n?document.getElementById(n[1]):null}
const preNavH=()=>{const n=$("#prenav");return n?n.offsetHeight:0};
function preNavInit(){const n=$("#prenav .prenav-in");if(!n)return;
  n.innerHTML=PRE_NAV.map(([k,,lg,sh])=>`<a href="#preflight:${k}" data-pre="${k}"${lg!==sh?` aria-label="${esc(lg)}"`:""}>${lg!==sh?`<span class="lg">${esc(lg)}</span><span class="sh" aria-hidden="true">${esc(sh)}</span>`:esc(lg)}</a>`).join("");
  n.addEventListener("scroll",preFade,{passive:true});preSizes();preNavUpdate()}
function preSizes(){const b=document.querySelector(".tabbar"),r=document.documentElement.style;if(b)r.setProperty("--tabh",b.offsetHeight+"px");r.setProperty("--navh",preNavH()+"px");preFade()}
function preFade(){const n=$("#prenav .prenav-in");if(!n)return;n.classList.toggle("fade-l",n.scrollLeft>4);n.classList.toggle("fade-r",n.scrollLeft+n.clientWidth<n.scrollWidth-4)}
// Hide links whose section isn't on the page (the aircraft section only shows once an aircraft is picked).
function preNavUpdate(){document.querySelectorAll("#prenav [data-pre]").forEach(a=>{a.hidden=!preTarget(a.dataset.pre)});preFade();preSpy()}
let PRE_CUR=null,PRE_LOCK=0;
function preSpy(){
  const n=$("#prenav");if(!n||$("#flightcol").hidden||Date.now()<PRE_LOCK)return;
  const line=(document.querySelector(".tabbar")||{offsetHeight:0}).offsetHeight+preNavH()+Math.min(160,innerHeight*.22); /* a section counts once its heading is in the top part of the screen */let cur=PRE_NAV[0][0];
  PRE_NAV.forEach(([k])=>{const el=preTarget(k);if(el&&el.getBoundingClientRect().top<=line)cur=k});
  if(window.innerHeight+scrollY>=document.documentElement.scrollHeight-4){const vis=PRE_NAV.filter(([k])=>preTarget(k));cur=vis[vis.length-1][0]} // bottom of the page: last section
  preMark(cur)}
function preMark(cur){const n=$("#prenav .prenav-in");if(!n||cur===PRE_CUR&&n.querySelector('[aria-current="true"]'))return;PRE_CUR=cur;
  n.querySelectorAll("[data-pre]").forEach(a=>a.setAttribute("aria-current",a.dataset.pre===cur?"true":"false"));
  const a=n.querySelector(`[data-pre="${cur}"]`);if(a){const l=a.offsetLeft-n.offsetLeft,r=l+a.offsetWidth;
    if(l<n.scrollLeft+24||r>n.scrollLeft+n.clientWidth-24)n.scrollTo({left:Math.max(0,l-n.clientWidth/2+a.offsetWidth/2),behavior:"smooth"})}}
let PRE_RAF=0;window.addEventListener("scroll",()=>{if(!PRE_RAF)PRE_RAF=requestAnimationFrame(()=>{PRE_RAF=0;preSpy()})},{passive:true});
window.addEventListener("resize",preSizes);
// A tapped link glides to its section. PRE_JUMP remembers the goal: a render() during the glide (data arriving) jumps straight
// there instead of restoring the old scroll position, and when scrolling stops the position is corrected for any layout shift.
let PRE_JUMP=null,PRE_JT=0;
function preGo(k,smooth){const el=preTarget(k);if(!el)return;window.scrollTo({top:el.getBoundingClientRect().top+scrollY-(document.querySelector(".tabbar")||{offsetHeight:0}).offsetHeight-preNavH()-8,behavior:smooth?"smooth":"auto"})}
function preJumpEnd(){if(!PRE_JUMP)return;const k=PRE_JUMP;PRE_JUMP=null;clearTimeout(PRE_JT);preGo(k,false);PRE_LOCK=0;PRE_CUR=null;preMark(k)}
window.addEventListener("scrollend",()=>{if(PRE_JUMP)preJumpEnd()});
document.addEventListener("click",e=>{const a=e.target.closest("[data-pre]");if(!a)return;e.preventDefault();
  const k=a.dataset.pre;if(!preTarget(k))return;history.replaceState(null,"","#preflight:"+k);
  preMark(k);PRE_JUMP=k;PRE_LOCK=Date.now()+4000; // the tapped link stays lit while the page glides there
  const reduce=window.matchMedia&&matchMedia("(prefers-reduced-motion: reduce)").matches;
  clearTimeout(PRE_JT);PRE_JT=setTimeout(preJumpEnd,2500); // browsers without the scrollend event
  preGo(k,!reduce);if(reduce)preJumpEnd()});
window.addEventListener("hashchange",showTab);
document.addEventListener("click",e=>{const b=e.target.closest("[data-tab]");if(b){e.preventDefault();goTo(b.dataset.tab,null);return}
  const g=e.target.closest("[data-goto]");if(g&&g.dataset.goto==="pilot:flight"){e.preventDefault();goTo("pre",null);setTimeout(()=>{const i=$("#pfStart");if(i){i.scrollIntoView({block:"center"});i.focus()}},0);return}
  if(g){e.preventDefault();const [tb,sc]=g.dataset.goto.split(":");if(sc&&S.pedit[sc]===false&&["pilot","aircraft","rid"].includes(sc))S.pedit[sc]=true,render();goTo(tb,sc||null);return}
  const pe=e.target.closest("[data-pedit]");if(pe){S.pedit[pe.dataset.pedit]=true;render();const f=document.querySelector("#psec-"+pe.dataset.pedit+" input,#psec-"+pe.dataset.pedit+" select");if(f)f.focus();return}
  const pd=e.target.closest("[data-pdone]");if(pd){S.pedit[pd.dataset.pdone]=false;render();return}});
// Keyboard: arrow keys move between tabs (WAI-ARIA tabs pattern)
document.addEventListener("keydown",e=>{const b=e.target.closest&&e.target.closest(".tabs [role=tab]");if(!b)return;
  const all=[...document.querySelectorAll(".tabs [role=tab]")],i=all.indexOf(b);let n=null;
  if(e.key==="ArrowRight")n=all[(i+1)%all.length];else if(e.key==="ArrowLeft")n=all[(i-1+all.length)%all.length];else if(e.key==="Home")n=all[0];else if(e.key==="End")n=all[all.length-1];
  if(n){e.preventDefault();n.focus();goTo(n.dataset.tab,null)}});

function reqHTML(){
  const card=(h,b)=>`<section class="grp"><h2>${h}</h2><div class="req">${b}</div></section>`;
  const offices=[["Los Angeles (El Segundo)","777 S. Aviation Blvd, Suite 150, El Segundo, CA 90245","(424) 405-7870","(424) 405-7866"],["Van Nuys","16501 Sherman Way, Suite 330, Van Nuys, CA 91406","(818) 267-3300","(818) 786-9732"],["Long Beach","5001 Airport Plaza Dr, Suite 100, Long Beach, CA 90815","(562) 377-5400","(562) 377-5448"],["Riverside","6961 Flight Road, Riverside, CA 92504","(951) 276-6701","(951) 689-4309"],["San Diego","9665 Granite Ridge Dr, Suite 200, San Diego, CA 92123","(858) 810-2626","(858) 810-2637"]];
  return `<div class="reqhead"><h1>Requirements</h1><p>What a drone pilot needs in place before flying, and what this app checks for you. None of this needs a visit or a call to an FAA office.</p></div>
  ${card("Remote Pilot Certificate",`<p>The pilot passes the FAA knowledge test and applies through IACRA using FAA Form 8710-13. Part of that application, the identity check, can be done with a certified flight instructor or another authorized person. A FSDO is not needed for it.</p><p class="note">In this app: enter the certificate number, issue date and recurrent training date on the Pilot &amp; LAANC tab; they go on the record card.</p>`)}
  ${card("Drone registration and Remote ID",`<p>The drone is registered on the FAA DroneZone site, and the Remote ID rules apply. The registration number goes on the outside of the aircraft, and the aircraft broadcasts Remote ID (built in, with an attached module, or inside an FRIA).</p><p class="note">In this app: registration number and expiry, the Remote ID method and ID (Pilot &amp; LAANC tab), and a broadcast check in the Pre-flight checklist.</p>`)}
  ${card("Airspace authorization",`<p>In controlled airspace (Class B, C, D or E surface areas) the pilot gets approval through LAANC. LAANC is built into approved apps and is also available through DroneZone. Much of the LA basin is controlled airspace near LAX, Hawthorne and Torrance, so this comes up often.</p><p class="note">In this app: the airspace checks tell you when authorization is needed, the LAANC request on the Pilot &amp; LAANC tab prepares it, and the record keeps the LAANC number.</p>`)}
  ${card("Waivers",`<p>Night flights are allowed with the right training and lighting. Flying over people, beyond line of sight, or multiple aircraft at once may need a waiver or specific compliance. Those requests go through DroneZone, not a FSDO.</p>`)}
  ${card("Data sources",`<ul><li><b>Airspace, towers and frequencies:</b> ${esc(CHART.name)}, effective ${esc(CHART.from)} to ${esc(CHART.to)}. Map layers: the full Los Angeles, San Francisco, Las Vegas and Phoenix Sectionals and the San Diego Terminal Area Chart from the FAA's georeferenced chart files (FAA digital VFR charts, same edition)${CHART_OLDER.length?" ("+CHART_OLDER.map(c=>c.name+": "+c.from+" to "+c.to).join("; ")+")":""}.</li><li><b>METAR and TAF:</b> aviationweather.gov data API. It is free with no key, limited to 100 requests a minute, and it does not allow calls straight from a web page, so the live app needs a small server-side proxy. Until then the weather shows labeled sample text.</li><li><b>Ground elevation:</b> USGS Elevation Point Query Service, with <a href="https://www.opentopodata.org/datasets/ned/" target="_blank" rel="noopener">Open Topo Data (USGS NED 10 m)</a> as backup. <b>Place name:</b> National Weather Service.</li><li><b>Address search:</b> Los Angeles County address points (in LA County), OpenStreetMap (Nominatim, © OpenStreetMap contributors) and the US Census Bureau geocoder. The address you type is sent to them through SkyClear's server to look it up and is not stored by SkyClear.</li><li><b>TFRs:</b> FAA tfr.faa.gov (active list, TFR shapes and details) through SkyClear's server; TFRs within 5 miles are drawn on the map. Nationwide TFRs without a map shape are listed, not placed.</li><li><b>Not read by this app:</b> NOTAMs (a NOTAM check is in testing and not used yet) and special use airspace. Use the FAA NOTAM Search and the sectional chart.</li></ul>`)}
  <section class="grp"><h2>FAA offices, Southern California<small>reference only</small></h2><p class="pad muted" style="padding-bottom:0">Flight Standards District Offices. A drone pilot does not check in with them for a flight. They are listed here so you have the contact details.</p><div class="scroll"><table class="tb"><thead><tr><th>Office</th><th>Address</th><th>Phone</th><th>Fax</th></tr></thead><tbody>${offices.map(o=>`<tr><td><b>${esc(o[0])}</b></td><td>${esc(o[1])}</td><td class="n">${esc(o[2])}</td><td class="n">${esc(o[3])}</td></tr>`).join("")}</tbody></table></div></section>`;
}

/* ---- saved pilot / drone profile (this device only) ---- */
const PROFILE_KEYS=["pilot","cert","certDate","trnDate","model","acId","reg","regExp","ridType","ridId","phone","email","ftype"];
const PROFILE_STORE=Store.KEYS.profile;
function loadProfile(){const o=Store.json(PROFILE_STORE,{})||{};PROFILE_KEYS.forEach(k=>{if(typeof o[k]==="string")S[k]=o[k]})}
function saveProfile(){const o={};PROFILE_KEYS.forEach(k=>o[k]=S[k]||"");if(PROFILE_KEYS.some(k=>o[k]))Store.putJSON(PROFILE_STORE,o);else Store.remove(PROFILE_STORE)}
function hasProfile(){return PROFILE_KEYS.some(k=>S[k])}
function clearProfile(){if(!confirm("Clear the saved pilot, drone, registration and Remote ID details from this device? Aircraft you added manually are deleted too. Your flights stay."))return;PROFILE_KEYS.forEach(k=>S[k]="");S.acMk=S.acMdl=S.acQ="";S.acForm=null;Store.remove(PROFILE_STORE);AC_MANUAL=[];acSave();if(!DR_RO){DR.drones={};drSave()}DR_KEY="";render()}

/* ---- File LAANC (roadmap 6) ----
   Providers: the FAA table "Companies Providing Public LAANC Services" on faa.gov/uas/getting_started/laanc,
   read 2026-11-25. Flags in FAA column order: Part 107 near-real-time, Part 107 further coordination,
   recreational (44809), iOS, Android, desktop. Every URL below was checked to load on 2026-11-25; where the
   FAA's own link was broken the company's home page is used. No personal data or location is put in any URL. */
const LAANC_USS=[
 ["AirMatrix","https://airmatrix.ai/products/laanc",[1,1,1,0,0,1]],
 ["Airspace Link","https://airspacelink.com/pilots",[1,1,1,1,1,1]],
 ["Aloft","https://www.aloft.ai/feature/laanc/",[1,1,1,1,1,1]],
 ["AstraUTM",null,[1,1,1,1,1,0],"Website's security certificate had expired when checked, so no link is shown."],
 ["AutoPylot","https://www.autopylot.io/",[1,1,1,1,1,1]],
 ["Avision","https://avision.io/avision-app-for-drones/",[1,1,1,1,1,1]],
 ["Flightloop","https://www.flightloop.co/",[1,0,1,0,0,1]],
 ["FlightReady","https://www.flightready.net/laanc-drone-airspace-authorizations",[1,1,1,1,0,0]],
 ["Flyfreely","https://flyfreely.io/laanc",[1,1,0,0,0,1]],
 ["SkedFlex","https://skedflex.com/",[1,1,1,0,0,1]],
 ["UASidekick","https://uasidekick.com/",[1,1,1,1,1,1]],
 ["Wing (OpenSky)","https://wing.com/opensky/",[1,0,1,1,1,0]]
];
const FAA_LAANC_PAGE="https://www.faa.gov/uas/getting_started/laanc";
function ussTags(f){const t=[];if(f[2])t.push("Recreational");if(f[1])t.push("Further coord.");const pl=[f[3]?"iOS":"",f[4]?"Android":"",f[5]?"Web":""].filter(Boolean);if(pl.length)t.push(pl.join(" · "));return t}
function fileLaancHTML(zero){
  const btn=u=>{const [n,url,f,note]=u,tags=ussTags(f).map(x=>`<i>${esc(x)}</i>`).join("");
    return url?`<a class="uss" href="${url}" target="_blank" rel="noopener"><b>${esc(n)} ↗</b><span>${tags}</span></a>`:`<div class="uss off" title="${esc(note||"")}"><b>${esc(n)}</b><span>${tags}<i class="nolink">${esc(note||"No link")}</i></span></div>`};
  const list=zero?LAANC_USS.filter(u=>u[2][1]):LAANC_USS;
  return `<div class="filelaanc"><div class="flh"><b>File LAANC</b><span>${zero?"The grid is 0 ft here, so near-real-time LAANC can't approve this spot. Part 107 pilots can send a further coordination request (these providers offer it) or apply in FAA DroneZone.":"FAA-approved LAANC providers. Each opens in a new tab; SkyClear sends them nothing."}</span></div>
   <div class="usslist">${list.map(btn).join("")}</div>
   <p class="flf">From the FAA's approved provider list, checked Nov 25, 2026. <a href="${FAA_LAANC_PAGE}" target="_blank" rel="noopener">Current FAA list ↗</a> · Step-by-step guides are below the LAANC request on the <a href="#resources:guides" data-goto="res:guides">Resources tab</a>.</p></div>`;
}

/* ---- Status banner + LAANC request (UI side; the rules live in core.js) ---- */
const PURPOSES=["Site survey","Roof inspection","Real estate photos","Construction progress","Security system review","Training or practice","Testing and training","Recreational flying","Other (type below)"];
const dtLocal=d=>d.getFullYear()+"-"+p(d.getMonth()+1)+"-"+p(d.getDate())+"T"+p(d.getHours())+":"+p(d.getMinutes());
const parseDT=v=>{if(!v)return null;const d=new Date(v);return isNaN(d)?null:d};
function defaultStart(){return nextQuarter(new Date())} // review fix 4: the next quarter hour, local time
// Never persist an override or carry it to a different flight, location or grid.
let coordinationScope=null,capNotice="";
function requestGuard(CS){
  const rc=reqCeil(CS);
  const valid=!rc.nogrid&&S.loc.src!=="pending"&&(!S.area||rc.basis==="area");
  const grid=valid?requestLimit(rc,S.ftype,false):null;
  const scope=S.ftype==="commercial"&&grid!=null&&grid<400?
    JSON.stringify([FL.activeId,S.loc.lat,S.loc.lon,faSig(S.area),grid]):null;
  const enabled=!!scope&&coordinationScope===scope;
  return {grid,scope,enabled,max:enabled?400:grid};
}
function enforceRequestLimit(CS){
  const g=requestGuard(CS),r=S.req;
  if(!g.enabled)coordinationScope=null;
  if(g.max==null||+r.alt!==g.max)capNotice="";
  if(g.max==null)return;
  if(+r.alt>g.max){
    r.alt=g.max?String(g.max):"";
    r.altSrc="user";r.altAsk=null;
    capNotice=g.max?"Altitude reduced to "+g.max+" ft AGL.":"";
  }
}
function limitHTML(g){
  const msg=capNotice||(g.max==null?"Request locked until the grid and location are confirmed.":
    g.enabled?"Further Coordination on. FAA review required. Maximum 400 ft AGL.":
    g.grid===0?"0 ft grid. Automatic approval unavailable. Part 107 Further Coordination requires at least 72 hours before the planned start.":"Request limit "+g.grid+" ft AGL.");
  return `<small class="fldnote" role="status">${esc(msg)}</small>`+
    (g.scope?`<label class="fc-choice"><input type="checkbox" id="reqFC" ${g.enabled?"checked":""}> Request Further Coordination (Part 107 only)</label>`:"");
}
function reqPlan(CS){
  const r=S.req,start=parseDT(r.start)||defaultStart(),durMin=(+r.durH||0)*60+(+r.durM||0);
  const g=requestGuard(CS),target=r.alt!==""?+r.alt:g.grid;
  const alt=g.max>0&&target>0?Math.min(target,g.max):NaN;
  const purpose=r.purpose==="Other (type below)"?r.purposeOther:r.purpose;
  return {start,durMin,alt,furtherCoordination:g.enabled,purpose,ftype:S.ftype,phone:S.phone,email:S.email,startIsDefault:!r.start,altIsDefault:r.alt===""};
}
function authNow(CS){return authState({num:S.laanc,alt:+S.laancAlt,from:parseDT(S.laancFrom),to:parseDT(S.laancTo)},reqPlan(CS),new Date())}
function causeAirports(D){
  const out=[],seen=new Set(),add=a=>{if(a&&!seen.has(a.id)){seen.add(a.id);out.push(a)}};
  (S.faa.surface||[]).forEach(s=>{const a=D.list.find(x=>x.cls===s.cls&&x.dist<=12);add(a)});
  (S.faa.cells||[]).forEach(c=>c.apts.forEach(ap=>add(D.list.find(x=>x.id===ap.id))));
  if(!out.length)approxAir(D.list).forEach(h=>add(h.a));
  return out.sort((a,b)=>a.dist-b.dist).slice(0,3).map(a=>({id:a.id,name:a.name}));
}
function statusState(D,C,ov,controlled){
  const CS=ceilState(controlled),ge=groundElev();
  return {ov,controlled,fails:C.filter(c=>c.status==="fail"),cautions:C.filter(c=>c.status==="caution"),
    classes:[...new Set((S.faa.surface||[]).map(s=>s.cls))].length?[...new Set((S.faa.surface||[]).map(s=>s.cls))]:approxAir(D.list).map(h=>h.cls),
    approx:S.faa.state!=="live",tfrNear:tfrBannerNote(),tfrStale:tfrStaleNote(),obsNote:obsBannerNote(),missing:{cert:!String(S.cert||"").trim(),reg:!String(S.reg||"").trim(),rid:!profileDone().rid},airports:causeAirports(D),ceil:{k:CS.k,ft:CS.ft,src:CS.src,eff:SAVED&&SAVED.effTxt||""},groundFt:ge.ft,auth:authNow(CS),
    left:MANUAL_IDS.filter(id=>!S.manual[id]).length,now:new Date()};
}
function wxSummary(D){const W=currentWx(D);if(!W||!W.m)return "";const m=W.m,oi=obsInfo(W.st.icao);
  return W.st.icao+" "+m.cat+(m.wind?", wind "+(m.wind.dir==="VRB"?"variable":m.wind.dir+"°")+" "+m.wind.spd+" kt"+(m.wind.gust?" gusting "+m.wind.gust:""):"")+(m.vis!=null?", visibility "+(m.vis>=10?"10+":m.vis)+" SM":"")+(m.ceiling?", ceiling "+m.ceiling.toLocaleString()+" ft":", no ceiling")+(m.temp!=null?", "+Math.round(m.temp*9/5+32)+" °F":"")+(oi?" (observed "+zfmt(oi.at)+", "+agoTxt(oi.min)+")":S.wx.mode!=="live"?" (SAMPLE, not live)":"")}
function reqCtx(D,CS){
  const s=sunTimes(S.loc.lat,S.loc.lon,parseDT(S.req.start)||defaultStart());
  return {pilot:S.pilot,cert:S.cert,certDate:S.certDate,trnDate:S.trnDate,model:S.model,reg:S.reg,regExp:S.regExp,ridType:S.ridType,ridId:S.ridId,
    lat:S.loc.lat,lon:S.loc.lon,groundFt:groundElev().ft,classes:statusState(D,LAST.C||[],LAST.ov||{k:"info"},LAST.controlled).classes,
    ceil:(()=>{const RC=reqCeil(CS);return {k:RC.k,ft:RC.ft,src:RC.src,eff:SAVED&&SAVED.effTxt||""}})(),wxOk:S.wx.mode==="live"&&!!(currentWx(D)||{}).m,now:new Date(),sunrise:s.sunrise,sunset:s.sunset};
}
function reqText(D,CS,plan,v){
  const nm=String(S.pilot||"").trim().split(/\s+/),given=nm.slice(0,-1).join(" "),family=nm.slice(-1)[0],L=S.loc,ge=groundElev().ft;
  const end=new Date(plan.start.getTime()+plan.durMin*60000),fac=[...new Set([...(S.faa.cells||[]).flatMap(c=>c.apts.map(a=>a.id)),...((CS.sv&&CS.sv.k==="ok"&&CS.sv.fac)||[]).map(f=>f[0])].map(id=>String(id).replace(/^K(?=[A-Z0-9]{3}$)/,"")))];
  const near=D.list.slice(0,3).map(a=>a.id+" "+fmt1(a.dist)+" mi "+compass(a.brg)).join(", ");
  const rid={std:"Standard Remote ID (built in)",mod:"Broadcast module",fria:"FRIA"}[S.ridType]||"";
  const L1=[
   "LAANC REQUEST DETAILS (prepared in SkyClear; submit in an FAA-approved LAANC app)","",
   "PILOT","Given name: "+given,"Family name: "+family,"Phone: "+S.phone,S.email?"Email: "+S.email:"",certLabel(S.cert,S.ftype)+": "+S.cert,S.certDate?"Certificate issued: "+S.certDate:"","",
   "AIRCRAFT","Make and model: "+S.model,"FAA registration: "+S.reg,"Remote ID: "+rid+(S.ridId?" "+S.ridId:""),"",
   "LOCATION","Launch point: "+L.lat.toFixed(5)+", "+L.lon.toFixed(5)+(L.src==="gps"?" (GPS ±"+Math.round(L.acc)+" m)":" ("+posSrc(L)+")"),
   "Ground elevation: "+(ge!=null?ge+" ft MSL":"Unknown"),"Airspace: "+statusState(D,LAST.C||[],LAST.ov||{k:"info"},LAST.controlled).classes.map(c=>"Class "+c).join(", "),
   "Facility: "+(fac.join(", ")||"n/a"),"Nearest airports: "+near,"",
   "FLIGHT","Flight type: "+(FTYPE_TXT[S.ftype]||"-"),"Start: "+plan.start.toLocaleString()+" local ("+plan.start.toISOString().slice(0,16).replace("T"," ")+"Z)","Duration: "+Math.floor(plan.durMin/60)+" h "+plan.durMin%60+" min (ends "+end.toLocaleTimeString([], {hour:"numeric",minute:"2-digit"})+")",
   "Maximum altitude: "+plan.alt+" ft AGL ("+mslTxt(plan.alt,ge)+")",
   "LAANC grid ceiling here: "+(CS.ft!=null?CS.ft+" ft AGL":"not available")+" ("+(ceilSrcTxt(CS)||"FAA")+(CS.src&&CS.src!=="live"&&SAVED?", effective "+SAVED.effTxt:"")+")"+(()=>{const RC=reqCeil(CS);return RC.basis==="area"?"\n"+areaCeilTxt(RC)+" across the flight area (lowest wins)":"\nCeiling checked at the launch point only (no flight area drawn)"})(),
   "Further Coordination needed: "+(v.fc?"YES (above the grid ceiling; not instant, Part 107 only)":"No"),"Night operation: "+(v.night?"Yes":"No"),"Purpose: "+plan.purpose,"",
   ...(S.area&&faValidate(S.area).ok?["FLIGHT AREA",...faCoordsText(S.area).split("\n").slice(1),""]:[]),
   "WEATHER (nearest station)",wxSummary(D)||"n/a","",
   "REMINDER: LAANC covers airspace only. Check TFRs, NOTAMs and weather separately before you fly."];
  return L1.filter(x=>x!=="").join("\n").replace(/\n(PILOT|AIRCRAFT|LOCATION|FLIGHT|WEATHER|REMINDER)/g,"\n\n$1");
}
function laancReqHTML(D,controlled,CS){
  if(!controlled)return "";
  const plan=reqPlan(CS),v=validateRequest(plan,reqCtx(D,CS)),au=authNow(CS);
  const guard=requestGuard(CS);
  const holdLaanc=LAST.C&&LAST.C.some(c=>c.id==="laanc"&&c.status==="hold");
  const open=S.reqOpen==null?holdLaanc:S.reqOpen;
  const ge=groundElev().ft,L=S.loc;
  const auto=(k,val,miss,edit)=>`<tr><th>${k}</th><td>${val?esc(val):`<span class="unk">${esc(miss||"missing")}</span>`}${edit?` <a href="#pilot:${edit}" data-goto="pilot:${edit}" class="rq-edit">Edit</a>`:""}</td></tr>`;
  const rid={std:"Standard Remote ID (built in)",mod:"Broadcast module",fria:"FRIA"}[S.ridType]||"";
  // live cells use FAA ids (HHR), the saved file ICAO ids (KHHR): merge them as one airport
  const facMap=new Map();[...(S.faa.cells||[]).flatMap(c=>c.apts.map(a=>[a.id,a.name])),...((CS.sv&&CS.sv.k==="ok"&&CS.sv.fac)||[])].forEach(([id,nm])=>{const k=String(id).replace(/^K(?=[A-Z0-9]{3}$)/,"");if(!facMap.has(k))facMap.set(k,k+" "+niceAptName(nm))});
  const fac=[...facMap.values()];
  const autos=[
   auto("Pilot",S.pilot,"Add it in the Pilot section above","pilot"),auto(certLabel(S.cert,S.ftype),S.cert,"Add it in the Pilot section above","pilot"),
   auto("Contact phone",S.phone,"Add it in the Pilot section above","pilot"),
   auto("Aircraft",S.model,"Add it in the Aircraft section above","aircraft"),auto("Registration",S.reg,"Add it in the Aircraft section above","aircraft"),
   auto("Remote ID",rid+(S.ridId?" "+S.ridId:""),"Pick it in the Remote ID section above","rid"),
   auto("Launch point",L.lat.toFixed(5)+", "+L.lon.toFixed(5)+(L.src==="gps"?" · GPS ±"+Math.round(L.acc)+" m":" · "+posSrc(L))).replace(/<\/td><\/tr>$/,gpsAccHTML("rq")+"</td></tr>"),
   ge!=null?auto("Ground elevation",ge+" ft MSL"):`<tr><th>Ground elevation</th><td>${elevHTML()}</td></tr>`,
   auto("Airspace",statusState(D,LAST.C||[],LAST.ov||{k:"info"},controlled).classes.map(c=>"Class "+c).join(", "),"FAA lookup not loaded"),
   auto("Facility",fac.join(" · "),"none listed"),
   auto("Nearest airports",D.list.slice(0,3).map(a=>a.id+" "+fmt1(a.dist)+" mi "+compass(a.brg)).join(" · ")),
   (()=>{const RC=reqCeil(CS);if(RC.basis!=="area")return "";return `<tr id="rq-ceilarea"><th>Applicable ceiling</th><td><b class="${RC.k==="zero"?"bad":RC.k==="ok"?"":"unk"}">${esc(areaCeilTxt(RC))}</b>${RC.k==="zero"?` <span class="bad">0 ft flagged</span>`:""}${faCellsHTML(RC)}</td></tr>`})(),
   auto(reqCeil(CS).basis==="area"?"Launch point ceiling":"LAANC grid ceiling",CS.ft!=null?CS.ft+" ft AGL · "+(ceilSrcTxt(CS)||"FAA")+(CS.src&&CS.src!=="live"&&SAVED?" · effective "+SAVED.effTxt:" · map effective "+([...new Set((S.faa.cells||[]).map(c=>c.eff))].join(", ")||"n/a")):CS.k==="nogrid"?"No LAANC grid here":"","not confirmed")+(reqCeil(CS).basis==="launch"?`<tr><th></th><td class="muted">Launch point only: no flight area is drawn. Draw one on the map to check every cell you'll fly over.</td></tr>`:""),
   auto("Weather",wxSummary(D),"not loaded"),
   ...(S.area&&faValidate(S.area).ok?[`<tr id="rq-area"><th>Flight area</th><td>${esc(faSummary(S.area))} <a href="#preflight:area" data-pre="area" class="rq-edit">See boundary</a></td></tr>`]:[])
  ].join("");
  const msgs=[...v.missing.map(m=>`<li class="r-miss"><b>Missing: ${esc(m.field)}.</b> Fix it in ${esc(m.where)}.</li>`),...v.errors.map(e=>`<li class="r-err">${esc(e)}</li>`),...v.warnings.map(w=>`<li class="r-warn">${esc(w)}</li>`),
    `<li class="r-info">LAANC covers airspace only. TFRs, NOTAMs and weather still need their own checks.</li>`].join("");
  const auTxt=au.state==="ok"?`<p class="r-auth ok">Authorization ${esc(au.num)} covers this flight: up to ${au.alt} ft AGL until ${esc(fmtTimeLocal(au.to))}.</p>`:au.state==="expired"?`<p class="r-auth bad">Your authorization expired at ${esc(fmtTimeLocal(au.to))}.</p>`:au.state==="window"?`<p class="r-auth bad">The approved window doesn't cover the planned flight time.</p>`:au.state==="low"?`<p class="r-auth bad">The approved altitude (${au.alt} ft) is lower than the planned ${au.planned} ft.</p>`:au.state==="incomplete"?`<p class="r-auth warn">Add the approved altitude and time window from your LAANC app.</p>`:au.state==="plan"?`<p class="r-auth warn">Complete the planned altitude and duration before checking authorization.</p>`:"";
  return `<details class="grp reqsec" id="reqsec" ${open?"open":""}><summary><h2>LAANC request<small>${au.state==="ok"?"authorized":"prepare, then submit in your LAANC app"}</small></h2></summary>
   <p class="pad muted rq-lead">SkyClear prepares the request; it does not send anything to the FAA. Copy the details into an FAA-approved LAANC app, submit there, then come back and enter the authorization below.</p>
   <div class="rq-cols"><div><h3 class="rq-h">Filled in for you</h3><table class="tb kv rq-auto"><tbody>${autos}</tbody></table></div>
   <div><h3 class="rq-h">Your flight</h3><div class="fields rq-fields">
    <div><label for="reqType">Flight type</label><select id="reqType"><option value="">Choose…</option><option value="recreational" ${S.ftype==="recreational"?"selected":""}>Recreational (49 U.S.C. 44809)</option><option value="commercial" ${S.ftype==="commercial"?"selected":""}>Commercial (Part 107)</option></select></div>
    <div><label for="reqStart">Planned start</label><input id="reqStart" type="datetime-local" value="${esc(S.req.start||dtLocal(plan.start))}">${startNoteHTML("req")}</div>
    <div><label>Duration</label><div class="rq-dur"><input id="reqDurH" type="number" min="0" max="23" value="${esc(S.req.durH)}" aria-label="Hours"><span>h</span><input id="reqDurM" type="number" min="0" max="59" step="5" value="${esc(S.req.durM)}" aria-label="Minutes"><span>min</span></div></div>
    <div><label for="reqAlt">Requested altitude (ft AGL)</label><input id="reqAlt" type="number" min="1" max="${guard.max??0}" ${guard.max>0?"":"disabled"} value="${Number.isFinite(plan.alt)?plan.alt:""}">${limitHTML(guard)}${guard.max>0?altFieldNote(CS)+altSrcHTML("req"):""}</div>
    <div><label for="reqPurpose">Purpose</label><select id="reqPurpose"><option value="">Choose…</option>${PURPOSES.map(x=>`<option ${S.req.purpose===x?"selected":""}>${esc(x)}</option>`).join("")}</select></div>
    ${S.req.purpose==="Other (type below)"?`<div><label for="reqPurposeOther">Purpose (your words)</label><input id="reqPurposeOther" value="${esc(S.req.purposeOther)}" autocomplete="off"></div>`:""}
    <div><label for="reqNear">Near (street or landmark, for the AirHub summary)</label><input id="reqNear" value="${esc(S.req.near)}" placeholder="${esc(ahAutoNear()||"e.g. W 142nd St, Hawthorne")}" autocomplete="off"></div>
   </div></div></div>
   <ul class="rq-msgs">${msgs}</ul>
   <div class="rq-actions"><button id="reqcopy" type="button" ${v.ok?"":"disabled"}>Copy request details</button><a href="#pilot:providers" data-goto="pilot:providers" class="rq-open">Open your LAANC app (Aloft or AirHub) →</a><span class="muted">${v.ok?(v.fc?"Ready · Further Coordination":"Ready to copy"):"Fix the items above to copy"}</span></div>
   <pre class="copybox rq-copybox" id="reqcopybox"></pre>
   <h3 class="rq-h">After approval</h3>
   <div class="fields rq-fields">
    <div><label for="laanc">LAANC authorization number</label><input id="laanc" autocomplete="off" placeholder="From your LAANC app" value="${esc(S.laanc)}"></div>
    <div><label for="laancAlt">Approved altitude (ft AGL)</label><input id="laancAlt" type="number" min="1" max="400" value="${esc(S.laancAlt)}"></div>
    <div><label for="laancFrom">Approved from</label><input id="laancFrom" type="datetime-local" value="${esc(S.laancFrom)}"></div>
    <div><label for="laancTo">Approved until</label><input id="laancTo" type="datetime-local" value="${esc(S.laancTo)}"></div>
   </div>${auTxt}</details>`;
}
function reqCopy(){
  const D=LAST.D,CS=ceilState(LAST.controlled),plan=reqPlan(CS),v=validateRequest(plan,reqCtx(D,CS));
  if(!v.ok)return;
  const txt=reqText(D,CS,plan,v),box=$("#reqcopybox"),show=()=>{box.style.display="block";box.textContent=txt};
  try{navigator.clipboard.writeText(txt).then(()=>{const b=$("#reqcopy");if(b)b.textContent="Copied";show();setTimeout(()=>{const b=$("#reqcopy");if(b)b.textContent="Copy request details"},1600)}).catch(show)}catch(e){show()}
}

/* ---- Pilot & LAANC tab (Pilot tab brief): Pilot, Aircraft, Remote ID, LAANC request, then the LAANC guides ---- */
const RIDNAMES={std:"Standard Remote ID (built in)",mod:"Broadcast module attached",fria:"Flying inside an FRIA"};
function profileDone(){return {
  pilot:!!(String(S.pilot||"").trim()&&String(S.cert||"").trim()),
  aircraft:!!(String(S.model||"").trim()&&String(S.reg||"").trim()),
  rid:!!(S.ridType&&(S.ridType==="fria"||String(S.ridId||"").trim()))}}
function checklistIssue(){const left=MANUAL_IDS.filter(id=>!S.manual[id]).length;return left?[{id:"checklist",section:"checklist",msg:"Pre-flight checklist: "+left+" item"+(left>1?"s":"")+" left."}]:[]}
function laancNeedState(controlled,CS){
  if(!controlled)return {needed:false,done:true};
  if(authNow(CS).state==="ok")return {needed:true,done:true,authOk:true};
  const D=LAST.D;return {needed:true,done:D?validateRequest(reqPlan(CS),reqCtx(D,CS)).ok:false};
}
// Review fix 1: the ceiling the LAANC request is checked against, and the requested altitude vs that ceiling.
function reqCeil(CS){return faReqCeil(CS)} // review fix 2: lowest over the drawn area, else the launch point
function altNow(CS){return altCeilState(reqPlan(CS).alt,reqCeil(CS))}
function pilotExtra(controlled,CS){const st=startNow();return controlled?{alt:altNow(CS),start:st}:{start:st}}
// Review fix 4: the planned start (only an entered one can be in the past; the default is always the next quarter hour)
function startNow(){return S.req.start?startCheck(parseDT(S.req.start),new Date()):{k:"none",txt:""}}
function startNoteHTML(where){const c=startNow();
  return `<small class="tzlbl" id="${where}StartTz">Time zone: ${esc(tzLabel(parseDT(S.req.start)||new Date()))}</small>`+(c.k==="past"?`<small class="fldnote bad" id="${where}StartNote" role="alert">${esc(c.txt)}</small>`:c.k==="far"?`<small class="fldnote warn" id="${where}StartNote">${esc(c.txt)}</small>`:"")}
// Red (over the ceiling, no grid) or amber (ceiling unknown) box; nothing once an authorization covers the flight.
function altBoxHTML(controlled,CS,cls){if(!controlled||authNow(CS).state==="ok")return "";const a=altNow(CS);
  const al=a.k==="over"&&areaLower(CS);
  if(a.k==="over"||a.k==="nogrid")return `<p class="altbox bad ${cls||""}" role="alert"><b>${a.k==="over"?"Above the LAANC ceiling":"No LAANC grid here"}</b>${esc(a.txt)}${al?` The ${al.area} ft ceiling is in part of your flight area; your launch point is ${al.launch} ft. ${cellsLink}`:""}</p>`;
  if(a.k==="unk")return `<p class="altbox warn ${cls||""}" role="status"><b>Ceiling unknown</b>${esc(a.txt)}</p>`;return ""}
/* Review fix 3: where the requested altitude came from. One value (S.req.alt) + its source (S.req.altSrc: "map" | "user" | "" = default,
   the lowest ceiling). The map only ever writes TO the altitude (faAltAfterEdit), nothing writes back to the map, so there is no loop. */
function altSrcHTML(where){const r=S.req,ask=r.altAsk;
  const lbl=capNotice?"Grid limiter applied":r.alt===""?"Default: the lowest ceiling":r.altSrc==="map"?"Set from map":"Set by you";
  return `<small class="altsrc altsrc-${r.alt===""?"def":r.altSrc==="map"?"map":"user"}" id="${where}AltSrc">${lbl}</small>`+(ask?altAskHTML(where):"")}
function altAskHTML(where){const a=S.req.altAsk;if(!a)return "";
  return `<div class="altask" role="alertdialog" aria-label="Replace the altitude?" id="${where}AltAsk"><span>Replace your ${a.from} ft with the map's value (${a.to} ft)?</span><span class="altask-b"><button type="button" class="pri" data-altask="yes">Replace with ${a.to} ft</button><button type="button" data-altask="no">Keep ${a.from} ft</button></span></div>`}
function altAskAnswer(yes){const a=S.req.altAsk;if(!a)return;if(yes){S.req.alt=String(a.to);S.req.altSrc="map";S.req.altDeclined=""}else S.req.altDeclined=a.from+"|"+a.to;S.req.altAsk=null;render();if(typeof faPanel==="function")faPanel()}
document.addEventListener("click",e=>{const b=e.target.closest("[data-altask]");if(b)altAskAnswer(b.dataset.altask==="yes")});
// The ceiling came from the drawn area and is lower than at the launch point: say so, and link to the cell list.
function areaLower(CS){const RC=reqCeil(CS);return RC.basis==="area"&&RC.ft!=null&&Number.isFinite(CS.ft)&&RC.ft<CS.ft?{area:RC.ft,launch:CS.ft}:null}
const cellsLink=`<a href="#rq-ceilarea" data-showcells="1" class="rq-edit">See which cells →</a>`;
function flyReqHTML(controlled,CS){if(!controlled||authNow(CS).state==="ok")return "";const RC=reqCeil(CS),inArea=RC.basis==="area";
  const t=RC.k==="ok"?"In your LAANC app, request "+RC.ft+" ft AGL or less"+(inArea&&RC.ft!==CS.ft?" (the lowest in your flight area)":"")+". LAANC uses feet above ground, not MSL."
   :RC.k==="zero"?(inArea&&CS.ft>0?"Part of your flight area is 0 ft: no automatic LAANC there. Move the area off those cells, or plan Further Coordination.":"0 ft here: no automatic LAANC. Further Coordination or a waiver is needed.")
   :RC.k==="unk"?"Ceiling not confirmed: check it in your LAANC app before you request.":"";
  return t?`<small class="flyreq${RC.k==="ok"?"":" warn"}" id="flyReq">${esc(t)}</small>`:""}
document.addEventListener("click",e=>{const a=e.target.closest("[data-showcells]");if(!a)return;e.preventDefault();const row=$("#rq-ceilarea");if(!row)return;const d=row.querySelector("details.cellsx");if(d)d.open=true;row.scrollIntoView({behavior:"smooth",block:"center"});row.classList.add("flash");setTimeout(()=>row.classList.remove("flash"),1600)});
function altFieldNote(CS){const a=altNow(CS),al=areaLower(CS);
  if(a.k==="over"&&al)return `<small class="fldnote bad" id="reqAltNote">Above the ${a.ft} ft ceiling in part of your flight area (launch point: ${al.launch} ft). ${cellsLink}</small>`;
  return a.k==="over"?`<small class="fldnote bad" id="reqAltNote">Above the ${a.ft} ft facility map ceiling</small>`:a.k==="nogrid"?`<small class="fldnote bad" id="reqAltNote">No LAANC grid here</small>`:a.k==="unk"?`<small class="fldnote warn" id="reqAltNote">Ceiling unknown</small>`:a.k==="ok"?`<small class="fldnote ok" id="reqAltNote">Within the ${a.ft} ft ceiling</small>`:""}
function goTo(tab,section){const h=tabHash(tab,section);if(location.hash===h)showTab();else location.hash=h}
function checklistHTML(){
  const done=MANUAL_IDS.filter(id=>S.manual[id]).length;
  let m=`<section class="grp psec" id="psec-checklist"><h2>Pre-flight checklist<small>${done}/${MANUAL_IDS.length} confirmed</small></h2><div class="bar"><i style="width:${done/MANUAL_IDS.length*100}%"></i></div>
  <div class="chkbar"><p class="muted pchk-note">Confirm these for every flight. Each flight keeps its own ticks; a new or duplicated flight starts with an empty checklist.</p><div class="chkbtns"><button type="button" id="chkall" ${done===MANUAL_IDS.length?"disabled":""}>Select all</button><button type="button" id="chkclear" ${done?"":"disabled"}>Clear all</button></div></div>`;
  MANUAL.forEach(g=>{m+=`<div class="sub">${g.g}</div>`;g.items.forEach(([id,t,s2])=>{m+=`<label class="todo"><input type="checkbox" data-id="${id}" ${S.manual[id]?"checked":""}><span><b>${esc(t)}</b>${s2?`<small>${esc(s2)}</small>`:""}</span></label>`})});
  return m+"</section>";
}
/* ---- Aircraft picker (Ky's aircraft picker brief, step 3, 2026-12-03) ----
   Catalog = AIRCRAFT_DATA (src/data/aircraft.json, inlined by build.py); pilot-entered aircraft are saved on this device
   (AC_STORE) and turned into profiles by manualProfile() in core.js. S.acId (saved with the profile) is the chosen profile;
   S.model is set to its name so the LAANC request keeps working. No spec value is written here: everything comes from the data. */
const AC_STORE=Store.KEYS.aircraft;
let AC_MANUAL=[];
function acLoad(){const a=Store.json(AC_STORE,[]);AC_MANUAL=Array.isArray(a)?a.filter(e=>e&&typeof e.id==="string"&&manualProfile(e).ok):[]}
function acSave(){if(AC_MANUAL.length)Store.putJSON(AC_STORE,AC_MANUAL);else Store.remove(AC_STORE)}
function acAll(){return (typeof AIRCRAFT_DATA!=="undefined"?AIRCRAFT_DATA.profiles:[]).concat(AC_MANUAL.map(e=>Object.assign(manualProfile(e).profile,{configuration:"Pilot-entered"+(e.saved?", saved "+e.saved:"")})))}
function acById(id){return id?acAll().find(p=>p.id===id)||null:null}
function acSelected(){return acById(S.acId)}
const acModelKey=p=>p.model+(p.source==="pilot"?" (pilot-entered)":"");
const acTag=p=>p.source==="pilot"?`<span class="actag pilot">Pilot-entered</span>`:`<span class="actag mfr">Manufacturer spec</span>`;
function acSelect(id){const p=acById(id);if(!p)return;S.acId=id;S.acMk=p.manufacturer;S.acMdl=acModelKey(p);S.model=p.aircraft;S.acQ="";saveProfile();render()}
function acResultsHTML(q){
  const t=String(q||"").toLowerCase().split(/\s+/).filter(Boolean);if(!t.length)return "";
  const m=acAll().filter(p=>{const h=(p.aircraft+" "+(p.configuration||"")+" "+p.id).toLowerCase();return t.every(x=>h.includes(x))});
  if(!m.length)return `<p class="muted">No match. Use “Add an aircraft manually” below.</p>`;
  return m.slice(0,10).map(p=>`<button type="button" data-acpick="${esc(p.id)}"><b>${esc(p.aircraft)}</b>${acTag(p)}<small>${esc(p.configuration||"")}</small></button>`).join("")+(m.length>10?`<p class="muted">${m.length-10} more. Keep typing to narrow it down.</p>`:"");
}
// One published value with its other units, for display only (rounded).
function acConv(l){const ms=toMs(l.value,l.unit);return esc(r1(l.value)+" "+l.unit)+` <small>about ${[["kt",ms*MS_KT],["mph",ms*MS_MPH],["m/s",ms]].filter(([u])=>u!==l.unit).map(([u,v])=>r1(v)+" "+u).join(" · ")}</small>`}
function acCardHTML(p){
  const L=p.limits||[],U=`<span class="unk">Unknown (not published in our source)</span>`,row=(k,v)=>`<tr><td>${k}</td><td>${v}</td></tr>`;
  const winds=L.filter(l=>l.key==="wind"||l.key==="wind_launch_land"),gust=L.filter(l=>l.key==="gust"),tmin=L.find(l=>l.key==="temp_min"),tmax=L.find(l=>l.key==="temp_max");
  const da=L.find(l=>l.key==="density_alt_max"),oop=L.filter(l=>l.key==="oop_wind");
  const lim=l=>acConv(l)+`<small class="acph">${esc(AC_PHASE_TXT[l.phase]||"")}${l.metric&&p.source!=="pilot"?" · "+esc(l.metric):""}</small>`;
  const temp=l=>l?esc(fmtC(toC(l.value,l.unit))):`<span class="unk">unknown</span>`;
  const urls=[...new Set([p.urls&&p.urls.spec,p.urls&&p.urls.faa,p.urls&&p.urls.extra,...L.map(l=>l.url)].filter(Boolean))];
  const host=u=>{try{return new URL(u).hostname.replace(/^www\./,"")}catch(e){return u}};
  return `<div class="accard"><h3>${esc(p.aircraft)}${acTag(p)}<small>${esc(p.configuration||"")}</small></h3>
   <div class="scroll"><table class="tb"><tbody>
    ${row("Wind",winds.length?winds.map(lim).join("<br>"):U)}
    ${row("Gust limit",gust.length?gust.map(lim).join("<br>"):winds.length?`<span class="muted">${p.source==="pilot"?"Not entered. Gusts are compared with your wind limit for manual review.":"None published. Gusts are compared with the wind rating for manual review."}</span>`:U)}
    ${row("Flight temperature",tmin||tmax?temp(tmin)+" to "+temp(tmax):U)}
    ${da?row("Density altitude ceiling",esc(da.value.toLocaleString()+" m")+` <small>about ${Math.round(da.value/M_FT).toLocaleString()} ft</small>`):""}
    ${oop.length?row("Over people (parachute)",oop.map(l=>esc("Category "+l.oopCategory+": "+r1(l.value)+" "+l.unit+(l.chartPoint==="sea_level"?" at sea level":" at 15,000 ft density altitude"))).join("<br>")+`<br><small>End points only. Use the parachute manual chart.</small>`):""}
    ${row("Water resistance",(p.ingress?esc(p.ingress):`<span class="muted">No IP rating listed</span>`)+(p.rainApproved?"<br>Approved for rain per the flight manual (pilot-entered)":""))}
    ${p.precipitation?row("Precipitation",esc(p.precipitation)):""}
    ${p.faaOop?row("FAA flight over people",esc(p.faaOop==="Reference"?"Weather reference only":"Category "+p.faaOop)+(p.evidence?`<br><small>${esc(p.evidence)}</small>`:"")):""}
    ${p.caveats?row("Notes",`<span class="acnote">${esc(p.caveats)}</span>`):""}
   </tbody></table></div>
   <div class="acsrc">${p.source==="pilot"?`From your flight manual, entered by you and saved on this device. <button type="button" class="acdel" data-acdel="${esc(p.id)}">Delete this aircraft</button>`:
     `Source${urls.length>1?"s":""}: ${urls.map(u=>`<a href="${esc(u)}" target="_blank" rel="noopener">${esc(host(u))} ↗</a>`).join(" · ")}${AIRCRAFT_DATA.sourceReview?" · reviewed "+esc(AIRCRAFT_DATA.sourceReview):""}. Check your flight manual: limits can differ with batteries, payload and firmware.`}</div></div>`;
}
function acFormHTML(){
  const f=S.acForm,v=k=>esc(f[k]==null?"":f[k]),sel=(id,k,list)=>`<select id="${id}" data-acu="${k}">${list.map(u=>`<option${u===f[k]?" selected":""}>${u}</option>`).join("")}</select>`;
  const num=(id,k,label,unit)=>`<div><label for="${id}">${label}</label><div class="acunit"><input id="${id}" data-acf="${k}" value="${v(k)}" autocomplete="off">${unit}</div></div>`;
  return `<div class="acform" id="acform"><h3>Add an aircraft manually</h3><p class="muted">Use the numbers from your flight manual or the maker's spec page. Leave a box empty if it isn't published: SkyClear shows it as unknown. The registration number is on your FAA DroneZone certificate; you can add it later.</p>
   <div class="fields">
    <div><label for="acfMake">Make</label><input id="acfMake" data-acf="make" value="${v("make")}" placeholder="e.g. Autel" autocomplete="off"></div>
    <div><label for="acfModel">Model</label><input id="acfModel" data-acf="model" value="${v("model")}" placeholder="e.g. EVO Nano" autocomplete="off"></div>
    <div><label for="acfReg">FAA registration number</label><input id="acfReg" data-acf="reg" value="${v("reg")}" placeholder="FA3xxxxxxx" autocomplete="off"></div>
    <div><label for="acfRegExp">Registration expires</label><input id="acfRegExp" type="date" data-acf="regExp" value="${v("regExp")}"></div>
    ${num("acfWind","windValue","Max wind",sel("acfWindUnit","windUnit",["m/s","kt","mph","km/h"]))}
    ${num("acfGust","gustValue","Gust limit, if known",`<span>${esc(f.windUnit)}</span>`)}
    ${num("acfTmin","tempMin","Min air temperature",sel("acfTempUnit","tempUnit",["°C","°F"]))}
    ${num("acfTmax","tempMax","Max air temperature",`<span>${esc(f.tempUnit)}</span>`)}
   </div>
   <div class="acchecks"><label><input type="checkbox" data-acf="hasIP"${f.hasIP?" checked":""}> Has an IP rating (water and dust resistance)</label><label><input type="checkbox" data-acf="rainApproved"${f.rainApproved?" checked":""}> Approved for rain per the flight manual</label></div>
   ${f.errors&&f.errors.length?`<p class="acerr" role="alert">${f.errors.map(esc).join(" ")}</p>`:""}
   <div class="acbtns"><button type="button" id="acfsave">Save aircraft</button><button type="button" id="acfcancel">Cancel</button></div></div>`;
}
// FAA registration for the picked drone (preset or pilot-entered), right under the model picker. Saved per drone (drSaveCur).
// Nothing picked: a prompt instead of a box, because a number typed before picking would not belong to any drone.
function acRegHTML(sel){
  if(!sel&&!S.model)return `<p class="acregnote">Pick your drone above, or add it manually, to enter its FAA registration number.</p>`;
  const end=S.regExp?new Date(S.regExp+"T00:00:00"):null,today=new Date();today.setHours(0,0,0,0);
  const st=end&&!isNaN(end)?(end<today?`<small class="bad">Expired ${end.toLocaleDateString()}</small>`:`<small class="ok">Valid until ${end.toLocaleDateString()}</small>`):"";
  return `<div class="acreg"><h3>Registration for ${esc(sel?sel.aircraft:S.model)}</h3><div class="fields">
    <div><label for="reg">FAA registration number</label><input id="reg" value="${esc(S.reg)}" placeholder="FA3xxxxxxx" autocomplete="off"></div>
    <div><label for="regExp">Registration expires</label><input id="regExp" type="date" value="${esc(S.regExp)}">${st}</div></div>${drReuseHTML()}${sel?`<p class="acnote">Registration and Remote ID are saved with this drone, so each flight that uses it gets the right numbers.</p>`:""}</div>`;
}
function acPickerHTML(){
  const all=acAll(),sel=acSelected(),mk=sel?sel.manufacturer:S.acMk||"",mdl=sel?acModelKey(sel):S.acMdl||"";
  const byName=(a,b)=>a.localeCompare(b,undefined,{numeric:true});
  const makers=[...new Set(all.map(p=>p.manufacturer))].sort(byName);
  const models=mk?[...new Set(all.filter(p=>p.manufacturer===mk).map(acModelKey))].sort(byName):[];
  const cfgs=mdl?all.filter(p=>p.manufacturer===mk&&acModelKey(p)===mdl):[];
  const opt=(v,l,on)=>`<option value="${esc(v)}"${on?" selected":""}>${esc(l)}</option>`;
  return `<div class="acpick">
   <div class="acsearch"><label for="acq">Search all aircraft</label><input id="acq" type="search" value="${esc(S.acQ||"")}" placeholder="Type a name, e.g. Mavic 3, X10, Neo" autocomplete="off" aria-describedby="acres"><div id="acres" aria-live="polite">${acResultsHTML(S.acQ)}</div></div>
   <div class="fields acsel">
    <div><label for="acMk">Manufacturer</label><select id="acMk"><option value="">Choose…</option>${makers.map(m=>opt(m,m,m===mk)).join("")}</select></div>
    <div><label for="acMdl">Model</label><select id="acMdl"${mk?"":" disabled"}><option value="">${mk?"Choose…":"Pick a manufacturer first"}</option>${models.map(m=>opt(m,m,m===mdl)).join("")}</select></div>
    <div><label for="acCfg">Configuration</label><select id="acCfg"${mdl?"":" disabled"}><option value="">${mdl?"Choose…":"Pick a model first"}</option>${cfgs.map(p=>opt(p.id,p.configuration,sel&&p.id===sel.id)).join("")}</select><small class="muted">Parachutes, docks and guards change the limits.</small></div>
   </div>
   ${acRegHTML(sel)}
   ${sel?acCardHTML(sel):S.model?`<p class="acold">Saved earlier as “${esc(S.model)}”. Pick it from the list, or add it manually, so SkyClear knows its limits.</p>`:""}
   ${S.acForm?acFormHTML():`<div class="acaddrow"><button type="button" id="acadd">+ Add an aircraft manually</button><span class="muted">Not in the list? Enter the limits from your flight manual.</span></div>`}
  </div>`;
}
// Picker events. Typing in the search box or the manual form updates in place (no full render), so focus never jumps.
document.addEventListener("input",e=>{const t=e.target;
  if(t.id==="acq"){S.acQ=t.value;const r=$("#acres");if(r)r.innerHTML=acResultsHTML(S.acQ);return}
  if(t.dataset&&t.dataset.acf&&S.acForm&&t.type!=="checkbox"){S.acForm[t.dataset.acf]=t.value;if(S.acForm.errors){S.acForm.errors=null;const er=$(".acerr");if(er)er.remove()}}});
document.addEventListener("change",e=>{const t=e.target;
  if(t.dataset&&t.dataset.acf&&S.acForm&&t.type==="checkbox"){S.acForm[t.dataset.acf]=t.checked;return}
  if(t.dataset&&t.dataset.acu&&S.acForm){S.acForm[t.dataset.acu]=t.value;render();return}
  if(t.id==="acMk"||t.id==="acMdl"){
    if(t.id==="acMk"){S.acMk=t.value;S.acMdl=""}else S.acMdl=t.value;
    S.acId="";S.model="";
    const all=acAll(),ms=[...new Set(all.filter(p=>p.manufacturer===S.acMk).map(acModelKey))];
    if(S.acMk&&!S.acMdl&&ms.length===1)S.acMdl=ms[0];
    const cs=S.acMdl?all.filter(p=>p.manufacturer===S.acMk&&acModelKey(p)===S.acMdl):[];
    saveProfile();if(cs.length===1)return acSelect(cs[0].id);render();return}
  if(t.id==="acCfg"){if(t.value)acSelect(t.value);else{S.acId="";S.model="";saveProfile();render()}}});
document.addEventListener("click",e=>{
  const pk=e.target.closest("[data-acpick]");if(pk){acSelect(pk.dataset.acpick);const c=$("#acCfg");if(c)c.focus();return}
  if(e.target.closest("#acadd")){S.acForm={windUnit:"m/s",tempUnit:"°C"};render();const f=$("#acfMake");if(f)f.focus();return}
  if(e.target.closest("#acfcancel")){S.acForm=null;render();const b=$("#acadd");if(b)b.focus();return}
  if(e.target.closest("#acfsave")){const r=manualProfile(S.acForm);if(!r.ok){S.acForm.errors=r.errors;render();return}
    const f=S.acForm,entry={id:"pilot-"+Date.now().toString(36),saved:new Date().toLocaleDateString([], {month:"short",day:"numeric",year:"numeric"})};
    ["make","model","windValue","windUnit","gustValue","tempMin","tempMax","tempUnit"].forEach(k=>entry[k]=f[k]==null?"":String(f[k]).trim());entry.hasIP=!!f.hasIP;entry.rainApproved=!!f.rainApproved;
    // Registration goes to the per-drone store (DR), not the aircraft entry: drTrack() loads it when acSelect() renders.
    const reg=String(f.reg||"").trim(),regExp=String(f.regExp||"");if(reg||regExp){DR.drones[entry.id]=Object.assign(droneDetails({reg,regExp}),{updatedAt:new Date().toISOString()});drSave()}
    AC_MANUAL.push(entry);acSave();S.acForm=null;acSelect(entry.id);return}
  const del=e.target.closest("[data-acdel]");if(del){const p=acById(del.dataset.acdel);if(!p||!confirm("Delete "+p.aircraft+" from this device?"))return;
    AC_MANUAL=AC_MANUAL.filter(x=>x.id!==p.id);acSave();if(DR.drones[p.id]){delete DR.drones[p.id];drSave()}if(S.acId===p.id){S.acId="";S.model="";S.acMdl=""}saveProfile();render();return}
});

/* ---- Pre-flight: Your aircraft vs the weather (aircraft brief, step 4). Shown only when an aircraft is picked.
   Ky's decision: advisory only. It is NOT in the check list (C), so it never changes the status, banner or chip. ---- */
const AC_CHIP={firm:["fail","✕"],advisory:["caution","!"],unknown:["caution","?"],ok:["pass","✓"],info:["info","i"]};
function acWxState(D){
  const p=acSelected();if(!p)return null;
  if(S.wx.mode==="loading")return {p,wait:"Loading weather…"};
  if(S.wx.mode==="sample")return {p,wait:"The weather is SAMPLE data, not live, so it is not compared with your aircraft. Press Refresh on the Weather tab."};
  const W=currentWx(D),CS=ceilState(LAST.controlled),pl=reqPlan(CS),from=pl.start,to=new Date(from.getTime()+Math.max(pl.durMin||60,5)*60000);
  let srcs=[],obsLine="",fcLine="";
  if(W&&W.m){const oi=obsInfo(W.st.icao);
    srcs=srcs.concat(acWxSources(W.m,null,{station:W.st.icao,name:W.st.name,distMi:W.st.dist,brg:W.st.brg,obsAt:oi?oi.at:null,age:oi?oi.k:"unknown"}));
    obsLine=`Observed: METAR ${W.st.icao} ${W.st.name}, ${fmt1(W.st.dist)} mi ${compass(W.st.brg)} of your launch point, `+(oi?`${zfmt(oi.at)} (${tfmt(oi.at)} local, ${agoTxt(oi.min)})`:"observation time not reported")+"."}
  const st=D.wxStations.find(s=>S.wx.taf&&S.wx.taf[s.icao]);
  if(st){const w=tafWindow(S.wx.taf[st.icao],from,to,new Date()),ti=S.wx.tafAt&&S.wx.tafAt[st.icao];
    if(w&&w.covers!=="none"){srcs=srcs.concat(acWxSources(null,w,{name:st.name,distMi:st.dist,brg:st.brg,tafIssued:ti||null}));
      fcLine=`Forecast: TAF ${st.icao} ${st.name}, ${fmt1(st.dist)} mi ${compass(st.brg)}${ti?", issued "+zfmt(ti)+" ("+tfmt(ti)+" local)":""}, for your planned flight ${tfmt(from)}–${tfmt(to)} local${w.covers==="partial"?" (covers only part of it)":""}.`}
    else fcLine=`Forecast: the TAF for ${st.icao} doesn't cover your planned flight ${tfmt(from)}–${tfmt(to)} local.`}
  else fcLine="Forecast: none of the 3 nearest stations issues a TAF.";
  const ge=groundElev();
  return {p,r:aircraftWx(p,srcs,{groundFt:ge.ft,altAglFt:Number.isFinite(pl.alt)?pl.alt:0}),obsLine,fcLine,altTxt:Number.isFinite(pl.alt)?pl.alt+" ft AGL":"ground level"};
}
function acWxHTML(D){
  const X=acWxState(D);if(!X)return "";
  const p=X.p,name=esc(p.aircraft)+(p.source==="pilot"?" (pilot-entered)":" · "+esc(p.configuration||""));
  const head=`<h2>Your aircraft vs the weather<small>advisory · doesn't change the status</small></h2>
   <p class="pad acwxintro">Compared with the ${p.source==="pilot"?"limits you entered":"published limits"} for <b>${name}</b>. <a href="#pilot:aircraft" data-goto="pilot:aircraft">Change aircraft</a>. Your go/no-go call stays yours, and authorization is separate from this check.</p>`;
  if(X.wait)return `<section class="grp" id="sec-acwx">${head}<p class="pad muted">${esc(X.wait)}</p></section>`;
  const r=X.r,row=i=>{const [cls,ic]=AC_CHIP[i.status];const s=i.src;
    const src=s?(s.kind==="observed"?"METAR "+s.station:"TAF "+s.station+(s.period&&s.period.from?" · "+tfmt(s.period.from)+"–"+tfmt(s.period.to)+" local":"")):(i.limit?(p.source==="pilot"?"Pilot-entered":"Manufacturer spec"):"");
    return `<div class="row"><div class="chip s-${cls}" aria-label="${esc(i.status)}">${ic}</div><div><div class="l">${esc(i.title)}</div><div class="v acv">${esc(i.text)}</div>${src?`<div class="src">${esc(src)}</div>`:""}</div></div>`};
  const sum=r.triggered?`<p class="pad acwxsum warn"><b>${esc(r.summary)}.</b>${r.unknown.length?" Unknown: "+esc(listAnd(r.unknown))+".":""}</p>`:`<p class="pad acwxsum"><b>${esc(r.summary)}</b></p>`;
  return `<section class="grp" id="sec-acwx">${head}${sum}${r.items.filter(i=>i.metric!=="source"||i.status!=="info").map(row).join("")}
   <div class="acwxsrc"><p>${esc(X.obsLine||"Observed: no report loaded.")}</p><p>${esc(X.fcLine)}</p>${r.items.some(i=>i.metric==="da")?`<p>Density altitude uses your planned altitude (${esc(X.altTxt)}).</p>`:""}<p>Airport reports can differ from your launch site and flight altitude.</p></div></section>`;
}
// One line for the record card and the copied record.
function acWxLine(D){const X=acWxState(D);if(!X)return null;const p=X.p;return {ac:p.aircraft+" ("+(p.source==="pilot"?"pilot-entered":"manufacturer spec, "+(p.configuration||""))+")",txt:X.wait||X.r.summary+(X.r.triggered?": "+X.r.items.filter(i=>i.status==="firm"||i.status==="advisory").map(i=>i.title.toLowerCase()).join(", "):"")}}

// Link from the Aircraft section to this drone's weather check on Pre-flight (shown once an aircraft is picked).
function acGoHTML(){const p=acSelected();return p?`<p class="acgo"><a href="#preflight:aircraft" data-goto="pre:aircraft">Check the ${esc(p.aircraft)} against the weather on Pre-flight →</a></p>`:""}

function pilotHTML(D,controlled,CS){
  const done=profileDone(),ed=S.pedit,today=new Date();today.setHours(0,0,0,0);
  // A section only collapses when it was complete when you arrived or you pressed Done: never while you are typing in it.
  Object.keys(done).forEach(k=>{if(!done[k])ed[k]=true});
  const addM=(ds,n)=>{if(!ds)return null;const d=new Date(ds+"T00:00:00");if(isNaN(d))return null;d.setMonth(d.getMonth()+n);return d};
  const dstat=(d,okTxt)=>d?(d<today?`<small class="bad">Expired ${d.toLocaleDateString()}</small>`:`<small class="ok">${okTxt} ${d.toLocaleDateString()}</small>`):"";
  const trnDue=addM(S.trnDate,24)&&(()=>{const d=addM(S.trnDate,25);d.setDate(1);d.setDate(0);return d})();
  const fld=(id,label,ph,val,extra)=>`<div><label for="${id}">${label}</label><input id="${id}" value="${esc(val)}" placeholder="${ph}" autocomplete="off" ${extra||""}></div>`;
  const issues=pilotIssues(S,laancNeedState(controlled,CS),pilotExtra(controlled,CS)).concat(checklistIssue());
  const sec=(key,title,summary,body)=>{
    const collapsed=done[key]&&!ed[key];
    return `<section class="grp psec" id="psec-${key}"><h2>${title}${done[key]?'<small class="pok">✓ complete</small>':'<small class="pmiss">needs details</small>'}</h2>${collapsed?
      `<div class="psum"><span>${summary} <b class="pchk">✓</b></span><button type="button" data-pedit="${key}">Edit</button></div>`:
      body+(done[key]?`<div class="pdone"><button type="button" data-pdone="${key}">Done</button></div>`:"")}</section>`;
  };
  const last4=v=>{v=String(v||"");return v.length>4?"ending "+v.slice(-4):v};
  const pilotBody=`<div class="fields">
     <div><label for="pilot">Pilot name</label><input id="pilot" value="${esc(S.pilot)}" placeholder="First and last name" autocomplete="off"></div>
     ${fld("cert","Certificate number (Part 107 or TRUST)","Certificate no.",S.cert)}
     <div><label for="certDate">Certificate issued</label><input id="certDate" type="date" value="${esc(S.certDate)}"></div>
     <div><label for="trnDate">Last recurrent training</label><input id="trnDate" type="date" value="${esc(S.trnDate)}">${dstat(trnDue,"Current through")}</div>
     <div><label for="reqPhone">Contact phone</label><input id="reqPhone" type="tel" value="${esc(S.phone)}" autocomplete="tel"></div>
     <div><label for="reqEmail">Email (optional)</label><input id="reqEmail" type="email" value="${esc(S.email)}" autocomplete="email"></div></div>`;
  const acBody=acPickerHTML()+acGoHTML();
  const ridBody=`<div class="fields"><div><label for="ridType">Compliance method</label><select id="ridType"><option value="">Choose…</option>${Object.entries(RIDNAMES).map(([k,v])=>`<option value="${k}" ${S.ridType===k?"selected":""}>${v}</option>`).join("")}</select></div>
     ${fld("ridId","Remote ID serial or session ID",S.ridType==="fria"?"Not needed inside an FRIA":"From the aircraft or module label",S.ridId)}</div>`;
  const laancSec=controlled?laancReqHTML(D,controlled,CS):`<section class="grp"><h2>LAANC request</h2><p class="pad muted">No LAANC is needed at this spot: the FAA shows no controlled airspace at the surface here. If you move the pin into controlled airspace, the request form appears here.</p></section>`;
  const recLine=`<a href="#flights" class="precsum" data-tab="fl">Pre-flight record: <b>${esc(LAST.ov?LAST.ov.t:"")}</b> · view it on the Flights tab →</a>`;
  return `<div class="reqhead"><h1>Pilot &amp; LAANC</h1><p>Your details, your drone and your LAANC request. <b>Pilot details are shared by every flight.</b> The aircraft, flight type, purpose, checklist and LAANC request belong to the <b>open flight</b> named at the top of the page. Registration and Remote ID are saved with each drone. All of it stays on this device.</p></div>
   <nav class="psubnav" aria-label="Pilot and LAANC sections"><a href="#pilot:pilot" data-goto="pilot:pilot">Pilot</a> · <a href="#pilot:aircraft" data-goto="pilot:aircraft">Aircraft</a> · <a href="#pilot:rid" data-goto="pilot:rid">Remote ID</a> · <a href="#pilot:checklist" data-goto="pilot:checklist">Checklist</a> · <a href="#pilot:laanc" data-goto="pilot:laanc">LAANC</a></nav>
   ${issues.length?`<div class="ptodo"><b>Still needed:</b> ${issues.map(i=>`<a href="${tabHash("pilot",i.section)}" data-goto="pilot:${i.section}">${esc(i.msg)}</a>`).join(" ")}</div>`:`<div class="ptodo ok"><b>✓ Everything on this tab is complete.</b></div>`}
   ${altBoxHTML(controlled,CS,"top")}
   <div class="saved">${hasProfile()?`<span>✓ Saved on this device. It fills in automatically next time.</span><span class="savedbtns"><button id="xfershow" type="button">Copy to another device (QR)</button><button id="xfersave" type="button">Save to a file</button><button id="xferimport" type="button">Import from another device</button><button id="profclear" type="button">Clear saved info</button></span>`:`<span>Fill this in once. SkyClear saves it on this device only.</span><span class="savedbtns"><button id="xferimport" type="button">Import from another device</button></span>`}</div>
   ${sec("pilot","Pilot",esc(S.pilot)+" · Cert "+esc(last4(S.cert))+(S.phone?" · "+esc(S.phone):""),pilotBody)}
   ${sec("aircraft","Aircraft",(()=>{const p=acSelected();return esc(S.model)+(p?" ("+esc(p.source==="pilot"?"pilot-entered":p.configuration)+")":"")})()+" · "+esc(S.reg),acBody).replace(/(<button type="button" data-pedit="aircraft">Edit<\/button><\/div>)/,"$1"+acGoHTML())}
   ${sec("rid","Remote ID",esc(RIDNAMES[S.ridType]||"")+(S.ridId?" · "+esc(S.ridId):""),ridBody)}
   ${checklistHTML()}
   <div id="psec-laanc">${laancSec}</div>
   ${recLine}`;
}
function updateTabBar(ov,controlled,CS){
  const chip=$("#schip");if(chip){chip.textContent=S.wx.mode==="loading"?"…":ov.t;chip.className="schip s-"+ov.k;chip.setAttribute("aria-label","Status "+ov.t+". Go to the Pre-flight tab")}
  const dot=$("#pdot");if(!dot)return;
  // Count only the set-once items (pilot, aircraft, Remote ID) and an unfinished LAANC request. The per-flight
  // checklist is left out: it has its own count, and each flight has its own. Nothing shows when the count is zero.
  const iss=pilotIssues(S,laancNeedState(controlled,CS),pilotExtra(controlled,CS));
  dot.hidden=!iss.length;
  if(iss.length){dot.innerHTML=iss.length+'<span class="tc-txt">&nbsp;to do</span>';dot.title=iss.map(i=>i.msg).join(" ");dot.setAttribute("aria-label",iss.length+" to do: "+dot.title)}
  else{dot.textContent="";dot.removeAttribute("title");dot.removeAttribute("aria-label")}
}

/* ---- LAANC tab ---- */
// Contact details checked 2026-11-25 on each company's own website. Only list what the company publishes.
const LAANC_APPS=[
 {name:"Aloft Air Control",by:"Aloft (a Versaterm company)",cost:"Free for individual pilots",
  web:["air.aloft.ai","https://air.aloft.ai"],site:["aloft.ai","https://www.aloft.ai"],help:["Aloft help center","https://www.aloft.ai/help-category/air-control-for-individual-pilots"],
  email:"support@aloft.ai",phone:null,phoneNote:"Aloft does not publish a support phone number. Use email or the Get Support button in its help center.",
  apps:"iPhone and Android: search \"Aloft Air Control\" in the App Store or Google Play.",
  steps:["Install Aloft Air Control and create a free account.","Open your profile and add your phone number. Part 107 pilots also add their certificate number.","Search for your launch location, or use your current position on the map.","Draw the flight area and set the maximum altitude. Stay at or below the grid number (see Grid ceiling at pin and check the whole flight area).","Choose the date, start time and how long you will fly, then submit the LAANC request.","Approval inside the grid usually comes back within seconds. Copy the authorization number shown on the approved request."]},
 {name:"AirHub Portal",by:"Airspace Link",cost:"Free Personal plan (includes LAANC)",
  web:["portal.airspacelink.com","https://portal.airspacelink.com"],site:["airspacelink.com","https://airspacelink.com"],help:["Airspace Link support","https://support.airspacelink.com"],
  email:"helpdesk@airspacelink.com",phone:"(800) 783-3712",phoneNote:"Main company line from the Airspace Link contact page. For app help, the helpdesk email or support case form is the official route.",
  extra:["Submit a support case","https://airspacelink.com/create-support-case"],
  apps:"iPhone and Android: \"AirHub Portal\" by Airspace Link. Check the publisher name; a look-alike app is not theirs.",
  steps:["Install AirHub Portal or open portal.airspacelink.com and create a free Personal account.","Add your phone number to your profile. It is required for LAANC.","Tap (+) then Operation, or drop a pin on your launch spot and tap Get Approval.","Give it a title, draw a circle or box around the flight area and enter the Max Altitude in feet AGL (at or below the grid number).","Set the start time, duration and time zone, then pick yourself as Pilot in Command and choose the aircraft.","In the Compliance section, submit the LAANC authorization. Copy the authorization number once it is approved."]}
];
function laancNow(loading,controlled,cap0,gridOk,ge0,CS0){CS0=CS0||{};
  const pe=$("#laancprof");
  if(pe){const rid={std:"Standard Remote ID (built in)",mod:"Broadcast module attached",fria:"Flying inside an FRIA"}[S.ridType]||"";
    const r=(l,v)=>`<tr><th>${l}</th><td class="n">${v?esc(v):`<span class="muted">not entered</span>`}</td></tr>`;
    pe.innerHTML=`<table class="tb kv"><tbody>${r("Pilot",S.pilot)}${r(certLabel(S.cert,S.ftype),S.cert)}${r("Aircraft",S.model)}${r("FAA registration",S.reg)}${r("Remote ID",rid+(S.ridId?(rid?" · ":"")+S.ridId:""))}</tbody></table><p class="note">${hasProfile()?"Saved on this device. Edit it in the Pilot section above.":"Fill this in once in the Pilot, Aircraft and Remote ID sections above. It is saved on this device."} Aloft and AirHub ask for the same details when you set up your profile and aircraft.</p>`}
  const e=$("#laancnow");if(!e)return;
  const L=S.loc,pos=L.lat.toFixed(5)+", "+L.lon.toFixed(5);
  e.innerHTML=loading?`<p class="muted">Checking airspace…</p>`:controlled
   ?`<div class="lnow need"><b>LAANC needed here</b><span>${esc(pos)} · ${esc(L.label||"")}</span><span>Ask for <b>${cap0===0?"0 ft: no automatic LAANC here (further coordination or waiver needed)":CS0.k==="nogrid"?"no UAS Facility Map grid here: use FAA DroneZone":gridOk?cap0+" ft AGL or lower":"the altitude in your LAANC app (grid not confirmed here)"}</b>${ge0.ft!=null&&gridOk&&cap0>0?" ("+(ge0.ft+cap0)+" ft MSL)":""}. Use these coordinates in the LAANC app.</span></div>`
   :`<div class="lnow ok"><b>No LAANC needed here</b><span>${esc(pos)} · ${esc(L.label||"")}</span><span>The FAA layer does not show controlled airspace at the surface here. Still check TFRs before flying.</span></div>`;
}
function laancHTML(){ // Pilot & LAANC tab: your spot right now, then two links. The full provider guides are on Resources (laancGuidesHTML).
  const lk=x=>`<li><span class="rl"><a href="${x.web[1]}" target="_blank" rel="noopener">${esc(x.name)}<span class="sr"> (opens in a new tab)</span> ↗</a></span><span class="rd">${esc(x.cost)}</span></li>`;
  return `<div class="reqhead"><h1>LAANC</h1><p>LAANC is the FAA's automatic approval for flying in controlled airspace near airports. You don't call anyone: you ask through an FAA-approved app, and at or below the grid altitude the answer usually comes back in seconds.</p></div>
  <section class="grp"><h2>Your spot right now<small>from the Pre-flight scan</small></h2><div class="req" id="laancnow"></div></section>
  <section class="grp" id="psec-providers"><h2>Request LAANC<small>open your app</small></h2><ul class="rlist">${LAANC_APPS.map(lk).join("")}</ul>
   <p class="pad muted">Costs, phone apps, support and step-by-step help are on the <a href="#resources:guides" data-goto="res:guides">Resources tab</a>.</p></section>`;
}
function laancGuidesHTML(){ // Resources tab: provider cards, the FAA list and tips (moved here from Pilot & LAANC)
  const a=t=>`<a href="${t[1]}" target="_blank" rel="noopener">${esc(t[0])}</a>`;
  const card=x=>`<section class="grp"><h2>${esc(x.name)}<small>${esc(x.by)}</small></h2><div class="req">
   <table class="tb kv"><tbody>
    <tr><th>Cost</th><td>${esc(x.cost)}</td></tr>
    <tr><th>Web app</th><td>${a(x.web)}</td></tr>
    <tr><th>Phone apps</th><td>${esc(x.apps)}</td></tr>
    <tr><th>Support email</th><td class="n"><a href="mailto:${x.email}">${esc(x.email)}</a></td></tr>
    <tr><th>Phone</th><td>${x.phone?`<a class="n" href="tel:+1${x.phone.replace(/\D/g,"")}">${esc(x.phone)}</a><small>${esc(x.phoneNote)}</small>`:`<span class="muted">Not published</span><small>${esc(x.phoneNote)}</small>`}</td></tr>
    <tr><th>Help</th><td>${a(x.help)}${x.extra?" · "+a(x.extra):""} · ${a(x.site)}</td></tr>
   </tbody></table>
   <h3>How to request</h3><ol class="steps">${x.steps.map(s=>`<li>${esc(s)}</li>`).join("")}</ol></div></section>`;
  return `<section class="grp" id="psec-guides"><h2>LAANC providers and guides<small>how to request it</small></h2><p class="pad muted">LAANC is the FAA's automatic approval for flying in controlled airspace near airports. Ask through an FAA-approved app.</p></section>
  ${LAANC_APPS.map(card).join("")}
  <section class="grp"><h2>All FAA-approved LAANC providers<small>from faa.gov</small></h2>${fileLaancHTML(false).replace('<b>File LAANC</b>','<b>Providers</b>')}</section>
  <section class="grp"><h2>Good to know</h2><div class="req"><ul>
   <li><b>Part 107 or recreational:</b> both can use LAANC. Recreational flyers need their TRUST certificate and pick recreational in the app.</li>
   <li><b>Altitude:</b> ask at or below the grid number for fast approval. Above the grid is "further coordination": a manual FAA review that should be filed days ahead and can take a long time or be declined.</li>
   <li><b>Fly what was approved:</b> stay inside the area, altitude and time window on the authorization.</li>
   <li><b>Not covered by LAANC:</b> TFRs and NOTAMs. Check tfr.faa.gov and the TFRs shown in your LAANC app.</li>
   <li><b>No LAANC grid at a spot:</b> requests there go through the FAA DroneZone instead.</li>
  </ul><p class="note">Contact details were checked on each company's website on Nov 25, 2026. SkyClear is not affiliated with Aloft or Airspace Link.</p></div></section>`;
}

/* ---- Resources: where SkyClear gets its information (plain language, with a live status for this visit) ---- */
function howHTML(){
  const st=(k,t)=>`<span class="hst hst-${k}">${esc(t)}</span>`;
  const L=S.loc,wx=S.wx.mode,F=S.faa,T=S.tfr||{state:"none"};
  const savedOK=SAVED&&!SAVED.err,savedOld=(savedAgeDays()||0)>SAVED_MAX_DAYS;
  const items=[
   ["Your location",
    L.src==="gps"?st("ok","Phone GPS, ±"+Math.round(L.acc||0)+" m"):L.src==="address"?st("ok","Address lookup"):L.pin?st("ok","Dropped pin"):st("info","Set by you"),
    "SkyClear asks your phone for its GPS position. You can also type an address (looked up with OpenStreetMap, the US Census Bureau and, near Los Angeles, LA County), drop a pin on the map, or pick a preset."],
   ["Weather (METAR and TAF)",
    wx==="live"?st("ok","Working · "+tfmt(S.wx.at)):wx==="loading"?st("wait","Loading"):st("bad","Not reachable · showing SAMPLE"),
    "Live airport weather reports and forecasts from the National Weather Service's Aviation Weather Center (aviationweather.gov), for the 3 nearest weather stations. Each report shows how old it is. If the weather service can't be reached, SkyClear shows clearly labeled SAMPLE text instead, never old weather passed off as live."],
   ["Airspace and the LAANC ceiling",
    F.state==="none"?st("wait","Loading"):F.state==="live"&&!F.gridErr?st("ok",F.viaRelay?"Working (backup route)":"Working · live FAA data"):savedOK?st("warn","FAA not reachable · using saved FAA data"):st("bad","Not reachable"),
    "Whether you're in controlled airspace, and how high LAANC allows you to fly there, come live from the FAA's own airspace and UAS Facility Map data. If the FAA website isn't working, SkyClear uses a saved copy of the FAA's UAS Facility Map ceilings as a backup, shown in amber with its date so you know to confirm it in your LAANC app."],
   ["Saved FAA ceiling backup",
    savedOK?(savedOld?st("warn","Older than "+SAVED_MAX_DAYS+" days · "+SAVED.effTxt):st("ok","Ready · dated "+SAVED.effTxt))+(SAVED.src==="device"?" "+st("info","Refreshed on this device"):""):SAVED&&SAVED.err?st("bad","Not loaded"):st("wait","Loading"),
    "A copy of the FAA ceiling grid for California, western Nevada and the edges of Arizona and Oregon, kept inside SkyClear (and on your phone for offline use). It is also what the \"Ceiling grid\" map layer shows. When both are available, SkyClear compares them and uses the lower ceiling. Refresh downloads the FAA grid again (several MB, so use Wi-Fi if you can) and keeps it on this device only.",savedRefreshHTML()],
   ["Temporary flight restrictions (TFRs)",
    T.state==="live"?(tfrIsStale(T)?st("warn","Stale · "+tfrUpdated(T)):st("ok","Working · "+T.total+" TFRs checked · "+tfrUpdated(T).toLowerCase())):T.skipped?st("warn","Not checked"):T.state==="error"?st("bad","Not reachable"):st("wait","Loading"),
    "Checked against the FAA's TFR list (tfr.faa.gov) for your planned flight time: inside an active TFR is NO-GO, a TFR within 5 miles is a caution named in the status banner, and any TFR within 10 miles is listed. The FAA's TFR site may be incomplete, so SkyClear says how old the data is, warns when it is more than 15 minutes old, and points you to the official sources."],
   ["NOTAMs",
    st("info","In testing · not used yet"),
    "SkyClear has access to the FAA NOTAM Management Service for testing. A NOTAM check for TFRs and drone-activity notices is built and running on the FAA's pre-production (staging) data, so it isn't used here yet. It will be switched on after the FAA approves production access. Until then, use the FAA NOTAM Search link above before you fly."],
   ["Airports and radio frequencies",
    st("ok","Built in · FAA data effective "+(typeof NASR_EFF!=="undefined"?NASR_EFF:"n/a")),
    "Airport names, classes, tower and CTAF frequencies and weather stations come from the FAA's official airport database, which the FAA updates every 28 days. Some Los Angeles airports use the frequencies printed on the sectional chart."],
   ["Charts on the map",
    st("ok","Built in · all five charts valid "+CHART.from+" to "+CHART.to),
    "The FAA's Los Angeles, San Francisco, Las Vegas and Phoenix sectional charts and the San Diego terminal chart, on top of an Esri street map. All five are from the same FAA edition."],
   ["Ground elevation and place name",
    S.elev&&S.elev.at?st("ok",S.elev.src):S.elev&&S.elev.err?st("warn","Backup "+S.elev.err+" · ground elevation Unknown"):st("wait","Loading"),
    "Ground height comes from the US Geological Survey, and the nearest town name from the National Weather Service. SkyClear adds the USGS terrain estimate at the pin to the recommended AGL height. Only if the USGS point lookup fails, SkyClear tries Open Topo Data’s 10 m USGS terrain dataset. If both fail, use Retry elevation. MSL stays unavailable until the lookup succeeds."],
   ["Obstacles",
    S.obs&&S.obs.state==="live"?(obsOld(S.obs)?st("warn","Older than the 56-day cycle · "+S.obs.currency):st("ok","Built in · FAA file current "+S.obs.currency)):S.obs&&S.obs.state==="error"?st("bad","Not loaded"):S.obs&&S.obs.state==="outside"?st("info","Not covered here"):st("wait","Loading"),
    "Towers, buildings, poles, wind turbines and other structures from the FAA Digital Obstacle File (new edition every 56 days), kept inside SkyClear for the chart area. They're drawn on the map and counted within your Around you radius. Trees and most cranes aren't in the file, and obstacles never change the GO / HOLD / NO-GO call."],
   ["Sunrise and sunset",
    st("ok","Calculated on your device"),
    "Worked out on your device from your position and the date; nothing is looked up."],
  ];
  return `<section class="grp" id="res-how"><h2>Where SkyClear gets its information<small>status for this visit</small></h2>
   <ul class="howlist">${items.map(([h,s,d,x])=>`<li><div class="howh"><b>${esc(h)}</b>${s}</div><p>${esc(d)}</p>${x||""}</li>`).join("")}</ul>
   <p class="howfoot">When something can't be checked, SkyClear says so in amber instead of guessing. To look things up, SkyClear sends your map position to the FAA, USGS and the National Weather Service, to Open Topo Data if the USGS pin lookup fails or you request area terrain, and any address you type to OpenStreetMap, the US Census Bureau and, near Los Angeles, LA County. TFRs are checked on SkyClear's own server, so the FAA never sees your location for that check. Our host keeps normal server logs for a short time. Your pilot and drone details stay on this device. There are no accounts, ads or tracking.</p></section>`;
}
function howUpdate(){const el=$("#res-how-wrap");if(el)el.innerHTML=howHTML()}

/* ---- Resources tab ---- */
// Every URL and phone number below was checked on 2026-11-25 (FAA UAS Support Center number and
// email from faa.gov/uas/contact_us; NOTAM Search is the link on the FAA's own NOTAM page).
const RES_METAR_IDS="KLAX,KHHR,KBUR,KTOA,KSMO,KLGB";
const RES={
  tfr:"https://tfr.faa.gov/",
  notam:"https://notams.aim.faa.gov/notamSearch/",
  metar:"https://aviationweather.gov/data/metar/?ids="+RES_METAR_IDS,
  parks:"https://www.parks.ca.gov/?page_id=29229"
};
/* FAA Part 107 operational waivers (Ky's brief, 2026-12-03): informational panel at the bottom of Resources, in the place of the
   old Los Angeles TAC panel. Links checked 2026-12-03 (all 200); the filing steps match the FAA's ASHub waiver instructions PDF. */
const WAIVER_RULES=[["§ 107.25","Fly from a moving vehicle or aircraft outside the rule’s allowances."],["§ 107.29(a)(2) and (b)","Fly at night or during civil twilight without the required anti-collision lighting."],
 ["§ 107.31","Fly beyond visual line of sight (BVLOS)."],["§ 107.33","Deviate from visual observer requirements when using a visual observer."],["§ 107.35","Operate more than one drone at the same time as a single pilot."],
 ["§ 107.37(a)","Deviate from the requirement to yield right of way to other aircraft."],["§ 107.39","Fly over people outside the conditions Part 107 allows."],["§ 107.51(a)","Fly faster than 87 knots (100 mph) groundspeed."],
 ["§ 107.51(b)","Fly above 400 feet AGL outside the Part 107 structure exception."],["§ 107.51(c)","Fly with less than 3 statute miles of visibility from the control station."],
 ["§ 107.51(d)","Fly closer to clouds than 500 feet below or 2,000 feet horizontally."],["§ 107.145","Fly over moving vehicles outside the conditions Part 107 allows."]];
function waiverHTML(){
  const card=(u,t,d)=>`<a class="tacthumb wvcard" href="${u}" target="_blank" rel="noopener"><b>${t} ↗</b><small>${d}</small><span class="sr"> (opens in a new tab)</span></a>`;
  return `<section class="grp" id="res-waivers"><h2>FAA Part 107 operational waivers</h2>
   <p class="wvintro">A Part 107 operational waiver lets you request FAA approval to fly outside a specific operating rule. Whether you need one depends on the planned flight. A routine solo flight within visual line of sight can be flown without a visual observer when the other Part 107 requirements are met.</p>
   <div class="tacgrid wvgrid">${card("https://www.faa.gov/ais_services","Apply for a waiver","Start and track your application in Aviation Safety Hub.")}${card("https://www.faa.gov/uas/commercial_operators/part_107_waivers/ASHub_Waiver_Instructions.pdf","FAA filing guide (PDF)","See the FAA’s application steps and required fields.")}${card("https://faadronezone-access.faa.gov/","FAA DroneZone","Request separate airspace authorization when a waivered flight requires access to controlled airspace.")}</div>
   <div class="req wvsteps"><h3>How to file</h3><ol>
    <li><b>Start the application.</b> In Aviation Safety Hub, select <b>Request a Waiver → Part 107 Operational Waiver → Begin Application</b>.</li>
    <li><b>Describe the flight.</b> Enter the responsible party, aircraft, dates, location, and operating details. Review which regulations the portal adds based on your answers.</li>
    <li><b>Add supporting documents.</b> The FAA recommends a Concept of Operations (CONOPS) describing flight procedures, risks, and mitigations. Add relevant maps or procedures. Review your entries before continuing to Safety Evaluation because the earlier sections become locked.</li>
    <li><b>Submit and track.</b> Open <b>Safety Evaluation</b> under <b>Action Items</b>, complete the safety questions, and select <b>Submit Waiver</b>. Track the case in <b>My Dashboard</b> and respond through <b>Action Items</b> if the FAA requests more information.</li></ol>
    <p class="wvplan"><b>Plan ahead.</b> The FAA guide recommends setting the proposed start date at least <b>90 days after applying</b>.</p></div>
   <details class="taclegend wvrules"><summary>See all 12 reasons to request a waiver</summary>
    <table class="tb"><thead><tr><th scope="col">Rule</th><th scope="col">When you might need a waiver</th></tr></thead><tbody>${WAIVER_RULES.map(([r,d])=>`<tr><td>${r}</td><td>${d}</td></tr>`).join("")}</tbody></table></details>
   <div class="req wvlaanc"><h3>Already have LAANC approval?</h3><p>Check the approved altitude, area, and flight window. If you only need to fly higher than the FAA grid allows, Part 107 pilots can request <a href="https://www.faa.gov/uas/getting_started/laanc" target="_blank" rel="noopener">LAANC Further Coordination<span class="sr"> (opens in a new tab)</span> ↗</a> for flights up to 400 feet AGL. If your operation requires both a waiver and controlled-airspace authorization, file the operational waiver through Aviation Safety Hub and the airspace authorization through FAA DroneZone.</p></div></section>`;
}
function resHTML(){
  const ext=(u,t)=>`<a href="${u}" target="_blank" rel="noopener">${t}<span class="sr"> (opens in a new tab)</span> ↗</a>`;
  const aloft=LAANC_APPS[0],airhub=LAANC_APPS[1];
  const row=(link,desc)=>`<li><span class="rl">${link}</span><span class="rd">${desc}</span></li>`;
  const sec=(id,h,items)=>`<section class="grp" id="${id}"><h2>${h}</h2><ul class="rlist">${items.join("")}</ul></section>`;
  return `<div class="reqhead"><h1>Drone Pilot Resources</h1><p>Official sources for current restrictions, weather and rules. SkyClear links to them; always check the source itself for the latest information before you fly.</p></div>
  <nav class="quick" aria-label="Quick links">
   <a class="qk" href="${RES.tfr}" target="_blank" rel="noopener"><b>TFRs</b><small>FAA temporary flight restrictions</small></a>
   <a class="qk" href="${RES.notam}" target="_blank" rel="noopener"><b>NOTAMs</b><small>FAA NOTAM Search</small></a>
   <a class="qk" id="qk-wx" href="${RES.metar}" target="_blank" rel="noopener"><b>Weather</b><small id="qk-wx-ids">METARs: ${RES_METAR_IDS.replace(/,/g,", ")}</small></a>
   <a class="qk" href="${RES.parks}" target="_blank" rel="noopener"><b>Launch Site Rules</b><small>California State Parks drone rules</small></a>
  </nav>
  ${laancGuidesHTML()}
  <div id="res-how-wrap"></div>
  ${sec("res-airspace","Airspace and authorization",[
    row(ext(aloft.web[1],"Aloft Air Control"),"Airspace checks and LAANC authorization. Step-by-step guide is in <a href=\"#resources:guides\">LAANC providers and guides</a> above."),
    row(ext(airhub.web[1],"AirHub Portal (Airspace Link)"),"Airspace checks and authorization. Step-by-step guide is in <a href=\"#resources:guides\">LAANC providers and guides</a> above."),
    row(ext("https://www.faa.gov/uas/getting_started/temporary_flight_restrictions","FAA Temporary Flight Restrictions"),"Check active and upcoming TFRs. Verify the boundaries, altitude and effective times for your flight."),
    row(ext(RES.notam,"FAA NOTAM Search"),"Check notices for the flight area and nearby airports. Example identifiers: KLAX, KHHR, KBUR, KTOA, KSMO, KLGB."),
    row(ext("https://www.faa.gov/uas/commercial_operators/uas_facility_maps","FAA UAS Facility Maps"),"The altitude grid at your exact flight location. Get FAA authorization where it is required.")])}
  ${sec("res-weather","Weather",[
    row(ext(RES.metar,"SoCal METARs"),"Timestamped observations for LAX, Hawthorne, Burbank, Torrance, Santa Monica and Long Beach."),
    row(ext("https://www.weather.gov/","NWS Local Forecast"),"The forecast for the launch site. Verify actual conditions before takeoff."),
    row(ext("https://www.1800wxbrief.com/","Flight Service (1800wxbrief.com)"),"Official flight briefings, also by phone at 1-800-WX-BRIEF.")])}
  ${sec("res-site","Launch site",[
    row(ext(RES.parks,"California State Parks Drone Rules"),"Check the individual park or district's posted rules. For other sites, verify launch and landing rules with the land manager.")])}
  ${sec("res-rules","Registration and rules",[
    row(ext("https://faadronezone-access.faa.gov/","FAA DroneZone"),"Manage registration and submit applicable FAA authorization requests."),
    row(ext("https://www.faa.gov/uas/getting_started/remote_id","FAA Remote ID"),"Remote ID requirements and compliance options."),
    row(ext("https://www.faa.gov/uas/recreational_flyers","FAA Recreational Flying and TRUST"),"Recreational flying requirements and the TRUST test.")])}
  ${sec("res-charts","Charts and communications",[
    row(ext("https://www.faa.gov/air_traffic/flight_info/aeronav/digital_products/dafd/","FAA Chart Supplement"),"Airport communications, weather sources and procedures. SkyClear's own FAA chart layers are on the <a href=\"#preflight\">Pre-flight map</a>.")])}
  <section class="grp" id="res-phone"><h2>Phone numbers and coordination</h2><div class="scroll"><table class="tb"><thead><tr><th>Contact</th><th>Number</th><th>When</th></tr></thead><tbody>
   <tr><td><b>Emergency services</b></td><td class="n"><a href="tel:911">911</a></td><td>An immediate threat to life or safety.</td></tr>
   <tr><td><b>FAA UAS Support Center</b></td><td class="n"><a href="tel:+18443596982">844-359-6982</a><small><a href="mailto:UASHelp@faa.gov">UASHelp@faa.gov</a></small></td><td>Drone rules, registration and authorization questions.</td></tr>
   <tr><td><b>Flight Service</b></td><td class="n"><a href="tel:+18009927433">1-800-WX-BRIEF</a><small>1-800-992-7433</small></td><td>Official weather and NOTAM briefings.</td></tr>
   <tr><td><b>Site owner or land manager</b></td><td>Varies by site</td><td>Use the contact for the actual launch location.</td></tr>
   <tr><td><b>ATC coordination</b></td><td>See your authorization</td><td>Use the contact in your authorization when coordination is required.</td></tr>
  </tbody></table></div></section>
  <section class="grp" id="res-107"><h2>Part 107 preflight reference<small>${ext("https://www.govinfo.gov/content/pkg/CFR-2025-title14-vol2/xhtml/CFR-2025-title14-vol2-sec107-49.html","14 CFR § 107.49")}</small></h2><div class="req">
   <p>Before flight, the remote pilot in command reviews, as applicable:</p>
   <ul><li>Local weather conditions</li><li>Local airspace and any flight restrictions</li><li>The location of persons and property on the surface, and other ground hazards</li><li>Crew roles, and emergency procedures briefed with everyone involved</li><li>Control links between the control station and the aircraft</li><li>Enough battery power for the planned flight</li><li>Any attached payload secured</li></ul>
   <p class="note">Informational summary. Read the regulation at the link for the exact wording. SkyClear's <a href="#pilot:checklist" data-goto="pilot:checklist">pre-flight checklist on the Pilot &amp; LAANC tab</a> covers these items.</p></div></section>
  ${waiverHTML()}`; // replaces the Los Angeles TAC panel (removed at Ky's request 2026-12-03; tacHTML() and the viewer are kept unused)
}
/* ---- Resources: Los Angeles Terminal Area Chart legend and tables (Ky's copies of the FAA chart panels, 2026-11-27).
   Thumbnails open a viewer with zoom in / out / fit, previous / next and close (buttons, keys + - 0 arrows Esc,
   Ctrl+wheel or trackpad pinch, double-click, drag to pan). Images are static files in res/lax-tac/.
   Below them, the legend as readable text (from Ky's VFR-legend.md, the back of the FAA Los Angeles TAC). ---- */
const TAC=[
  {f:"legend",t:"Chart legend",d:"Symbols for airports, airspace, navigation aids, obstructions and topography."},
  {f:"training-areas",t:"Intensive flight training areas",d:"The 13 training areas with ceilings and air-to-air frequencies."},
  {f:"approach-sua",t:"Approach control and special use airspace",d:"Class B, Class C and approach frequencies, plus restricted and warning areas."},
  {f:"towers",t:"Control tower frequencies",d:"Tower, ground and ATIS frequencies and tower hours for the chart's airports."}
];
const TAC_LEGEND=[
  ["Airports",[
    ["Blue airport symbol","Airport with a control tower"],
    ["Magenta airport symbol","Airport without a control tower"],
    ["Magenta open circle","Airport with unpaved runways"],
    ["Blue airport and CT followed by a frequency","Towered: the CT number is the tower frequency"],
    ["Circled C next to a frequency","CTAF: the common traffic frequency at a non-towered airport (or when the tower is closed)"]]],
  ["Airspace",[
    ["Solid wide blue band","Class B airspace"],
    ["Solid wide magenta band","Class C airspace"],
    ["Dashed blue line","Class D airspace"],
    ["Number in a blue box, for example 40","Class D ceiling in hundreds of feet MSL (40 = 4,000 ft MSL). A minus sign means up to but not including that altitude"],
    ["Dashed magenta line","Class E airspace that starts at the surface"],
    ["Two numbers stacked, for example 70 over 30","Class B or C sector: ceiling over floor, in hundreds of feet MSL (7,000 ft MSL top, 3,000 ft MSL floor)"],
    ["Solid magenta line","Mode C veil (14 CFR 91.215 and the AIM)"],
    ["Blue hatched box","Prohibited, restricted and warning areas"],
    ["Magenta hatched box","Alert areas and military operations areas (MOAs)"]]],
  ["Radio aids to navigation",[
    ["Hexagon with a dot","VOR"],
    ["Hexagon with three tabs","VORTAC"],
    ["Hexagon inside a square","VOR-DME"],
    ["Square","DME"],
    ["Dotted circle with a dot","NDB (non-directional beacon)"],
    ["Dotted circle with a square","NDB-DME"]]],
  ["VFR flyways and routes",[
    ["Wide light-blue arrow with altitudes","Suggested VFR flyway and altitudes. For planning only: not permission to enter controlled airspace"],
    ["Blue arrows with a plane","IFR arrival and departure routes"]]],
  ["Obstructions and terrain",[
    ["Tower symbol with numbers, for example 2049 (1149)","Obstruction: the first number is the top in feet MSL, the number in parentheses is the height above ground (AGL)"],
    ["Mountain symbol with a number","Peak or spot elevation in feet MSL"],
    ["Point with a coordinate box","Navigation reference point and its latitude and longitude"]]]
];
const TAC_NOTES=[
  "Drone note printed on the chart: unmanned aircraft may be approved to operate above critical infrastructure such as high-voltage power lines, pipelines and railroads. Check NOTAMs and the AIM.",
  "Over National Park Service, U.S. Fish and Wildlife Service, BLM and U.S. Forest Service lands, landing without agency authorization is prohibited, and aircraft are asked to stay at least 2,000 ft above the surface (AC 91-36).",
  "Over the Channel Islands National Marine Sanctuary designated areas, flying below 1,000 ft AGL violates NOAA rules.",
  "VFR flyways help avoid the major traffic flows but don't guarantee separation. Transitions through the Los Angeles Class B airspace need ATC clearance first."
];
function tacHTML(){
  return `<section class="grp" id="res-tac"><h2>Los Angeles Terminal Area Chart: legend and tables<small>tap to open and zoom</small></h2>
   <div class="tacgrid">${TAC.map((x,i)=>`<button type="button" class="tacthumb" data-tac="${i}" aria-label="Open ${esc(x.t)}"><img src="res/lax-tac/${x.f}.webp" alt="" loading="lazy"><b>${esc(x.t)}</b><small>${esc(x.d)}</small></button>`).join("")}</div>
   <details class="taclegend"><summary>Read the legend as text</summary>
    ${TAC_LEGEND.map(([h,rows])=>`<h3>${esc(h)}</h3><table class="tb"><tbody>${rows.map(([a,b])=>`<tr><td>${esc(a)}</td><td>${esc(b)}</td></tr>`).join("")}</tbody></table>`).join("")}
    <h3>Notes printed on the chart</h3><ul>${TAC_NOTES.map(n=>`<li>${esc(n)}</li>`).join("")}</ul>
    <p class="note">The Los Angeles sectional uses the same symbols; the full list is in the FAA Aeronautical Chart User's Guide.</p>
   </details>
   <p class="note">Panels from the FAA Los Angeles VFR Terminal Area Chart, for reference. Frequencies, hours and airspace change with each chart edition: check the current FAA chart and Chart Supplement before you fly.</p></section>`;
}
let TAC_I=0,TAC_Z=1,TAC_FIT=1;
function tacEls(){return {dlg:$("#tacdlg"),img:$("#tacimg"),stage:$("#tacstage")}}
function tacOpen(i){const {dlg,img}=tacEls();if(!dlg)return;TAC_I=(i+TAC.length)%TAC.length;const x=TAC[TAC_I];
  $("#tactitle").textContent=x.t+" ("+(TAC_I+1)+" of "+TAC.length+")";img.alt=x.t+", from the FAA Los Angeles Terminal Area Chart";
  img.onload=()=>tacFit();img.src="res/lax-tac/"+x.f+".webp";if(!dlg.open)dlg.showModal();if(img.complete&&img.naturalWidth)tacFit()}
function tacFit(){const {img,stage}=tacEls();if(!img.naturalWidth)return;
  TAC_FIT=Math.min((stage.clientWidth-16)/img.naturalWidth,(stage.clientHeight-16)/img.naturalHeight);TAC_Z=TAC_FIT;tacApply()}
function tacZoom(f,cx,cy){const {img,stage}=tacEls();if(!img.naturalWidth)return;
  const r=stage.getBoundingClientRect(),px=(cx==null?r.width/2:cx-r.left),py=(cy==null?r.height/2:cy-r.top);
  const ox=(stage.scrollLeft+px)/img.offsetWidth,oy=(stage.scrollTop+py)/img.offsetHeight;
  TAC_Z=Math.max(TAC_FIT,Math.min(4,TAC_Z*f));tacApply();
  stage.scrollLeft=ox*img.offsetWidth-px;stage.scrollTop=oy*img.offsetHeight-py}
function tacApply(){const {img}=tacEls();img.style.width=Math.round(img.naturalWidth*TAC_Z)+"px";$("#tacpct").textContent=Math.round(TAC_Z*100)+"%";
  $("#taczout").disabled=TAC_Z<=TAC_FIT+1e-6;$("#taczin").disabled=TAC_Z>=4-1e-6;$("#tacstage").classList.toggle("zoomed",TAC_Z>TAC_FIT+1e-6)}
document.addEventListener("click",e=>{
  const t=e.target.closest(".tacthumb");if(t){tacOpen(+t.dataset.tac);return}
  const b=e.target.closest("[data-tacact]");if(!b)return;const a=b.dataset.tacact;
  if(a==="close")$("#tacdlg").close();else if(a==="in")tacZoom(1.25);else if(a==="out")tacZoom(1/1.25);else if(a==="fit")tacFit();else if(a==="prev")tacOpen(TAC_I-1);else if(a==="next")tacOpen(TAC_I+1);
});
(()=>{const dlg=$("#tacdlg");if(!dlg)return;const st=$("#tacstage");
  dlg.addEventListener("keydown",e=>{if(e.key==="+"||e.key==="=")tacZoom(1.25);else if(e.key==="-"||e.key==="_")tacZoom(1/1.25);else if(e.key==="0")tacFit();else if(e.key==="ArrowRight")tacOpen(TAC_I+1);else if(e.key==="ArrowLeft")tacOpen(TAC_I-1);else return;e.preventDefault()});
  dlg.addEventListener("click",e=>{if(e.target===dlg)dlg.close()});
  st.addEventListener("wheel",e=>{if(!e.ctrlKey)return;e.preventDefault();tacZoom(e.deltaY<0?1.15:1/1.15,e.clientX,e.clientY)},{passive:false});
  st.addEventListener("dblclick",e=>{TAC_Z>TAC_FIT+1e-6?tacFit():tacZoom(2,e.clientX,e.clientY)});
  // drag to pan when zoomed (mouse); on phones the stage scrolls with a finger
  let drag=null;
  st.addEventListener("pointerdown",e=>{if(e.pointerType!=="mouse"||!st.classList.contains("zoomed"))return;drag={x:e.clientX,y:e.clientY,l:st.scrollLeft,t:st.scrollTop};st.setPointerCapture(e.pointerId)});
  st.addEventListener("pointermove",e=>{if(!drag)return;st.scrollLeft=drag.l-(e.clientX-drag.x);st.scrollTop=drag.t-(e.clientY-drag.y)});
  st.addEventListener("pointerup",()=>drag=null);st.addEventListener("pointercancel",()=>drag=null);
  addEventListener("resize",()=>{if(dlg.open)tacFit()});
})();
/* ---- Weather tab (Ky's Weather tab brief, 2026-11-30). Uses the same station list (D.wxStations), selected station
   (S.wxSel) and METAR/TAF data (S.wx) as Pre-flight, so both always show the same station for a pin. Read-only:
   nothing here changes a check, the GO / HOLD / NO-GO call or the authorization state. Older responses can't
   overwrite a newer pin: loadAll() drops any reply whose S.token is out of date. ---- */
const WX_DEG=d=>String(d===0?360:d).padStart(3,"0")+"°";
function locLabel(){const L=S.loc,c=L.lat.toFixed(4)+", "+L.lon.toFixed(4);
  return {name:L.label||(L.src==="gps"?"Your GPS position":L.pin?"Dropped pin":"Custom location"),coords:c}}
function windCompassSVG(wi,sample){
  const R=80,c=100,ticks=[0,90,180,270].map(a=>{const r=a*Math.PI/180;return `<text x="${c+(R+12)*Math.sin(r)}" y="${c-(R+12)*Math.cos(r)+4}" text-anchor="middle" class="wcl">${["N","E","S","W"][a/90]}</text>`}).join("");
  const minor=Array.from({length:36},(_,i)=>{const r=i*10*Math.PI/180,l=i%9===0?10:5;return `<line x1="${c+R*Math.sin(r)}" y1="${c-R*Math.cos(r)}" x2="${c+(R-l)*Math.sin(r)}" y2="${c-(R-l)*Math.cos(r)}"/>`}).join("");
  let arrow="",center="";
  if(wi.kind==="dir"){
    // arrow starts on the rim at the direction the wind comes FROM and points toward the centre (where it is going)
    // short arrow on the "from" side: from the rim inward, stopping before the speed in the centre
    const r=wi.dir*Math.PI/180,sx=c+(R-4)*Math.sin(r),sy=c-(R-4)*Math.cos(r),ex=c+44*Math.sin(r),ey=c-44*Math.cos(r);
    arrow=`<line class="warr" x1="${sx}" y1="${sy}" x2="${ex}" y2="${ey}" marker-end="url(#wah)"/>`;
    center=`<text x="${c}" y="${c-6}" text-anchor="middle" class="wcs">${wi.spd}</text><text x="${c}" y="${c+12}" text-anchor="middle" class="wcu">kt</text>`;
  } else center=`<text x="${c}" y="${c+5}" text-anchor="middle" class="wcu">${wi.kind==="calm"?"CALM":wi.kind==="variable"?"VRB "+wi.spd+" kt":"NO DATA"}</text>`;
  const label=(sample?"Sample, not live. ":"")+(wi.kind==="dir"?"Wind from "+wi.dir+" degrees ("+compass16(wi.dir)+") at "+wi.spd+" knots"+(wi.gst?", gusting "+wi.gst+" knots":", no gusts reported"):wi.text);
  return `<svg class="wcomp" viewBox="0 0 200 200" role="img" aria-label="${esc(label)}"><defs><marker id="wah" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" class="wahp"/></marker></defs>
   <circle cx="${c}" cy="${c}" r="${R}" class="wring"/><g class="wtick">${minor}</g>${ticks}${arrow}${center}</svg>`;
}
function wxTile(k,v,sub){return `<div class="wtile"><span>${k}</span><b>${v}</b>${sub?`<small>${sub}</small>`:""}</div>`}
const skyTxt=m=>m.ceiling!=null?m.ceiling.toLocaleString()+" ft":"None";
function wxReadable(W){const m=W.m,wi=windInfo(m.wind);
  return [wi.kind==="none"?"Wind not reported":wi.text,
    m.vis!=null?"visibility "+(m.vis>=10?"10 or more":m.vis)+" statute miles":"visibility not reported",
    m.ceiling!=null?"ceiling "+m.ceiling.toLocaleString()+" ft above the station (lowest broken or overcast layer)":(m.sky.length?"no ceiling (no broken or overcast layer)":"sky not reported"),
    m.temp!=null?"temperature "+m.temp+" °C ("+cToF(m.temp)+" °F)":"temperature not reported",
    m.dew!=null?"dew point "+m.dew+" °C":"dew point not reported",
    m.wx.length?"weather: "+m.wx.join(", "):""].filter(Boolean).join(", ")+". Flight category "+m.cat+"."}
function wxStatusLines(D){
  const C=LAST.C||[],wxRows=C.filter(c=>c.group==="Weather"),bad=wxRows.filter(c=>c.status==="fail").length,cau=wxRows.filter(c=>c.status==="caution").length;
  const auth=C.find(c=>c.id==="laanc"),ov=LAST.ov||{};
  const wline=!wxRows.length?"not checked yet":bad?bad+" weather check"+(bad>1?"s":"")+" failing":cau?cau+" weather caution"+(cau>1?"s":"")+" to read":"all weather checks clear";
  const aline=auth?(auth.status==="pass"?"authorization entered: "+auth.value:"required: "+auth.value):LAST.controlled?"see the Pre-flight tab":"not required here (no controlled airspace at the surface)";
  return `<div class="wxstat"><p><b>Weather:</b> ${esc(wline)} <a href="#preflight" data-tab="pre">details on Pre-flight</a></p>
   <p><b>Airspace authorization:</b> ${esc(aline)}</p>
   <p class="muted">Overall call: <b>${esc(ov.t||"…")}</b>, set on the Pre-flight tab. Good weather doesn't replace an authorization, and nothing on this tab changes the call.</p></div>`;
}
function wxForecastHTML(D){
  const CS=ceilState(LAST.controlled),pl=reqPlan(CS),from=pl.start,to=new Date(from.getTime()+Math.max(pl.durMin||60,5)*60000);
  const st=D.wxStations.find(s=>S.wx.taf&&S.wx.taf[s.icao]);
  const win=`${tfmt(from)}–${tfmt(to)} local (${zfmt(from)}–${zfmt(to)})`;
  const head=`<div class="fcst"><div class="fcsttag">FORECAST</div><h3>Forecast for your planned flight<small>${esc(win)}${pl.startIsDefault?" · set the time in the LAANC request on the Pilot &amp; LAANC tab":""}</small></h3>`;
  if(S.wx.mode==="loading"&&!st)return head+`<p class="muted">Loading forecasts…</p></div>`;
  if(!st)return head+`<p class="muted">None of the 3 nearest reporting stations issues a TAF, so there is no forecast for your launch point.</p></div>`;
  const w=tafWindow(S.wx.taf[st.icao],from,to,new Date());const ti=S.wx.tafAt&&S.wx.tafAt[st.icao];
  const src=`TAF for ${st.icao} ${esc(st.name)}, ${fmt1(st.dist)} mi ${compass(st.brg)} of your launch point${ti?" · issued "+zfmt(ti)+" ("+tfmt(ti)+" local)":""}${S.wx.mode==="sample"?" · SAMPLE, not live":""}`;
  if(!w)return head+`<p class="muted">${src}. SkyClear couldn't read this forecast's valid times; read it in the full report below.</p></div>`;
  const vtxt=`Valid ${zfmt(w.valid.from)} ${w.valid.from.toLocaleDateString([], {month:"short",day:"numeric",timeZone:"UTC"})} to ${zfmt(w.valid.to)} ${w.valid.to.toLocaleDateString([], {month:"short",day:"numeric",timeZone:"UTC"})}`;
  if(w.covers==="none")return head+`<p class="fsrc">${src} · ${vtxt}</p><p class="muted">This forecast doesn't cover your planned time.</p></div>`;
  const rows=w.groups.map(g=>{const wi=windInfo(g.wind),cl=(g.sky||[]).filter(s=>s.c==="BKN"||s.c==="OVC").reduce((a,s)=>Math.min(a,s.h),Infinity);
    const lab=g.kind==="base"?"Main forecast":g.kind==="FM"?"Change from "+tfmt(g.from):g.kind==="TEMPO"?"At times":g.kind==="BECMG"?"Becoming":g.kind==="PROB"?g.head.split(" ")[0].replace("PROB","")+"% chance":g.head;
    return `<tr><td><b>${esc(lab)}</b><small>${tfmt(g.from)}–${tfmt(g.to)} local</small></td><td>${esc(g.wind?wi.text:"wind unchanged")}</td><td>${g.vis!=null?(g.vis>=6?"6+":g.vis)+" SM":"–"}</td><td>${cl===Infinity?(g.sky&&g.sky.length?"no ceiling":"–"):cl.toLocaleString()+" ft"}</td><td>${pill(g.cat)}</td></tr>`}).join("");
  return head+`<p class="fsrc">${src} · ${vtxt}</p>${w.covers==="partial"?`<p class="age-stale">This forecast covers only part of your planned time.</p>`:""}
   <div class="scroll"><table class="tb fct"><thead><tr><th>Period</th><th>Wind</th><th>Visibility</th><th>Ceiling</th><th>Category</th></tr></thead><tbody>${rows}</tbody></table></div>
   <p class="muted">A forecast for the airport area, not an observation. Check it again close to launch.</p></div>`;
}
function wxHeadingHTML(W){
  const wi=W&&W.m?windInfo(W.m.wind):{kind:"none"};
  return `<section class="grp" id="wxhdgbox"><h2>Outbound heading<small>optional · degrees true</small></h2><div class="pad">
   <label for="wxhdg">Outbound heading (°T)</label> <input id="wxhdg" inputmode="numeric" maxlength="3" placeholder="e.g. 270" value="${esc(S.wxHdg||"")}" aria-describedby="wxcomp">
   <div id="wxcomp" aria-live="polite">${wxCompText(wi,S.wxHdg)}</div>
   <p class="muted">Uses the observed wind${W&&W.st?" at "+esc(W.st.icao):""}. METAR wind directions are degrees true, so enter a true heading (0 and 360 are both north). Positive = headwind.</p></div></section>`;
}
function wxCompText(wi,h){
  if(h==null||String(h).trim()==="")return `<p class="muted">Enter a heading to see the headwind or tailwind going out and coming back.</p>`;
  const c=windComponents(wi,h);if(!c.ok)return `<p class="age-stale">${esc(c.reason)}</p>`;
  const f=(x)=>x===0?"no headwind or tailwind":x>0?x+" kt headwind":(-x)+" kt tailwind";
  const leg=(name,l)=>`<div class="wleg"><b>${name} ${WX_DEG(l.hdg)}</b><span>${f(l.head)}</span>${l.gust!=null?`<small>In gusts: ${f(l.gust)}</small>`:""}</div>`;
  return `<div class="wlegs">${leg("Outbound",c.out)}${leg("Return",c.back)}</div>`;
}
function bestTimeHTML(outlook,compact){
  const {windows,reason,station,issued,minutes,until,height,windLimit,gustLimit}=outlook;
  const date=d=>d.toLocaleDateString([], {weekday:"short",month:"short",day:"numeric"});
  const span=w=>date(w.from)+" · "+tfmt(w.from)+"–"+(date(w.from)!==date(w.to)?date(w.to)+" ":"")+tfmt(w.to);
  const wind=w=>w.wind+" kt"+(w.gust?", gusts "+w.gust+" kt":"");
  const visibility=w=>(w.vis===6.1?"6+":w.vis)+" SM";
  const best=windows[0];
  const source=station?"TAF "+station.icao+" · "+fmt1(station.dist)+" mi from pin":"";
  if(compact)return `<strong>Best Time to Fly</strong>
    ${best?`<b>${esc(span(best))} ${esc(tzLabel(best.from))}</b><span>${esc(wind(best))} · ${esc(visibility(best))} · ${esc(source)} · Weather only</span>`:`<span>${esc(reason)}</span>`}
    <a href="#weather" data-tab="wx">${best?"Compare windows":"View weather"} →</a>`;
  const rows=windows.map((w,i)=>`<div class="btSlot">
    <small>${i?"Alternative "+i:"Best forecast window"}</small>
    <b>${esc(span(w))}</b>
    <span>Wind ${esc(wind(w))} · Visibility ${esc(visibility(w))}</span>
    <span>${Number.isFinite(w.cloud)?"Lowest cloud layer "+w.cloud.toLocaleString()+" ft":"Clear sky forecast"}</span></div>`).join("");
  return `<section class="grp btPanel"><h2>Best Time to Fly<small>Weather only · next 24 hours</small></h2>
    ${station?`<p>${esc(source)} · Issued ${esc(date(issued))} at ${esc(tfmt(issued))} · Comparing ${minutes}-minute flights through ${esc(date(until))} at ${esc(tfmt(until))} · Device time ${esc(tzLabel(until))}</p>`:""}
    ${rows?`<div class="btSlots">${rows}</div>`:`<p class="btEmpty">${esc(reason)}</p>`}
    ${station?`<details><summary>How SkyClear compares times</summary>
      <p>Every 15 minutes, SkyClear considers the full flight between sunrise and sunset at the pin. It favors lower peak winds, then lower sustained winds, better visibility and higher cloud bases. Ties go to the earlier start.</p>
      <p>Filters for this flight include wind below ${esc(+windLimit.toFixed(1))} kt, gusts below ${esc(+gustLimit.toFixed(1))} kt, at least 5 SM visibility and cloud layers at least 500 ft above ${height} ft AGL. These are planning filters. Lower aircraft limits apply where available. Temporary and probability groups count, including precipitation and wind shear.</p>
    </details>`:""}
    <p>Airport conditions may differ at your pin. This forecast does not change your flight time or readiness. Recheck local weather, restrictions and authorization for the time you choose.</p></section>`;
}
function wxTabHTML(D,outlook){
  const LL=locLabel(),W=currentWx(D),mode=S.wx.mode,sample=mode==="sample";
  let top=`<div class="wxloc"><h1>Weather</h1><p><b>${esc(LL.name)}</b> · ${esc(LL.coords)} <a href="#preflight" data-tab="pre">change on Pre-flight</a></p></div>`+wxStatusLines(D);
  const seg=D.wxStations.length?`<div class="seg" role="group" aria-label="Reporting station">${D.wxStations.map((a,i)=>`<button data-w="${i}" aria-pressed="${i===S.wxSel}">${esc(a.icao)}<small>${fmt1(a.dist)} mi</small></button>`).join("")}<button class="rf" data-wxreload>Refresh</button></div>`:"";
  let obs="";
  if(mode==="loading"&&!(W&&W.m))obs=`<p class="pad muted">Loading the latest reports…</p>`;
  else if(!W||!W.m)obs=`<p class="pad muted">${D.wxStations.length?"No report from "+esc((D.wxStations[S.wxSel]||D.wxStations[0]).icao)+" right now. Pick another station or press Refresh.":"No reporting station with weather near this launch point."}</p>`;
  else{
    const m=W.m,wi=windInfo(m.wind),oi=obsInfo(W.st.icao),st=W.st;
    const prov=sample?`<p class="srcbar sample">SAMPLE, not live. The weather service couldn't be reached (${esc(S.wx.err||"unknown error")}). Press Refresh to try again.</p>`:mode==="loading"?`<p class="srcbar">Refreshing… showing the last report for this station until the new one arrives.</p>`:"";
    const ageTxt=oi?`Observed ${zfmt(oi.at)} (${tfmt(oi.at)} local) · <b>${agoTxt(oi.min)}</b>${oi.k==="old"?" · OLD, over 2 hours":oi.k==="stale"?" · STALE, over 75 min":""}`:(sample?"Sample report time":"Observation time not available");
    obs=`${prov}<div class="wxobs"><div class="obstag">OBSERVED${sample?" · SAMPLE":""}</div>
     <h2 class="obsh">Observed at ${esc(st.icao)}<small>${esc(st.name)} · ${fmt1(st.dist)} mi ${compass(st.brg)} of your launch point</small></h2>
     <p class="obs obs-${oi?oi.k:"ok"}">${ageTxt}</p>
     <div class="wxgrid"><div class="wcbox">${windCompassSVG(wi,sample)}<p class="wctxt"><b>${esc(wi.kind==="none"?"Wind not reported":wi.text)}</b>${wi.kind==="dir"?` <span class="muted">(from the ${compass16(wi.dir)})</span>`:""}<br><span class="muted">Gusts: ${wi.gst?wi.gst+" kt":"not reported"} · knots</span></p></div>
      <div class="wtiles">${wxTile("Visibility",m.vis!=null?(m.vis>=10?"10+":m.vis)+" SM":"Not reported")}${wxTile("Ceiling",m.sky.length||m.ceiling!=null?skyTxt(m):"Not reported","above the station")}${wxTile("Temperature",m.temp!=null?m.temp+" °C":"Not reported",m.temp!=null?cToF(m.temp)+" °F":"")}${wxTile("Dew point",m.dew!=null?m.dew+" °C":"Not reported",m.dew!=null&&m.temp!=null?"spread "+(m.temp-m.dew)+" °C":"")}${wxTile("Altimeter",m.alt!=null?m.alt.toFixed(2)+" inHg":"Not reported")}${wxTile("Category",m.cat)}</div></div>
     <p class="wxread">${esc(wxReadable(W))}</p>
     <div class="lbl">Raw METAR</div><pre class="raw wrap">${esc(W.raw)}</pre></div>`;
  }
  return top+bestTimeHTML(outlook,false)+`<section class="grp">${seg}${obs}</section>`+wxForecastHTML(D)+wxHeadingHTML(W)+wxPanel(D).replace("<h2>METAR and TAF<small>3 nearest reporting stations</small></h2>","<h2>Full report, element by element<small>METAR and TAF</small></h2>");
}
// Compact weather card for the Pre-flight tab, with a View Weather button.
function wxCompactHTML(D){
  const W=currentWx(D),mode=S.wx.mode;
  let body;
  if(mode==="loading"&&!(W&&W.m))body=`<p class="muted">Loading weather…</p>`;
  else if(!W||!W.m)body=`<p class="muted">No weather report loaded for this launch point.</p>`;
  else{const m=W.m,wi=windInfo(m.wind),oi=obsInfo(W.st.icao);
    body=`<p><b>${mode==="sample"?"SAMPLE · ":""}Observed at ${esc(W.st.icao)}</b> ${pill(m.cat)} · ${fmt1(W.st.dist)} mi ${compass(W.st.brg)}${oi?` · <span class="age-${oi.k}">${agoTxt(oi.min)}${oi.k!=="ok"?" · "+(oi.k==="old"?"OLD":"STALE"):""}</span>`:""}</p>
     <p>${esc(wi.kind==="none"?"Wind not reported":wi.text)} · visibility ${m.vis!=null?(m.vis>=10?"10+":m.vis)+" SM":"not reported"} · ceiling ${m.ceiling!=null?m.ceiling.toLocaleString()+" ft":"none"}${m.temp!=null?" · "+m.temp+" °C":""}</p>`}
  return `<div class="pad wxcompact">${body}<button type="button" class="wxview" data-tab="wx">View Weather →</button></div>`; // top of the Pre-flight Weather section
}
document.addEventListener("click",e=>{if(e.target.closest("[data-wxreload]"))loadAll()});
document.addEventListener("input",e=>{if(e.target.id!=="wxhdg")return;S.wxHdg=e.target.value.replace(/[^\d.]/g,"").slice(0,5);if(e.target.value!==S.wxHdg)e.target.value=S.wxHdg;
  const W=currentWx(LAST.D||derived());$("#wxcomp").innerHTML=wxCompText(W&&W.m?windInfo(W.m.wind):{kind:"none"},S.wxHdg)});
// The Weather quick link follows the pilot's position: the 3 nearest reporting stations.
function resWxLink(D){const a=$("#qk-wx"),s=$("#qk-wx-ids");if(!a||!D||!D.wxStations||!D.wxStations.length)return;const ids=D.wxStations.map(x=>x.icao).join(",");a.href="https://aviationweather.gov/data/metar/?ids="+ids;s.textContent="METARs near you: "+ids.replace(/,/g,", ")}

/* ---- wiring ---- */
$("#preset").innerHTML=`<option value="" disabled>Custom location</option>`+PRESETS.map(x=>`<option value="${x.k}">${x.name}</option>`).join("");
$("#preset").onchange=e=>{const x=PRESETS.find(z=>z.k===e.target.value);if(!x)return;setLoc(x.lat,x.lon,"preset",x.name,{presetElev:x.elev})};
$("#gps").onclick=useGps;
/* ---- address lookup (via /api/geo: LA County, OpenStreetMap, US Census) ----
   approx = the typed house number was not found, only its street or area: never placed without the pilot picking it. */
const addrSrc=r=>r.src==="OpenStreetMap"?"© OpenStreetMap contributors":r.src;
function pickAddr(r){$("#addrlist").hidden=true;$("#addrlist").innerHTML="";setLoc(r.lat,r.lon,"address",(r.approx?"Approximate, house number not found: ":"")+r.label,{geoSrc:r.src});
  $("#gpsmsg").textContent=(r.approx?"Approximate only: ":"Found: ")+r.label+" · "+addrSrc(r)+(r.approx?". This is not your address. Use Drop pin to mark your launch spot.":". Check the pin on the map.");}
async function findAddr(){
  const flight=FL.activeId;
  const q=$("#addr").value.trim(),msg=$("#gpsmsg"),list=$("#addrlist"),btn=$("#find");
  list.hidden=true;list.innerHTML="";
  if(q.length<3){msg.textContent="Type a street address, city, or place name, then press Find.";return}
  btn.disabled=true;msg.textContent="Looking up the address…";
  try{
    const j=await fetchJson("/api/geo?q="+encodeURIComponent(q),12000);
    if(flight!==FL.activeId)return;
    const rs=(j&&j.results)||[];
    if(!rs.length){msg.textContent="No match in the United States. Add the city and state, or use GPS or coordinates.";return}
    if(rs.length===1&&!j.approx){pickAddr(rs[0]);return}
    window.__addr=rs;msg.textContent=j.approx?"House number "+j.houseNumber+" was not found. The pin has not moved. Check the number, city and ZIP, or pick the closest result and then drop the pin yourself:":"Several matches. Pick the right one:";
    list.innerHTML=rs.map((r,i)=>`<button type="button" data-ai="${i}">${esc(r.label)}<small>${r.lat.toFixed(5)}, ${r.lon.toFixed(5)} · ${esc(addrSrc(r))}${r.approx?" · approximate":""}</small></button>`).join("");
    list.hidden=false;
  }catch(e){if(flight!==FL.activeId)return;msg.textContent="Address search is unavailable right now. Use GPS, a preset, or type coordinates."}
  finally{btn.disabled=false}
}
$("#find").onclick=findAddr;
$("#addr").addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();findAddr()}});
document.addEventListener("click",e=>{const b=e.target.closest("[data-ai]");if(b&&window.__addr){pickAddr(window.__addr[+b.dataset.ai])}});
$("#go").onclick=()=>{const la=parseFloat($("#lat").value),lo=parseFloat($("#lon").value);if(!isFinite(la)||!isFinite(lo)||Math.abs(la)>90||Math.abs(lo)>180){$("#gpsmsg").textContent="Enter latitude and longitude as decimal degrees, for example 33.9164 and -118.3526.";return}$("#gpsmsg").textContent="";setLoc(la,lo,"manual","Manual position")};
document.addEventListener("click",e=>{
  const r=e.target.closest("[data-r]");if(r){S.radius=+r.dataset.r;render();mapUpdate(true);loadObstacles();return}
  const w=e.target.closest("[data-w]");if(w){S.wxSel=+w.dataset.w;render();return}
  if(e.target.closest("#wxrefresh")){loadAll();return}
  if(e.target.closest("#profclear")){clearProfile();return}
  if(e.target.closest("#chkall")){if(confirm("Tick all "+MANUAL_IDS.length+" checklist items? Only do this if you have actually checked each one."))MANUAL_IDS.forEach(id=>S.manual[id]=true);render();return}
  if(e.target.closest("#chkclear")){MANUAL_IDS.forEach(id=>S.manual[id]=false);render();return}
});
document.addEventListener("change",e=>{if(e.target.matches("input[data-id]")){S.manual[e.target.dataset.id]=e.target.checked;render()}});
const REQ_IN={reqDurH:"durH",reqDurM:"durM",reqAlt:"alt",reqPurposeOther:"purposeOther",reqNear:"near"},REQ_CHG={reqStart:"start",reqPurpose:"purpose"};
document.addEventListener("input",e=>{const id=e.target.id;
  if(REQ_IN[id]){S.req[REQ_IN[id]]=e.target.value;if(id==="reqAlt"){capNotice="";S.req.altSrc="user";S.req.altAsk=null}if(id==="reqDurH"||id==="reqDurM")tfrWindowChanged();else render();return}
  if(id==="reqPhone"||id==="reqEmail"){S[id==="reqPhone"?"phone":"email"]=e.target.value;saveProfile();render();return}
  if(id==="laancAlt"){S.laancAlt=e.target.value;render();return}});
document.addEventListener("change",e=>{const id=e.target.id;
  if(id==="reqFC"){
    coordinationScope=e.target.checked?requestGuard(ceilState(LAST.controlled)).scope:null;
    capNotice="";S.reqOpen=true;render();return;
  }
  if(REQ_CHG[id]){S.req[REQ_CHG[id]]=e.target.value;if(id==="reqStart")tfrWindowChanged();else render();return}
  if(id==="laancFrom"||id==="laancTo"){S[id]=e.target.value;render();return}
  if(id==="reqType"){S.ftype=e.target.value;saveProfile();render();return}});
document.addEventListener("toggle",e=>{if(e.target&&e.target.id==="reqsec")S.reqOpen=e.target.open},true);
document.addEventListener("click",e=>{
  if(e.target.closest("#reqcopy")){reqCopy();return}
  if(e.target.closest("#ahcopy")){ahCopy();return}
  {const u=e.target.closest("[data-drreuse]");if(u){const d=DR.drones[u.dataset.drreuse];if(d){S.reg=d.reg;S.regExp=d.regExp||"";saveProfile();drSaveCur();render()}return}}
  const j=e.target.closest("[data-jump]");if(j){e.preventDefault();const t=document.getElementById(j.dataset.jump);if(t)t.scrollIntoView({behavior:"smooth",block:"start"});return}
});
document.addEventListener("input",e=>{if(e.target.id==="laanc2"){S.laanc=e.target.value;render();return}if(e.target.id==="laanc"){const o=$("#laanc2");if(o)o.value=e.target.value}const id=e.target.id;if(PROFILE_KEYS.includes(id)){S[id]=e.target.value;saveProfile();if(DRONE_KEYS.includes(id))drSaveCur()}if(["laanc","pilot","cert","certDate","trnDate","model","reg","regExp","ridType","ridId"].includes(id)){S[id]=e.target.value;render()}});

/* ---- Registration and Remote ID per drone (Ky, 2026-12-03) ----
   S.reg/regExp/ridType/ridId stay the fields the app reads; they are saved under the picked drone (S.acId) and swapped in
   whenever the drone changes (picker, manual add, opening another flight). A drone with nothing saved starts blank. */
const DR_STORE=Store.KEYS.drones;let DR={version:DRONES_VERSION,drones:{}},DR_RO="",DR_KEY=null;
function drLoad(){const raw=Store.raw(DR_STORE),r=parseDroneStore(raw);if(r.ok)DR=r.data;else DR_RO=r.reason}
function drSave(){if(DR_RO)return;if(Object.keys(DR.drones).length)Store.putJSON(DR_STORE,DR);else Store.remove(DR_STORE)}
function drSaveCur(){if(!S.acId)return;DR.drones[S.acId]=Object.assign(droneDetails(S),{updatedAt:new Date().toISOString()});drSave()}
function drTrack(){
  const k=S.acId||"";if(k===DR_KEY)return;const first=DR_KEY===null;DR_KEY=k;if(!k)return;
  const d=DR.drones[k];
  if(d)Object.assign(S,droneDetails(d));
  else if(first){if(DRONE_KEYS.some(x=>String(S[x]||"").trim()))drSaveCur()} // first run: the details saved with the pilot belong to the drone picked now
  else DRONE_KEYS.forEach(x=>S[x]="");
  saveProfile();
}
function drReuseHTML(){
  if(String(S.reg||"").trim()||!S.acId)return "";
  const o=otherReg(DR.drones,S.acId,id=>{const p=acById(id);return p?p.aircraft:id});if(!o)return "";
  return `<p class="drreuse">No registration saved for this drone yet. <button type="button" data-drreuse="${esc(o.id)}">Use ${esc(o.reg)} from ${esc(o.name)}</button><small>Recreational flyers use one FAA registration number for all their recreational drones. Part 107 drones are registered one by one.</small></p>`;
}
/* ---- Flights list (Ky's "multiple flights" brief, 2026-12-03) ----
   The page always shows ONE open flight (FL.activeId). Its per-flight fields live in S as before (S.loc, S.req, S.manual,
   S.laanc...), and after every render flSync() copies them into the flight and saves. Opening another flight copies its
   fields back into S and re-checks (loadAll). Pilot profile and aircraft list keep their own keys. */
const FL_STORE=Store.KEYS.flights;
let kyPending=Store.json("skyclear.scheduled.v1",[])||[];
let FL={version:FLIGHTS_VERSION,activeId:null,flights:[]},FL_RO="",FL_OPEN=false,FL_VIEW="today",FL_UNDO=null,FL_DUP=null,FL_STALE=false;
function flLoad(){const raw=Store.raw(FL_STORE),
  r=parseFlightStore(raw);if(!r.ok){FL_RO=r.reason;return false}if(r.data){FL=r.data;return FL.flights.some(f=>!f.archived)}return false}
function flSave(){if(FL_RO)return;Store.putJSON(FL_STORE,FL);window.queuePilotSave?.()}
function flById(id){return FL.flights.find(f=>f.id===id)||null}
function flActive(){const f=flById(FL.activeId);return f&&!f.archived?f:null}
function flFromS(){return {ftype:S.ftype,start:S.req.start,durH:S.req.durH,durM:S.req.durM,alt:S.req.alt,altSrc:S.req.altSrc||"",purpose:S.req.purpose,purposeOther:S.req.purposeOther,near:S.req.near,
  loc:flightLoc(S.loc),acId:S.acId,model:S.model,manual:Object.assign({},S.manual),laanc:S.laanc,laancAlt:S.laancAlt,laancFrom:S.laancFrom,laancTo:S.laancTo,area:S.area?JSON.parse(JSON.stringify(S.area)):null}}
function flApply(f){
  coordinationScope=null;capNotice="";
  $("#addrlist").hidden=true;$("#addrlist").replaceChildren();$("#gpsmsg").textContent="";
  $("#pfSaveMsg").hidden=true;
  S.req=Object.assign({},S.req,{start:f.start||"",durH:f.durH||"1",durM:f.durM||"0",alt:f.alt||"",altSrc:f.altSrc||"",altAsk:null,purpose:f.purpose||"",purposeOther:f.purposeOther||"",near:f.near||""});
  if(f.ftype!=null)S.ftype=f.ftype;S.manual=Object.assign({},f.manual||{});S.laanc=f.laanc||"";S.laancAlt=f.laancAlt||"";S.laancFrom=f.laancFrom||"";S.laancTo=f.laancTo||"";S.reqOpen=null;
  const p=acById(f.acId);if(p){S.acId=p.id;S.acMk=p.manufacturer;S.acMdl=acModelKey(p);S.model=p.aircraft}else{S.acId="";S.acMk=S.acMdl="";S.model=f.model||""}saveProfile();
  S.loc=Object.assign({acc:null,alt:null,presetElev:null},f.loc);$("#lat").value=S.loc.lat.toFixed(5);$("#lon").value=S.loc.lon.toFixed(5);S.wxSel=0;syncPreset();
  if(S.loc.src==="pending")$("#lat").value=$("#lon").value="";
  S.area=f.area?faParse(f.area):null;if(typeof faReset==="function")faReset();
}
// Copy the open flight's fields (and, once the scan has finished, its status and weather) into the saved list.
function flSync(){
  const f=flActive();if(!f)return;const before=JSON.stringify(f);Object.assign(f,flFromS());
  if(S.wx.mode!=="loading"&&S.faa.state!=="none"&&LAST.ov&&LAST.D){const D=LAST.D,W=currentWx(D),CS=ceilState(LAST.controlled);
    f.check={at:S.scanAt.toISOString(),ov:{k:LAST.ov.k,t:LAST.ov.t},controlled:!!LAST.controlled,ceilFt:CS.ft!=null?CS.ft:null,
      classes:statusState(D,LAST.C||[],LAST.ov,LAST.controlled).classes,
      wx:{mode:S.wx.mode,station:W&&W.st?W.st.icao:"",summary:wxSummary(D)||"",raw:W&&W.raw||""},
      summary:LAST.ov.t+" · "+(LAST.controlled?"controlled airspace, "+(CS.ft!=null?"LAANC grid "+CS.ft+" ft":"grid not confirmed"):"no authorization needed")+(W&&W.m?" · "+W.st.icao+" "+W.m.cat+(S.wx.mode==="live"?"":" (sample)"):"")};
    try{const s=recSnap();if(s){const old=f.rec;f.rec=(old&&old.at===s.at&&old.lines.join("\n")===s.lines.join("\n"))?old:s;if(!f.rec.fp)recFp(f.rec,true)}}catch(e){}}
  if(JSON.stringify(f)!==before){f.updatedAt=new Date().toISOString();flSave()}
}
function flOpen(id){const f=flById(id);if(!f||f.archived)return;FL_REC=id;flSync();FL.activeId=id;flSave();flApply(f);FL_DUP=null;loadAll()}
function flRecheck(id){if(!id||id===FL.activeId){if(S.wx.mode==="loading")return;flSync();loadAll()}else flOpen(id)}
function flActiveStale(){return S.wx.mode!=="loading"&&!!S.scanAt&&flightStale({at:S.scanAt.toISOString()},new Date())}
function flNextStart(){return dtLocal(defaultStart())}
function flAdd(){flSync();const f=newFlight({start:flNextStart(),loc:S.loc,acId:S.acId,model:S.model,alt:S.req.alt,ftype:S.ftype},new Date());FL.flights.push(f);flOpen(f.id)}
function flDuplicate(id,start){const s=flById(id);if(!s||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(start||""))return;flSync();const f=duplicateFlight(s,start,new Date());FL.flights.push(f);flOpen(f.id)}
function flRemove(id){const f=flById(id);if(!f)return;delete f.localDraft;flSync();const wasActive=FL.activeId===id;f.archived=true;f.archivedAt=new Date().toISOString();f.updatedAt=f.archivedAt;
  clearTimeout(FL_UNDO&&FL_UNDO.t);FL_UNDO={id,wasActive,t:setTimeout(()=>{FL_UNDO=null;flRender()},10000)};
  if(wasActive){const g=groupFlights(FL.flights,new Date()),next=g.today[0]||g.days.flatMap(d=>d.flights)[0]||g.later[0]||g.earlier[g.earlier.length-1];
    if(next)flOpen(next.id);else {flAdd();if(window.sharedPilot){flActive().localDraft=true;flSave()}}}else{flSave();flRender()}}
function flRestore(id,reopen){const f=flById(id);if(!f)return;f.archived=false;f.archivedAt=null;f.updatedAt=new Date().toISOString();flSave();if(reopen)flOpen(id);else flRender()}
function flUndo(){if(!FL_UNDO)return;const u=FL_UNDO;clearTimeout(u.t);FL_UNDO=null;flRestore(u.id,u.wasActive)}
function flPurge(id){const f=flById(id);if(!f||!f.archived)return;if(!confirm("Delete "+flName(f)+" for good? This can't be undone."))return;pilotDelete(f);FL.flights=FL.flights.filter(x=>x.id!==id);flSave();flRender()}
function flName(f){return f.name||(f.loc&&f.loc.label)||"Flight"}
function flWhen(f,short){const d=parseDT(f.start);if(!d)return "time not set";return d.toLocaleDateString([],short?{weekday:"short"}:{weekday:"short",month:"short",day:"numeric"})+" "+d.toLocaleTimeString([],{hour:"numeric",minute:"2-digit"})}
// Status badge: the open flight uses the live result; others use their last check. Old or never checked = STALE.
function flBadge(f){
  const act=f.id===FL.activeId,now=new Date();
  const c=act&&LAST.ov&&S.wx.mode!=="loading"?{at:S.scanAt.toISOString(),ov:LAST.ov,wx:{mode:S.wx.mode}}:act&&S.wx.mode==="loading"?{loading:true}:f.check;
  if(c&&c.loading)return `<span class="fbdg k-info">Checking…</span>`;
  if(!c||!c.ov)return `<span class="fbdg k-none">Not checked</span>`;
  const stale=flightStale(c,now),mins=Math.round((now-new Date(c.at))/60000);
  return `<span class="fbdg k-${esc(c.ov.k)}${stale?" stale":""}" title="Checked ${esc(agoTxt(mins))}">${stale?"Stale · ":""}${esc(c.ov.t)}${c.wx&&c.wx.mode!=="live"?" (sample)":""}</span>`;
}
function flRow(f){
  if(f.kyPendingRow)return kyScheduledRow(f);
  const act=f.id===FL.activeId,c=act?null:f.check,mins=c&&c.at?Math.round((Date.now()-new Date(c.at))/60000):null;
  return `<li class="frow${act?" on":""}"><button type="button" class="fopen" data-flopen="${esc(f.id)}" ${act?'aria-current="true"':""}>
    <span class="ft">${esc(flWhen(f))}</span><span class="fn">${esc(flName(f))}${f.name&&f.loc&&f.loc.label?` <small>${esc(f.loc.label)}</small>`:""}${(act?S.ftype:f.ftype)?` <small class="ftype">${(act?S.ftype:f.ftype)==="recreational"?"Recreational":"Commercial"}</small>`:""}</span>
    <span class="fs">${act?"Open now":c&&c.summary?esc(c.summary)+" · checked "+esc(agoTxt(mins)):"Not checked yet: open it to check"}</span></button>
    ${flBadge(f)}<span class="facts"><button type="button" data-flrec="${esc(f.id)}" aria-label="Show the record of ${esc(flName(f))}">Record</button><button type="button" data-flrecheck="${esc(f.id)}" aria-label="Re-check ${esc(flName(f))}"${act&&S.wx.mode==="loading"?" disabled":""}>Re-check</button><button type="button" data-fldup="${esc(f.id)}" aria-label="Duplicate ${esc(flName(f))}">Duplicate</button><button type="button" data-flrm="${esc(f.id)}" aria-label="Remove ${esc(flName(f))}">Remove</button></span></li>`;
}
function flListHTML(){
  const g=groupFlights(kyCombined(),new Date()),ul=a=>`<ul class="flist">${a.map(flRow).join("")}</ul>`;
  const dayH=(d,i)=>(i===0?"Today, ":i===1?"Tomorrow, ":"")+d.d.toLocaleDateString([],{weekday:"long",month:"short",day:"numeric"});
  if(FL_VIEW==="archive")return g.archived.length?`<ul class="flist">${g.archived.map(f=>`<li class="frow arch"><span class="ft">${esc(flWhen(f))}</span><span class="fn">${esc(flName(f))}</span><span class="fs">Removed ${esc(new Date(f.archivedAt).toLocaleString([],{month:"short",day:"numeric",hour:"numeric",minute:"2-digit"}))}</span><span class="facts"><button type="button" data-flrec="${esc(f.id)}">Record</button><button type="button" data-flrestore="${esc(f.id)}">Restore</button><button type="button" data-flpurge="${esc(f.id)}">Delete for good</button></span></li>`).join("")}</ul>`:`<p class="fempty">Nothing archived. Removed flights wait here until you restore or delete them.</p>`;
  if(FL_VIEW==="week")return (g.days.some(d=>d.flights.length)?"":`<p class="fempty">No flights in this list in the next 7 days.</p>`)+g.days.map((d,i)=>d.flights.length?`<h4 class="fday">${esc(dayH(d,i))}</h4>${ul(d.flights)}`:"").join("")+
    (g.later.length?`<h4 class="fday">Later</h4>${ul(g.later)}`:"")+(g.earlier.length?`<h4 class="fday">Earlier</h4>${ul(g.earlier.slice().reverse())}`:"");
  return (g.today.length?ul(g.today):`<p class="fempty">No flights in this list today. Check sync status above.</p>`)+(g.earlier.length&&!g.today.length?`<p class="fempty">Earlier flights are in Week.</p>`:"");
}
function flHTML(){ // Flights tab (Ky, 2026-12-20): the flight list only. Name, date/time, client and New flight are on Pre-flight; altitude and flight type on Pilot & LAANC.
  const f=flActive(),g=groupFlights(kyCombined(),new Date());
  if(!f)return "";
  const toast=FL_UNDO?`<div class="ftoast" role="status">${esc(flName(flById(FL_UNDO.id)||{}))} moved to the archive. <button type="button" id="flundo">Undo</button></div>`:"";
  const warn=FL_RO?`<p class="fwarn">SkyClear couldn't use your saved flights (${esc(FL_RO)}). They are left untouched; changes here are not being saved.</p>`:"";
  const dup=FL_DUP?`<div class="fdup"><label for="flDupStart">Copy “${esc(flName(flById(FL_DUP.id)||{}))}” to</label><input id="flDupStart" type="datetime-local" value="${esc(FL_DUP.start)}"><button type="button" id="fldupok" class="pri">Make the copy</button><button type="button" id="fldupx">Cancel</button><small>Same place, drone, altitude and purpose. Checklist, authorization and status start fresh.</small></div>`:"";
  return warn+toast+`<div class="fpanel" id="fpanel">${dup}
   <div class="fviews" role="tablist" aria-label="Flight list">${[["today","Today ("+g.today.length+")"],["week","Week ("+(g.days.reduce((n,d)=>n+d.flights.length,0)+g.later.length)+")"],["archive","Archive ("+g.archived.length+")"]].map(([k,l])=>`<button type="button" role="tab" data-flview="${k}" aria-selected="${FL_VIEW===k}">${l}</button>`).join("")}</div>
   ${flListHTML()}
   <p class="fnote">To add a flight, use <b>New flight</b> on the <a href="#preflight" data-tab="pre">Pre-flight</a> tab. Tap a flight to make it the open flight; its address, client, date and time are on Pre-flight.</p></div>`;
}
/* ---- Flights tab: the Pre-flight record of the selected flight, with a PDF ("Save as PDF" in the print dialog) ---- */
let FL_REC=null,FP_CACHE={};
function recSnap(){ // the record of the open flight as it stands now; null while a scan is running
  if(!LAST||!LAST.ov||!LAST.D||S.wx.mode==="loading"||!S.scanAt)return null;
  const t=S.scanAt,local=t.getFullYear()+"-"+p(t.getMonth()+1)+"-"+p(t.getDate())+" "+p(t.getHours())+":"+p(t.getMinutes()),utc=p(t.getUTCHours())+":"+p(t.getUTCMinutes())+"Z",W=currentWx(LAST.D);
  const ah=LAST.controlled?(()=>{try{return ahData().text}catch(e){return ""}})():"";
  return {id:S.scanId,at:t.toISOString(),k:LAST.ov.k,status:LAST.ov.t,sample:S.wx.mode!=="live",lines:recLines(LAST.ov,local,utc,W,LAST.D),ah,fp:""};
}
function recFp(r,save){sha(r.lines.join("\n")).then(h=>{const v=h.slice(0,32).toUpperCase().replace(/(.{8})/g,"$1 ").trim();r.fp=v;FP_CACHE[r.lines.join("\n")]=v;const e=document.getElementById("flrecfp");if(e&&e.dataset.rid===r.id)e.textContent=v;if(save)flSave()})}
function recFor(f){ // live record for the open flight, stored record for any other flight
  if(!f)return null;
  if(flActive()&&f.id===FL.activeId){const s=recSnap();if(s){s.fp=FP_CACHE[s.lines.join("\n")]||"";if(!s.fp)recFp(s,false);return s}}
  return f.rec||null;
}
function recordTarget(){
  const all=kyCombined(),today=ymd(new Date());
  const visible=all.filter(f=>FL_VIEW==="archive"?f.archived:!f.archived&&(FL_VIEW==="week"||flightDay(f)===today));
  const bookings=visible.filter(f=>f.kyPendingRow||f.kyId).sort((a,b)=>a.start.localeCompare(b.start));
  return visible.find(f=>f.id===FL_REC||f.kyId&&f.kyId===FL_REC)||
    bookings.find(f=>flightDay(f)===today)||bookings.find(f=>flightDay(f)>today)||
    visible.find(f=>f.id===FL.activeId)||visible[0];
}
// Large authorization box above the status. Read from the record's own lines, so it always matches the text and its fingerprint.
function recAuthHTML(lines){
  const n=lines.find(l=>l.startsWith(REC_AUTH)),t=lines.find(l=>l.startsWith(REC_AUTH_ST));if(!n||!t)return "";
  const num=n.slice(REC_AUTH.length),st=t.slice(REC_AUTH_ST.length),ok=/^COVERS THIS FLIGHT/.test(st)||num==="NOT REQUIRED";
  return `<div class="rauth${ok?" ok":""}"><small>FAA LAANC authorization</small><b>${esc(num)}</b><span>${esc(st)}</span></div>`;
}
function flRecRender(){
  const el=$("#flrecord");if(!el)return;
  const f=recordTarget();
  if(!f){el.innerHTML="";return}
  if(f.kyPendingRow){
    el.innerHTML=`<div class="rhead"><h2>Pre-flight record</h2><p class="rsub">${esc(flWhen(f))}</p></div>
      <div style="padding:16px;border:1px solid #4286b5;border-radius:12px;overflow-wrap:anywhere">
      <b>Client:</b> ${esc(f.name||"Not provided")}<br><b>Project address:</b> ${esc(f.address||"Not provided")}
      <p>Launch location pending. No pre-flight check has been run for this booking on this device.</p>
      <button type="button" data-pending-record="${esc(f.id)}">Confirm launch location</button></div>`;
    return;
  }
  const r=recFor(f),open=f.id===FL.activeId&&!f.archived,mins=r&&r.at?Math.round((Date.now()-new Date(r.at))/60000):null,stale=r&&flightStale({at:r.at},new Date());
  const head=`<div class="rhead"><h2>Pre-flight record</h2><p class="rsub"><b>${esc(flName(f))}</b> · ${esc(flWhen(f))}${f.archived?" · in the Archive":open?" · open now":""}</p></div>`;
  const info=projectDetails(f);
  const summary=info.client||info.address?`<p style="overflow-wrap:anywhere">Client: ${esc(info.client||"Not provided")}<br>Project address: ${esc(info.address||"Not provided")}</p>`:"";
  if(!r)return void(el.innerHTML=head+summary+(!open&&!f.archived?`<button type="button" data-flopen="${esc(f.id)}">Open flight for pre-flight check</button>`:"")+`<p class="fempty">${S.wx.mode==="loading"&&open?"Scanning…":"This flight has not been checked yet. Open it, or tap Re-check, to make its record."}</p>`);
  const cls={go:"c-go",warn:"c-warn",stop:"c-stop",hold:"c-hold",info:"c-info"}[r.k]||"c-info";
  el.innerHTML=head+(r.lines.some(line=>line.startsWith("Client:"))?"":summary)+`<div class="rcard"><div class="sample ${r.sample?"":"liveb"}">${r.sample?"Preview · sample weather · not a real flight record":"Live weather · pilot self-certified record"}</div>
   ${recAuthHTML(r.lines)}
   <div class="st ${cls}">${esc(r.status)}</div>
   <p class="rwhen">Checked ${esc(new Date(r.at).toLocaleString([],{weekday:"short",month:"short",day:"numeric",hour:"numeric",minute:"2-digit"}))} (${esc(agoTxt(mins))})${stale?` · <b>STALE</b>: weather, TFRs and LAANC change. ${open?"Re-check":"Open the flight and re-check"} before you fly.`:""}</p>
   <pre class="rtext" id="flrectext">${esc(r.lines.join("\n"))}</pre>
   <div class="rfp"><small>Record fingerprint (SHA-256 of the text above)</small><span id="flrecfp" data-rid="${esc(r.id)}">${esc(r.fp||"…")}</span></div>
   <div class="legal">Pilot self-certified record. It is not an FAA authorization or approval. The remote pilot in command stays responsible for compliance with 14 CFR Part 107 and for confirming every source before flight.</div></div>
   ${r.ah?`<section class="ahsum"><h4>Pre-flight record summary</h4><p class="ahlead">For the description box in the AirHub Portal (airspacelink.com).</p><div class="ahtext">${esc(r.ah)}</div></section>`:""}
   <div class="actions rbtns"><button type="button" data-flrecact="pdf" class="pri">Save as PDF</button><button type="button" data-flrecact="copy">Copy record text</button>${r.ah?`<button type="button" data-flrecact="ah">Copy summary</button>`:""}</div>
   <p class="rnote">Save as PDF opens your phone or browser print window: choose <b>Save as PDF</b> as the printer. The PDF contains this record only.</p>`;
}
function flRecAct(a){
  const f=recordTarget();const r=recFor(f);if(!r)return;
  if(a==="pdf"){const t=document.title;document.title="SkyClear pre-flight record "+(f?flName(f).replace(/[^\w ]+/g,""):"")+" "+(r.at||"").slice(0,10);const back=()=>{document.title=t;window.removeEventListener("afterprint",back)};window.addEventListener("afterprint",back);window.print();return}
  const txt=a==="ah"?r.ah:r.lines.join("\n")+(r.fp?"\nFingerprint: "+r.fp:"");
  const b=document.querySelector('[data-flrecact="'+a+'"]');const done=()=>{if(b){const o=b.textContent;b.textContent="Copied";setTimeout(()=>{b.textContent=o},1600)}};
  try{navigator.clipboard.writeText(txt).then(done).catch(()=>{const t=document.getElementById("flrectext");if(t){const rg=document.createRange();rg.selectNodeContents(t);const s=getSelection();s.removeAllRanges();s.addRange(rg)}})}catch(e){}
}
function flLive(f){return Object.assign({},f,{start:S.req.start||f.start,loc:S.loc||f.loc})} // the open flight as it is on screen now (flSync saves it after render)
function flNowRender(){ // Ky, 2026-12-20: the open flight is named under the tabs on every tab
  const el=$("#flnow");if(!el)return;const f0=flActive(),f=f0&&flLive(f0);
  $("#pfNew").disabled=S.loc.src==="pending";
  const html=f?.clearDraft?`<span class="fnl">Unsaved pre-flight</span><span class="fnn">${S.loc.src==="pending"?"Choose a location. Map and checks show a sample location.":esc(S.loc.label)}</span><button type="button" class="fnc" data-tab="fl">Change flight</button>`:f?`<span class="fnl">Open flight</span><span class="fnn">${esc(flName(f))}</span><span class="fnw">${esc(flWhen(f))}</span><span class="fnbr"></span>${(()=>{const a=projectDetails(f).address;return a&&a!==flName(f)?`<span class="fna" title="${esc(a)}">${esc(a)}</span>`:""})()}${flBadge(f0)}<button type="button" class="fnc" data-tab="fl">Change flight</button>`:"";
  if(el.innerHTML!==html){el.innerHTML=html;el.hidden=!f;if(typeof preSizes==="function")preSizes()}
}
function flRender(){flNowRender();const el=$("#flightbar");if(!el)return;FL_OPEN=true;if(el.contains(document.activeElement)&&/^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement.tagName)){FL_STALE=true;return}FL_STALE=false;$("#kySchedule").hidden=FL_VIEW!=="today";el.innerHTML=flHTML();flRecRender()}
let scheduleDay=ymd(new Date());
function refreshFlightDay(){
  if(document.hidden)return;
  const day=ymd(new Date());
  if(day!==scheduleDay){scheduleDay=day;FL_VIEW="today";FL_REC=null;kyScheduleRender()}
  flRender();
}
setInterval(refreshFlightDay,60000);
document.addEventListener("visibilitychange",refreshFlightDay);
document.addEventListener("focusout",e=>{if(FL_STALE&&$("#flightbar").contains(e.target))setTimeout(()=>{if(FL_STALE&&!$("#flightbar").contains(document.activeElement))flRender()},0)});
document.addEventListener("click",e=>{
  const T=s=>e.target.closest(s);let b;
  if(T("#fltoggle")){FL_OPEN=!FL_OPEN;flRender();return}
  if(T("#fladd")){flAdd();return}
  if(T("#flundo")){flUndo();return}
  if((b=T("[data-flrec]"))){FL_REC=b.dataset.flrec;flRender();const r=$("#flrecord");if(r)r.scrollIntoView({behavior:"smooth",block:"start"});return}
  if((b=T("[data-flrecact]"))){flRecAct(b.dataset.flrecact);return}
  if((b=T("[data-flopen]"))){FL_REC=null;flOpen(b.dataset.flopen);return}
  if((b=T("[data-flrecheck]"))){FL_REC=b.dataset.flrecheck;flRecheck(b.dataset.flrecheck);return}
  if((b=T("[data-fldup]"))){const f=flById(b.dataset.fldup);if(!f)return;const d=parseDT(f.start)||new Date();const n=new Date(d.getTime()+86400000);FL_DUP={id:f.id,start:dtLocal(n)};FL_OPEN=true;flRender();const i=$("#flDupStart");if(i)i.focus();return}
  if((b=T("[data-fldupnow]"))){const f=flById(b.dataset.fldupnow),d=parseDT(f&&f.start),n=defaultStart();if(d&&d.getHours()*60+d.getMinutes()>n.getHours()*60+n.getMinutes())n.setHours(d.getHours(),d.getMinutes(),0,0);flDuplicate(f.id,dtLocal(n));return}
  if(T("#fldupok")){const i=$("#flDupStart");if(FL_DUP&&i)flDuplicate(FL_DUP.id,i.value);return}
  if(T("#fldupx")){FL_DUP=null;flRender();return}
  if((b=T("[data-flrm]"))){flRemove(b.dataset.flrm);return}
  if((b=T("[data-flrestore]"))){flRestore(b.dataset.flrestore,false);return}
  if((b=T("[data-flpurge]"))){flPurge(b.dataset.flpurge);return}
  if((b=T("[data-flview]"))){FL_REC=null;FL_VIEW=b.dataset.flview;flRender();return}
});
document.addEventListener("input",e=>{const id=e.target.id;
  if(id?.startsWith("fl")&&flActive()&&!flActive().clearDraft)delete flActive().localDraft;
  if(id==="flClient"||id==="flAddress"||id==="pfClient"){
    const f=flActive();if(!f)return;
    f[id==="flAddress"?"projectAddress":"clientName"]=e.target.value;
    f.updatedAt=new Date().toISOString();FL_REC=f.id;flSync();flSave();flRecRender();return;
  }
  if(id==="flName"){const f=flActive();if(f){f.name=e.target.value.slice(0,80);f.updatedAt=new Date().toISOString();flSave();renderCard()}return}
  if(id==="flAlt"){S.req.alt=e.target.value;S.req.altSrc="user";S.req.altAsk=null;render();return}
  if(id==="flDupStart"&&FL_DUP){FL_DUP.start=e.target.value;return}});
// Save flight button (Pre-flight bar): saves the open flight (location, date and time, flight area) and says what was kept.
let PF_SAVE_T=null;
function pfClearFlight(){
  const m=$("#pfSaveMsg");
  clearTimeout(PF_SAVE_T);
  if(FL_RO){m.className="pfsavemsg warn";m.textContent="Cannot start a draft while saved flights are unavailable.";m.hidden=false;return}
  // Use a valid map center for the chart, but never save it as the launch point.
  const {lat,lon}=PRESETS[0];
  const f=newFlight({start:flNextStart(),loc:{lat,lon,src:"pending",label:"Sample location"},acId:S.acId,model:S.model,ftype:S.ftype});
  f.localDraft=true;f.clearDraft=true;
  FL.flights=FL.flights.filter(x=>!x.clearDraft);
  FL.flights.push(f);flOpen(f.id);
  m.className="pfsavemsg";m.textContent="Pre-flight cleared. Choose a location, then use Save flight to add a new flight.";m.hidden=false;
  PF_SAVE_T=setTimeout(()=>{m.hidden=true},12000);
  $("#addr").focus();
}
function pfNewFlight(){ // Ky, 2026-12-20: adding a flight lives on Pre-flight (was "+ Add flight" on the Flights tab)
  const m=$("#pfSaveMsg");if(!m)return;clearTimeout(PF_SAVE_T);
  if(FL_RO){m.className="pfsavemsg warn";m.innerHTML="Not added. SkyClear couldn't use your saved flights ("+esc(FL_RO)+"), so changes are not being kept.";m.hidden=false;PF_SAVE_T=setTimeout(()=>{m.hidden=true},12000);return}
  flAdd();const f=flActive();
  m.className="pfsavemsg";m.innerHTML="<b>New flight started</b> at the same place with the same drone"+(f?" · "+esc(flWhen(f)):"")+". Set its address, client, date and time, then <b>Save flight</b>.";m.hidden=false;PF_SAVE_T=setTimeout(()=>{m.hidden=true},12000);
}
function pfSaveFlight(){
  const m=$("#pfSaveMsg");if(!m)return;clearTimeout(PF_SAVE_T);
  const show=(html,warn)=>{m.className="pfsavemsg"+(warn?" warn":"");m.innerHTML=html;m.hidden=false;PF_SAVE_T=setTimeout(()=>{m.hidden=true},12000)};
  if(FL_RO){show("Not saved. SkyClear couldn't use your saved flights ("+esc(FL_RO)+"), so changes are not being kept.",true);return}
  if(!S.loc||S.loc.src==="pending"||!isFinite(S.loc.lat)||!isFinite(S.loc.lon)){show("Not saved. Pick a location first: Use my GPS, an address, a pin, or Go.",true);return}
  let f=flActive();if(!f){f=newFlight({start:S.req.start||flNextStart(),loc:S.loc,acId:S.acId,model:S.model,alt:S.req.alt,ftype:S.ftype},new Date());FL.flights.push(f);FL.activeId=f.id}
  delete f.clearDraft;delete f.localDraft;flSync();flSave();if(typeof flRender==="function")flRender();
  const d=parseDT(f.start);
  show("<b>Flight saved:</b> "+esc(flName(f))+" · "+esc(flWhen(f))+" · "+(f.area?"flight area drawn":"no flight area drawn yet")+(d?"":" · <b>time not set</b>")+". <a data-tab=\"fl\" href=\"#flights\">View in Flights</a>",!d)
}
document.addEventListener("click",e=>{if(e.target.id==="pfClear"){pfClearFlight();return}if(e.target.id==="pfSave"){pfSaveFlight();return}if(e.target.id==="pfNew"){pfNewFlight();return}if(e.target.id==="pfNow"){S.req.start=dtLocal(new Date());tfrWindowChanged()}});
document.addEventListener("change",e=>{if(e.target.id==="pfStart"){S.req.start=e.target.value;tfrWindowChanged()}if(e.target.id==="flStart"){S.req.start=e.target.value;tfrWindowChanged()}if(e.target.id==="flType"){S.ftype=e.target.value;saveProfile();render()}});
// Start-up: open the last flight, or turn what is on screen into Flight 1 (the old single record was never saved, so nothing is lost).
function flInit(){
  const had=flLoad();
  if(had){const f=flActive()||groupFlights(FL.flights,new Date()).today[0]||FL.flights.find(x=>!x.archived);FL.activeId=f.id;flApply(f);flSave();return f.loc.src==="preset"}
  const f=newFlight(Object.assign(flFromS(),{start:S.req.start||flNextStart(),loc:S.loc}),new Date());f.localDraft=true;FL.flights.push(f);FL.activeId=f.id;S.req.start=f.start;flSave();return true;
}
/* ---- Copy the profile to another device by QR code (Ky, 2026-12-04) ----
   Sender: Pilot section "Copy to another device (QR)" -> dialog with a QR of https://<this site>/#sc1=<data>.
   Receiver: the link opens SkyClear, the #sc1= part is removed from the address bar at once, the data is checked
   (checkTransfer) and shown as a preview; nothing is saved until the pilot taps Import, and Undo restores the old copy. */
const XFER_BACKUP=Store.KEYS.backup;let XFER_IN=null;
async function xferPack(){
  if(S.acId)drSaveCur();
  const bytes=new TextEncoder().encode(JSON.stringify(buildTransfer({profile:S,acId:S.acId,drones:DR.drones,manual:AC_MANUAL})));
  if(typeof CompressionStream==="function"){const z=new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream("deflate-raw"))).arrayBuffer());return "z"+b64urlFromBytes(z)}
  return "j"+b64urlFromBytes(bytes);
}
async function xferUnpack(t){
  const kind=t[0],body=bytesFromB64url(t.slice(1));let bytes;
  if(kind==="z"){if(typeof DecompressionStream!=="function")throw new Error("This browser is too old to open the profile. Update it, then scan the code again.");
    const rd=new Blob([body]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader(),parts=[];let n=0;
    for(;;){const {done,value}=await rd.read();if(done)break;n+=value.length;if(n>65536){rd.cancel();throw new Error("The profile is too large.")}parts.push(value)}
    bytes=new Uint8Array(n);let o=0;parts.forEach(x=>{bytes.set(x,o);o+=x.length})}
  else if(kind==="j")bytes=body;else throw new Error("The link is damaged.");
  try{return JSON.parse(new TextDecoder().decode(bytes))}catch(e){throw new Error("The link is damaged.")}
}
// Whole screen pixels per QR square (uneven squares stopped the code from scanning), sized to the space the dialog really has.
function xferFit(){const svg=document.querySelector("#xferdlg .xferqr svg");if(!svg)return;const n=svg.viewBox.baseVal.width,box=svg.parentElement,avail=Math.min(320,$("#xferbody").clientWidth-16)*(window.devicePixelRatio||1),dpr=window.devicePixelRatio||1;
  const k=Math.max(2,Math.floor(avail/n)),px=n*k/dpr;svg.setAttribute("width",px);svg.setAttribute("height",px)}
addEventListener("resize",()=>{if($("#xferdlg")&&$("#xferdlg").open)xferFit()});
function xferDlg(html){const d=$("#xferdlg");$("#xferbody").innerHTML=html;if(!d.open)d.showModal();xferFit();const f=d.querySelector(".xferbtns button");if(f)f.focus()}
async function xferShow(){
  let html;
  try{const t=await xferPack(),q=qrEncode(location.origin+"/#"+XFER_PREFIX+t,"M"),nd=Object.keys(DR.drones).length,nm=AC_MANUAL.length;
    html=`<h2 id="xfertitle">Copy your profile to another device</h2>
     <p><b>SkyClear installed as an app on the other device?</b> Open the app, go to <b>Pilot &amp; LAANC</b>, tap <b>Import from another device</b> and scan this code there. Otherwise point the phone camera at it and tap the SkyClear link. Check the preview, then tap <b>Import</b>.</p>
     <div class="xferqr">${qrSVG(q)}</div>
     <p class="xferwarn"><b>This code holds your personal details:</b> name, certificate number, phone, email, drone registration and Remote ID. Show it only to your own devices and close it when you're done.</p>
     <p class="xfernote">Includes your pilot details, ${nd} drone${nd===1?"":"s"} with registration and Remote ID${nm?" and "+nm+" hand-added aircraft":""}. Flights are not included. Nothing is sent to a server: the details travel inside the code.</p>`}
  catch(e){html=`<h2 id="xfertitle">Copy your profile</h2><p>${esc(e.message)}</p>`}
  xferDlg(html+`<div class="xferbtns"><button type="button" id="xferclose">Close</button></div>`);
}
function xferDroneName(id,m){const p=acById(id);if(p)return p.aircraft;const e=(m||[]).find(x=>x.id===id),r=e&&manualProfile(e);return r&&r.ok?r.profile.aircraft:id}
async function xferReceive(t){
  let r;try{r=checkTransfer(typeof t==="string"?await xferUnpack(t):t)}catch(e){r={ok:false,error:e.message}}
  if(!r.ok){xferDlg(`<h2 id="xfertitle">Couldn't read the profile</h2><p>${esc(r.error)}</p><p class="xfernote">Nothing on this device was changed.</p><div class="xferbtns"><button type="button" id="xferclose">Close</button></div>`);return}
  XFER_IN=r.data;const X=r.data,P=X.p,row=(k,v)=>v?`<tr><th>${k}</th><td>${esc(v)}</td></tr>`:"";
  const drones=Object.entries(X.d).map(([id,x])=>row(esc(xferDroneName(id,X.m)),["Reg "+(maskTail(x.reg,4)||"none"),x.ridType==="fria"?"Remote ID: FRIA":"Remote ID "+(maskTail(x.ridId,4)||"none")].join(" · "))).join("");
  const extra=X.m.filter(e=>!X.d[e.id]).map(e=>row("Hand-added aircraft",xferDroneName(e.id,X.m))).join("");
  xferDlg(`<h2 id="xfertitle">Import this profile?</h2>
   <p>Made on another device${X.at&&!isNaN(new Date(X.at))?" on "+esc(new Date(X.at).toLocaleString([],{month:"short",day:"numeric",hour:"numeric",minute:"2-digit"})):""}. Check that it's yours before you import it.</p>
   <table class="tb kv xfertb"><tbody>${row("Pilot",P.pilot)}${row("Certificate",maskTail(P.cert,4))}${row("Certificate issued",P.certDate)}${row("Last recurrent training",P.trnDate)}${row("Phone",maskTail(P.phone,4))}${row("Email",P.email)}${row("Flight type",P.ftype==="recreational"?"Recreational":P.ftype==="commercial"?"Commercial (Part 107)":"")}${drones}${extra}</tbody></table>
   ${hasProfile()?`<p class="xferwarn">This replaces the pilot details saved on this device. Drones in the profile are added or updated; your other drones and your flights stay. You can undo right after.</p>`:""}
   ${r.dropped.length?`<p class="xfernote">Skipped because they didn't look right: ${esc(r.dropped.join(", "))}.</p>`:""}
   <div class="xferbtns"><button type="button" id="xferok" class="pri">Import</button><button type="button" id="xferclose">Cancel</button></div>`);
}
function xferApply(){
  const X=XFER_IN;if(!X)return;XFER_IN=null;
  Store.putJSON(XFER_BACKUP,{at:new Date().toISOString(),profile:Store.raw(PROFILE_STORE),aircraft:Store.raw(AC_STORE),drones:Store.raw(DR_STORE),flights:FL_RO?undefined:Store.raw(FL_STORE)});
  XFER_P.forEach(k=>S[k]=X.p[k]||"");
  X.m.forEach(e=>{const i=AC_MANUAL.findIndex(x=>x.id===e.id);if(i>=0)AC_MANUAL[i]=e;else AC_MANUAL.push(e)});acSave();
  Object.entries(X.d).forEach(([id,x])=>{DR.drones[id]=Object.assign(droneDetails(x),{updatedAt:new Date().toISOString()})});drSave();
  if(!S.acId){const p=acById(X.a);if(p){S.acId=p.id;S.acMk=p.manufacturer;S.acMdl=acModelKey(p);S.model=p.aircraft}}  // never swaps the drone of a flight that already has one
  if(S.acId&&DR.drones[S.acId])Object.assign(S,droneDetails(DR.drones[S.acId]));DR_KEY=S.acId||"";
  saveProfile();render();
  xferDlg(`<h2 id="xfertitle">Profile imported</h2><p>Your pilot details and drones are saved on this device now.</p><div class="xferbtns"><button type="button" id="xferclose" class="pri">Done</button><button type="button" id="xferundo">Undo import</button></div>`);
}
function xferUndo(){const b=Store.json(XFER_BACKUP,null);if(!b)return;
  [[PROFILE_STORE,b.profile],[AC_STORE,b.aircraft],[DR_STORE,b.drones],...(b.flights===undefined?[]:[[FL_STORE,b.flights]])].forEach(([k,v])=>Store.put(k,v));
  Store.remove(XFER_BACKUP);location.reload()}
document.addEventListener("click",e=>{
  if(e.target.closest("#xfershow")){xferShow();return}
  if(e.target.closest("#xferclose")){xferScanStop();$("#xferdlg").close();XFER_IN=null;return}
  if(e.target.closest("#xferok")){xferApply();return}
  if(e.target.closest("#xferundo")){xferUndo();return}
});
/* ---- Import from inside the app (Ky, 2026-12-04): the installed app keeps its own saved data, so a code scanned with the
   phone camera (which opens the browser) may not reach it. Two ways in: the phone's built-in code reader (BarcodeDetector:
   Android Chrome) and Paste link (any phone, including iPhone). Both feed the same preview -> Import -> Undo. */
let XSCAN=null; // {stream, timer}
function xferToken(txt){const m=String(txt||"").trim().match(/(?:^|#)sc1=([zj][A-Za-z0-9_-]{8,8000})\s*$/)||String(txt||"").trim().match(/^([zj][A-Za-z0-9_-]{8,8000})$/);return m?m[1]:null}
function xferScanStop(){if(!XSCAN)return;clearTimeout(XSCAN.timer);XSCAN.stream.getTracks().forEach(t=>t.stop());XSCAN=null}
function xferCanScan(){return typeof BarcodeDetector==="function"&&!!(navigator.mediaDevices&&navigator.mediaDevices.getUserMedia)}
function xferImportShow(msg){
  xferScanStop();
  xferDlg(`<h2 id="xfertitle">Import from another device</h2>
   <p>On the device that has your details, open SkyClear, go to <b>Pilot &amp; LAANC</b> and tap <b>Copy to another device (QR)</b>. Then, on this device:</p>
   ${xferCanScan()?`<div class="xferway"><h3>Scan the code</h3><button type="button" id="xferscan" class="pri">Scan with camera</button><div id="xfercam" class="xfercam" hidden><video id="xfervid" playsinline muted></video><p class="xfernote">Point the camera at the code.</p></div></div>`:""}
   <div class="xferway"><h3>${xferCanScan()?"Or paste the link":"Paste the link"}</h3>
    <p class="xfernote">Scan the code with your phone's camera, press and hold the link it shows and choose <b>Copy</b>${xferCanScan()?"":" (on iPhone: Copy Link)"}, then paste it here.</p>
    <div class="xferpaste"><input id="xferlink" type="text" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Paste the SkyClear link" aria-label="SkyClear link"><button type="button" id="xferopen" class="pri">Open</button></div>
    ${navigator.clipboard&&navigator.clipboard.readText?`<button type="button" id="xferclip" class="xferclip">Paste from clipboard</button>`:""}</div>
   <div class="xferway"><h3>Or open a saved file</h3><p class="xfernote">A profile file saved with <b>Save to a file</b> (skyclear-profile-….json).</p>
    <label class="xferfilebtn"><input type="file" id="xferfile" accept=".json,application/json"><span>Open a saved file</span></label></div>
   ${msg?`<p class="xferwarn" role="alert">${esc(msg)}</p>`:""}
   <div class="xferbtns"><button type="button" id="xferclose">Cancel</button></div>`);
}
function xferFromText(txt){const t=xferToken(txt);if(!t){xferImportShow("That isn't a SkyClear profile link. Copy the whole link the camera shows and try again.");return}xferScanStop();xferReceive(t)}
async function xferScanStart(){
  const box=$("#xfercam"),v=$("#xfervid");if(!box||!v)return;
  try{const det=new BarcodeDetector({formats:["qr_code"]}),stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:"environment"}},audio:false});
    XSCAN={stream,timer:0};v.srcObject=stream;box.hidden=false;$("#xferscan").hidden=true;await v.play().catch(()=>{});
    const tick=async()=>{if(!XSCAN)return;try{const r=await det.detect(v);const hit=r.map(x=>x.rawValue).find(x=>xferToken(x));if(hit){xferFromText(hit);return}}catch(e){}if(XSCAN)XSCAN.timer=setTimeout(tick,250)};tick()}
  catch(e){xferScanStop();xferImportShow(e&&e.name==="NotAllowedError"?"The camera wasn't allowed. Allow it in the browser settings, or paste the link instead.":"The camera couldn't start. Paste the link instead.")}
}
document.addEventListener("click",e=>{
  if(e.target.closest("#xferimport")){xferImportShow();return}
  if(e.target.closest("#xferscan")){xferScanStart();return}
  if(e.target.closest("#xferopen")){const i=$("#xferlink");xferFromText(i&&i.value);return}
  if(e.target.closest("#xferclip")){navigator.clipboard.readText().then(t=>{const i=$("#xferlink");if(i)i.value=t;xferFromText(t)}).catch(()=>{const i=$("#xferlink");if(i)i.focus()});return}
});
document.addEventListener("keydown",e=>{if(e.key==="Enter"&&e.target.id==="xferlink"){e.preventDefault();xferFromText(e.target.value)}});
/* ---- Profile file (Ky, 2026-12-04): the same information as the QR code, saved as a JSON file the pilot keeps on the
   phone or computer (then Clear saved info if wanted) and opens later with Import from another device -> Open a saved file. */
function xferFileName(){const d=new Date();return "skyclear-profile-"+d.getFullYear()+"-"+p(d.getMonth()+1)+"-"+p(d.getDate())+".json"}
function xferSaveFile(){
  if(S.acId)drSaveCur();
  const o=Object.assign({app:"SkyClear",kind:"profile",note:"Personal details: pilot name, certificate, phone, email, drone registration and Remote ID. Keep this file private."},buildTransfer({profile:S,acId:S.acId,drones:DR.drones,manual:AC_MANUAL}));
  const url=URL.createObjectURL(new Blob([JSON.stringify(o,null,2)],{type:"application/json"})),a=document.createElement("a");
  a.href=url;a.download=xferFileName();document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),4000);
  const nd=Object.keys(DR.drones).length;
  xferDlg(`<h2 id="xfertitle">Profile saved to a file</h2><p>Look for <b>${esc(xferFileName())}</b> in your Downloads${/iPhone|iPad/.test(navigator.userAgent)?" or the Files app":""}. It holds your pilot details and ${nd} drone${nd===1?"":"s"} with registration and Remote ID${AC_MANUAL.length?", plus "+AC_MANUAL.length+" hand-added aircraft":""}. Flights are not included.</p>
   <p class="xferwarn"><b>The file holds your personal details.</b> Keep it private: don't email or post it.</p>
   <p class="xfernote">To bring it back later, or onto another device: Pilot &amp; LAANC → <b>Import from another device</b> → <b>Open a saved file</b>. If you're done on this device, you can now use <b>Clear saved info</b>.</p>
   <div class="xferbtns"><button type="button" id="xferclose" class="pri">Done</button></div>`);
}
async function xferOpenFile(f){
  if(!f)return;if(f.size>100000){xferImportShow("That file is too large to be a SkyClear profile.");return}
  let o;try{o=JSON.parse(await f.text())}catch(e){xferImportShow("That file isn't a SkyClear profile (it couldn't be read as one).");return}
  if(o&&o.app!=null&&(o.app!=="SkyClear"||o.kind!=="profile")){xferImportShow("That file isn't a SkyClear profile.");return}
  xferScanStop();xferReceive(o);
}
document.addEventListener("click",e=>{if(e.target.closest("#xfersave"))xferSaveFile()});
document.addEventListener("change",e=>{if(e.target.id==="xferfile"){const f=e.target.files&&e.target.files[0];e.target.value="";xferOpenFile(f)}});
document.addEventListener("close",e=>{if(e.target&&e.target.id==="xferdlg")xferScanStop()},true);
// Take the profile out of the address bar before anything else reads it (it must not stay in the URL or history entry).
const XFER_T=(()=>{const h=location.hash;if(!h.startsWith("#"+XFER_PREFIX))return null;const t=h.slice(1+XFER_PREFIX.length);try{history.replaceState(null,"",location.pathname+location.search+"#pilot")}catch(e){location.hash="pilot"}return t})();
$("#lat").value=S.loc.lat.toFixed(5);$("#lon").value=S.loc.lon.toFixed(5);
loadProfile();acLoad();drLoad();
const FL_AUTO_GPS=flInit();
$("#view-req").innerHTML=reqHTML();
$("#pilotinfo").innerHTML=laancHTML();
$("#view-res").innerHTML=resHTML();
loadSaved();
if(!location.hash)history.replaceState(null,"","#flights");
helpInit();preNavInit();mapInit();showTab();
$("#gpsmsg").textContent=DEV_FIXED_LOCATION?"Showing "+PRESETS[0].name+". Press Use my GPS, tap the map, or type coordinates.":"";
loadAll();
if(!DEV_FIXED_LOCATION&&FL_AUTO_GPS)useGps(true);
if(XFER_T)xferReceive(XFER_T); // a profile scanned from another device: preview first, nothing saved yet // a saved flight opens at its own place; GPS only on first use (or a flight still on the default preset)
// Installable app: register the service worker (it never caches /api weather).
if("serviceWorker" in navigator&&location.protocol==="https:")navigator.serviceWorker.register("/sw.js").catch(()=>{});
