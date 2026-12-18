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
  root.append(el("h3","Local review history"));for(const h of row.history)root.append(el("p",h.type+" · revision "+h.revision+" · "+(h.action||h.decision)+" · "+new Date(h.at).toLocaleString(),"subtle"));
 }
 for(const action of Object.keys(samples))$("sample-"+action).addEventListener("click",()=>safe(()=>preview(JSON.stringify(samples[action]))));
 $("download").addEventListener("click",()=>{const url=URL.createObjectURL(new Blob([JSON.stringify(create,null,2)],{type:"application/json"}));const a=document.createElement("a");a.href=url;a.download="synthetic-pending-mission.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)});
 $("file").addEventListener("change",()=>safe(async()=>{const f=$("file").files[0];if(f){if(f.size>32000)throw Error("Sample file too large");await preview(await f.text())}$("file").value=""}));
 $("refresh").addEventListener("click",()=>safe(()=>refresh()));safe(()=>refresh());
})();
