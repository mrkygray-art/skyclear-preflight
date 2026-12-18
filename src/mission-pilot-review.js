/* Development-only pilot decision rehearsal. Memory only; no operational release,
   identity authentication, calendar confirmation, authorizations or external writes. */
(function(root,factory){const api=factory(typeof module==="object"&&module.exports?require("./mission-inbox"):root.PendingMissionInbox);if(typeof module==="object"&&module.exports)module.exports=api;else root.PendingMissionPilotReview=api})(typeof globalThis!=="undefined"?globalThis:this,function(incoming){
 const clone=structuredClone,assert=(v,m)=>{if(!v)throw Error(m)};
 const canonical=v=>Array.isArray(v)?v.map(canonical):v&&typeof v==="object"?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
 const sig=v=>JSON.stringify(canonical(v));
 const DECISIONS=["accept_plan","request_changes","decline","acknowledge_cancel"];
 const REASONS=["scope","location","schedule","equipment","authorization","weather","site_access","other"];
 const fields=["planningLeadMinutes","outboundMinutes","setupMinutes","onSiteWorkMinutes","packMinutes","returnMinutes"];
 const LIMIT=100;
 function reviewedRow(row){
  assert(row&&row.operationalWrite===false&&!row.pendingReview,"Current local draft review required");
  const m=incoming.validate(JSON.stringify(row.message)),d=row.draft;
  assert(d&&d.missionId===m.missionId&&d.projectId===m.projectId&&d.requestId===m.requestId&&d.reviewedRevision===m.revision&&d.operationalFlightId===null&&d.authorizationStatus==="unset","Draft identity or revision changed");
  assert(m.action==="cancel"?row.cancellationRequested===true&&d.state==="withdrawn":row.cancellationRequested===false&&d.state==="planning_draft","Review state does not match the latest command");
  return m;
 }
 function logistics(candidate,l,now){
  assert(l&&Object.keys(l).length===fields.length&&fields.every(k=>Object.hasOwn(l,k)&&Number.isInteger(l[k])&&l[k]>=0&&l[k]<=(k==="planningLeadMinutes"?43200:1440)),"Enter each logistics estimate explicitly (whole minutes)");
  assert(l.planningLeadMinutes>0&&l.onSiteWorkMinutes>=candidate.reviewed.explicitPlan.durationMinutes,"Allow planning lead time and sufficient on-site work time for the flight");
  const start=Date.parse(candidate.reviewed.explicitPlan.startUTC),before=(l.outboundMinutes+l.setupMinutes)*60000,after=(l.onSiteWorkMinutes+l.packMinutes+l.returnMinutes)*60000,departure=start-before,back=start+after,planBy=departure-l.planningLeadMinutes*60000;
  assert(planBy>=now.getTime(),"Insufficient planning lead time before departure");
  return {...clone(l),planningWindowStartsUTC:new Date(planBy).toISOString(),departureUTC:new Date(departure).toISOString(),returnUTC:new Date(back).toISOString(),travelAndSiteMinutes:(back-departure)/60000,siteMinutes:l.setupMinutes+l.onSiteWorkMinutes+l.packMinutes};
 }
 function makeReview(bridge,{now=()=>new Date()}={}){
  assert(bridge&&typeof bridge.prepare==="function"&&typeof bridge.inspect==="function"&&typeof bridge.insertIntoSandbox==="function","Bridge required");
  const records=[];let generation=0;
  const id=m=>[m.projectId,m.missionId,m.requestId];
  const same=(r,m)=>sig(r.identity)===sig(id(m));
  function current(row){
   const m=incoming.validate(JSON.stringify(row.message)),related=records.filter(r=>same(r,m)),last=related.at(-1)||null;
   const mismatch=last&&(m.revision<last.revision||m.revision===last.revision&&m.messageId!==last.messageId);
   return {state:mismatch?"conflict":last&&m.revision===last.revision?(sig(row.message)===last.messageSignature&&!row.pendingReview?last.disposition:"stale_review"):last?"revision_review_required":"not_reviewed",receipt:last?publicReceipt(last):null,operationalRelease:false};
  }
  function publicReceipt(r){const {messageSignature,...out}=r;return clone(out)}
  function evaluate(row,sandbox,input){
   const m=reviewedRow(row);
   assert(sandbox?.kind==="synthetic-flight-list-copy"&&Array.isArray(sandbox.flightStore?.flights),"Synthetic flight-list copy required");
   assert(input&&DECISIONS.includes(input.decision),"Explicit pilot decision required");
   const cs=current(row);assert(!["conflict","stale_review"].includes(cs.state),"Conflicting mission revision");
   assert(!cs.receipt||cs.receipt.revision<m.revision,"This revision already has a decision; a new revision is required");
   const cancelled=m.action==="cancel",decision=input.decision;
   assert(cancelled?decision==="acknowledge_cancel":decision!=="acknowledge_cancel","Cancellation has a separate acknowledgment");
   const link=bridge.inspect(sandbox,row);
   assert(link.state!=="conflicting_link","Conflicting linked flight; manual review required");
   let candidate=null,hold=null,disposition=decision;
   if(decision==="accept_plan"){
    assert(input.scopeReviewed===true&&input.locationReviewed===true&&input.preferenceReviewed===true&&input.logisticsReviewed===true&&input.noApprovalAcknowledged===true,"Review scope, launch/area, requested preference, logistics and the no-approval boundary");
    candidate=bridge.prepare(row,input.plan);
    hold=logistics(candidate,input.logistics,now());
    // Retain every accepted hold until explicit reconciliation; cancellation does not free it.
    for(const r of records){
     if(!same(r,m)&&r.hold&&Date.parse(hold.departureUTC)<Date.parse(r.hold.returnUTC)&&Date.parse(r.hold.departureUTC)<Date.parse(hold.returnUTC))throw Error("Overlapping simulated mission hold; adjust timing");
    }
    // An existing link is never overwritten. A reviewed replacement stays separate, blocked.
    disposition=link.state==="unlinked"?"accepted_simulation":"replacement_reviewed_reconciliation_required";
   }else if(decision==="request_changes"||decision==="decline"){
    assert(REASONS.includes(input.reason),"Choose a reason");
    assert(input.noApprovalAcknowledged===true,"Acknowledge no operational change or customer notification");
   }else assert(input.noApprovalAcknowledged===true,"Explicit cancellation acknowledgment required");
   const key=sig([generation,row,sandbox,input,candidate?.confirmationKey||null,hold]);
   return {m,link,decision,disposition,candidate,hold,key,reason:decision==="request_changes"||decision==="decline"?input.reason:null};
  }
  function preview(row,sandbox,input){const v=evaluate(row,sandbox,input);return clone({confirmationKey:v.key,disposition:v.disposition,hold:v.hold,plan:v.candidate?.reviewed||null,linkState:v.link.state,operationalRelease:false,authorizationStatus:"unset",customerConfirmed:false})}
  function decide(row,sandbox,input,confirmation){
   assert(confirmation?.confirmed===true,"Confirm the exact reviewed decision");
   assert(records.length<LIMIT,"Decision rehearsal capacity reached");
   const v=evaluate(row,sandbox,input);assert(confirmation.confirmationKey===v.key,"Mission, plan, hold, or state changed; preview again");
   let next=clone(sandbox);
   if(v.disposition==="accepted_simulation"){
    const out=bridge.insertIntoSandbox(sandbox,row,input.plan,{confirmed:true,confirmationKey:v.candidate.confirmationKey});
    assert(out.disposition==="sandbox_added","Unexpected existing link; reconcile first");next=out.sandbox;
   }
   const r={identity:id(v.m),revision:v.m.revision,messageId:v.m.messageId,messageSignature:sig(v.m),decision:v.decision,disposition:v.disposition,reason:v.reason,hold:v.hold,plan:v.candidate?.reviewed||null,linkState:v.link.state,at:now().toISOString(),authorizationStatus:"unset",operationalRelease:false,customerConfirmed:false,actorAuthenticated:false};
   records.push(clone(r));generation++;
   return {receipt:publicReceipt(r),sandbox:next,operationalRelease:false};
  }
  return {preview,decide,current,history:()=>records.map(publicReceipt)};
 }
 return {makeReview,logistics,DECISIONS,REASONS};
});
