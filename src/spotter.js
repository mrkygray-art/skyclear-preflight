/* Camera and motion stay on the device. The live track request uses a coarse GPS cell. */
(() => {
  const el = id => document.getElementById("spotter-" + id);
  const panel = el("panel"), toggle = el("toggle"), video = el("video"), status = el("status"), results = el("results");
  let stream, direction, request, map, generation = 0, selection = 0, openingCamera = false;
  const angle = n => (n + 360) % 360;
  const difference = (a,b) => Math.abs((a - b + 540) % 360 - 180);
  const feet = m => Math.round(m / .3048).toLocaleString() + " ft";
  const degrees = n => Math.round(n) % 360 + "°";
  const categories = {A1:"Light aircraft",A2:"Small aircraft",A3:"Large aircraft",A4:"High-vortex aircraft",A5:"Heavy aircraft",A6:"High-performance aircraft",A7:"Rotorcraft",B1:"Glider",B2:"Lighter-than-air aircraft",B3:"Parachutist",B4:"Ultralight"};
  function orient(event) {
    if (!stream || !Number.isFinite(event.beta) || !Number.isFinite(event.gamma)) return;
    const beta = toRad(event.beta), gamma = toRad(event.gamma);
    const east = -Math.sin(gamma), north = Math.sin(beta) * Math.cos(gamma);
    const up = -Math.cos(beta) * Math.cos(gamma);
    const horizontal = Math.hypot(east,north);
    if (horizontal < .2) {
      direction = null;
      el("direction").textContent = "Camera is pointed nearly vertical. Compare nearby tracks on the map.";
      return;
    }
    const offset = toDeg(Math.atan2(east,north));
    const apple = Number.isFinite(event.webkitCompassHeading) && event.webkitCompassAccuracy >= 0 && event.webkitCompassAccuracy <= 35;
    const heading = apple ? event.webkitCompassHeading : event.absolute && Number.isFinite(event.alpha) ? -event.alpha : null;
    if (heading === null) return;
    direction = {bearing:angle(heading + offset), pitch:toDeg(Math.atan2(up,horizontal)), at:Date.now()};
    el("direction").textContent = "Camera heading ≈ " + degrees(direction.bearing) + " · tilt " + Math.round(direction.pitch) + "°";
  }
  function stopCamera() {
    stream?.getTracks().forEach(track => track.stop());
    stream = null;
    video.srcObject = null;
    direction = null;
    window.removeEventListener("deviceorientationabsolute",orient);
    window.removeEventListener("deviceorientation",orient);
    el("view").hidden = true;
    el("camera").textContent = "Enable camera & direction";
    el("direction").textContent = "";
  }
  function clearMap() {
    map?.remove();
    map = null;
    el("map").hidden = true;
  }
  window.closeAircraftSpotter = () => {
    if (panel.hidden) return;
    generation++;
    selection++;
    request?.abort();
    request = null;
    stopCamera();
    clearMap();
    results.replaceChildren();
    panel.hidden = true;
    document.getElementById("neardyn").hidden = false;
    toggle.setAttribute("aria-expanded","false");
    el("identify").disabled = false;
  };
  toggle.onclick = () => {
    if (!panel.hidden) { window.closeAircraftSpotter(); return; }
    panel.hidden = false;
    document.getElementById("neardyn").hidden = true;
    toggle.setAttribute("aria-expanded","true");
    status.textContent = "Center an aircraft and tap Identify aircraft, or use GPS alone to list nearby tracks.";
    el("title").focus();
  };
  document.querySelector(".nearnav").addEventListener("click", event => {
    if (event.target.closest("a")) window.closeAircraftSpotter();
  });
  window.addEventListener("pagehide",window.closeAircraftSpotter);
  document.addEventListener("visibilitychange",() => { if (document.hidden) stopCamera(); });
  el("camera").onclick = async () => {
    if (stream) { stopCamera(); return; }
    if (openingCamera) return;
    openingCamera = true;
    const session = generation;
    const current = () => session === generation && !document.hidden;
    const sensor = window.DeviceOrientationEvent;
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error("camera unavailable");
      const permission = typeof sensor?.requestPermission === "function" ? sensor.requestPermission().catch(() => "denied") : Promise.resolve("granted");
      const granted = await permission;
      if (!current()) return;
      const camera = await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:"environment"}}, audio:false});
      if (!current()) { camera.getTracks().forEach(track => track.stop()); return; }
      stream = camera;
      video.srcObject = camera;
      el("view").hidden = false;
      el("camera").textContent = "Turn camera off";
      el("direction").textContent = granted === "granted" ? "Waiting for an absolute compass heading…" : "Motion access unavailable. GPS search is available.";
      if (granted === "granted") {
        window.addEventListener("deviceorientationabsolute",orient);
        window.addEventListener("deviceorientation",orient);
      }
    } catch {
      if (current()) el("direction").textContent = "Camera unavailable. You can still search nearby tracks using GPS.";
    } finally { openingCamera = false; }
  };
  function locate() {
    return new Promise((resolve,reject) => {
      if (!navigator.geolocation) return reject(new Error("GPS unavailable on this device."));
      navigator.geolocation.getCurrentPosition(p => resolve(p.coords),
        () => reject(new Error("GPS fix unavailable. Allow location access and try again.")),
        {enableHighAccuracy:true, timeout:12000, maximumAge:10000});
    });
  }
  function showMap(gps,tracks) {
    if (!window.L || !tracks.length) return;
    clearMap();
    el("map").hidden = false;
    const here = [gps.latitude,gps.longitude];
    map = L.map(el("map"),{scrollWheelZoom:false});
    L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}",
      {maxZoom:19,attribution:"Tiles © Esri"}).addTo(map);
    L.circleMarker(here,{color:"#1183b7",radius:8}).addTo(map).bindTooltip("You");
    for (const track of tracks) {
      const point = [track.lat,track.lon];
      L.polyline([here,point],{color:"#468ccb",dashArray:"4 6"}).addTo(map);
      L.circleMarker(point,{color:"#b86116",radius:7}).addTo(map).bindTooltip(esc(track.call || track.id));
    }
    map.fitBounds([here,...tracks.map(t=>[t.lat,t.lon])],{padding:[32,32],maxZoom:13});
  }
  async function showTrack(track,gps) {
    const pick = ++selection;
    document.getElementById("spotter-details")?.remove();
    const details = document.createElement("div");
    details.id = "spotter-details";
    details.innerHTML = `<h3>${esc(track.call || track.id)} <small>· ICAO24 ${esc(track.id)}</small></h3>
      <p>${esc([track.model,categories[track.category]].filter(Boolean).join(" · ") || "Aircraft type unavailable")}</p>
      <p>${track.distance.toFixed(1)} mi away · ${degrees(track.bearing)} true · Position reported ${new Date(track.seen*1000).toLocaleTimeString()}</p>
      <p>${Number.isFinite(track.speed)?Math.round(track.speed*1.94384)+" kt groundspeed":"Groundspeed unavailable"} · ${Number.isFinite(track.track)?degrees(track.track)+" true course":"Course unavailable"}</p>
      <div class="spotter-alt"><div>Estimated MSL<strong data-msl>Unavailable</strong></div><div>Estimated AGL<strong data-agl>Unavailable</strong></div>
      <div>Pressure altitude<strong>${Number.isFinite(track.pressure)?feet(track.pressure):"Unavailable"}</strong></div></div>`;
    results.append(details);
    showMap(gps,[track]);
    if (!Number.isFinite(track.geometric)) return;
    const msl = details.querySelector("[data-msl]"), agl = details.querySelector("[data-agl]");
    msl.textContent = agl.textContent = "Checking…";
    try {
      const q = new URLSearchParams({lat:track.lat.toFixed(4),lon:track.lon.toFixed(4)});
      const reply = await fetch("/api/spotter-height?" + q,{signal:AbortSignal.timeout(11000)});
      if (!reply.ok) throw new Error("height unavailable");
      const {geoidM,groundM} = await reply.json();
      if (pick !== selection) return;
      if (!Number.isFinite(geoidM)) throw new Error("geoid unavailable");
      const sea = track.geometric - geoidM;
      msl.textContent = feet(sea);
      agl.textContent = Number.isFinite(groundM) && sea >= groundM ? feet(sea-groundM) : "Unavailable";
      const note = document.createElement("p");
      note.className = "muted";
      note.textContent = "MSL estimated from adsb.lol geometric altitude with NOAA GEOID18. AGL uses USGS terrain below the aircraft.";
      details.append(note);
    } catch {
      if (pick === selection) msl.textContent = agl.textContent = "Unavailable";
    }
  }
  el("identify").onclick = async () => {
    const session = generation;
    const aim = direction && Date.now() - direction.at < 2000 ? direction : null;
    selection++;
    const controller = new AbortController();
    request = controller;
    el("identify").disabled = true;
    status.textContent = "Getting your GPS position…";
    results.replaceChildren();
    clearMap();
    try {
      const gps = await locate();
      if (session !== generation) return;
      status.textContent = "Checking nearby aircraft tracks…";
      const q = new URLSearchParams({row:Math.floor(gps.latitude*4),col:Math.floor(gps.longitude*4)});
      const reply = await fetch("/api/spotter?" + q,{signal:AbortSignal.any([controller.signal,AbortSignal.timeout(29000)])});
      const body = await reply.json();
      if (session !== generation) return;
      if (!reply.ok) throw new Error(body.error || "Live aircraft lookup unavailable.");
      const now = Date.now()/1000;
      const tracks = body.tracks.filter(t => now-t.seen <= 30).map(t => {
        const distance = distMi(gps.latitude,gps.longitude,t.lat,t.lon);
        const azimuth = bearing(gps.latitude,gps.longitude,t.lat,t.lon);
        const pitch = Number.isFinite(gps.altitude) && Number.isFinite(t.geometric)
          ? toDeg(Math.atan2(t.geometric-gps.altitude,distance*1609.344)) : null;
        return {...t,distance,bearing:azimuth,error:aim ? difference(aim.bearing,azimuth) : 0,
          pitchError:aim && pitch !== null ? Math.abs(pitch-aim.pitch) : null};
      }).filter(t => t.distance <= 18);
      const aimed = aim && gps.accuracy <= 100;
      const matches = aimed ? tracks.filter(t => t.error <= 22 && (t.pitchError === null || t.pitchError <= 12)) : [];
      const displayed = (matches.length ? matches.sort((a,b)=>a.error-b.error) : tracks.sort((a,b)=>a.distance-b.distance)).slice(0,8);
      const likely = matches.length === 1 && matches[0].error <= 12 && (matches[0].pitchError ?? 99) <= 8;
      status.textContent = likely ? "Likely camera match. Cross-check its position and direction on the map." :
        matches.length ? "Possible camera matches. Compare the map and select an aircraft." :
        displayed.length ? "Nearby GPS tracks. Camera alignment could not establish a match." : "No recent aircraft tracks found nearby.";
      if (likely) { await showTrack(matches[0],gps); return; }
      for (const track of displayed) {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = (track.call || track.id) + " · " + track.distance.toFixed(1) + " mi · " + degrees(track.bearing) + " true";
        button.onclick = () => { void showTrack(track,gps); };
        results.append(button);
      }
      showMap(gps,displayed);
    } catch (error) {
      if (session === generation) status.textContent = error.message || "Aircraft lookup failed.";
    } finally {
      if (session === generation) { el("identify").disabled = false; request = null; }
    }
  };
})();
