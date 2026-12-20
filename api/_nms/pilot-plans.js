// Only planning data. Never transfer preflight decisions, credentials or authorizations.
const textKeys=["name","start","durH","durM","alt","altSrc","ftype","purpose","purposeOther","near","acId","model","clientName","projectAddress","kyId","kyAddress","kyClient","createdAt","archivedAt"];
function clean(c){
  if(!c||!/^([fk]-[a-z0-9-]{1,75})$/i.test(c.key)||!Number.isSafeInteger(c.rev)||c.rev<0)return;
  if(c.deleted===true)return {key:c.key,rev:c.rev,deleted:true};
  const f=c.plan;
  if(!f||!f.loc||!Number.isFinite(f.loc.lat)||Math.abs(f.loc.lat)>90||!Number.isFinite(f.loc.lon)||Math.abs(f.loc.lon)>180)return;
  const plan={archived:!!f.archived,loc:{lat:f.loc.lat,lon:f.loc.lon}};
  for(const k of textKeys)if(typeof f[k]==="string")plan[k]=f[k].slice(0,500);
  for(const k of ["label","src","geoSrc"])if(typeof f.loc[k]==="string")plan.loc[k]=f.loc[k].slice(0,500);
  if((plan.kyId?"k-"+plan.kyId:c.key)!==c.key||!!plan.kyId!==c.key.startsWith("k-"))return;
  if(plan.kyId&&f.booking)plan.booking={start:String(f.booking.start).slice(0,40),end:String(f.booking.end).slice(0,40)};
  return {key:c.key,rev:c.rev,plan};
}
// Only apply a change against the version that device last read.
const merge=`
for _,c in ipairs(cjson.decode(ARGV[1])) do
 local prev=redis.call('HGET',KEYS[1],c.key)
 if (not prev and c.rev==0) or (prev and cjson.decode(prev).rev==c.rev) then
   c.rev=c.rev+1
   redis.call('HSET',KEYS[1],c.key,cjson.encode(c))
 end
end
return redis.call('HVALS',KEYS[1])`;
module.exports=async(changes,db,end)=>{
  if(!Array.isArray(changes)||changes.length>500)return end(400);
  const writes=changes.map(clean);
  if(writes.some(c=>!c))return end(400);
  const rows=await db("EVAL",merge,1,"ky:pilot:plans:v1",JSON.stringify(writes));
  return end(200,{rows:rows.map(r=>JSON.parse(r))});
};
