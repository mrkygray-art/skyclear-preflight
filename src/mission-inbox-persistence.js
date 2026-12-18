/* Experimental local pending-mission journal. No operational flight/profile storage access.
   The reviewed draft is non-operational; no real user/actor authentication is implied. */
(function(root,factory){const m=factory(typeof module==="object"&&module.exports?require("./mission-inbox"):root.PendingMissionInbox);if(typeof module==="object"&&module.exports)module.exports=m;else root.PendingMissionJournal=m})(typeof globalThis!=="undefined"?globalThis:this,function(engine){
 const copy=v=>structuredClone(v),assert=(v,m)=>{if(!v)throw Error(m)};
 const exact=(v,keys)=>v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
 const fresh=()=>({version:1,events:[]});
 const MAX_EVENTS=250,MAX_BYTES=2000000;
 const canonical=v=>Array.isArray(v)?v.map(canonical):v&&typeof v==="object"?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
 const sig=v=>JSON.stringify(canonical(v));
 // Rebuild from append-only events. Never silently reset corrupt or future-version records.
 function replay(value){
  const journal=value===undefined?fresh():value;
  assert(exact(journal,["version","events"])&&journal.version===1&&Array.isArray(journal.events)&&journal.events.length<=MAX_EVENTS&&JSON.stringify(journal).length<=MAX_BYTES,"Invalid or unsupported pending-mission journal; do not overwrite");
  const inbox=engine.createInbox(),drafts=new Map(),ids=new Set(),audit=new Map();
  function prior(id){const d=drafts.get(id);return d?{projectId:d.projectId,missionId:d.missionId,requestId:d.requestId,sourceMissionRevision:d.reviewedRevision,missionStatus:d.state==="withdrawn"?"cancelled":"planning"}:null}
  function addAudit(id,event){if(!audit.has(id))audit.set(id,[]);audit.get(id).push(copy(event))}
  function review(m,ev){
   assert(ev.revision===m.latest.revision&&ev.messageId===m.latest.messageId,"Review does not match the staged revision");
   const prev=drafts.get(ev.missionId);
   assert(!prev||prev.reviewedRevision<ev.revision,"Revision already reviewed");
   if(m.latest.action==="cancel"){
    assert(prev&&ev.decision==="acknowledge_cancel","Cancellation requires explicit acknowledgment");
    drafts.set(ev.missionId,{...prev,reviewedRevision:ev.revision,state:"withdrawn"});
   }else{
    assert(ev.decision==="accept_draft","Explicit planning-draft review required");
    const x=m.latest;
    // Only requested data: no default flight date/duration, aircraft, altitude, LAANC or active flight object.
    drafts.set(ev.missionId,{missionId:x.missionId,projectId:x.projectId,requestId:x.requestId,reviewedRevision:x.revision,state:"planning_draft",operationType:"part107",ftype:"commercial",label:x.label,service:x.service,deliverables:copy(x.deliverables),requested:copy(x.requested),location:{launch:copy(x.location.launch),area:copy(x.location.area),locationLabel:x.location.locationLabel},estimatedOnSiteMinutes:x.estimatedOnSiteMinutes,plannedWindow:null,plannedAltitudeFtAgl:null,aircraftModel:null,authorizationStatus:"unset",operationalFlightId:null});
   }
   addAudit(ev.missionId,{type:"review",revision:ev.revision,decision:ev.decision,at:ev.at});
  }
  for(const ev of journal.events){
   if(ev?.type==="stage"){
    assert(exact(ev,["type","message","at"])&&typeof ev.at==="string"&&Number.isFinite(Date.parse(ev.at)),"Corrupt stage event");
    const raw=JSON.stringify(ev.message),p=prior(ev.message?.missionId),v=inbox.preview(raw,p);
    assert(v.disposition!=="duplicate","Duplicate journal event");
    inbox.stage(raw,{confirmed:true,expectedGeneration:v.generation,confirmationKey:v.confirmationKey,pilot:p});
    ids.add(ev.message.missionId);addAudit(ev.message.missionId,{type:"stage",revision:ev.message.revision,action:ev.message.action,at:ev.at});
   }else if(ev?.type==="review"){
    assert(exact(ev,["type","missionId","messageId","revision","decision","at"])&&typeof ev.at==="string"&&Number.isFinite(Date.parse(ev.at)),"Corrupt review event");
    const m=inbox.get(ev.missionId);assert(m,"Unknown reviewed mission");review(m,ev);
   }else throw Error("Unknown pending-mission journal event");
  }
  function record(id){const m=inbox.get(id),d=drafts.get(id);return m?{message:m.latest,draft:d?copy(d):null,pendingReview:!d||d.reviewedRevision!==m.latest.revision,cancellationRequested:m.cancellationRequested,history:copy(audit.get(id)||[]),operationalWrite:false}:null}
  return {journal,inbox,prior,record,list:()=>Array.from(ids,id=>record(id))};
 }
 function createPersistentInbox(adapter,{now=()=>new Date()}={}){
  assert(adapter&&typeof adapter.read==="function"&&typeof adapter.mutate==="function","Transactional journal adapter required");
  function stamp(){return now().toISOString()}
  function append(j,event){const next={version:1,events:[...j.events,event]};assert(next.events.length<=MAX_EVENTS&&JSON.stringify(next).length<=MAX_BYTES,"Inbox capacity reached; retain history for review");replay(next);return next}
  const currentKey=(r)=>sig([r.journal.events.length,r.journal.events.at(-1)||null]);
  return {
   async list(){return replay(await adapter.read()).list()},
   async preview(raw){const r=replay(await adapter.read()),m=engine.validate(raw),p=r.inbox.preview(raw,r.prior(m.missionId));return {...p,journalKey:currentKey(r)}},
   async stage(raw,confirmation){assert(confirmation?.confirmed===true,"Explicit staging confirmation required");return adapter.mutate(value=>{
    const r=replay(value),m=engine.validate(raw),p=r.inbox.preview(raw,r.prior(m.missionId));
    if(p.disposition==="duplicate")return {next:r.journal,result:{disposition:"duplicate",revision:m.revision,operationalWrite:false},write:false};
    assert(confirmation.journalKey===currentKey(r)&&confirmation.confirmationKey===p.confirmationKey&&confirmation.expectedGeneration===p.generation,"Inbox or preview changed; review again");
    const next=append(r.journal,{type:"stage",message:m,at:stamp()});
    return {next,result:{disposition:p.disposition,revision:m.revision,operationalWrite:false},write:true};
   })},
   async reviewPreview(id){const r=replay(await adapter.read()),v=r.record(id);assert(v&&v.pendingReview,"No pending revision");return {...v,journalKey:currentKey(r)}},
   async review(id,confirmation){assert(confirmation?.confirmed===true,"Explicit draft review required");return adapter.mutate(value=>{
    const r=replay(value),v=r.record(id);
    assert(v&&v.pendingReview&&confirmation.journalKey===currentKey(r)&&confirmation.revision===v.message.revision&&confirmation.messageId===v.message.messageId,"Inbox or review changed; review again");
    const decision=v.message.action==="cancel"?"acknowledge_cancel":"accept_draft";
    assert(confirmation.decision===decision,"Explicit decision required");
    const next=append(r.journal,{type:"review",missionId:id,messageId:v.message.messageId,revision:v.message.revision,decision,at:stamp()});
    return {next,result:replay(next).record(id),write:true};
   })}
  };
 }
 // One dedicated IndexedDB object store, single record. Read/modify/write happens in one
 // readwrite transaction serialized by IndexedDB across same-origin tabs. No localStorage fallback.
 function indexedDBAdapter(idb,{database="skyclear.pending-mission-demo.v1"}={}){
  assert(idb&&typeof idb.open==="function","IndexedDB unavailable; inbox disabled");
  assert(["skyclear.pending-mission-demo.v1","skyclear.decision-rehearsal.v1","skyclear.status-outbox-demo.v1","skyclear.forward-inbox-demo.v1"].includes(database),"Unsupported development journal database");
  const DB=database,STORE="journal",KEY="events";
  async function open(){return new Promise((resolve,reject)=>{const req=idb.open(DB,1);req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains(STORE))req.result.createObjectStore(STORE)};req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(Error("Inbox storage unavailable"));req.onblocked=()=>reject(Error("Inbox storage upgrade blocked"))})}
  async function transact(mode,fn){
   const db=await open();try{return await new Promise((resolve,reject)=>{
    let result,problem;const tx=db.transaction(STORE,mode),store=tx.objectStore(STORE),req=store.get(KEY);
    tx.oncomplete=()=>resolve(result);tx.onabort=()=>reject(problem||Error("Inbox transaction aborted; nothing saved"));tx.onerror=()=>{problem=problem||Error("Inbox storage failure")};
    req.onsuccess=()=>{try{const out=fn(req.result);result=out.result;if(out.write){assert(mode==="readwrite","Read-only transaction");store.put(out.next,KEY)}}catch(e){problem=e;tx.abort()}};
   })}finally{db.close()}
  }
  return {read:()=>transact("readonly",v=>({result:v,write:false})),mutate:fn=>transact("readwrite",fn)};
 }
 return {createPersistentInbox,indexedDBAdapter,replay};
});
