// Backup only. Open Topo Data does not support direct cross-origin requests.
// Cache by coordinates, share identical requests, and pace misses per warm instance.
const pending = new Map();
let nextCall = 0;
module.exports = async function elevation(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET") return res.status(405).json({error:"GET only"});
  const {lat,lon} = req.query || {};
  const valid = v => typeof v === "string" && /^-?\d{1,3}(\.\d{1,5})?$/.test(v);
  if (!valid(lat) || !valid(lon) || +lat < 24 || +lat > 50 || +lon < -126 || +lon > -66)
    return res.status(400).json({error:"Expected a continental US pin"});
  const key = Number(lat)+","+Number(lon);
  if (!pending.has(key)) {
    if (Date.now() < nextCall) return res.status(429).json({error:"Backup busy"});
    nextCall = Date.now()+1000;
    const lookup = async () => {
      const response = await fetch("https://api.opentopodata.org/v1/ned10m?locations="+key,
        {signal:AbortSignal.timeout(8000),redirect:"error"});
      if (!response.ok) throw new Error("Backup unavailable");
      const j = await response.json(), p = j.results?.[0];
      if (j.status !== "OK" || p?.dataset !== "ned10m" || p.location?.lat !== +lat ||
          p.location?.lng !== +lon || !Number.isFinite(p.elevation)) throw new Error("Missing terrain");
      const feet = p.elevation / 0.3048;
      if (feet <= -500 || feet >= 30000) throw new Error("Invalid terrain");
      return feet;
    };
    pending.set(key,lookup().finally(()=>pending.delete(key)));
  }
  try {
    const value = await pending.get(key);
    res.setHeader("Cache-Control","public, max-age=86400, s-maxage=604800");
    return res.status(200).json({value});
  } catch {
    return res.status(502).json({error:"Backup elevation unavailable"});
  }
};
