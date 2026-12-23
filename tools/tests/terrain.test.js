const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs"),vm=require("node:vm");
const core=fs.readFileSync(require.resolve("../../src/core"),"utf8");
const terrain=fs.readFileSync(require.resolve("../../src/terrain"),"utf8");
const {terrainPoints,terrainRows,faContains,faNew}=vm.runInNewContext(
  core+"\n"+terrain.slice(0,terrain.indexOf("async function terrainScan"))+
  "\n({terrainPoints,terrainRows,faContains,faNew})");
test("bounded repeatable batches stay inside circles and concave areas",()=>{
  const center={lat:33.904,lon:-118.367};
  const verts=[[33.9,-118.37],[33.91,-118.37],[33.91,-118.36],[33.905,-118.365],[33.9,-118.36]];
  for(const a of [faNew("circle",{center,radiusM:180}),faNew("polygon",{verts})]){
    const pts=terrainPoints(a);
    assert.ok(pts.length>5&&pts.length<=25);
    assert.equal(new Set(pts.map(String)).size,pts.length);
    assert.deepEqual(terrainPoints(a),pts);
    for(const p of pts)assert.ok(faContains(a,...p));
  }
});
test("level flight over a slope compares AGL with each grid and entered approval",()=>{
  const points=[{ll:[33.904,-118.368],ft:110},{ll:[33.904,-118.365],ft:70}];
  const cells=[{key:"-14205,4068",k:"ok",ft:200},{key:"-14204,4068",k:"ok",ft:100}];
  const [a,b]=terrainRows(points,cells,100,100);
  assert.equal(a.agl,90);assert.equal(a.cap,200);assert.equal(a.risk,"");
  assert.equal(b.agl,130);assert.equal(b.cap,100);assert.equal(b.risk,"Above grid");
  assert.equal(terrainRows(points,cells,100,100,80)[0].risk,"Above entered approval");
  assert.equal(terrainRows(points,cells,100,10)[0].risk,"At or below terrain");
  assert.equal(terrainRows(points,cells,null,100)[0].agl,null);
  assert.equal(terrainRows(points,[],100,100)[1].cap,null);
  assert.equal(terrainRows([{...points[0],ft:null}],cells,100,100)[0].agl,null);
});
test("batch relay limits size, coalesces duplicates and preserves missing samples",async t=>{
  const endpoint=require("../../api/elevation");
  const coords="33.904,-118.368|33.904,-118.365";
  const mock=t.mock.method(global,"fetch",async url=>{
    assert.equal(decodeURIComponent(new URL(url).searchParams.get("locations")),coords);
    return {ok:true,json:async()=>({status:"OK",results:[-118.368,-118.365].map((lng,i)=>({
      location:{lat:33.904,lng},dataset:"ned10m",elevation:i?null:30.48
    }))})};
  });
  const call=points=>endpoint({method:"GET",query:{points}},{setHeader(){},status(c){this.c=c;return this},json(j){return [this.c,j]}});
  for(const points of ["",Array(26).fill("33,-118").join("|"),"33,-118|abc",["33,-118"]])
    assert.equal((await call(points))[0],400);
  assert.equal(mock.mock.callCount(),0);
  const [a,b]=await Promise.all([call(coords),call(coords)]);
  assert.equal(mock.mock.callCount(),1);
  assert.deepEqual(a,b);assert.deepEqual(a,[200,{values:[100,null]}]);
});
