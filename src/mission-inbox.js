/* Experimental pending-mission inbox. Pure, in-memory; deliberately not connected to flight storage.
   Structural validation is NOT authentication, geographic verification or operational approval. */
(function(root,factory){const m=factory();if(typeof module==="object"&&module.exports)module.exports=m;else root.PendingMissionInbox=m})(typeof globalThis!=="undefined"?globalThis:this,function(){
 const copy=v=>structuredClone(v);
 const terminal=new Set(["flown","aborted","cancelled"]);
 const states=new Set(["pending","planning","planned","executing","on_hold",...terminal]);
 const allowedZone=new Set(["America/Los_Angeles","America/Phoenix","America/Denver","America/Boise"]);
 const uuid=v=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
 const assert=(ok,msg)=>{if(!ok)throw Error(msg)};
 const exact=(o,keys)=>o!==null&&typeof o==="object"&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
 const text=(v,max)=>typeof v==="string"&&v.trim().length>0&&v.length<=max&&!/[\u0000-\u001f\u007f]/.test(v);
 const timestamp=v=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v.replace(/(?<!\.\d{3})Z$/,".000Z");
 const date=v=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+"T00:00:00Z"))&&new Date(v+"T00:00:00Z").toISOString().slice(0,10)===v;
 const point=p=>exact(p,["lat","lon"])&&Number.isFinite(p.lat)&&Number.isFinite(p.lon)&&p.lat>=31.2&&p.lat<=40.25&&p.lon>=-125.2&&p.lon<=-108.6;
 const gate=(g,name)=>exact(g,["actorId","at","gate"])&&uuid(g.actorId)&&timestamp(g.at)&&g.gate===name;
 const keys=["schema","projectId","missionId","requestId","revision","messageId","createdAt","handoffApproval","action"];
 const requestKeys=["requestType","service","requested","location","siteNotes","operationType","label","deliverables","estimatedOnSiteMinutes","parentMissionId"];
 const createKeys=["missionStatus","authorizationStatus","plannedWindow","plannedAltitudeFtAgl","aircraftModel"];
 const canonical=v=>Array.isArray(v)?v.map(canonical):v&&typeof v==="object"?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
 const signature=v=>JSON.stringify(canonical(v));
 const identity=(a,b)=>["projectId","missionId","requestId"].every(k=>a[k]===b[k]);
 function validate(raw){
  // Round-trip JSON input only, bounded before parsing. Strict allowlists avoid prototype/unknown fields.
  assert(typeof raw==="string"&&raw.length<=32000,"Expected a bounded JSON mission file");
  let m;try{m=JSON.parse(raw)}catch{throw Error("Invalid JSON")}
  assert(m&&["create","update","cancel"].includes(m.action),"Unsupported command");
  assert(exact(m,[...keys,...(m.action==="cancel"?["reason"]:[...requestKeys,...(m.action==="create"?createKeys:[])])]),"Unexpected or missing mission fields");
  assert(["mission/2","mission/3"].includes(m.schema)&&["projectId","missionId","requestId","messageId"].every(k=>uuid(m[k])),"Unsupported schema or identifier");
  assert(Number.isInteger(m.revision)&&m.revision>0&&m.revision<=2147483647&&(m.action==="create"?m.revision===1:m.revision>=2),"Invalid revision");
  assert(timestamp(m.createdAt)&&gate(m.handoffApproval,"G3")&&Date.parse(m.handoffApproval.at)<=Date.parse(m.createdAt),"Invalid handoff metadata");
  if(m.action==="cancel"){assert(["customer_request","schedule","weather","authorization","site","equipment","other"].includes(m.reason),"Unsupported cancellation reason");return m}
  assert(["quote","booking"].includes(m.requestType)&&["real_estate","construction","inspection","media","property_management","other"].includes(m.service)&&m.operationType==="part107","Unsupported request or flight type");
  assert(text(m.label,80)&&m.siteNotes===null,"Initial subset requires a short label and no free-text notes");
  assert(Array.isArray(m.deliverables)&&m.deliverables.length>=1&&m.deliverables.length<=4&&new Set(m.deliverables).size===m.deliverables.length&&m.deliverables.every(x=>["photos","video","raw","inspection"].includes(x)),"Unsupported deliverables");
  assert(Number.isInteger(m.estimatedOnSiteMinutes)&&m.estimatedOnSiteMinutes>=1&&m.estimatedOnSiteMinutes<=1440,"On-site estimate required; no duration default");
  assert(m.parentMissionId===null||uuid(m.parentMissionId)&&m.parentMissionId!==m.missionId,"Invalid parent mission");
  const q=m.requested,v3=m.schema==="mission/3";
  assert(exact(q,["date","window","alternateDate","timezone","flexible",...(v3?["preferenceTimezone"]:[])])&&allowedZone.has(q.timezone)&&(q.date===null||date(q.date))&&(q.alternateDate===null||date(q.alternateDate)&&q.alternateDate!==q.date)&&(q.window===null||(v3?["morning","midday","afternoon","evening"]:["sunrise","morning","midday","afternoon","sunset","twilight","flexible"]).includes(q.window))&&(q.flexible===null||typeof q.flexible==="boolean"),"Invalid requested date/window/timezone");
  if(v3){
   const empty=q.date===null&&q.window===null&&q.alternateDate===null&&q.preferenceTimezone===null&&q.flexible===null;
   const specific=date(q.date)&&["morning","midday","afternoon","evening"].includes(q.window)&&q.preferenceTimezone==="America/Los_Angeles"&&q.flexible===false;
   assert(specific||(empty&&m.requestType==="quote"),"Incomplete or unsupported v3 flight preference");
  }
  const l=m.location;
  assert(exact(l,["launch","area","confirmed","confirmation","locationLabel"])&&point(l.launch)&&l.confirmed===true&&gate(l.confirmation,"G2")&&Date.parse(l.confirmation.at)<=Date.parse(m.handoffApproval.at)&&text(l.locationLabel,200),"Invalid location review metadata");
  const a=l.area;
  assert(exact(a,["type","center","radiusM"])&&a.type==="circle"&&point(a.center)&&a.center.lat===l.launch.lat&&a.center.lon===l.launch.lon&&Number.isFinite(a.radiusM)&&a.radiusM>=1&&a.radiusM<=10000,"Initial subset requires reviewed circle at launch pin");
  const dy=a.radiusM/110000,dx=a.radiusM/(110000*Math.cos((Math.abs(a.center.lat)+dy)*Math.PI/180));
  assert(a.center.lat-dy>=31.2&&a.center.lat+dy<=40.25&&a.center.lon-dx>=-125.2&&a.center.lon+dx<=-108.6,"Circle outside candidate chart bounds");
  if(m.action==="create")assert(m.missionStatus==="pending"&&m.authorizationStatus==="unset"&&m.plannedWindow===null&&m.plannedAltitudeFtAgl===null&&m.aircraftModel===null,"Create may not include a pilot plan or approval");
  return m;
 }
 function createInbox(){
  const missions=new Map(),receipts=new Map();let generation=0;
  function assess(raw,pilot=null){
   const m=validate(raw),sig=signature(m),receipt=receipts.get(m.messageId),old=missions.get(m.missionId);
   if(receipt){assert(receipt.sig===sig,"Message ID collision");return {kind:"duplicate",m,sig,old}}
   if(!old){
    assert(m.action==="create","Create revision 1 required before updates");
    assert(!pilot,"Existing pilot record requires explicit linkage review");
    if(m.parentMissionId!==null){const parent=missions.get(m.parentMissionId);assert(parent&&parent.latest.projectId===m.projectId,"Reshoot parent must be a known same-project mission");throw Error("Reshoot needs future explicit pilot outcome review")}
    return {kind:"pending_create",m,sig,old};
   }
   assert(identity(old.latest,m),"Mission identity changed");
   assert(old.latest.schema===m.schema,"Mission contract version changed; explicit migration required");
   assert(!old.cancellationRequested,"Cancellation already staged; manual reconciliation required");
   assert(m.action!=="create"&&m.revision===old.latest.revision+1,"Stale, duplicate revision or revision gap");
   assert(pilot&&identity(pilot,m)&&states.has(pilot.missionStatus)&&pilot.sourceMissionRevision===old.latest.revision,"Previous revision not reconciled by pilot");
   assert(!terminal.has(pilot.missionStatus),"Terminal pilot history is immutable");
   if(m.action==="update")assert(m.parentMissionId===old.latest.parentMissionId,"Parent mission identity changed");
   return {kind:m.action==="cancel"?"pending_cancel":"pending_update",m,sig,old};
  }
  function key(v,pilot){return signature([generation,v.m,pilot?{missionId:pilot.missionId,projectId:pilot.projectId,requestId:pilot.requestId,missionStatus:pilot.missionStatus,sourceMissionRevision:pilot.sourceMissionRevision}:null])}
  function preview(raw,pilot=null){const v=assess(raw,pilot);return copy({disposition:v.kind,generation,confirmationKey:key(v,pilot),message:v.m,operationalWrite:false,pilotReviewRequired:v.kind!=="duplicate"||Boolean(v.old?.reReviewRequired)})}
  function stage(raw,{confirmed=false,expectedGeneration,confirmationKey,pilot=null}={}){
   assert(confirmed===true,"Explicit staging confirmation required");
   const v=assess(raw,pilot);
   if(v.kind==="duplicate")return {disposition:"duplicate",revision:v.m.revision,operationalWrite:false};
   assert(expectedGeneration===generation&&confirmationKey===key(v,pilot),"Inbox or reviewed message changed; preview again");
   const row={latest:copy(v.m),reReviewRequired:true,cancellationRequested:v.kind==="pending_cancel",history:[...(v.old?.history||[]),{messageId:v.m.messageId,revision:v.m.revision,action:v.m.action}]};
   missions.set(v.m.missionId,row);receipts.set(v.m.messageId,{sig:v.sig});generation++;
   // Never write to the existing flight record, set flight duration, copy profile defaults, or apply cancellation.
   return {disposition:v.kind,revision:v.m.revision,operationalWrite:false,pilotReviewRequired:true};
  }
  return {preview,stage,get:id=>missions.has(id)?copy(missions.get(id)):null,count:()=>missions.size};
 }
 return {validate,createInbox};
});
