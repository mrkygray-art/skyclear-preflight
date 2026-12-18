const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const {create,inspect,isLinked,FLIGHT_KEY,install}=require("../../src/mission-operational-guard");
const root=path.join(__dirname,"../.."),raw=JSON.stringify;
const ordinary={id:"f-ordinary",loc:{lat:35,lon:-117},laanc:"SYNTHETIC",check:{ov:{k:"go",t:"Synthetic"}},archived:false};
const linked={...ordinary,id:"mission-fake",sourceMission:{missionId:"synthetic"},missionPlanningBlocked:true};
const store=(...flights)=>raw({version:1,activeId:flights[0]?.id||null,flights});
test("ordinary flight stores remain eligible; linked markers and reserved IDs cannot be released by flipping a flag",()=>{
 assert.equal(inspect(null).blocked,false);assert.equal(inspect(store(ordinary)).blocked,false);
 for(const patch of [{sourceMission:null},{missionPlanningBlocked:false},{sourceMissionRevision:1},{sourceMessageId:null},{missionId:"x"},{missionPlanningReason:""},{id:"mission-fake"}])assert.equal(isLinked({...ordinary,...patch}),true);
 assert.equal(inspect(store(ordinary,{...linked,archived:true})).blocked,true);
 assert.equal(inspect(raw({version:1,activeId:"mission-stranded",flights:[ordinary]})).blocked,true);
 for(const s of ["{bad",raw({version:2,flights:[]}),store({...ordinary,loc:null}),store(ordinary,ordinary)])assert.equal(inspect(s).blocked,true);
});
test("gate latches and does not release by clearing storage or toggling linked marker",()=>{
 let value=store(ordinary),events=[];const g=create({readFlightStore:()=>value,halt:x=>events.push(x)});g.assertOperational();
 value=store(ordinary,linked);assert.throws(()=>g.assertOperational(),/quarantined/);value=store(ordinary);assert.throws(()=>g.assertOperational(),/quarantined/);assert.equal(events.length,1);assert.equal(events[0].count,1);
});
test("candidate flight write, clear and all profile/backup writes blocked after quarantine",()=>{
 const events=[],g=create({readFlightStore:()=>store(ordinary),halt:x=>events.push(x)});g.assertWrite(FLIGHT_KEY,store(ordinary));assert.throws(()=>g.assertWrite(FLIGHT_KEY,store(ordinary,linked)),/quarantined/);for(const k of [FLIGHT_KEY,"skyclear.profile.v1","skyclear.import-backup.v1"])assert.throws(()=>g.assertWrite(k,null),/quarantined/);assert.equal(events.length,1);
});
test("cross-tab storage event catches transient linked value and blocks direct record paths",()=>{
 const g=create({readFlightStore:()=>store(ordinary),halt:()=>{}});g.observe("other",store(linked));g.assertFlight(ordinary);g.observe(FLIGHT_KEY,store(linked));assert.throws(()=>g.assertFlight(ordinary),/quarantined/);
 const h=create({readFlightStore:()=>store(ordinary),halt:()=>{}});assert.throws(()=>h.assertFlight(linked),/quarantined/);
});
test("unreadable storage or adapter exception fails closed",()=>{
 const g=create({readFlightStore:()=>{throw Error("denied")},halt:()=>{}});assert.throws(()=>g.assertOperational(),/quarantined/);assert.equal(g.check().reason,"flight storage unavailable");
});
function fixture(initial){
 let value=initial,reads=0,writes=0,screen=null;const listeners={};
 const node=()=>({style:{},children:[],setAttribute(){},append(...n){this.children.push(...n)},addEventListener(){}});
 const doc={body:{replaceChildren(n){screen=n}},createElement:node,title:"SkyClear"};
 const win={localStorage:{getItem(k){reads++;return k===FLIGHT_KEY?value:null},setItem(k,v){writes++;if(k===FLIGHT_KEY)value=v},removeItem(k){writes++;if(k===FLIGHT_KEY)value=null}},addEventListener(k,fn){listeners[k]=fn},location:{reload(){}}};
 return {win,doc,listeners,readCount:()=>reads,writeCount:()=>writes,screen:()=>screen,raw:()=>value,change:v=>value=v};
}
test("actual Store wrapper preserves ordinary operations and refuses linked writes/clears",()=>{
 const f=fixture(store(ordinary)),ctx=vm.createContext({window:f.win,document:f.doc,localStorage:f.win.localStorage,console});const guard=fs.readFileSync(path.join(root,"src/mission-operational-guard.js"),"utf8"),source=fs.readFileSync(path.join(root,"src/store.js"),"utf8");
 vm.runInContext(guard+"\nconst MissionGate=MissionOperationalGuard.install(window,document);\n"+source+"\nglobalThis.testStore=Store;",ctx);
 assert.equal(ctx.testStore.raw(FLIGHT_KEY),store(ordinary));assert.equal(ctx.testStore.put(FLIGHT_KEY,store(ordinary)),true);assert.equal(f.writeCount(),1);
 assert.throws(()=>ctx.testStore.put(FLIGHT_KEY,store(linked)),/quarantined/);assert.equal(f.raw(),store(ordinary));assert.throws(()=>ctx.testStore.remove(FLIGHT_KEY),/quarantined/);assert.equal(f.writeCount(),1);assert.ok(f.screen());
});
test("compiled UI script aborts at boot before touching profiles/maps/operational code when linked record exists",()=>{
 const f=fixture(store(ordinary,linked)),html=fs.readFileSync(path.join(root,"index.html"),"utf8"),scripts=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(x=>x[1]),ui=scripts.find(x=>x.includes("const MissionGate=MissionOperationalGuard.install"));
 assert.ok(ui);assert.ok(ui.indexOf("MissionOperationalGuard.install")<ui.indexOf("const Store="));const ctx=vm.createContext({window:f.win,document:f.doc,localStorage:f.win.localStorage,console});
 assert.throws(()=>vm.runInContext(ui,ctx),/quarantined/);assert.equal(f.readCount(),1);assert.equal(f.writeCount(),0);assert.ok(f.screen());assert.equal(f.doc.title,"SkyClear · Operational access paused");assert.equal(f.raw(),store(ordinary,linked));
});
test("actual install catches storage event and renders read-only lock screen",()=>{const f=fixture(store(ordinary)),g=install(f.win,f.doc);g.assertOperational();f.listeners.storage({key:FLIGHT_KEY,newValue:store(linked)});assert.throws(()=>g.assertOperational());assert.ok(f.screen());assert.equal(f.writeCount(),0);assert.equal(f.raw(),store(ordinary))});
test("source entry points guard preflight, authorization, record, and direct flight objects",()=>{const s=fs.readFileSync(path.join(root,"src/ui.js"),"utf8");for(const n of ["render","renderCard","loadAll","reqPlan","reqCopy","recSnap","flRecAct","flOpen","flSync","flSave","recLines","reqText","flInit","flLoad","xferApply"])assert.match(s,new RegExp("function "+n+"\\([^\\n]*?\\)\\s*\\{MissionGate\\.assertOperational\\(\\);"));for(const n of ["flApply","recFor","flBadge","flRow"])assert.ok(s.includes("function "+n+"(f){MissionGate.assertFlight(f);"))});
