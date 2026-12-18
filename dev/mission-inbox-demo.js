/* Local-only synthetic UI; no storage access from a hosted deployment. */
(function(){
 const $=id=>document.getElementById(id);
 if(!["localhost","127.0.0.1","[::1]"].includes(location.hostname)||!["http:","https:"].includes(location.protocol)){$("blocked").hidden=false;return}
 $("workspace").hidden=false;
 const M=globalThis.PendingMissionJournal;
 let ledger,adapter,outbox;try{adapter=M.indexedDBAdapter(globalThis.indexedDB,{database:"skyclear.decision-rehearsal.v1"});outbox=globalThis.PendingMissionStatusOutbox.makeOutbox(M.indexedDBAdapter(globalThis.indexedDB,{database:"skyclear.status-outbox-demo.v1"}))}catch(e){$("status").textContent=e.message;return}
 const id=n=>"22222222-2222-4222-8222-"+String(n).padStart(12,"0"),at="2027-02-01T18:00:00Z",pin={lat:35,lon:-117};
 const create={schema:"mission/2",projectId:id(1),missionId:id(2),requestId:id(3),revision:1,messageId:id(4),createdAt:at,requestType:"booking",service:"media",requested:{date:"2027-02-08",window:"morning",alternateDate:null,timezone:"America/Los_Angeles",flexible:false},location:{launch:pin,area:{type:"circle",center:pin,radiusM:25},confirmed:true,confirmation:{actorId:id(9),at,gate:"G2"},locationLabel:"Synthetic test site"},siteNotes:null,missionStatus:"pending",authorizationStatus:"unset",plannedWindow:null,plannedAltitudeFtAgl:null,aircraftModel:null,handoffApproval:{actorId:id(9),at,gate:"G3"},action:"create",operationType:"part107",label:"Synthetic pending mission",deliverables:["photos"],estimatedOnSiteMinutes:50,parentMissionId:null};
 const {missionStatus,authorizationStatus,plannedWindow,plannedAltitudeFtAgl,aircraftModel,...request}=create;
 const update={...request,revision:2,messageId:id(6),action:"update",estimatedOnSiteMinutes:60};
 const cancel={schema:create.schema,projectId:create.projectId,missionId:create.missionId,requestId:create.requestId,revision:3,messageId:id(7),createdAt:at,handoffApproval:create.handoffApproval,action:"cancel",reason:"schedule"};
 const samples={create,update,cancel};
 // Only an in-memory synthetic flight-list copy. No access to the real Store or profile.
 const simulatedNow=()=>new Date("2027-02-01T19:00:00Z"),syntheticAircraft=[{id:"synthetic-aircraft",model:"Synthetic aircraft"}];
 const B=globalThis.PendingMissionFlightBridge;
 const R=globalThis.PendingMissionPilotReview;
 const bridgeFactory=clock=>B.makeBridge({newFlight,parseFlightStore,FA_VERSION,FLIGHTS_VERSION},{deviceZone:"America/Los_Angeles",aircraft:syntheticAircraft,now:clock});
 const bridge=bridgeFactory(simulatedNow);
 ledger=globalThis.PendingMissionDecisionJournal.makeLedger(bridgeFactory,adapter,{now:simulatedNow});
 let sandbox;
 const confirmLedger=p=>({confirmed:true,generation:p.generation,confirmationKey:p.confirmationKey});
 const decisionCommand=(row,input)=>({action:"decide",missionId:row.message.missionId,revision:row.message.revision,messageId:row.message.messageId,input});

 const canon=v=>JSON.stringify(v,(_,x)=>x&&typeof x==="object"&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
 const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e};
 const field=(label,value)=>{const d=el("div",undefined,"field");d.append(el("small",label),el("div",String(value??"Not set")));return d};
 function status(txt,error=false){$("status").textContent=txt;$("status").className=error?"error":""}
 let busy=false,selected=null;
 function btn(label,action,cls){const e=el("button",label,cls);e.type="button";e.addEventListener("click",()=>safe(action));return e}
 async function safe(fn){if(busy)return;busy=true;try{status("");await fn()}catch(e){status(e.message,true)}finally{busy=false}}
 function confirmation(label){const l=el("label",undefined,"check"),c=el("input");c.type="checkbox";l.append(c,el("span",label));return {l,c}}
 function requested(m){return (m.requested?.date||"No date")+" · "+(m.requested?.window||"No window")+" · "+(m.requested?.timezone||"No timezone")}
 function messageFields(m){const box=el("div");box.append(field("Action / revision",m.action+" / "+m.revision));if(m.action==="cancel"){box.append(field("Cancellation reason",m.reason));return box}box.append(field("Mission",m.label),field("Flight type","Part 107 commercial"),field("Requested preference",requested(m)),field("Launch site",m.location.locationLabel+" · "+m.location.launch.lat+", "+m.location.launch.lon),field("Flight area",m.location.area.radiusM+" m circle"),field("Deliverables",m.deliverables.join(", ")),field("On-site estimate",m.estimatedOnSiteMinutes+" minutes (not flight duration)"));return box}
 async function preview(raw){
  $("preview").replaceChildren();
  if(typeof raw!=="string"||raw.length>32000)throw Error("Invalid sample file");
  let m;try{m=JSON.parse(raw)}catch{throw Error("Invalid JSON")}
  if(!Object.values(samples).some(x=>canon(x)===canon(m)))throw Error("This development demo accepts only the exact supplied synthetic messages.");
  const command={action:"stage",message:m},p=await ledger.preview(command);const box=$("preview");box.append(el("h3","Message preview"),messageFields(m),el("p","Review before adding to the separate local decision journal."));
  const {l,c}=confirmation("I reviewed this synthetic message. Save it to the pending inbox only.");
  box.append(l,btn("Stage pending message",async()=>{if(!c.checked)throw Error("Confirm the reviewed message.");await ledger.commit(command,confirmLedger(p));box.replaceChildren();await refresh(m.missionId);status("Message recorded in local journal. No flight changed.");},"primary"))

 }
 async function refresh(preferred=selected){const snapshot=await ledger.read(),rows=snapshot.rows;sandbox=snapshot.sandbox;const list=$("list");list.replaceChildren();for(const row of rows){const m=row.message,b=btn(row.draft?.label||m.label||"Cancellation request",()=>refresh(m.missionId));b.append(el("small","Revision "+m.revision+" · "+(row.pendingReview?"Pending review":row.draft?.state==="withdrawn"?"Draft withdrawn":"Planning draft"),"subtle"));list.append(b)}if(!rows.length)list.append(el("p","No pending missions."));selected=rows.some(x=>x.message.missionId===preferred)?preferred:null;await detail(rows.find(x=>x.message.missionId===selected))}
 async function detail(row){const root=$("detail");root.replaceChildren(el("h2","Mission review"));if(!row){root.append(el("p","Select a mission."));return}root.append(messageFields(row.message),el("p",row.pendingReview?"Pending review":"Reviewed local draft","notice"));
  if(row.draft){const d=row.draft;root.append(el("h3","Reviewed planning draft"),field("State",d.state==="withdrawn"?"Withdrawn — no operational flight":"Planning draft, not an operational flight"),field("Reviewed revision",d.reviewedRevision),field("Prior reviewed on-site estimate",d.estimatedOnSiteMinutes+" minutes"),field("Planned flight time / altitude / aircraft","Unset"),field("Authorization","Not assessed"))}
  if(row.pendingReview){const command={action:"acknowledge",missionId:row.message.missionId,revision:row.message.revision,messageId:row.message.messageId},p=await ledger.preview(command);const cancel=row.message.action==="cancel";const {l,c}=confirmation(cancel?"I acknowledge cancellation of this non-operational sample draft only.":"I accept the reviewed requested data into a non-operational planning draft.");root.append(l,btn(cancel?"Acknowledge draft cancellation":"Accept into planning draft",async()=>{if(!c.checked)throw Error("Explicit review required.");await ledger.commit(command,confirmLedger(p));await refresh(row.message.missionId);status("Review recorded. No operational flight changed.");},"primary"))}

  renderBridge(root,row);
  await renderStatusPreview(root,row);
  root.append(el("h3","Local review history"));for(const h of row.history)root.append(el("p",h.type+" · revision "+h.revision+" · "+(h.action||h.decision)+" · "+new Date(h.at).toLocaleString(),"subtle"));
 }
 async function renderStatusPreview(root,row){
  root.append(el("h3","Private status return rehearsal"),el("p","Synthetic only. A local outbox retains exact JSON and a matching receipt. No network transfer, authorization or customer publication."));
  const body=el("div");root.append(body);
  let state;try{state=await outbox.read()}catch(e){body.append(el("p",e.message,"notice"));return}
  body.append(field("Pending status",state.pending?"Revision "+state.pending.status.revision+" · awaiting receipt":"None"));
  for(const h of state.history)body.append(field("Status revision "+h.status.revision,h.receipt?"Private receipt recorded — not customer released":"Pending private receipt"));
  function download(raw,name){const url=URL.createObjectURL(new Blob([raw],{type:"application/json"}));const a=el("a");a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
  if(state.pending){
   body.append(btn("Download exact pending synthetic status",async()=>{
    const latest=await ledger.read(),p=await outbox.retry(latest,row.message.missionId);
    download(p.body,"synthetic-status-r"+p.status.revision+".json");status("Synthetic status file downloaded; not transmitted.");
   }));
   const label=el("label","Load matching synthetic receipt JSON"),file=el("input");file.type="file";file.accept=".json,application/json";label.append(file);body.append(label);
   const result=el("div");body.append(result);
   file.addEventListener("change",()=>safe(async()=>{
    result.replaceChildren();const f=file.files[0];if(!f)return;if(f.size>16000)throw Error("Receipt too large");
    const receipt=JSON.parse(await f.text());file.value="";
    result.append(field("Receipt status revision",receipt.statusRevision),field("Receipt disposition",receipt.disposition),field("Receipt SHA-256",receipt.bodySha256));
    const c=confirmation("Record this synthetic receipt only. No customer release or flight approval.");result.append(c.l,btn("Record receipt",async()=>{if(!c.c.checked)throw Error("Review receipt first.");await outbox.acknowledge(receipt,{confirmed:true});await refresh(row.message.missionId);status("Matching private receipt recorded.");},"primary"));
   }));
   return;
  }
  body.append(btn("Preview next private status",async()=>{
   const latest=await ledger.read(),current=latest.rows.find(r=>r.message.missionId===row.message.missionId);
   if(!current||canon(current)!==canon(row))throw Error("Mission changed. Refresh and review it again.");
   const meta={messageId:crypto.randomUUID(),actorId:id(9),createdAt:simulatedNow().toISOString()},p=await outbox.preview(latest,row.message.missionId,meta),s=p.status;
   const result=el("div");result.append(field("Status / source revision",s.revision+" / "+s.sourceMissionRevision),field("Authorization",s.authorization.status),field("Checks",Object.keys(s.checks).length+" not checked"),field("Planned flight window",s.plan?s.plan.window.start+" → "+s.plan.window.end:"Not set"),field("SHA-256",p.bodySha256));
   const details=el("details"),summary=el("summary","Inspect synthetic private JSON"),pre=el("pre",JSON.stringify(s,null,2));pre.style.cssText="white-space:pre-wrap;overflow-wrap:anywhere;font-size:12px";details.append(summary,pre);result.append(details);
   const c=confirmation("Save this exact synthetic private status for manual file rehearsal.");result.append(c.l,btn("Queue synthetic status",async()=>{if(!c.c.checked)throw Error("Confirm reviewed status.");const current=await ledger.read();await outbox.queue(current,row.message.missionId,meta,{confirmed:true,generation:p.generation,confirmationKey:p.confirmationKey});await refresh(row.message.missionId);status("Status queued locally; no transmission.");},"primary"));
   if(body.lastElementChild?.dataset.preview==="yes")body.lastElementChild.remove();result.dataset.preview="yes";body.append(result);
  }));
 }

 function renderBridge(root,row){
  root.append(el("h3","Flight-list sandbox"),el("p","Using a simulated Pacific-time device and aircraft catalog. Rebuilt from the separate local decision journal; real flight storage is never opened or saved."));
  const link=bridge.inspect(sandbox,row);root.append(field("Mission link",link.state.replaceAll("_"," ")));
  for(const f of sandbox.flightStore.flights)root.append(field(f.name,(f.id===sandbox.flightStore.activeId?"Simulated active flight · ":"")+f.start+" · "+f.durH+"h "+f.durM+"m"+(f.missionPlanningBlocked?" · blocked; not a flight approval":" · existing synthetic record preserved")));
  root.append(el("h3","Pilot decision rehearsal"),el("p","Decisions and simulated job holds are saved in a separate local IndexedDB journal. No real calendar, pilot identity, authorization, or customer appointment is verified."));
  const state=row.pilotDecision;root.append(field("Decision",state.state.replaceAll("_"," ")));
  if(state.receipt){const r=state.receipt;root.append(field("Last reviewed revision",r.revision),field("Decision",r.disposition.replaceAll("_"," ")));if(r.hold)root.append(field("Simulated door-to-door hold",r.hold.departureUTC+" → "+r.hold.returnUTC));}
  if(row.pendingReview){root.append(el("p","Acknowledge the latest requested data before deciding.","notice"));return}
  if(state.receipt?.revision===row.message.revision||state.state==="conflict"){root.append(el("p","This revision already has a decision or conflict. A new revision or approved reconciliation is required.","notice"));return}
  if(link.state==="conflicting_link"){root.append(el("p","Conflicting linked records require manual reconciliation.","notice"));return}
  if(link.state.includes("review_required"))root.append(el("p","A prior linked record will remain unchanged. A reviewed replacement or cancellation is not an operational release.","notice"));
  const form=el("div"),inputs={};
  function input(key,label,type,placeholder){const l=el("label",label),x=el("input");x.type=type;x.placeholder=placeholder||"";if(type==="number"){x.min="0";x.step="1"}x.style.cssText="display:block;width:100%;margin:5px 0 10px;padding:9px;background:#0b1017;color:#e6edf3;border:1px solid #456275;border-radius:6px";l.append(x);form.append(l);inputs[key]=x}
  function select(key,label,items){const l=el("label",label),x=el("select");x.style.cssText="display:block;width:100%;margin:5px 0 10px;padding:9px;background:#0b1017;color:#e6edf3;border:1px solid #456275;border-radius:6px";const blank=el("option","Choose…");blank.value="";x.append(blank);for(const [value,label] of items){const o=el("option",label);o.value=value;x.append(o)}l.append(x);form.append(l);inputs[key]=x;return l}
  const result=el("div"),cancel=row.cancellationRequested;let formGeneration=0;
  select("decision","Decision",cancel?[["acknowledge_cancel","Acknowledge cancellation (simulation)"]]:[["accept_plan","Accept reviewed plan (simulation)"],["request_changes","Request changes"],["decline","Decline"]]);
  const reasonField=select("reason","Reason",R.REASONS.map(v=>[v,v.replaceAll("_"," ")]));
  const planStart=form.children.length;
  input("start","Explicit planned local start with UTC offset","text","2027-02-08T10:00-08:00");input("durationMinutes","Planned airborne duration (whole minutes)","number");input("altitudeFtAgl","Proposed altitude (ft AGL; authorization not assessed)","number");
  select("purpose","Reviewed commercial purpose",B.PURPOSES.map(v=>[v,v]));select("aircraftId","Synthetic aircraft",syntheticAircraft.map(a=>[a.id,a.model]));
  const logisticsFields=[["planningLeadMinutes","Planning and authorization lead time before departure"],["outboundMinutes","Drive to site"],["setupMinutes","Setup"],["onSiteWorkMinutes","On-site work including airborne time"],["packMinutes","Pack up"],["returnMinutes","Drive back"]];
  for(const [key,label] of logisticsFields)input(key,label+" (minutes)","number");
  const checks=[["scopeReviewed","I reviewed scope and deliverables."],["locationReviewed","I reviewed the launch pin and area (not an actual location validation)."],["preferenceReviewed","I reviewed the requested date/window against my proposed time; it is not a confirmed appointment."],["logisticsReviewed","I reviewed the full job estimates."]];
  const confirmations={};for(const [key,label] of checks){const c=confirmation(label);form.append(c.l);confirmations[key]=c.c}
  const planFields=Array.from(form.children).slice(planStart);
  const boundary=confirmation("I understand this is a synthetic local decision only, not authorization, flight release, or a customer notification.");
  form.append(boundary.l,btn("Preview decision",async()=>{
    const previewGeneration=formGeneration,decision=inputs.decision.value,input={decision,noApprovalAcknowledged:boundary.c.checked};
    if(decision==="accept_plan"){
      const num=k=>inputs[k].value.trim()===""?null:Number(inputs[k].value);
      input.plan={confirmed:true,start:inputs.start.value,durationMinutes:num("durationMinutes"),altitudeFtAgl:num("altitudeFtAgl"),purpose:inputs.purpose.value,aircraftId:inputs.aircraftId.value};
      input.logistics=Object.fromEntries(logisticsFields.map(([key])=>[key,num(key)]));
      for(const [key,c] of Object.entries(confirmations))input[key]=c.checked;
    }else if(decision==="request_changes"||decision==="decline")input.reason=inputs.reason.value;
    const latest=(await ledger.read()).rows.find(r=>r.message.missionId===row.message.missionId);if(previewGeneration!==formGeneration)throw Error("Inputs changed. Preview again.");if(!latest||canon(latest)!==canon(row))throw Error("Inbox changed. Refresh and review the new revision.");const command=decisionCommand(latest,input),preview=await ledger.preview(command),p=preview.result;if(previewGeneration!==formGeneration)throw Error("Inputs changed. Preview again.");
    result.replaceChildren(el("p",p.disposition.replaceAll("_"," "),"notice"),field("Mission revision",latest.message.revision),field("Authorization","Unset; no operational release"));
    if(p.hold)result.append(field("Planning window starts (UTC)",p.hold.planningWindowStartsUTC),field("Depart (UTC)",p.hold.departureUTC),field("Return (UTC)",p.hold.returnUTC),field("Door-to-door hold",p.hold.travelAndSiteMinutes+" minutes"),field("Total site time",p.hold.siteMinutes+" minutes"),field("Airborne time",p.plan.explicitPlan.durationMinutes+" minutes"),field("Planned site-local start",p.plan.explicitPlan.localStart+" · "+p.plan.explicitPlan.timezone),field("Proposed altitude",p.plan.altitudeFtAgl+" ft AGL"),field("Aircraft",syntheticAircraft.find(a=>a.id===p.plan.aircraftId)?.model||"Unknown"),field("Purpose",p.plan.purpose));
    const c=confirmation("Record this exact synthetic decision.");result.append(c.l,btn("Record decision",async()=>{if(!c.c.checked||previewGeneration!==formGeneration)throw Error("Confirm exact decision.");if(previewGeneration!==formGeneration)throw Error("Inputs changed. Preview again.");await ledger.commit(command,confirmLedger(preview));await refresh(row.message.missionId);status("Synthetic decision saved to the local decision journal. No operational flight or customer status changed.");},"primary"));
  }),result);
  function reset(){formGeneration++;result.replaceChildren()}
  function toggle(){const decision=inputs.decision.value;for(const node of planFields)node.hidden=decision!=="accept_plan";reasonField.hidden=!["request_changes","decline"].includes(decision);reset()}
  inputs.decision.addEventListener("change",toggle);for(const input of Object.values(inputs))input.addEventListener("input",reset);for(const c of [...Object.values(confirmations),boundary.c])c.addEventListener("change",reset);
  toggle();root.append(form);
 }
 for(const action of Object.keys(samples))$("sample-"+action).addEventListener("click",()=>safe(()=>preview(JSON.stringify(samples[action]))));
 $("download").addEventListener("click",()=>{const url=URL.createObjectURL(new Blob([JSON.stringify(create,null,2)],{type:"application/json"}));const a=document.createElement("a");a.href=url;a.download="synthetic-pending-mission.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)});
 $("file").addEventListener("change",()=>safe(async()=>{const f=$("file").files[0];if(f){if(f.size>32000)throw Error("Sample file too large");await preview(await f.text())}$("file").value=""}));
 $("refresh").addEventListener("click",()=>safe(()=>refresh()));safe(()=>refresh());
})();
