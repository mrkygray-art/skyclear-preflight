/* Synthetic-only reverse outbox. No HTTP, operational store, or authenticated receipt.
   The exact UTF-8 body is retained for retry; the adapter must provide atomic mutate. */
(function(root,factory){const c=typeof module==="object"&&module.exports,api=factory(c?require("./mission-status-preview"):root.PendingMissionStatusPreview);if(c)module.exports=api;else root.PendingMissionStatusOutbox=api})(typeof globalThis!=="undefined"?globalThis:this,function(P){
 const clone=structuredClone,assert=(v,m)=>{if(!v)throw Error(m)},MAX=100,MAX_BYTES=2000000;
 const canon=v=>Array.isArray(v)?v.map(canon):v&&typeof v==="object"?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canon(v[k])])):v;
 const sig=v=>JSON.stringify(canon(v)),exact=(v,k)=>v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
 const ids=["projectId","missionId","requestId"],fresh=()=>({version:1,events:[]});
 const iso=v=>typeof v==="string"&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
 const hash=async body=>Array.from(new Uint8Array(await globalThis.crypto.subtle.digest("SHA-256",new TextEncoder().encode(body))),x=>x.toString(16).padStart(2,"0")).join("");
 const metadata=(s,prev)=>({messageId:s.messageId,actorId:s.pilotExport.actorId,createdAt:s.createdAt,previous:prev});
 function matchReceipt(r,p){
  const s=p.status;
  assert(exact(r,["schema",...ids,"messageId","statusRevision","sourceMissionRevision","bodySha256","disposition","recordedAt","syntheticOnly","customerReleased"])&&r.schema==="mission-status-receipt/1"&&ids.every(k=>r[k]===s[k])&&r.messageId===s.messageId&&r.statusRevision===s.revision&&r.sourceMissionRevision===s.sourceMissionRevision&&r.bodySha256===p.bodySha256&&["staged_private","duplicate"].includes(r.disposition)&&iso(r.recordedAt)&&Date.parse(r.recordedAt)>=Date.parse(s.createdAt)&&r.syntheticOnly===true&&r.customerReleased===false,"Receipt does not match queued status");
 }
 async function replay(value){
  const j=value===undefined?fresh():value;
  assert(exact(j,["version","events"])&&j.version===1&&Array.isArray(j.events)&&j.events.length<=MAX&&new TextEncoder().encode(sig(j)).length<=MAX_BYTES,"Invalid or unsupported outbox; do not reset");
  const rows=[],messageIds=new Set();let pending=null,prior=null;
  for(const e of j.events){
   if(e?.type==="queued"){
    assert(exact(e,["type","snapshot","missionId","meta","body","bodySha256"])&&!pending&&exact(e.meta,["messageId","actorId","createdAt"]),"Invalid or overlapping queued status");
    const s=P.preview(e.snapshot,e.missionId,{...e.meta,previous:prior}).status;
    assert(e.body===JSON.stringify(s)&&!messageIds.has(s.messageId)&&e.bodySha256===await hash(e.body),"Queued status or digest changed");
    if(prior)assert(ids.every(k=>s[k]===prior[k]),"Outbox mission identity changed");
    messageIds.add(s.messageId);pending={status:s,body:e.body,bodySha256:e.bodySha256,receipt:null};rows.push(pending);prior=s;
   }else if(e?.type==="acknowledged"){
    assert(exact(e,["type","receipt"])&&pending,"Receipt without queued status");
    matchReceipt(e.receipt,pending);pending.receipt=clone(e.receipt);pending=null;
   }else throw Error("Unknown outbox event");
  }
  return {journal:j,rows,pending,prior};
 }
 function makeOutbox(adapter){
  assert(typeof adapter?.read==="function"&&typeof adapter?.mutate==="function"&&globalThis.crypto?.subtle,"Atomic outbox adapter and SHA-256 required");
  async function state(){return replay(await adapter.read())}
  async function append(base,event,result){
   const next={version:1,events:[...base.journal.events,event]};await replay(next); // validate before opening write transaction
   return adapter.mutate(value=>{
    const current=value===undefined?fresh():value;
    assert(sig(current)===sig(base.journal),"Outbox changed; refresh before retrying");
    return {next,result:clone(result),write:true};
   });
  }
  async function candidate(snapshot,missionId,meta){
   assert(exact(meta,["messageId","actorId","createdAt"]),"Explicit preview metadata required");
   const r=await state();assert(!r.pending,"Previous status awaits receipt; reconcile before queuing another revision");
   const s=P.preview(snapshot,missionId,{...meta,previous:r.prior}).status;
   assert(!r.rows.some(p=>p.status.messageId===s.messageId),"Status message ID already used");
   const body=JSON.stringify(s),bodySha256=await hash(body),event={type:"queued",snapshot:clone(snapshot),missionId,meta:clone(meta),body,bodySha256};
   return {r,event,status:s,confirmationKey:sig([r.journal.events.length,event])};
  }
  return {
   async read(){const r=await state();return clone({generation:r.journal.events.length,history:r.rows,pending:r.pending,syntheticOnly:true,transmitted:false})},
   async preview(snapshot,missionId,meta){const x=await candidate(snapshot,missionId,meta);return {status:x.status,bodySha256:x.event.bodySha256,confirmationKey:x.confirmationKey,generation:x.r.journal.events.length,syntheticOnly:true}},
   async queue(snapshot,missionId,meta,confirmation){
    const x=await candidate(snapshot,missionId,meta);
    assert(confirmation?.confirmed===true&&confirmation.generation===x.r.journal.events.length&&confirmation.confirmationKey===x.confirmationKey,"Status source or review changed; preview again");
    return append(x.r,x.event,{status:x.status,body:x.event.body,bodySha256:x.event.bodySha256,transmitted:false});
   },
   async retry(snapshot,missionId){
    const r=await state();assert(r.pending&&r.pending.status.missionId===missionId,"No pending status for mission");
    const p=r.pending,prev=r.rows.length>1?r.rows.at(-2).status:null;
    const current=P.preview(snapshot,missionId,metadata(p.status,prev)).status;
    assert(JSON.stringify(current)===p.body,"Source changed; pending status requires reconciliation and cannot be retried");
    return clone({...p,transmitted:false});
   },
   async acknowledge(receipt,{confirmed=false}={}){
    assert(confirmed===true,"Explicit synthetic receipt review required");
    const r=await state(),existing=r.rows.find(x=>x.status.messageId===receipt?.messageId);
    assert(existing,"Unknown receipt");
    matchReceipt(receipt,existing);
    if(existing.receipt){
     // The receiver may report duplicate after delivery succeeded but response was lost.
     const a=existing.receipt,b=receipt;
     assert(a.recordedAt===b.recordedAt,"Receipt timestamp collision");
     return {disposition:"already_acknowledged",customerReleased:false};
    }
    assert(r.pending?.status.messageId===receipt.messageId,"Receipt is not for pending status");
    return append(r,{type:"acknowledged",receipt:clone(receipt)},{disposition:"acknowledged_private",customerReleased:false});
   }
  };
 }
 return {makeOutbox};
});
