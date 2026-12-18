/* Generic pending mission UI. Never creates an operational flight. */
(function(root,factory){const m=factory();if(typeof module==="object"&&module.exports)module.exports=m;else root.IncomingMissionUI=m})(typeof globalThis!=="undefined"?globalThis:this,function(){
 function mount(root,{receiver,inbox}){
  const e=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n};
  const panel=e("section"),heading=e("h2","Incoming missions"),notice=e("p","Paste the short-lived code from your approved dispatch system."),form=e("form"),label=e("label","Transfer code"),input=e("input"),preview=e("section"),list=e("section"),status=e("p");let busy=false,disposed=false,receiptPending=false;
  input.type="password";input.autocomplete="off";input.required=true;input.pattern="[a-f0-9]{64}";input.maxLength=64;label.append(input);status.setAttribute("role","status");status.setAttribute("aria-live","polite");
  const button=(name,fn)=>{const b=e("button",name);b.type="button";b.onclick=()=>run(fn);return b};
  const submit=e("button","Review incoming mission");submit.type="submit";form.append(label,submit);panel.append(heading,notice,form,status,preview,list);root.append(panel);
  const alive=()=>!disposed&&panel.isConnected;
  function controls(){for(const b of panel.querySelectorAll("button"))b.disabled=busy;input.disabled=busy||receiptPending;submit.disabled=busy||receiptPending}
  async function run(fn){if(busy||!alive())return;busy=true;controls();try{await fn()}catch{if(alive())status.textContent=receiptPending?"Mission is staged. Receipt not confirmed. Retry the receipt while the code is valid.":"Transfer unavailable or changed. Check the code and request a fresh review if needed."}finally{busy=false;if(alive())controls()}}
  function row(parent,label,value){const p=e("p");p.append(e("strong",label+": "),document.createTextNode(String(value??"Not supplied")));parent.append(p)}
  async function refresh(){const records=await inbox.list();if(!alive())return;list.replaceChildren(e("h3","Pending mission inbox"));if(!records.length)list.append(e("p","No incoming missions yet."));for(const r of records){const a=e("article");row(a,"Mission",r.message.label);row(a,"State",r.pendingReview?"Pending pilot review":"Reviewed planning draft");row(a,"Revision",r.message.revision);list.append(a)}}
  async function sendReceipt(){await receiver.sendReceipt();if(!alive())return;receiptPending=false;preview.replaceChildren();status.textContent="Receipt recorded. Mission awaits pilot review; no flight or appointment approved.";await refresh()}
  form.onsubmit=ev=>{ev.preventDefault();const code=input.value.trim();input.value="";return run(async()=>{
    preview.replaceChildren();receiver.clear();const p=await receiver.preview(code);if(!alive())return;const m=p.message;
    status.textContent=p.disposition==="duplicate"?"Already staged. Review to reconcile the receipt.":"Review the exact incoming mission before staging.";
    preview.append(e("h3","Review mission"));row(preview,"Mission",m.label);row(preview,"Type","Part 107 commercial");row(preview,"Location",m.location.locationLabel);row(preview,"Launch",m.location.launch.lat+", "+m.location.launch.lon);row(preview,"Area",m.location.area.radiusM+" m radius");row(preview,"Requested date",m.requested.date);row(preview,"Requested window",m.requested.window);row(preview,"Preference timezone",m.requested.preferenceTimezone);row(preview,"Site timezone",m.requested.timezone);row(preview,"Deliverables",m.deliverables.join(", "));row(preview,"On-site estimate",m.estimatedOnSiteMinutes+" minutes");
    const c=e("input");c.type="checkbox";const l=e("label","I have reviewed this mission and want to stage it for pilot review only.");l.prepend(c);
    preview.append(l,button("Stage pending mission",async()=>{if(!c.checked){status.textContent="Confirm your review before staging.";return}await receiver.stage({confirmed:true,confirmationKey:p.confirmationKey});if(!alive())return;receiptPending=true;preview.replaceChildren(e("p","Saved to pending inbox. Awaiting receipt confirmation."),button("Retry receipt",sendReceipt));await refresh();await sendReceipt()}),button("Cancel",()=>{receiver.clear();preview.replaceChildren();status.textContent="Review cancelled."}));
  })};
  run(refresh);return ()=>{disposed=true;input.value="";try{receiver.clear()}catch{}panel.remove()};
 }
 return {mount};
});
