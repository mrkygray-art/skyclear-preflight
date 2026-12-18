/* Development bridge into the legacy flight record shape. No operational storage access.
   Sandbox results must never be opened by the current operational UI: its defaults and
   status paths do not yet enforce source-revision or pilot-plan gates. */
(function(root,factory){const v=factory(typeof module==="object"&&module.exports?require("./mission-inbox"):root.PendingMissionInbox);if(typeof module==="object"&&module.exports)module.exports=v;else root.PendingMissionFlightBridge=v})(typeof globalThis!=="undefined"?globalThis:this,function(incoming){
 const clone=structuredClone,assert=(v,m)=>{if(!v)throw Error(m)};
 const canonical=v=>Array.isArray(v)?v.map(canonical):v&&typeof v==="object"?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
 const sig=v=>JSON.stringify(canonical(v));
 const PURPOSES=["Site survey","Roof inspection","Real estate photos","Construction progress","Security system review","Other (type below)"];
 const SERVICE={real_estate:"Real estate photos",construction:"Construction progress",inspection:"Property inspection (scope review)",media:"Commercial media",property_management:"Property management",other:"Other commercial service"};
 function localParts(ms,zone){const p=Object.fromEntries(new Intl.DateTimeFormat("en-CA",{timeZone:zone,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(new Date(ms)).map(x=>[x.type,x.value]));return p.year+"-"+p.month+"-"+p.day+"T"+p.hour+":"+p.minute}
 function offset(ms,zone){return (Date.parse(localParts(ms,zone)+":00Z")-ms)/60000}
 function unambiguous(ms,zone){const local=localParts(ms,zone);for(const d of [-120,-90,-60,-30,30,60,90,120])if(localParts(ms+d*60000,zone)===local)return false;return true}
 function planTime(value,mins,zone,deviceZone,now){
  assert(zone===deviceZone,"Site timezone differs from device; legacy conversion blocked");
  assert(typeof value==="string"&&/^\d{4}-\d\d-\d\dT\d\d:\d\d[+-]\d\d:\d\d$/.test(value),"Explicit local start with UTC offset required");
  const start=Date.parse(value);assert(Number.isFinite(start)&&localParts(start,zone)===value.slice(0,16),"Invalid site-local time or UTC offset");
  assert(Number.isInteger(mins)&&mins>=1&&mins<=1440,"Enter actual planned flight duration (whole minutes)");
  const end=start+mins*60000;
  assert(start>now,"Planned start must be in the future");
  assert(offset(start,zone)===offset(end,zone)&&unambiguous(start,zone)&&unambiguous(end,zone),"DST transition or ambiguous local time cannot enter legacy planner");
  return {localStart:localParts(start,zone),startUTC:new Date(start).toISOString(),endUTC:new Date(end).toISOString(),durationMinutes:mins,timezone:zone};
 }
 function checkRow(row){
  assert(row&&row.operationalWrite===false&&!row.pendingReview&&!row.cancellationRequested&&row.draft?.state==="planning_draft"&&row.draft.operationalFlightId===null,"Only a current reviewed, non-operational planning draft can prepare a candidate");
  const m=incoming.validate(JSON.stringify(row.message)),d=row.draft;
  assert(m.action!=="cancel"&&d.missionId===m.missionId&&d.projectId===m.projectId&&d.requestId===m.requestId&&d.reviewedRevision===m.revision&&d.operationType==="part107"&&d.ftype==="commercial"&&d.plannedWindow===null&&d.plannedAltitudeFtAgl===null&&d.aircraftModel===null&&d.authorizationStatus==="unset","Draft identity or operational defaults changed");
  assert(d.label===m.label&&d.service===m.service&&sig(d.requested)===sig(m.requested)&&sig(d.deliverables)===sig(m.deliverables)&&d.estimatedOnSiteMinutes===m.estimatedOnSiteMinutes&&sig(d.location)===sig({launch:m.location.launch,area:m.location.area,locationLabel:m.location.locationLabel}),"Reviewed draft differs from latest mission");
  return m;
 }
 function makeBridge(core,{now=()=>new Date(),aircraft=[],deviceZone}={}){
  assert(core&&typeof core.newFlight==="function"&&typeof core.parseFlightStore==="function"&&Number.isInteger(core.FA_VERSION)&&Number.isInteger(core.FLIGHTS_VERSION),"Legacy core functions required");
  const catalog=clone(aircraft);
  function prepare(row,plan){
   const m=checkRow(row),at=now();assert(plan?.confirmed===true,"Review explicit pilot planning inputs first");
   const t=planTime(plan.start,plan.durationMinutes,m.requested.timezone,deviceZone,at.getTime());
   assert(Number.isInteger(plan.altitudeFtAgl)&&plan.altitudeFtAgl>=1&&plan.altitudeFtAgl<=400,"Initial prototype accepts explicit 1–400 ft AGL input only; this is not an authorized ceiling");
   assert(PURPOSES.includes(plan.purpose),"Select a pilot-reviewed commercial purpose");
   assert(typeof plan.aircraftId==="string"&&plan.aircraftId.length>0,"Select an aircraft");
   const matches=catalog.filter(a=>a.id===plan.aircraftId&&typeof a.model==="string"&&a.model.trim());assert(matches.length===1,"Select an aircraft from the available catalog");const ac=matches[0];
   const stamp=at.toISOString(),source={schema:"mission/2",missionId:m.missionId,projectId:m.projectId,requestId:m.requestId,sourceMissionRevision:m.revision,sourceMessageId:m.messageId};
   const loc={lat:m.location.launch.lat,lon:m.location.launch.lon,src:"manual",label:m.location.locationLabel,pin:true,pinOk:false};
   const area={version:core.FA_VERSION,id:"mission-area-"+m.missionId,type:"circle",createdAt:stamp,updatedAt:stamp,center:clone(m.location.area.center),radiusM:m.location.area.radiusM};
   const flight=core.newFlight({name:m.label,start:t.localStart,durH:String(Math.floor(t.durationMinutes/60)),durM:String(t.durationMinutes%60),alt:String(plan.altitudeFtAgl),altSrc:"user",ftype:"commercial",purpose:plan.purpose,purposeOther:plan.purpose==="Other (type below)"?SERVICE[m.service]:"",near:"",loc,acId:ac.id,model:ac.model,manual:{},laanc:"",laancAlt:"",laancFrom:"",laancTo:"",area},at);
   assert(flight&&flight.start===t.localStart&&flight.durH===String(Math.floor(t.durationMinutes/60))&&flight.durM===String(t.durationMinutes%60)&&flight.alt===String(plan.altitudeFtAgl)&&flight.ftype==="commercial"&&flight.acId===ac.id&&flight.check===null&&!flight.rec&&flight.archived===false&&flight.laanc===""&&flight.laancAlt===""&&flight.laancFrom===""&&flight.laancTo===""&&flight.loc?.pinOk===false&&flight.loc?.pin===true&&flight.loc?.src==="manual"&&flight.loc.lat===loc.lat&&flight.loc.lon===loc.lon&&flight.loc.fixAt===undefined&&sig(flight.manual)===sig({})&&flight.area?.type==="circle"&&flight.area.radiusM===area.radiusM&&sig(flight.area.center)===sig(area.center),"Legacy constructor changed or populated unexpected fields");
   flight.id="mission-"+m.missionId;flight.sourceMission=source;flight.missionPlanningBlocked=true;flight.missionPlanningReason="Development sandbox only; pilot re-review and authorization not assessed";
   const reviewed={source,requested:clone(m.requested),onSiteEstimateMinutes:m.estimatedOnSiteMinutes,explicitPlan:t,altitudeFtAgl:plan.altitudeFtAgl,aircraftId:ac.id,purpose:plan.purpose};
   // Bind exact reviewed message, catalog identity, plan, and normalized record (excluding creation stamps).
   const confirmationKey=sig([m,reviewed,ac.model]);
   return {flight,reviewed,confirmationKey,operationalWrite:false,authorizationStatus:"unset",flightApproval:false};
  }
  function inspect(sandbox,row){
   const m=row?.message,d=row?.draft,linked=sandbox?.flightStore?.flights?.filter(f=>f.sourceMission?.missionId===m?.missionId)||[];
   if(!linked.length)return {state:"unlinked",flight:null};
   if(linked.length!==1)return {state:"conflicting_link",flight:null};
   const f=linked[0],s=f.sourceMission;
   if(s.projectId!==m.projectId||s.requestId!==m.requestId||f.id!=="mission-"+m.missionId)return {state:"conflicting_link",flight:clone(f)};
   if(row.cancellationRequested||d?.state==="withdrawn")return {state:"cancellation_review_required",flight:clone(f)};
   if(row.pendingReview||s.sourceMissionRevision!==m.revision||s.sourceMessageId!==m.messageId)return {state:"revision_review_required",flight:clone(f)};
   return {state:"linked_sandbox_record",flight:clone(f)};
  }
  function createSandbox(raw){const p=core.parseFlightStore(raw);
   assert(p?.ok,"Legacy storage invalid or future version; no changes");
   const data=p.data||{version:core.FLIGHTS_VERSION,activeId:null,flights:[]};
   assert(new Set(data.flights.map(f=>f.id)).size===data.flights.length,"Duplicate legacy flight identifiers");
   return {kind:"synthetic-flight-list-copy",flightStore:clone(data)};
  }
  function insertIntoSandbox(sandbox,row,plan,confirmation){
   assert(sandbox?.kind==="synthetic-flight-list-copy"&&sandbox.flightStore?.version===core.FLIGHTS_VERSION,"Sandbox copy required; operational storage not accepted");
   const prepared=prepare(row,plan),m=row.message;
   assert(confirmation?.confirmed===true&&confirmation.confirmationKey===prepared.confirmationKey,"Exact plan preview confirmation required");
   const linked=inspect(sandbox,row),existing=sandbox.flightStore.flights.find(f=>f.id===prepared.flight.id);
   if(linked.state==="linked_sandbox_record"&&existing&&existing.sourceMission&&sig(existing.sourceMission)===sig(prepared.flight.sourceMission)){
    // Never replace a linked flight even if pilot fields have changed since first insertion.
    return {disposition:"already_linked",sandbox:clone(sandbox),operationalWrite:false,flight:clone(existing)};
   }
   assert(linked.state==="unlinked"&&!existing,"Existing or stale link; explicit reconciliation needed");
   const next=clone(sandbox);
   next.flightStore.flights.push(prepared.flight); // leave active flight, existing authorization and all prior records untouched
   return {disposition:"sandbox_added",sandbox:next,operationalWrite:false,flight:clone(prepared.flight)};
  }
  return {prepare,createSandbox,inspect,insertIntoSandbox};
 }
 return {makeBridge,planTime,PURPOSES,SERVICE};
});
