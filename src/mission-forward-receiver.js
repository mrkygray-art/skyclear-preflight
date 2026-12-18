/* Generic receiver candidate. No operational flight writes; no access token persistence.
   Caller supplies an explicitly trusted HTTPS broker endpoint and a persistent inbox adapter. */
(function(root,factory){const m=factory(typeof module==="object"&&module.exports?require("./mission-inbox"):root.PendingMissionInbox);if(typeof module==="object"&&module.exports)module.exports=m;else root.PendingMissionForwardReceiver=m})(typeof globalThis!=="undefined"?globalThis:this,function(I){
 const hex=v=>typeof v==="string"&&/^[0-9a-f]{64}$/.test(v);
 const assert=(ok,msg)=>{if(!ok)throw Error(msg)};
 function makeReceiver({endpoint,trustedEndpoint,inbox,fetcher=(...a)=>fetch(...a),subtle=globalThis.crypto?.subtle}){
  const u=new URL(endpoint);assert(endpoint===trustedEndpoint&&u.protocol==="https:"&&!u.username&&!u.password&&!u.search&&!u.hash,"Explicit trusted broker required");
  assert(inbox&&typeof inbox.preview==="function"&&typeof inbox.stage==="function"&&subtle,"Persistent pending inbox and Web Crypto required");
  let pending=null,ack=null,busy=false;
  const hash=async body=>Array.from(new Uint8Array(await subtle.digest("SHA-256",new TextEncoder().encode(body))),b=>b.toString(16).padStart(2,"0")).join("");
  async function call(code,body){
   assert(hex(code),"Invalid transfer code");
   const r=await fetcher(endpoint,{method:"POST",headers:{Authorization:"Bearer "+code,"Content-Type":"application/json"},body:JSON.stringify(body),redirect:"error",credentials:"omit",cache:"no-store"});
   if(!r.ok)throw Error("Transfer unavailable or changed; request fresh owner review.");
   return r.json();
  }
  async function run(fn){assert(!busy,"Transfer operation already in progress");busy=true;try{return await fn()}finally{busy=false}}
  return {
   async preview(code){return run(async()=>{
    assert(!ack,"Pending receipt must be reconciled first");pending=null;
    const out=await call(code,{action:"pull"});
    assert(typeof out?.body==="string"&&out.body.length<=32000&&hex(out.bodySha256)&&await hash(out.body)===out.bodySha256,"Message integrity check failed");
    const m=I.validate(out.body);assert(m.schema==="mission/3"&&m.action==="create","Unsupported transfer contract");
    const p=await inbox.preview(out.body);assert(p.operationalWrite===false,"Non-operational inbox required");
    pending={code,body:out.body,digest:out.bodySha256,preview:p};
    return {message:structuredClone(m),disposition:p.disposition,confirmationKey:p.confirmationKey,operationalWrite:false,flightApproved:false};
   })},
   async stage(confirmation){return run(async()=>{
    assert(pending&&!ack&&confirmation?.confirmed===true&&confirmation.confirmationKey===pending.preview.confirmationKey,"Review exact pending mission before staging");
    const {body,preview,code,digest}=pending;
    // Re-fetch exact bytes before local stage. Source may have changed since preview.
    const check=await call(code,{action:"pull"});assert(check.body===body&&check.bodySha256===digest,"Mission changed; preview again");
    const result=await inbox.stage(body,{confirmed:true,expectedGeneration:preview.generation,confirmationKey:preview.confirmationKey,journalKey:preview.journalKey});
    assert(["pending_create","duplicate"].includes(result?.disposition)&&result.operationalWrite===false,"Pending inbox write not confirmed");
    const m=I.validate(body);
    ack={code,receipt:{schema:"mission-forward-receipt/1",missionId:m.missionId,messageId:m.messageId,revision:1,bodySha256:digest,disposition:"staged_pending"}};pending=null;
    return {staged:true,receiptPending:true,flightApproved:false};
   })},
   async sendReceipt(){return run(async()=>{
    assert(ack,"No pending receipt");
    const r=await call(ack.code,{action:"receipt",receipt:ack.receipt});
    assert(r?.flightApproved===false&&r.customerConfirmed===false&&Object.keys(ack.receipt).every(k=>r.receipt?.[k]===ack.receipt[k]),"Receipt did not match local staged mission");
    ack=null;return {receiptRecorded:true,operationalWrite:false,flightApproved:false};
   })},
   clear(){assert(!busy&&!ack,"Reconcile pending receipt before clearing");pending=null}
  };
 }
 return {makeReceiver};
});
