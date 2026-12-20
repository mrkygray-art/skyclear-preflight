// adsb.lol live snapshots, ODbL 1.0. Query a coarse cell only when a user identifies an aircraft.
let retryAt = 0;

function numberOrNull(value, factor = 1) {
  return Number.isFinite(value) ? value * factor : null;
}

module.exports = async (req,res) => {
  res.setHeader("Cache-Control","no-store");
  if (req.method !== "GET") {
    res.setHeader("Allow","GET");
    return res.status(405).json({error:"Method unavailable."});
  }
  const cell = value => typeof value === "string" && /^-?\d{1,4}$/.test(value) ? Number(value) : NaN;
  const row = cell(req.query?.row), col = cell(req.query?.col);
  if (!(row >= 96 && row <= 199 && col >= -500 && col <= -264)) {
    return res.status(400).json({error:"Aircraft Spotter needs a GPS fix in the contiguous U.S."});
  }
  const limited = () => {
    if (retryAt > Date.now()) res.setHeader("Retry-After",Math.ceil((retryAt-Date.now())/1000));
    return res.status(429).json({error:"The live aircraft feed is rate limited. Try again later."});
  };
  if (retryAt > Date.now()) return limited();
  const lat = (row + .5) / 4, lon = (col + .5) / 4;
  const url = `https://api.adsb.lol/v2/point/${lat}/${lon}/32`;
  try {
    const headers = {Accept:"application/json"};
    if (process.env.ADSB_LOL_API_KEY) headers["x-api-key"] = process.env.ADSB_LOL_API_KEY;
    const reply = await fetch(url,{headers,signal:AbortSignal.timeout(9000)});
    if (reply.status === 429) {
      const raw = reply.headers.get("retry-after");
      const delay = /^\d+$/.test(raw || "") ? Number(raw)*1000 : Date.parse(raw)-Date.now();
      retryAt = Date.now() + (delay > 0 ? delay : 60000);
      return limited();
    }
    if (!reply.ok) throw new Error("upstream HTTP " + reply.status);
    const payload = await reply.json();
    const snapshot = payload.now / 1000;
    if (!Array.isArray(payload.ac) || !Number.isFinite(snapshot) ||
        Math.abs(Date.now()/1000 - snapshot) > 30) throw new Error("invalid or stale snapshot");
    const tracks = payload.ac.filter(a => a && /^[0-9a-f]{6}$/i.test(a.hex) && a.alt_baro !== "ground" &&
      [a.lat,a.lon,a.seen_pos].every(Number.isFinite) && a.seen_pos >= 0 && a.seen_pos <= 30)
      .map(a => ({id:a.hex,call:typeof a.flight==="string"?a.flight.trim():"",
        model:typeof a.t==="string"?a.t.slice(0,12):"",seen:Math.floor(snapshot-a.seen_pos),
        lat:a.lat,lon:a.lon,pressure:numberOrNull(a.alt_baro,.3048),geometric:numberOrNull(a.alt_geom,.3048),
        speed:numberOrNull(a.gs,1852/3600),track:numberOrNull(a.track),
        category:typeof a.category==="string"?a.category.slice(0,2):""}));
    res.setHeader("Vercel-CDN-Cache-Control","public, s-maxage=10");
    return res.status(200).json({tracks});
  } catch (error) {
    const code = error.cause?.code || error.code;
    console.warn("adsb.lol lookup failed",/^[A-Z0-9_]+$/.test(code || "")?code:error.name);
    return res.status(502).json({error:"The live aircraft feed is unavailable. Try again later."});
  }
};
