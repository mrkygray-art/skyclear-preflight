const {randomBytes,createHash,timingSafeEqual}=require("node:crypto");
const random=()=>randomBytes(32).toString("hex");
const hash=s=>createHash("sha256").update(s).digest("hex");
const key="ky:flight-access:v1:", cookie="__Host-ky_flights", ttl=30*86400;
const valid=s=>typeof s==="string"&&/^[0-9a-f]{64}$/.test(s);
function create(env,request){
  const secret=env.KYDOG_FLIGHT_BRIDGE_KEY?.trim();
  const db=async(...args)=>{
    const r=await request(env.UPSTASH_REDIS_REST_URL,{method:"POST",headers:{Authorization:"Bearer "+env.UPSTASH_REDIS_REST_TOKEN,"Content-Type":"application/json"},body:JSON.stringify(args),signal:AbortSignal.timeout(6000)});
    const j=await r.json();
    if(!r.ok||j.error||!("result" in j))throw Error("storage");
    return j.result;
  };
  return async(req,res)=>{
    res.setHeader("Cache-Control","private, no-store");
    const end=(code,data={})=>res.status(code).json(data);
    if(req.method!=="POST")return end(405);
    if(!valid(secret)||!env.UPSTASH_REDIS_REST_URL||!env.UPSTASH_REDIS_REST_TOKEN)return end(503);
    const action=req.body?.action;
    try{
      if(action==="issue"||action==="pilotCode"||action==="revoke"){
        const token=req.headers["x-ky-bridge"];
        if(req.headers.origin||!valid(token)||!timingSafeEqual(Buffer.from(token),Buffer.from(secret)))return end(403);
        if(action==="revoke"){await db("SET",key+"epoch",random());return end(200,{ok:true})}
        await db("SET",key+"epoch",random(),"NX");
        const epoch=await db("GET",key+"epoch"),code=random();
        if(!valid(epoch))return end(503);
        if(action==="pilotCode"){
          const pin=randomBytes(8).toString("hex");
          await db("SET",key+"pilot:"+hash(pin),epoch,"EX",600);
          return end(200,{code:pin});
        }
        await db("SET",key+"pair:"+hash(code),epoch,"EX",90);
        return end(200,{code});
      }
      if(req.headers.origin!=="https://skyclear-preflight.vercel.app")return end(403);
      if(action==="flight"){
        const code=req.body.code;
        if(!valid(code))return end(404);
        const raw=await db("GETDEL",key+"single:"+hash(code));
        return raw?end(200,JSON.parse(raw)):end(404);
      }
      const set=(v,age)=>res.setHeader("Set-Cookie",cookie+"="+v+"; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age="+age);
      const id=(req.headers.cookie||"").split(";").map(s=>s.trim()).find(s=>s.startsWith(cookie+"="))?.slice(cookie.length+1);
      if(action==="join"){
        const code=req.body.code;
        if(!valid(code))return end(403);
        const [epoch,raw]=await db("MGET",key+"epoch",key+"invite:"+hash(code));
        if(!valid(epoch)||!raw)return end(403);
        const grant=JSON.parse(raw);
        const seconds=Math.min(ttl,Math.floor((grant.expires-Date.now())/1000));
        if(grant.epoch!==epoch||!Number.isFinite(seconds)||seconds<1||!/^[a-f0-9-]{36}$/.test(grant.booking))return end(403);
        // A single-flight invitation must never replace an owner's wider approval.
        if(valid(id)&&[epoch,"pilot:"+epoch].includes(await db("GET",key+"device:"+hash(id))))return end(200,{ok:true});
        const device=random();
        await db("SET",key+"device:"+hash(device),epoch+":"+grant.booking,"EX",seconds);
        set(device,seconds);
        return end(200,{ok:true});
      }
      if(action==="forget"){
        set("",0);if(valid(id))await db("DEL",key+"device:"+hash(id));
        return end(200,{ok:true});
      }
      if(action==="linkPilot"){
        const pin=req.body.code;
        if(typeof pin!=="string"||!/^[a-f0-9]{16}$/.test(pin))return end(403);
        const epoch=await db("GETDEL",key+"pilot:"+hash(pin));
        if(!valid(epoch)||epoch!==await db("GET",key+"epoch"))return end(403);
        const device=random();
        await db("SET",key+"device:"+hash(device),"pilot:"+epoch,"EX",ttl);
        set(device,ttl);
        return end(200,{ok:true});
      }
      if(action==="pair"){
        const code=req.body.code;
        if(!valid(code))return end(403);
        const epoch=await db("GETDEL",key+"pair:"+hash(code));
        if(!valid(epoch)||epoch!==await db("GET",key+"epoch"))return end(403);
        const device=random();
        if(valid(id)&&await db("GET",key+"device:"+hash(id))==="pilot:"+epoch)return end(200,{ok:true});
        await db("SET",key+"device:"+hash(device),epoch,"EX",ttl);
        set(device,ttl);
        return end(200,{ok:true});
      }
      if(!["sync","plans"].includes(action)||!valid(id))return end(401);
      const [epoch,device]=await db("MGET",key+"epoch",key+"device:"+hash(id));
      const scope=typeof device==="string"&&device.startsWith(epoch+":")?device.slice(epoch.length+1):"";
      const pilot=valid(epoch)&&device==="pilot:"+epoch;
      if(action==="plans"){
        if(!pilot)return end(403);
        return await require("./_nms/pilot-plans")(req.body.changes,db,end);
      }
      if(!pilot&&(!valid(epoch)||(epoch!==device&&!/^[a-f0-9-]{36}$/.test(scope)))){set("",0);return end(401)}
      const r=await request("https://kydogaerial.com/api/sky-flights",{method:"POST",headers:{"x-ky-bridge":secret},redirect:"error",signal:AbortSignal.timeout(12000)});
      if(!r.ok)return end(503);
      const schedule=await r.json();
      if(!scope)return end(200,{...schedule,pilot});
      return end(200,{flights:schedule.flights.filter(row=>row.id===scope),cancelled:schedule.cancelled.filter(id=>id===scope),limited:true});
    }catch{return end(503)}
  };
}
module.exports=create(process.env,fetch);
module.exports.create=create;
