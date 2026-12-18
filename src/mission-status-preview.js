/* Synthetic planning-status projection only. Never reads operational storage, infers
   clearance from legacy fields, or releases customer information. Integration draft. */
(function(root,factory){const c=typeof module==="object"&&module.exports,m=factory(c?require("./mission-inbox"):root.PendingMissionInbox);if(c)module.exports=m;else root.PendingMissionStatusPreview=m})(typeof globalThis!=="undefined"?globalThis:this,function(I){
 const clone=structuredClone,assert=(v,m)=>{if(!v)throw Error(m)};
 const canonical=v=>Array.isArray(v)?v.map(canonical):v&&typeof v==="object"?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
 const eq=(a,b)=>JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
 const uuid=v=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
 const checks=["airspace","weather","tfr","notam","aircraft","checklist","area","altitude","daylight","location_accuracy","obstacles"];
 const identity=["projectId","missionId","requestId"];
 const iso=v=>typeof v==="string"&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
 function localTime(ms,zone){
  const p=Object.fromEntries(new Intl.DateTimeFormat("en-CA",{timeZone:zone,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(new Date(ms)).map(v=>[v.type,v.value]));
  const local=p.year+"-"+p.month+"-"+p.day+"T"+p.hour+":"+p.minute+":00",offset=(Date.parse(local+"Z")-ms)/60000;
  assert(Number.isInteger(offset),"Minute-aligned planned time required");
  const n=Math.abs(offset);return local+(offset<0?"-":"+")+String(Math.floor(n/60)).padStart(2,"0")+":"+String(n%60).padStart(2,"0");
 }
 function preview(snapshot,missionId,{messageId,actorId,createdAt,previous=null}={}){
  assert(snapshot?.operationalRelease===false&&snapshot.sandbox?.kind==="synthetic-flight-list-copy"&&Array.isArray(snapshot.rows),"Synthetic decision snapshot required");
  const row=snapshot.rows.find(r=>r.message?.missionId===missionId);
  assert(row&&row.operationalWrite===false&&!row.pendingReview&&!row.cancellationRequested&&row.draft?.state==="planning_draft","Current reviewed non-operational draft required");
  const m=I.validate(JSON.stringify(row.message)),d=row.draft;
  assert(m.action!=="cancel"&&identity.every(k=>m[k]===d[k])&&d.reviewedRevision===m.revision&&d.operationalFlightId===null&&d.operationType==="part107"&&d.ftype==="commercial"&&d.authorizationStatus==="unset","Draft identity or state mismatch");
  assert(eq(d.location,{launch:m.location.launch,area:m.location.area,locationLabel:m.location.locationLabel})&&eq(d.requested,m.requested)&&eq(d.deliverables,m.deliverables)&&d.estimatedOnSiteMinutes===m.estimatedOnSiteMinutes,"Draft differs from source");
  assert(uuid(messageId)&&uuid(actorId)&&messageId!==m.messageId&&iso(createdAt)&&Date.parse(createdAt)>=Date.parse(m.createdAt),"Explicit synthetic export metadata required");
  let revision=1;
  if(previous){
   assert(previous.schema==="mission-status/2"&&identity.every(k=>previous[k]===m[k])&&previous.missionStatus==="planning"&&previous.sourceMissionRevision<=m.revision&&Number.isInteger(previous.revision)&&previous.revision>=1&&previous.revision<2147483647&&uuid(previous.messageId)&&messageId!==previous.messageId&&iso(previous.createdAt)&&Date.parse(createdAt)>=Date.parse(previous.createdAt),"Previous synthetic status mismatch");
   revision=previous.revision+1;
  }
  let plan=null;
  const pd=row.pilotDecision,receipt=pd?.receipt;
  assert(pd?.operationalRelease===false&&["not_reviewed","accepted_simulation"].includes(pd.state),"Pilot decision requires reconciliation; no status preview");
  const linked=snapshot.sandbox.flightStore.flights.filter(f=>f.sourceMission?.missionId===missionId||f.id==="mission-"+missionId);
  if(pd.state==="accepted_simulation"){
   assert(receipt?.disposition==="accepted_simulation"&&receipt.revision===m.revision&&receipt.messageId===m.messageId&&eq(receipt.identity,identity.map(k=>m[k]))&&receipt.operationalRelease===false&&receipt.authorizationStatus==="unset"&&receipt.actorAuthenticated===false&&receipt.customerConfirmed===false&&linked.length===1,"Current synthetic decision and exact link required");
   const r=receipt.plan,f=linked[0],t=r?.explicitPlan,s=f.sourceMission;
   assert(r&&t&&r.source&&eq(s,r.source)&&identity.every(k=>s[k]===m[k])&&s.sourceMissionRevision===m.revision&&s.sourceMessageId===m.messageId&&f.id==="mission-"+m.missionId&&f.missionPlanningBlocked===true&&f.ftype==="commercial","Blocked linked record mismatch");
   assert(t.timezone===m.requested.timezone&&iso(t.startUTC)&&iso(t.endUTC)&&Number.isInteger(t.durationMinutes)&&t.durationMinutes>0&&Date.parse(t.endUTC)-Date.parse(t.startUTC)===t.durationMinutes*60000,"Explicit planned time required");
   assert(f.start===t.localStart&&f.durH===String(Math.floor(t.durationMinutes/60))&&f.durM===String(t.durationMinutes%60)&&f.alt===String(r.altitudeFtAgl)&&Number.isInteger(r.altitudeFtAgl)&&r.altitudeFtAgl>=1&&r.altitudeFtAgl<=400&&f.acId===r.aircraftId&&f.model==="Synthetic aircraft"&&f.purpose===r.purpose,"Linked plan differs from reviewed synthetic decision");
   assert(f.loc?.lat===m.location.launch.lat&&f.loc?.lon===m.location.launch.lon&&f.loc?.pinOk===false&&f.area?.type==="circle"&&eq(f.area.center,m.location.area.center)&&f.area.radiusM===m.location.area.radiusM&&!f.archived,"Linked location mismatch");
   assert(f.check===null&&!f.rec&&!f.laanc&&!f.laancAlt&&!f.laancFrom&&!f.laancTo&&eq(f.manual,{}),"Unexpected operational evidence; review required");
   assert(Date.parse(createdAt)>=Date.parse(receipt.at),"Export precedes decision");
   const start=localTime(Date.parse(t.startUTC),t.timezone),end=localTime(Date.parse(t.endUTC),t.timezone);
   assert(start.slice(0,16)===t.localStart&&start.slice(-6)===end.slice(-6),"Legacy time conversion mismatch");
   plan={window:{start,end,timezone:t.timezone},altitudeFtAgl:r.altitudeFtAgl,aircraftModel:f.model,structureException:null,planRevision:m.revision};
  }else assert(linked.length===0&&!receipt,"Unreconciled link or prior decision");
  const status={schema:"mission-status/2",projectId:m.projectId,missionId:m.missionId,requestId:m.requestId,revision,messageId,createdAt,sourceMissionRevision:m.revision,missionStatus:"planning",location:clone(m.location),plan,authorization:{status:"unset",recorded:null,window:null,maxAltitudeFtAgl:null,type:"none",reference:null,reviewedPlanRevision:null,areaCoverageConfirmed:false},airspace:{classes:[],gridCeilingFtAgl:null,authorizationRequired:null},checks:Object.fromEntries(checks.map(k=>[k,{quality:"not_checked",source:"none",asOf:null,validUntil:null,finding:"unknown"}])),checklist:{completed:0,total:0},actual:null,reason:"none",pilotExport:{actorId,at:createdAt},operationType:"part107",reReviewRequired:false,cancellationRequested:false,executionApproval:null,operationalWaiver:null};
  return {status,syntheticOnly:true,transmitted:false,customerReleased:false,operationalRelease:false};
 }
 return {preview};
});
