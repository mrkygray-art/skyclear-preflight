/* Generic development ledger: replays pending messages, acknowledgments and pilot
   decisions in order. The transactional adapter is required; no operational writes. */
(function(root,factory){const c=typeof module==="object"&&module.exports;const api=factory(c?require("./mission-inbox-persistence"):root.PendingMissionJournal,c?require("./mission-pilot-review"):root.PendingMissionPilotReview,c?require("./mission-inbox"):root.PendingMissionInbox);if(c)module.exports=api;else root.PendingMissionDecisionJournal=api})(typeof globalThis!=="undefined"?globalThis:this,function(J,R,I){
 const copy=structuredClone,assert=(v,m)=>{if(!v)throw Error(m)},MAX=250,MAX_BYTES=2000000;
 const exact=(o,k)=>o&&typeof o==="object"&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
 const canonical=v=>Array.isArray(v)?v.map(canonical):v&&typeof v==="object"?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
 const key=v=>JSON.stringify(canonical(v));
 const iso=v=>typeof v==="string"&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
 const initial=()=>({version:1,events:[]});
 function makeLedger(bridgeFactory,adapter,{now=()=>new Date()}={}){
  assert(typeof bridgeFactory==="function"&&typeof adapter?.read==="function"&&typeof adapter?.mutate==="function","Replayable bridge and atomic adapter required");
  function inspect(value,extra){
   const data=value===undefined?initial():value;
   assert(exact(data,["version","events"])&&data.version===1&&Array.isArray(data.events)&&data.events.length<=MAX&&key(data).length<=MAX_BYTES,"Invalid or unsupported decision journal; no reset");
   let time=new Date(0),previous=-1,stages=[],inbox=J.replay({version:1,events:stages});
   const clock=()=>new Date(time),bridge=bridgeFactory(clock),review=R.makeReview(bridge,{now:clock});
   let sandbox=bridge.createSandbox(null);
   function apply(event){
    assert(exact(event,["type","at","command"])&&event.type==="command"&&iso(event.at)&&Date.parse(event.at)>=previous,"Corrupt or out-of-order ledger event");
    previous=Date.parse(event.at);time=new Date(event.at);const c=event.command;
    if(c?.action==="stage"){
     assert(exact(c,["action","message"]),"Unexpected stage fields");const m=I.validate(JSON.stringify(c.message));
     const p=inbox.inbox.preview(JSON.stringify(m),inbox.prior(m.missionId));
     assert(p.disposition!=="duplicate","Duplicate journal event");
     stages.push({type:"stage",message:m,at:event.at});
     inbox=J.replay({version:1,events:stages});return {disposition:p.disposition,revision:m.revision};
    }
    if(c?.action==="acknowledge"){
     assert(exact(c,["action","missionId","revision","messageId"]),"Unexpected acknowledgment fields");
     const row=inbox.record(c.missionId);assert(row&&row.pendingReview&&row.message.revision===c.revision&&row.message.messageId===c.messageId,"Current staged revision required");
     stages.push({type:"review",missionId:c.missionId,revision:c.revision,messageId:c.messageId,decision:row.message.action==="cancel"?"acknowledge_cancel":"accept_draft",at:event.at});
     inbox=J.replay({version:1,events:stages});return {disposition:"draft_reviewed",revision:c.revision};
    }
    if(c?.action==="decide"){
     assert(exact(c,["action","missionId","revision","messageId","input"]),"Unexpected decision fields");
     const row=inbox.record(c.missionId);assert(row&&!row.pendingReview&&row.message.revision===c.revision&&row.message.messageId===c.messageId,"Current reviewed revision required");
     const input=c.input;assert(input&&R.DECISIONS.includes(input.decision),"Unknown decision");
     if(input.decision==="accept_plan"){assert(exact(input,["decision","scopeReviewed","locationReviewed","preferenceReviewed","logisticsReviewed","noApprovalAcknowledged","plan","logistics"])&&exact(input.plan,["confirmed","start","durationMinutes","altitudeFtAgl","aircraftId","purpose"]),"Unexpected plan fields")}else{assert(exact(input,input.decision==="acknowledge_cancel"?["decision","noApprovalAcknowledged"]:["decision","reason","noApprovalAcknowledged"]),"Unexpected decision fields")}
     const p=review.preview(row,sandbox,c.input),out=review.decide(row,sandbox,c.input,{confirmed:true,confirmationKey:p.confirmationKey});
     sandbox=out.sandbox;return out.receipt;
    }
    throw Error("Unknown command; operational release unavailable");
   }
   for(const e of data.events)apply(e);
   const result=extra?apply(extra):null;
   const rows=inbox.list().map(row=>({...row,pilotDecision:review.current(row)}));
   return {data,rows,history:review.history(),sandbox,result,operationalRelease:false};
  }
  function candidate(command){return {type:"command",at:now().toISOString(),command:copy(command)}}
  function previewAt(value,command){
   const e=candidate(command),r=inspect(value,e);
   assert(r.data.events.length<MAX,"Journal capacity reached");
   const next={version:1,events:[...r.data.events,e]};assert(key(next).length<=MAX_BYTES,"Journal capacity reached");
   return {generation:r.data.events.length,confirmationKey:key([r.data,command]),result:copy(r.result),operationalRelease:false};
  }
  return {
   async read(){const r=inspect(await adapter.read());return copy({generation:r.data.events.length,rows:r.rows,history:r.history,sandbox:r.sandbox,operationalRelease:false})},
   async preview(command){return previewAt(await adapter.read(),command)},
   async commit(command,confirmation){
    assert(confirmation?.confirmed===true,"Explicit confirmation required");
    return adapter.mutate(value=>{
     const p=previewAt(value,command);
     assert(confirmation.generation===p.generation&&confirmation.confirmationKey===p.confirmationKey,"Journal or command changed; preview again");
     const e=candidate(command),r=inspect(value,e),next={version:1,events:[...r.data.events,e]};
     assert(key(next).length<=MAX_BYTES,"Journal capacity reached");
     return {next,event:e,expectedGeneration:p.generation,write:true,result:{generation:next.events.length,result:copy(r.result),operationalRelease:false}};
    });
   }
  };
 }
 return {makeLedger,initial};
});
