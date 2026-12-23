const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const {parseElev} = require("../../src/core");
const ui = fs.readFileSync(require.resolve("../../src/ui.js"),"utf8");
const code = ui.slice(ui.indexOf("const elevationCache="),ui.indexOf("async function loadElev()"));
function client(fetchJson) {
  const S = {loc:{lat:33.9425,lon:-118.4081}};
  const at = vm.runInNewContext(code+"\nelevationAt", {fetchJson,parseElev,S});
  return {S,at};
}
test("USGS success including zero needs no backup and same-pin requests share work", async () => {
  let calls=0;
  const {S,at}=client(async (url,timeout)=>{calls++;assert.equal(timeout,10000);assert.match(url,/^https:\/\/epqs\./);return {value:0}});
  const results=await Promise.all([at(S.loc),at(S.loc)]);
  assert.equal(results[0].ft,0);
  assert.equal((await at(S.loc)).backup,false);
  assert.equal(calls,1);
});
test("timeout or missing terrain causes one backup, including concurrent requests",async()=>{
  for(const failure of ["timeout","missing"]){
    const calls=[];
    const {S,at}=client(async url=>{
      calls.push(url);
      if(calls.length===1){
        if(failure==="timeout")throw new DOMException("timeout","AbortError");
        return {value:-1000000};
      }
      return {value:58.2};
    });
    const [r]=await Promise.all([at(S.loc),at(S.loc)]);
    assert.equal(r.ft,58);
    assert.equal(r.backup,true);
    await at(S.loc);
    assert.equal(calls.length,2);
    assert.match(calls[1],/^\/api\/elevation\?/);
  }
});
test("moving the pin suppresses a late backup and failures are never cached",async()=>{
  let count=0;
  const {S,at}=client(async()=>{count++;return {}});
  const old=at(S.loc);
  S.loc={...S.loc,lat:34};
  await assert.rejects(old,/location changed/);
  assert.equal(count,1);
  await assert.rejects(at(S.loc));
  await assert.rejects(at(S.loc));
  assert.equal(count,5);
});
test("backup relay validates location, converts meters once, and limits calls",async t=>{
  const endpoint=require("../../api/elevation");
  let now=5000,meters=17.6784,lat=33.9425;
  t.mock.method(Date,"now",()=>now);
  const fetchMock=t.mock.method(global,"fetch",async()=>({ok:true,json:async()=>({
    status:"OK",results:[{dataset:"ned10m",location:{lat,lng:-118.4081},elevation:meters}]
  })}));
  const call=(x="33.9425")=>endpoint({method:"GET",query:{lat:x,lon:"-118.4081"}},{
    setHeader(){},status(code){this.code=code;return this},json(data){return [this.code,data.value]}
  });
  assert.equal((await call("invalid"))[0],400);
  const [a,b]=await Promise.all([call(),call()]);
  assert.equal(a[0],200);
  assert.equal(Math.round(a[1]),58);
  assert.deepEqual(a,b);
  assert.equal((await call("35"))[0],429);
  assert.equal(fetchMock.mock.callCount(),1);
  now+=1100;meters=null;
  assert.equal((await call())[0],502);
  now+=1100;meters=10;lat=35;
  assert.equal((await call())[0],502);
});
