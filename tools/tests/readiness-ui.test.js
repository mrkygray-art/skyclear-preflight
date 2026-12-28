// Tests actual readiness view functions with synthetic scan state.
// Run: node tools/tests/readiness-ui.test.js. No requests, GPS data or browser required.
const assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
const source=fs.readFileSync(require("node:path").join(__dirname,"../../src/ui.js"),"utf8");
const start=source.indexOf("function normalAdvice("),end=source.indexOf('document.addEventListener("click"',start);
const showStart=source.indexOf("function showAdvice("),showEnd=source.indexOf("// Read-only projection",showStart);
const readyStart=source.indexOf("function readinessSummary("),readyEnd=source.indexOf('document.addEventListener("click"',readyStart);
assert.ok(start>=0&&end>start&&showStart>=0&&showEnd>showStart&&readyStart>=0&&readyEnd>readyStart);
const ctx=vm.createContext({console,Date,Number,Math,Set,JSON});
vm.runInContext(`
const nodes={};
const $=id=>nodes[id]||(nodes[id]={textContent:"",className:"",innerHTML:"",hidden:false});
const esc=v=>String(v??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const S={loc:{src:"gps",acc:11},faa:{state:"live",surface:[{cls:"D"}],grid:0,gridErr:false,cells:[{apts:[{laanc:true}]}],edge:{checked:true}},area:null,req:{start:"",alt:""},ftype:"commercial",tfr:{state:"live",matches:[],unknownArea:[{}],fetchedAt:new Date()},wx:{mode:"live"},elev:{backup:true},manual:{}};
let rc={ft:0,src:"live",basis:"launch"},auth={state:"none"},FA_LIVE={state:"live"};
const reqCeil=()=>rc,requestGuard=()=>({grid:rc.ft}),authNow=()=>auth,parseDT=v=>v?new Date(v):null,defaultStart=()=>new Date(Date.now()+30*60000);
const furtherCoordinationLead=(start,now)=>start-now>=72*3600000;
const TFR_AWARE_MI=10,TFR_NOTE_MI=5,GPS_WARN_M=30;
const tfrPlan=()=>({}),tfrIsStale=()=>false,tfrUpdated=()=>"Updated just now",readinessTime=()=>{},MANUAL_IDS=["plan"];
const groundElev=()=>({k:"ok",ft:31}),mslTxt=(a,g)=>a+g+" ft MSL";
`,ctx);
vm.runInContext(source.slice(start,end)+source.slice(showStart,showEnd)+source.slice(readyStart,readyEnd),ctx);
const run=code=>vm.runInContext(code,ctx);
function test(name,fn){fn();console.log("ok "+name)}
test("confirmed zero gives specific next action, 72-hour reschedule, and no altitude suggestion",()=>{
 const a=run('normalAdvice({src:"live",ft:0},true)');
 assert.equal(a.label,"Further Coordination required");assert.equal(a.ft,undefined);assert.match(a.msg,/72 hours/);assert.equal(a.reschedule,true);
 const html=run('showAdvice({src:"live",ft:0},true);$("#pfAdvice").innerHTML');assert.match(html,/Review authorization options/);assert.match(html,/Change flight time/);assert.doesNotMatch(html,/Adjust altitude/);
});
test("future Part 107 zero-grid request still explicitly requires FAA review",()=>{
 const a=run('S.req.start=new Date(Date.now()+80*3600000).toISOString();normalAdvice({src:"live",ft:0},true)');
 assert.match(a.msg,/FAA review and approval/);assert.equal(a.reschedule,false);
});
test("recreational zero-grid avoids offering Part 107 request",()=>{
 const a=run('S.ftype="recreational";normalAdvice({src:"live",ft:0},true)');
 assert.equal(a.label,"No automatic approval");assert.match(a.msg,/for Part 107 only/);assert.equal(a.reschedule,false);
});
test("failed grid is unconfirmed, not zero",()=>{
 const a=run('S.faa.gridErr=true;normalAdvice({src:null,ft:null},true)');
 assert.equal(a.label,"Grid unconfirmed");
});
test("known 200 ft remains a standard positive-altitude estimate",()=>{
 const a=run('S.ftype="commercial";S.faa.gridErr=false;S.faa.grid=200;rc.ft=200;normalAdvice({src:"live",ft:200},true)');
 assert.equal(a.ft,200);assert.match(a.label,/200 ft AGL/);assert.match(a.msg,/Authorization required/);
});
test("no controlled surface maps to LAANC not indicated, not auto-clearance",()=>{
 const a=run('normalAdvice({src:"live",ft:400},false)');
 assert.equal(a.label,"LAANC not indicated at pin");assert.match(a.msg,/entire flight area/);
});
test("summary puts real blockers before grid and flags future weather",()=>{
 const html=run(`S.faa.grid=0;rc.ft=0;
 const C=[{id:"ceil",label:"Automatic LAANC grid",status:"fail",value:"0 ft AGL"},{id:"laanc",label:"Authorization (LAANC)",status:"hold",value:"Needed before launch"},{id:"gps",status:"pass",value:"±11 m"},{id:"tfr",status:"caution",value:"No mapped matches"},{group:"Weather",id:"wind",status:"pass",value:"5 kt",src:"METAR TEST"},{group:"Weather",id:"gust",status:"pass",value:"None"},{group:"Weather",id:"vis",status:"pass",value:"10 SM"},{group:"Weather",id:"cloud",status:"pass",value:"Clear"},{group:"Weather",id:"forecast",status:"caution",value:"Forecast review required"},{group:"Weather",id:"sun",status:"pass",value:"Daylight"}];
 readinessSummary(C,{k:"stop",t:"No-go"},true,{k:"zero",ft:0,src:"live"},{ft:31},false,{action:"Do not launch."});$("#readyChecks").innerHTML`);
 assert.match(html,/Why you cannot launch yet/);assert.match(html,/Forecast review required/);assert.match(html,/Selected flight time/);assert.ok(html.indexOf("readyBlockers")<html.indexOf("readyGrid"));
});
