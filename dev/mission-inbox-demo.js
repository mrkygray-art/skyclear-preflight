/* Local-only synthetic UI; no storage access from a hosted deployment. */
(function(){
 const $=id=>document.getElementById(id);
 if(!["localhost","127.0.0.1","[::1]"].includes(location.hostname)||!["http:","https:"].includes(location.protocol)){$("blocked").hidden=false;return}
 $("workspace").hidden=false;
 const M=globalThis.PendingMissionJournal;
 let inbox;try{inbox=M.createPersistentInbox(M.indexedDBAdapter(globalThis.indexedDB))}catch(e){$("status").textContent=e.message;return}
 const id=n=>"22222222-2222-4222-8222-"+String(n).padStart(12,"0"),at="2027-02-01T18:00:00Z",pin={lat:35,lon:-117};
 const create={schema:"mission/2",projectId:id(1),missionId:id(2),requestId:id(3),revision:1,messageId:id(4),createdAt:at,requestType:"booking",service:"media",requested:{date:"2027-02-08",window:"morning",alternateDate:null,timezone:"America/Los_Angeles",flexible:false},location:{launch:pin,area:{type:"circle",center:pin,radiusM:25},confirmed:true,confirmation:{actorId:id(9),at,gate:"G2"},locationLabel:"Synthetic test site"},siteNotes:null,missionStatus:"pending",authorizationStatus:"unset",plannedWindow:null,plannedAltitudeFtAgl:null,aircraftModel:null,handoffApproval:{actorId:id(9),at,gate:"G3"},action:"create",operationType:"part107",label:"Synthetic pending mission",deliverables:["photos"],estimatedOnSiteMinutes:50,parentMissionId:null};
 const {missionStatus,authorizationStatus,plannedWindow,plannedAltitudeFtAgl,aircraftModel,...request}=create;
 const update={...request,revision:2,messageId:id(6),action:"update",estimatedOnSiteMinutes:60};
 const cancel={schema:create.schema,projectId:create.projectId,missionId:create.missionId,requestId:create.requestId,revision:3,messageId:id(7),createdAt:at,handoffApproval:create.handoffApproval,action:"cancel",reason:"schedule"};
 const samples={create,update,cancel};
 // Only an in-memory synthetic flight-list copy. No access to the real Store or profile.
 const simulatedNow=()=>new Date("2027-02-01T19:00:00Z"),syntheticAircraft=[{id:"synthetic-aircraft",model:"Synthetic aircraft"}];
 const B=globalThis.PendingMissionFlightBridge;
 const bridge=B.makeBridge({newFlight,parseFlightStore,FA_VERSION,FLIGHTS_VERSION},{deviceZone:"America/Los_Angeles",aircraft:syntheticAircraft,now:simulatedNow});
 const priorFlight=newFlight({name:"Synthetic existing flight",loc:{lat:35,lon:-117},start:"2027-02-04T10:00",durH:"0",durM:"20",ftype:"commercial",laanc:"SYNTHETIC-EXISTING"},simulatedNow());
 let sandbox=bridge.createSandbox(JSON.stringify({version:FLIGHTS_VERSION,activeId:priorFlight.id,flights:[priorFlight]}));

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
  const p=await inbox.preview(raw);const box=$("preview");box.append(el("h3","Message preview"),messageFields(p.message),el("p",p.disposition==="duplicate"?"This exact message was already recorded.":"Review before adding to the separate local inbox."));
  if(p.disposition==="duplicate")return;
  const {l,c}=confirmation("I reviewed this synthetic message. Save it to the pending inbox only.");
  box.append(l,btn("Stage pending message",async()=>{if(!c.checked)throw Error("Confirm the reviewed message.");const result=await inbox.stage(raw,{confirmed:true,expectedGeneration:p.generation,confirmationKey:p.confirmationKey,journalKey:p.journalKey});box.replaceChildren();await refresh(m.missionId);status(result.disposition==="duplicate"?"Duplicate already recorded.":"Message recorded in local inbox. No flight changed.");},"primary"))
 }
 async function refresh(preferred=selected){const rows=await inbox.list();const list=$("list");list.replaceChildren();for(const row of rows){const m=row.message,b=btn(row.draft?.label||m.label||"Cancellation request",()=>refresh(m.missionId));b.append(el("small","Revision "+m.revision+" · "+(row.pendingReview?"Pending review":row.draft?.state==="withdrawn"?"Draft withdrawn":"Planning draft"),"subtle"));list.append(b)}if(!rows.length)list.append(el("p","No pending missions."));selected=rows.some(x=>x.message.missionId===preferred)?preferred:null;await detail(rows.find(x=>x.message.missionId===selected))}
 async function detail(row){const root=$("detail");root.replaceChildren(el("h2","Mission review"));if(!row){root.append(el("p","Select a mission."));return}root.append(messageFields(row.message),el("p",row.pendingReview?"Pending review":"Reviewed local draft","notice"));
  if(row.draft){const d=row.draft;root.append(el("h3","Reviewed planning draft"),field("State",d.state==="withdrawn"?"Withdrawn — no operational flight":"Planning draft, not an operational flight"),field("Reviewed revision",d.reviewedRevision),field("Prior reviewed on-site estimate",d.estimatedOnSiteMinutes+" minutes"),field("Planned flight time / altitude / aircraft","Unset"),field("Authorization","Not assessed"))}
  if(row.pendingReview){const review=await inbox.reviewPreview(row.message.missionId);if(review.message.messageId!==row.message.messageId||review.message.revision!==row.message.revision)throw Error("Inbox changed. Refresh before reviewing.");const decision=row.message.action==="cancel"?"acknowledge_cancel":"accept_draft";const {l,c}=confirmation(decision==="acknowledge_cancel"?"I acknowledge the cancellation of this non-operational sample draft only.":"I accept the reviewed requested data into a non-operational planning draft.");root.append(l,btn(decision==="acknowledge_cancel"?"Acknowledge draft cancellation":"Accept into planning draft",async()=>{if(!c.checked)throw Error("Explicit review required.");await inbox.review(row.message.missionId,{confirmed:true,journalKey:review.journalKey,revision:review.message.revision,messageId:review.message.messageId,decision});await refresh(row.message.missionId);status("Review recorded. No operational flight changed.");},"primary"))}
  renderBridge(root,row);
  root.append(el("h3","Local review history"));for(const h of row.history)root.append(el("p",h.type+" · revision "+h.revision+" · "+(h.action||h.decision)+" · "+new Date(h.at).toLocaleString(),"subtle"));
 }
 function renderBridge(root,row){
  root.append(el("h3","Flight-list sandbox"),el("p","Using a simulated Pacific-time device and aircraft catalog. This copy is in memory; the real flight list and active flight are never opened or saved."));
  const link=bridge.inspect(sandbox,row);root.append(field("Mission link",link.state.replaceAll("_"," ")));
  for(const f of sandbox.flightStore.flights)root.append(field(f.name,(f.id===sandbox.flightStore.activeId?"Simulated active flight · ":"")+f.start+" · "+f.durH+"h "+f.durM+"m"+(f.missionPlanningBlocked?" · blocked; not a flight approval":" · existing synthetic record preserved")));
  if(row.pendingReview||row.cancellationRequested||row.draft?.state!=="planning_draft"||link.state!=="unlinked"){if(link.state.includes("review_required"))root.append(el("p","Revision or cancellation requires explicit future pilot reconciliation. Existing linked record has not changed.","notice"));return}
  const form=el("div"),inputs={};
  function input(key,label,type,placeholder){const l=el("label",label),x=el("input");x.type=type;x.placeholder=placeholder||"";x.style.cssText="display:block;width:100%;margin:5px 0 10px;padding:9px;background:#0b1017;color:#e6edf3;border:1px solid #456275;border-radius:6px";l.append(x);form.append(l);inputs[key]=x}
  input("start","Explicit planned local start with UTC offset","text","2027-02-08T10:00-08:00");input("durationMinutes","Planned airborne duration (whole minutes)","number");input("altitudeFtAgl","Proposed altitude (ft AGL; authorization not assessed)","number");
  function select(key,label,items){const l=el("label",label),x=el("select");x.style.cssText="display:block;width:100%;margin:5px 0 10px;padding:9px;background:#0b1017;color:#e6edf3;border:1px solid #456275;border-radius:6px";const blank=el("option","Choose…");blank.value="";x.append(blank);for(const [value,label] of items){const o=el("option",label);o.value=value;x.append(o)}l.append(x);form.append(l);inputs[key]=x}
  select("purpose","Reviewed commercial purpose",B.PURPOSES.map(v=>[v,v]));select("aircraftId","Synthetic aircraft",syntheticAircraft.map(a=>[a.id,a.model]));
  const c=confirmation("I reviewed these explicit synthetic planning inputs. They are not a go/no-go assessment or authorization.");
  const result=el("div");form.append(c.l,btn("Preview simulated flight record",async()=>{if(!c.c.checked||!inputs.durationMinutes.value||!inputs.altitudeFtAgl.value)throw Error("Enter all planning inputs and confirm.");const p={confirmed:true,start:inputs.start.value,durationMinutes:Number(inputs.durationMinutes.value),altitudeFtAgl:Number(inputs.altitudeFtAgl.value),purpose:inputs.purpose.value,aircraftId:inputs.aircraftId.value};const candidate=bridge.prepare(row,p);result.replaceChildren(el("p","Candidate is blocked from operational use.","notice"),field("Estimated on-site operations",candidate.reviewed.onSiteEstimateMinutes+" minutes"),field("Explicit planned flight duration",candidate.reviewed.explicitPlan.durationMinutes+" minutes"),field("UTC start",candidate.reviewed.explicitPlan.startUTC),field("Authorization","Unset — no operational approval"));const confirm=confirmation("Add this exact candidate to the simulated flight-list copy only.");result.append(confirm.l,btn("Add to simulated flight list",async()=>{if(!confirm.c.checked)throw Error("Review the exact candidate.");const current=(await inbox.list()).find(r=>r.message.missionId===row.message.missionId);const out=bridge.insertIntoSandbox(sandbox,current,p,{confirmed:true,confirmationKey:candidate.confirmationKey});sandbox=out.sandbox;await refresh(row.message.missionId);status("Sandbox flight recorded. No real flight changed.");},"primary"))}),result);for(const input of Object.values(inputs))input.addEventListener("input",()=>{c.c.checked=false;result.replaceChildren()});root.append(form);
 }
 for(const action of Object.keys(samples))$("sample-"+action).addEventListener("click",()=>safe(()=>preview(JSON.stringify(samples[action]))));
 $("download").addEventListener("click",()=>{const url=URL.createObjectURL(new Blob([JSON.stringify(create,null,2)],{type:"application/json"}));const a=document.createElement("a");a.href=url;a.download="synthetic-pending-mission.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)});
 $("file").addEventListener("change",()=>safe(async()=>{const f=$("file").files[0];if(f){if(f.size>32000)throw Error("Sample file too large");await preview(await f.text())}$("file").value=""}));
 $("refresh").addEventListener("click",()=>safe(()=>refresh()));safe(()=>refresh());
})();
