/* Development fail-closed quarantine for the legacy operational application.
   No external mission has an operational release path in this version. */
(function(root,factory){const api=factory();if(typeof module==="object"&&module.exports)module.exports=api;else root.MissionOperationalGuard=api})(typeof globalThis!=="undefined"?globalThis:this,function(){
 const FLIGHT_KEY="skyclear.flights.v1";
 const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
 const MARKERS=["sourceMission","sourceMissionRevision","sourceMessageId","missionId","missionPlanningBlocked","missionPlanningReason"];
 function isLinked(f){return !!(f&&typeof f==="object"&&(MARKERS.some(k=>own(f,k))||typeof f.id==="string"&&f.id.startsWith("mission-")))}
 function inspect(raw){
  if(raw===null||raw==="")return {blocked:false,count:0,reason:null};
  let data;try{if(typeof raw!=="string")throw Error();data=JSON.parse(raw)}catch{return {blocked:true,count:0,reason:"unreadable flight storage"}}
  if(!data||data.version!==1||!Array.isArray(data.flights))return {blocked:true,count:0,reason:"unknown flight storage format"};
  const count=data.flights.filter(isLinked).length;
  if(count)return {blocked:true,count,reason:"external mission records require operational reconciliation"};
  if(typeof data.activeId==="string"&&data.activeId.startsWith("mission-"))return {blocked:true,count:0,reason:"external mission active selection requires reconciliation"};
  if(data.flights.some(f=>!f||typeof f.id!=="string"||!f.loc||!Number.isFinite(f.loc.lat)||!Number.isFinite(f.loc.lon))||new Set(data.flights.map(f=>f.id)).size!==data.flights.length)return {blocked:true,count:0,reason:"damaged flight storage"};
  return {blocked:false,count:0,reason:null};
 }
 function create({readFlightStore,halt}){
  if(typeof readFlightStore!=="function"||typeof halt!=="function")throw Error("Operational guard requires read and halt adapters");
  let latched=null;
  function block(finding){if(!latched){latched=Object.freeze({blocked:true,count:finding.count||0,reason:finding.reason});halt(latched)}return latched}
  function check(){
   if(latched)return latched;
   let finding;try{finding=inspect(readFlightStore())}catch{finding={blocked:true,count:0,reason:"flight storage unavailable"}}
   return finding.blocked?block(finding):finding;
  }
  function deny(){throw Error("Operational app quarantined; no linked mission may be opened or changed.")}
  function assertOperational(){if(check().blocked)deny()}
  function assertFlight(f){assertOperational();if(isLinked(f)){block({count:1,reason:"external mission record cannot enter operational workflow"});deny()}}
  function assertWrite(key,value){
   assertOperational(); // Check existing store even for clear/profile/backup writes.
   if(key===FLIGHT_KEY){const finding=inspect(value==null?null:value);if(finding.blocked){block(finding);deny()}}
  }
  function observe(key,raw){
   if(key!==FLIGHT_KEY&&key!==null)return;
   // Detect a transient linked value even if a concurrent writer has already changed it again.
   if(key===FLIGHT_KEY){const finding=inspect(raw);if(finding.blocked){block(finding);return}}
   check();
  }
  return {check,assertOperational,assertFlight,assertWrite,observe};
 }
 function showLock(doc,win,finding){
  // Fixed text, no identifiers, raw records or pilot data. Never mutate storage here.
  const el=(tag,txt)=>{const node=doc.createElement(tag);if(txt!==undefined)node.textContent=txt;return node};
  const main=el("main");main.style.cssText="max-width:680px;margin:48px auto;padding:24px;border:1px solid #d97706;border-radius:12px;background:#111b28;color:#f1f5f9;font:16px/1.6 system-ui,sans-serif;box-sizing:border-box";
  main.setAttribute("role","alert");const title=el("h1","SkyClear operational access paused");title.style.cssText="font-size:26px;line-height:1.2;margin-top:0;color:#fbbf24";
  const count=finding.count>0?" ("+finding.count+" linked record"+(finding.count===1?"":"s")+")":"";
  main.append(title,el("p","Flight storage needs review: "+finding.reason+count+"."),el("p","Existing flights have not been changed. This development guard blocks pre-flight, authorization, record generation and flight storage changes until the external-mission integration has an approved reconciliation path."),el("p","Do not clear or modify stored flight data to bypass this safeguard. Reload checks the storage again; it does not approve any mission."));
  const reload=el("button","Reload and check storage");reload.type="button";reload.style.cssText="padding:11px 15px;border-radius:8px;border:1px solid #67d5ed;background:#18384a;color:#fff;font:inherit";reload.addEventListener("click",()=>win.location.reload());main.append(reload);
  doc.body.replaceChildren(main);doc.title="SkyClear · Operational access paused";
 }
 function install(win,doc){
  const gate=create({readFlightStore:()=>win.localStorage.getItem(FLIGHT_KEY),halt:f=>showLock(doc,win,f)});
  win.addEventListener("storage",e=>gate.observe(e.key,e.newValue));
  // If blocked, throw before Store, area, help or UI startup runs.
  gate.assertOperational();return gate;
 }
 return {FLIGHT_KEY,isLinked,inspect,create,install};
});
