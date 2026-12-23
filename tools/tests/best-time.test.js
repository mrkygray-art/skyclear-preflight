const test=require("node:test"),assert=require("node:assert/strict");
const {bestFlightWindows}=require("../../src/core.js");
const now=new Date("2026-12-23T12:00Z");
const taf="TAF KHHR 231130Z 2312/2412 25012KT P6SM SKC FM231800 25004KT P6SM SCT040 FM232100 26010G14KT P6SM BKN030";
function rank(raw=taf,opts={},wx={}){
 return bestFlightWindows({now,loc:{lat:33.90207,lon:-118.36697},stations:[{icao:"KHHR"}],minutes:60,altitude:200,
  limits:{wind:17,gust:22,minVis:3},wx:{mode:"live",at:now,taf:{KHHR:raw},tafAt:{KHHR:now},...wx},...opts}).windows;
}
test("ranks distinct full daylight hours by peak wind",()=>{
 assert.deepEqual(rank().map(w=>w.from.getUTCHours()),[18,19,20]);
 assert.equal(rank(taf.split(" FM")[0])[0].from.toISOString(),"2026-12-23T15:00:00.000Z");
 assert.equal(rank(taf.replace("2412","2315").split(" FM")[0]).length,0);
});
test("withholds stale, simulated and incomplete forecasts",()=>{
 for(const wx of [{at:new Date(+now-3600001)},{mode:"sample"},{taf:{}},{tafAt:{}},{tafAt:{KHHR:new Date(+now-9*3600000)}}])assert.equal(rank(taf,{},wx).length,0);
 for(const group of ["25005KT P6SM BKN006","25005KT P6SM","25005G25KT P6SM SKC","25005KT 4SM CLR","25005KT P6SM -RA BKN020"])
  assert.equal(rank("TAF KHHR 231130Z 2312/2412 "+group).length,0);
});
test("respects temporary hazards, flight duration and aircraft limits",()=>{
 for(const overlay of ["TEMPO","PROB30"])assert.equal(rank(taf.replace(" FM232100"," "+overlay+" 2318/2320 2SM RA FM232100"))[0].from.getUTCHours(),20);
 assert.equal(rank(taf,{minutes:720}).length,0);
 assert.equal(rank(taf,{aircraft:{limits:[{key:"wind",phase:"both",value:3,unit:"kt"}]}}).length,0);
});
