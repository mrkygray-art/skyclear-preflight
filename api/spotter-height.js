// NAVD88 estimate for an ADS-B geometric height and the terrain underneath it.
async function readJson(url, timeout = 5000) {
  const response = await fetch(url,{signal:AbortSignal.timeout(timeout)});
  if (!response.ok) throw new Error("Elevation service unavailable");
  return response.json();
}
function terrainMeters(value) {
  const ground = (typeof value === "number" || (typeof value === "string" && value.trim())) ? Number(value) : NaN;
  return Number.isFinite(ground) && ground > -150 && ground < 9200 ? ground : null;
}
async function terrainAt(lat,lon) {
  const epqs = "https://epqs.nationalmap.gov/v1/json?" +
    new URLSearchParams({x:lon,y:lat,units:"Meters",wkid:4326,includeDate:false});
  try {
    const ground = terrainMeters((await readJson(epqs,3500)).value);
    if (ground !== null) return ground;
  } catch { /* Try the USGS 3DEP image service if the point-query endpoint is unavailable. */ }
  const identify = "https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/identify?" +
    new URLSearchParams({geometry:JSON.stringify({x:lon,y:lat,spatialReference:{wkid:4326}}),
      geometryType:"esriGeometryPoint",returnGeometry:false,returnCatalogItems:false,f:"json"});
  return terrainMeters((await readJson(identify,3500)).value);
}
module.exports = async (req,res) => {
  res.setHeader("Cache-Control","no-store");
  if (req.method !== "GET") return res.status(405).json({error:"Method unavailable"});
  const coordinate = value => typeof value === "string" && /^-?\d{1,3}(\.\d{1,4})?$/.test(value) ? Number(value) : NaN;
  const lat = coordinate(req.query?.lat), lon = coordinate(req.query?.lon);
  if (!(lat >= 24 && lat <= 50 && lon >= -125 && lon <= -66)) {
    return res.status(400).json({error:"Elevation conversion unavailable here"});
  }
  const [geoid, terrain] = await Promise.allSettled([
    readJson("https://geodesy.noaa.gov/api/geoid/ght?" + new URLSearchParams({lat,lon,model:14})),
    terrainAt(lat,lon)
  ]);
  const offset = geoid.value?.geoidHeight;
  const geoidM = Number.isFinite(offset) && Math.abs(offset) < 110 ? offset : null;
  const groundM = terrain.value ?? null;
  if (geoidM !== null && groundM !== null) res.setHeader("Vercel-CDN-Cache-Control","public, s-maxage=3600");
  return res.status(200).json({geoidM,groundM});
};
