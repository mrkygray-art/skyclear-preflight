// Single-pin backup or an explicitly requested terrain batch. Both share one rate limit.
// Cache by coordinates, share identical requests, and pace misses per warm instance.
const pending = new Map();
let nextCall = 0;
module.exports = async function elevation(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET") return res.status(405).json({error:"GET only"});
  const {lat,lon,points} = req.query || {};
  const batch = points !== undefined;
  const valid = v => typeof v === "string" && /^-?\d{1,3}(\.\d{1,5})?$/.test(v);
  if (batch && (typeof points !== "string" || points.length > 600 || lat!=null || lon!=null))
    return res.status(400).json({error:"Invalid terrain batch"});
  const coords = batch ? points.split("|").map(pair=>pair.split(",")) : [[lat,lon]];
  if (coords.length>25 || coords.some(pair=>pair.length!==2 || !pair.every(valid) ||
      +pair[0]<24 || +pair[0]>50 || +pair[1]<-126 || +pair[1]>-66))
    return res.status(400).json({error:"Expected 1-25 continental US points"});
  const key = coords.map(pair=>pair.map(Number).join(",")).join("|");
  if (!pending.has(key)) {
    if (Date.now() < nextCall) return res.status(429).json({error:"Backup busy"});
    nextCall = Date.now()+1000;
    const lookup = async () => {
      const response = await fetch("https://api.opentopodata.org/v1/ned10m?locations="+key.replaceAll("|","%7C"),
        {signal:AbortSignal.timeout(8000),redirect:"error"});
      if (!response.ok) throw new Error("Backup unavailable");
      const j = await response.json();
      if(j.status!=="OK" || !Array.isArray(j.results) || j.results.length!==coords.length)
        throw new Error("Incomplete response");
      return j.results.map((p,i)=>{
        const [y,x]=coords[i];
        if(p?.location?.lat!==+y || p.location.lng!==+x)throw new Error("Mismatched point");
        if(p.dataset!=="ned10m" || !Number.isFinite(p.elevation))return null;
        const feet=p.elevation/0.3048;
        return feet > -500 && feet < 30000 ? feet : null;
      });
    };
    pending.set(key,lookup().finally(()=>pending.delete(key)));
  }
  try {
    const values = await pending.get(key);
    if (!values.some(Number.isFinite)) throw new Error("No terrain");
    res.setHeader("Cache-Control","public, max-age=86400, s-maxage=604800");
    return res.status(200).json(batch ? {values} : {value:values[0]});
  } catch {
    return res.status(502).json({error:"Backup elevation unavailable"});
  }
};
