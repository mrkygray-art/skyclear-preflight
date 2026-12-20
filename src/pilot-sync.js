/* One plan per stable ID, independent of each device's selected flight and checks. */
const pilotMeta="skyclear.plan-sync.v1";
const planKey=f=>f.kyId?"k-"+f.kyId:f.id;
const pilotState=Store.json(pilotMeta,{})||{};
let pilotBusy=false,pilotTimer=0,pilotLinked=false;
const planFields="name start durH durM alt altSrc ftype purpose purposeOther near acId model clientName projectAddress kyId kyAddress kyClient createdAt archivedAt".split(" ");
function planOf(f){
  const p={archived:!!f.archived,loc:{lat:f.loc.lat,lon:f.loc.lon}};
  for(const k of planFields)if(typeof f[k]==="string")p[k]=f[k];
  for(const k of ["label","src","geoSrc"])if(typeof f.loc[k]==="string")p.loc[k]=f.loc[k];
  if(f.kyStamp){
    const {start,end}=JSON.parse(f.kyStamp);p.booking={start,end};
  }
  return p;
}
function pilotMark(text){document.getElementById("pilotState").textContent=text}
function pilotMode(enabled){
  pilotLinked=enabled;window.sharedPilot=enabled;
  document.getElementById("pilotLinkBox").hidden=enabled;
  document.getElementById("pilotRefresh").hidden=!enabled;
  if(!enabled)pilotMark("This device has its own list. Link it to see your shared schedule.");
}
function pilotQueue(){
  if(!pilotLinked||pilotBusy)return;
  clearTimeout(pilotTimer);
  pilotTimer=setTimeout(pilotSync,1200);
}
function pilotDelete(f){
  const k=planKey(f);
  if(pilotState[k]){pilotState[k].remove=true;Store.putJSON(pilotMeta,pilotState)}
}
function pilotApply(f,p,key){
  const data={...p};
  if(data.kyId&&data.booking){
    data.kyStamp=JSON.stringify({id:data.kyId,...data.booking,name:data.kyClient,address:data.kyAddress});
  }
  delete data.booking;
  if(!f){
    f=Object.assign(newFlight(data),data,{id:key});
    FL.flights.push(f);
  }else{
    const changed=f.start!==p.start||f.loc.lat!==p.loc.lat||f.loc.lon!==p.loc.lon||f.alt!==p.alt||f.acId!==p.acId||f.durH!==p.durH||f.durM!==p.durM;
    if(changed){
      if(f.loc.lat!==p.loc.lat||f.loc.lon!==p.loc.lon)f.area=null;
      Object.assign(f,{manual:{},laanc:"",laancAlt:"",laancFrom:"",laancTo:"",check:null,rec:null});
    }else data.loc={...f.loc,...data.loc};
    Object.assign(f,data);
    if(!p.archived)f.archivedAt=null;
  }
  return f;
}
async function pilotSync(){
  if(!pilotLinked||pilotBusy||FL_RO||kyBusy||!navigator.onLine)return;
  const generation=kyGeneration;
  pilotBusy=true;
  try{
    const plans=new Map(FL.flights.filter(f=>!f.localDraft).map(f=>[planKey(f),JSON.stringify(planOf(f))]));
    const changes=[];
    for(const [key,str] of plans){
      const meta=pilotState[key];
      if(!meta||meta.text!==str)changes.push({key,rev:meta?.rev||0,plan:JSON.parse(str)});
    }
    for(const [key,m] of Object.entries(pilotState))if(m.remove&&!plans.has(key))changes.push({key,rev:m.rev,deleted:true});
    const res=await fetch("/api/kydog",{method:"POST",credentials:"same-origin",cache:"no-store",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"plans",changes})});
    if(generation!==kyGeneration||!pilotLinked)return;
    if(res.status===401||res.status===403){pilotMode(false);return}
    if(!res.ok)throw Error();
    const {rows}=await res.json();
    if(generation!==kyGeneration||!pilotLinked)return;
    let dirty=false,activeChanged=false,again=false;
    for(const row of rows){
      const key=row.key,meta=pilotState[key];
      let f=FL.flights.find(x=>planKey(x)===key);
      if(meta?.rev===row.rev&&!meta.remove&&(!f||meta.text===JSON.stringify(planOf(f))))continue;
      if((f?JSON.stringify(planOf(f)):undefined)!==plans.get(key)){
        if(meta&&row.rev===meta.rev+1&&changes.some(c=>c.key===key))meta.rev=row.rev;
        again=true;continue;
      }
      if(row.deleted){
        if(f){FL.flights=FL.flights.filter(x=>x!==f);dirty=true}
        pilotState[key]={rev:row.rev,deleted:true};continue;
      }
      const p=row.plan;
      const normalized=JSON.stringify(planOf({...p,kyStamp:p.booking?JSON.stringify(p.booking):undefined}));
      if(plans.get(key)!==normalized){
        if(f&&f.id===FL.activeId)activeChanged=true;
        f=pilotApply(f,p,key);dirty=true;
      }
      pilotState[key]={rev:row.rev,text:JSON.stringify(planOf(f))};
    }
    const pendingCount=kyPending.length;
    kyPending=kyPending.filter(r=>!FL.flights.some(f=>f.kyId===r.id));
    if(dirty||kyPending.length!==pendingCount){
      if(!flActive()){
        const next=FL.flights.find(f=>!f.archived);
        if(next){FL.activeId=next.id;activeChanged=true}
        else{const draft=newFlight({start:flNextStart(),loc:S.loc});draft.localDraft=true;FL.flights.push(draft);FL.activeId=draft.id;activeChanged=true}
      }
      if(activeChanged){flApply(flActive());loadAll()}
      kyDisplay();
    }
    if(!Store.putJSON(pilotMeta,pilotState))throw Error();
    pilotMark("Shared flights · "+new Date().toLocaleTimeString());
    if(again)setTimeout(pilotSync,500);
  }catch{pilotMark("Shared list unavailable. Showing this device’s saved flights.")}
  finally{pilotBusy=false}
}
document.getElementById("pilotPair").onsubmit=async e=>{
  e.preventDefault();
  const input=document.getElementById("pilotCode"),code=input.value.replace(/[\s-]/g,"").toLowerCase();
  if(!/^[0-9a-f]{16}$/.test(code)){pilotMark("Enter the 16-character code from your owner calendar.");return}
  if(FL_RO||!Store.putJSON("skyclear.before-link.v1",FL)){pilotMark("Cannot back up local flights. Check device storage.");return}
  try{
    await kyApi("linkPilot",code);
    input.value="";kyGeneration++;kyTrust(true);
    pilotMark("Checking bookings and merging your saved flights…");
    await kyRefresh();
  }catch{pilotMark("Linking failed. Use a fresh code from the owner calendar.")}
};
document.getElementById("pilotRefresh").onclick=()=>kyRefresh();
window.addEventListener("offline",()=>pilotMark("Offline · showing saved flights only"));
window.addEventListener("online",()=>{if(kyTrusted)kyRefresh()});
setInterval(()=>{if(!document.hidden&&pilotLinked)pilotSync()},15000);
pilotMode(false);

window.queuePilotSave=pilotQueue;
