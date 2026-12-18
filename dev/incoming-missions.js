/* Local-only synthetic fixture. No external broker or flight writes. */
(async()=>{
 const note=document.getElementById("demo-note");
 if(!["localhost","127.0.0.1","[::1]"].includes(location.hostname)||!isSecureContext){note.textContent="Local rehearsal only; no receiving service configured.";return}
 const fixture={"schema":"mission/3","projectId":"00000000-0000-4000-8000-000000000001","missionId":"00000000-0000-4000-8000-000000000002","requestId":"00000000-0000-4000-8000-000000000003","revision":1,"messageId":"00000000-0000-4000-8000-000000000004","createdAt":"2027-01-04T18:00:00Z","requestType":"quote","service":"construction","requested":{"date":"2027-01-12","window":"evening","alternateDate":null,"timezone":"America/Phoenix","flexible":false,"preferenceTimezone":"America/Los_Angeles"},"location":{"launch":{"lat":33.5,"lon":-112.1},"area":{"type":"circle","center":{"lat":33.5,"lon":-112.1},"radiusM":25},"confirmed":true,"confirmation":{"actorId":"00000000-0000-4000-8000-000000000009","at":"2027-01-04T18:00:00Z","gate":"G2"},"locationLabel":"Fictional project site (not a real address)"},"siteNotes":null,"missionStatus":"pending","authorizationStatus":"unset","plannedWindow":null,"plannedAltitudeFtAgl":null,"aircraftModel":null,"handoffApproval":{"actorId":"00000000-0000-4000-8000-000000000009","at":"2027-01-04T18:00:00Z","gate":"G3"},"action":"create","operationType":"part107","label":"Fictional construction progress","deliverables":["photos"],"estimatedOnSiteMinutes":50,"parentMissionId":null};
 const code="a".repeat(64),body=JSON.stringify(fixture),endpoint="https://broker.example.test/exchange";
 const digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(body))),b=>b.toString(16).padStart(2,"0")).join("");
 let received=false;
 const inbox=PendingMissionJournal.createPersistentInbox(PendingMissionJournal.indexedDBAdapter(indexedDB,{database:"skyclear.forward-inbox-demo.v1"}));
 const receiver=PendingMissionForwardReceiver.makeReceiver({endpoint,trustedEndpoint:endpoint,inbox,fetcher:async(_,opt)=>{
 const req=JSON.parse(opt.body);if(opt.headers.Authorization!=="Bearer "+code)return new Response("{}",{status:403});
 if(req.action==="pull"&&!received)return Response.json({body,bodySha256:digest});
 if(req.action==="receipt"&&req.receipt.bodySha256===digest){received=true;return Response.json({receipt:req.receipt,flightApproved:false,customerConfirmed:false})}
 return new Response("{}",{status:409});
 }});
 IncomingMissionUI.mount(document.getElementById("incoming"),{receiver,inbox});
 note.textContent="Practice code: "+code+". This is public fictional demo data, never a real transfer.";
})().catch(()=>{document.getElementById("demo-note").textContent="Local inbox unavailable."});
