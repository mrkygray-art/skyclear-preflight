/* ---- "How to use SkyClear" help page (Ky's Task 2, 2026-12-04) ----
   Opened from the "?" button next to the status chip (every tab), route #help, sections #help:flights|location|area|profile|devices|reading.
   Static text + real screenshots in /help/*.webp with numbered callouts. Callout positions come from HELP_SPOTS
   (src/data/help_spots.json, written by the screenshot script tmp/skyclear-check/helpshots.js). Re-shoot when the screens change. */
const HELP_NAV=[["flights","Add flights"],["location","GPS or manual entry"],["area","Draw your flight area"],["profile","Pilot & aircraft info"],["devices","Move or back up your details"],["reading","Read Pre-flight, Weather & Near You"]];
let HELP_FROM="#preflight";
function helpFig(name,alt,items){
  const s=(typeof HELP_SPOTS!=="undefined"&&HELP_SPOTS[name])||{w:390,h:600,spots:[]};
  return `<figure class="hfig"><div class="hshot"><img src="/help/${name}.webp" width="${s.w}" height="${s.h}" alt="${esc(alt)}" loading="lazy">${s.spots.map(([n,x,y])=>`<span class="hpin" style="left:${x}%;top:${y}%" aria-hidden="true">${n}</span>`).join("")}</div>
   <figcaption><ol class="hlist">${items.map(t=>`<li>${t}</li>`).join("")}</ol></figcaption></figure>`;
}
const helpBox=(k,t,d)=>`<div class="hstat b-${k}"><b>${t}</b><span>${d}</span></div>`;
function helpHTML(){
  return `<div class="help">
  <div class="hhead"><button type="button" class="hback" id="helpback">← Back</button><h1 id="helptitle">How to use SkyClear</h1>
   <p class="hlead">Six short guides. Tap one to jump there.</p>
   <nav class="hchips" aria-label="Help sections">${HELP_NAV.map(([k,l],i)=>`<a href="#help:${k}" data-help="${k}"><span class="hnum">${i+1}</span>${esc(l)}</a>`).join("")}</nav></div>
  <p class="hdisc"><b>Planning aid only.</b> SkyClear is not an FAA authorization. You, the pilot, are responsible for the flight. Check the official FAA sources before you fly.</p>

  <div class="hcard hmap"><h3>The seven tabs</h3><ul>
   <li><b>Pre-flight:</b> The Flight Readiness Summary shows the latest checks and outstanding actions below the flight controls. Open Decision details for the full explanation and chart references. Use my GPS or an address, the flight date and time (with a <b>Now</b> button), the map, your GO / HOLD / NO-GO status, flight area, airspace, altitude and chart.</li>
   <li><b>Pilot &amp; LAANC:</b> your pilot and aircraft details, the checklist, your LAANC request and links to Aloft Air Control and AirHub Portal.</li>
   <li><b>Flights:</b> add, copy, remove and re-check flights, and switch between them. It also holds the <b>Pre-flight record</b> and the AirHub <b>record summary</b> of the selected flight, with <b>Save as PDF</b> for your records.</li>
   <li><b>Weather:</b> the weather reports and forecast for your spot.</li>
   <li><b>Near You:</b> where you are standing, what is around you, nearby towers and the California TFR list. For reference: these never change your status.</li>
   <li><b>Requirements:</b> what you need to fly legally.</li>
   <li><b>Resources:</b> official FAA links, where SkyClear gets its data, and the step-by-step LAANC provider guides (cost, apps, support).</li></ul></div>

  <section class="hsec" id="help-flights" aria-labelledby="hh-flights"><h2 id="hh-flights"><span class="hnum">1</span>Add flights</h2>
   <p class="hsum">Plan one flight or a whole week. <b>Each flight has its own</b> place, time, flight type, altitude, drone, checklist, LAANC request and go / no-go status. Your pilot details are shared by all of them.</p>
   ${helpFig("flights","The flight list on the Flights tab",[
    "<b>Today · Week · Archive.</b> Today lists today's flights; Week lists the next 7 days and later. The number is how many flights are in each list. Below the list is the <b>Pre-flight record</b> of the selected flight.",
    "<b>Record.</b> Shows that flight's Pre-flight record below the list, even for flights in the Archive. <b>Save as PDF</b> keeps a copy.",
    "<b>Re-check.</b> Each flight shows when it was last checked. After an hour it turns <b>STALE</b> because weather, TFRs and LAANC change. Re-check runs every check again for that flight.",
    "<b>Duplicate.</b> Pick a new date and time and tap <b>Make the copy</b>. Same place, drone, altitude and purpose; the checklist, authorization and status start fresh.",
    "<b>Remove.</b> The flight moves to the Archive. Tap <b>Undo</b> within 10 seconds, or <b>Restore</b> it from the Archive later. Nothing is deleted unless you tap <b>Delete for good</b>."])}
   <p class="htip"><b>To add a flight</b>, tap <b>New flight</b> on the Pre-flight tab (next to the date and time). It starts at the same place with the same drone; set its address, client, date and time, then tap <b>Save flight</b>. Altitude and flight type are in the LAANC request on the Pilot &amp; LAANC tab.</p>
   <h3 class="hsub">The Pre-flight record and PDF</h3>
   <p class="hsum">Every check of a flight saves a record: status, pilot, aircraft, position, every check result, weather, data times and a fingerprint. Under the flight list on the <b>Flights</b> tab:</p>
   <ul class="hlist2"><li>The <b>open flight</b> shows its live record. Tap <b>Record</b> on any other flight, even one in the Archive, to see the record from its last check. A flight that was never checked has no record yet.</li>
   <li><b>Save as PDF</b> opens your print window: pick <b>Save as PDF</b> as the printer. The PDF has the record only. <b>Copy record text</b> and <b>Copy summary</b> (for the AirHub Portal) copy it as text.</li>
   <li>An old record shows the weather and TFRs <b>as they were at that check</b>. After an hour it is marked STALE: re-check before you fly.</li></ul>
   <p class="htip">Tap a flight in the list to open it. The whole app (map, status, checklist, LAANC) switches to that flight, and its name, date, time and address show under the tabs on every page (<b>Open flight</b>). <b>Change flight</b> takes you back to this list.</p>
  </section>

  <section class="hsec" id="help-location" aria-labelledby="hh-location"><h2 id="hh-location"><span class="hnum">2</span>GPS or manual entry</h2>
   <div class="hpair"><div class="hcard"><h3>Use my GPS</h3><p><b>Where you are standing right now.</b> Best at the launch site, on the day.</p><ul><li>Your phone asks to share your location. Allow it.</li><li>A GPS fix over 5 minutes old is a <b>no-go</b>. Tap Use my GPS again at the launch point.</li></ul></div>
    <div class="hcard"><h3>Manual entry</h3><p><b>For planning ahead</b>, from home or the office, or when GPS isn't available.</p><ul><li>Project address, a preset, latitude and longitude, or a pin on the map.</li><li>Before you launch, switch to GPS at the site.</li></ul></div></div>
   ${helpFig("location","The location bar on the Pre-flight tab",[
    "<b>Use my GPS.</b> Your exact spot now.",
    "<b>Project Address.</b> Type a street, city or place name and tap <b>Find</b>. <b>Client name</b> next to it is optional and is saved with the flight.",
    "<b>Preset.</b> Ready-made spots at Los Angeles-area airports (LAX, Santa Monica, Van Nuys and more).",
    "<b>Latitude and longitude.</b> Type exact numbers and tap <b>Go</b>.",
    "<b>Clear.</b> Start a blank pre-flight without deleting saved flights. Choose a location and tap Save flight to add it. Clear replaces your unsaved draft.",
    "<b>Flight date and time.</b> When you plan to fly. <b>New flight</b> starts another flight; <b>Save flight</b> saves this one (place, date and time, flight area). Both show up on the Flights tab."])}
   ${helpFig("map","The map with its buttons",[
    "<b>Drop pin.</b> Tap it, tap the map where you'll launch, then tap <b>Confirm pin</b>.",
    "<b>Check TFRs.</b> Nearby restrictions are checked automatically for upcoming and active flights. Under Airspace, use Check TFRs to check again. Matching results are reused for up to five minutes. For an ended flight, set a new time or use Now. Use Clear first to keep an older flight unchanged.",
    "<b>TFRs</b> switches the flight restriction areas on and off.",
    "<b>Obstacles</b> switches the towers and buildings on and off.",
    "<b>The map.</b> Pinch or use + / − to zoom. Tap your pin or a TFR for details. <b>Draw flight area</b> is explained in <a href=\"#help:area\" data-help=\"area\">guide 3</a>."])}
  </section>

  <section class="hsec" id="help-area" aria-labelledby="hh-area"><h2 id="hh-area"><span class="hnum">3</span>Draw your flight area</h2>
   <p class="hsum">Show <b>where the drone will fly</b>, not just where you launch. SkyClear measures the area, lists its corners, and checks it against TFRs, the LAANC ceiling grid and FAA obstacles. <b>Optional</b>: skip it and everything works as before.</p>
   ${helpFig("areadraw","Drawing a flight area on the map",[
    "<b>Draw flight area</b> above the map opens the drawing tools. Tap <b>Done drawing</b> when you're finished.",
    "<b>Pick a shape.</b> Circle, Square, Rectangle or Octagon: press on the map and drag outward. Polygon: tap each corner, then tap the first corner (or <b>Finish shape</b>) to close it. <b>Undo</b> steps back; <b>Clear</b> removes the area.",
    "<b>Corners.</b> Drag one to move it. Tap one to delete it (an area needs at least 3).",
    "<b>+ dots</b> sit halfway along each side. Tap one to add a corner there.",
    "<b>✥ Move</b> drags the whole area.",
    "<b>↻ Turn</b> rotates it around its center."])}
   <p class="htip">Have exact numbers? Open <b>Type coordinates instead</b> under the shape buttons: a circle's center and radius in feet, or one corner per line as latitude, longitude. A shape whose sides cross each other can't be used; SkyClear says so in red.</p>
   ${helpFig("areainfo","The Flight area section on Pre-flight",[
    "<b>The numbers.</b> Shape, center, corner count, size in acres and square feet, and the distance around it. An amber note appears if the area is over 640 acres or reaches more than a mile from your launch point: hard to keep a small drone in sight.",
    "<b>Terrain and grid ceilings.</b> Draw an area and look below the map. The colored cells show grid ceilings in feet AGL. Check terrain sends one batch of up to 25 sample locations to Open Topo Data. Select a point to compare the grid with the estimated height above ground if you hold a constant altitude above launch. Red rings identify possible grid exceedances or ground contact. Samples can miss terrain changes and obstacles.",
    "<b>Area checks.</b> Any TFR that overlaps the area, the lowest LAANC ceiling anywhere inside it, and FAA obstacles inside it.",
    "<b>Area grid limit.</b> The lowest ceiling the area touches, so the whole flight stays under it.",
    "<b>Buttons.</b> <b>Copy coordinates</b> as text; <b>Export GeoJSON</b> for other mapping apps; <b>Use in LAANC request</b> fills in the request on Pilot &amp; LAANC (it <b>never sends anything</b>: you still file it with your LAANC app).",
    "<b>Corners.</b> Every corner to 6 decimal places. A circle also lists 32 points around its edge."])}
   <p class="htip"><b>Advice only.</b> The area checks never change the go / no-go status. That still comes from your launch point.</p>
   <h3 class="hsub" id="help-area-rec">Where your flight area is recorded</h3>
   <p class="hsum">Draw it once. SkyClear saves it <b>right away</b>, with no Save button, and puts it everywhere the flight is written down:</p>
   <div class="hcard hwhat"><ol class="hlist">
    <li><b>With the flight, on this device.</b> Each flight keeps its own area. Open another flight from the list on the Flights tab and its area comes up instead. <b>Duplicate</b> copies the area to the new flight; <b>Remove</b> keeps it in the Archive.</li>
    <li><b>Pre-flight, Flight area section</b> (the <b>Area</b> link in the section bar): the size, checks and every corner. Tap <b>Editing on the map</b> to change it.</li>
    <li><b>Pilot &amp; LAANC, LAANC request:</b> a <b>Flight area</b> row with a <b>See boundary</b> link. <b>Copy request details</b> adds every corner.</li>
    <li><b>Pre-flight record</b> (Flights tab): a <b>Flight area</b> line (picture below). <b>Copy record text</b> and <b>Save as PDF</b> include it.</li>
    <li><b>Pre-flight record summary</b> for the AirHub Portal: a <b>FLIGHT AREA</b> part with the corners, or a circle's center and radius (picture below).</li>
    <li><b>Your own copies:</b> <b>Copy coordinates</b> puts the corners on the clipboard; <b>Export GeoJSON</b> saves a <code>.geojson</code> file to your Downloads that Google Earth and most mapping apps can open.</li></ol></div>
   ${helpFig("arearec","The Flight area line on the pre-flight record",[
    "<b>Flight area</b> on the record: shape, corners, acres, center and perimeter."])}
   ${helpFig("areasum","The Pre-flight record summary with the flight area",[
    "<b>Pre-flight record summary.</b> On the Flights tab, under the record, where LAANC is needed.",
    "<b>FLIGHT AREA</b> sits after GPS: the shape, size and every corner to 6 decimals (a circle gives its center and radius).",
    "<b>Copy summary</b>, then paste it into the AirHub Portal's description box."])}
   <div class="hpair"><div class="hcard"><h3>Stays on this device</h3><p>The area is never sent to a SkyClear server or to the FAA. It leaves the device only when you copy it, export it or paste it into your LAANC app yourself.</p></div>
    <div class="hcard"><h3>Not copied to other devices</h3><p><b>Copy to another device</b> and <b>Save to a file</b> move your pilot and drone details, not flights. Draw the area on the device you'll fly with, or use <b>Export GeoJSON</b>.</p></div></div>
  </section>

  <section class="hsec" id="help-profile" aria-labelledby="hh-profile"><h2 id="hh-profile"><span class="hnum">4</span>Add your pilot and aircraft info</h2>
   <p class="hsum">Fill it in <b>once</b> on the <a href="#pilot" data-tab="pilot">Pilot &amp; LAANC</a> tab. It's saved <b>on this device only</b>: never sent to a server, no account.</p>
   ${helpFig("pilot","The Pilot & LAANC tab",[
    "<b>Pilot.</b> Name, certificate number (Part 107 or TRUST), certificate issued and last recurrent training dates, phone, email (optional). They go into your pre-flight record and LAANC request.",
    "<b>Aircraft.</b> Search or pick maker, model and configuration, or add one by hand from its manual. Add the FAA registration number and expiry. The drone's wind and temperature limits are checked against the weather.",
    "<b>Remote ID.</b> How the drone broadcasts (built in, module, or an FRIA site) and its serial or session ID. Saved with each drone.",
    "<b>Pre-flight checklist.</b> 18 items to confirm for every flight. Each flight keeps its own ticks."])}
   <p class="htip">Using SkyClear on a phone <b>and</b> a computer? The buttons above the Pilot section copy your details across. See <a href="#help:devices" data-help="devices">Move or back up your details</a>.</p>
  </section>

  <section class="hsec" id="help-devices" aria-labelledby="hh-devices"><h2 id="hh-devices"><span class="hnum">5</span>Move or back up your details</h2>
   <p class="hsum">Each phone, computer and installed app keeps <b>its own copy</b> of your details. They don't sync. Use these buttons to copy your details from one to another, or to keep a backup.</p>
   <div class="hcard hwhat"><p><b>What moves:</b> pilot details, each drone's registration and Remote ID, and aircraft you added by hand.</p><p><b>What doesn't:</b> flights, checklists and LAANC requests. Plan those on the device you'll fly with.</p></div>
   ${helpFig("devices","The four buttons above the Pilot section",[
    "<b>Copy to another device (QR).</b> Shows a code with your details. Scan it with the other phone or computer.",
    "<b>Save to a file.</b> Downloads your details as a file (skyclear-profile-date.json) to keep on your phone or computer.",
    "<b>Import from another device.</b> Brings details in: scan the code, paste the link, or open a saved file.",
    "<b>Clear saved info.</b> Removes your pilot details, drone numbers and hand-added aircraft from this device. Your flights stay."])}
   <h3 class="hsub">Which one to use</h3>
   <div class="hrecipes">
    <div class="hcard"><h3>Computer to phone</h3><ol><li>On the computer: <b>Copy to another device (QR)</b>.</li><li>Phone <b>browser</b>: scan the code with the camera and tap the link.</li><li>Phone <b>installed app</b>: open the app, tap <b>Import from another device</b>, then <b>Scan with camera</b> (Android) or paste the link (iPhone: scan with the Camera app, press and hold the link, Copy Link).</li><li>Check the preview and tap <b>Import</b>.</li></ol></div>
    <div class="hcard"><h3>Back up, then clear</h3><ol><li><b>Save to a file</b>. Note where it goes (Downloads, or the Files app on iPhone).</li><li><b>Clear saved info</b> when you're done on this device, for example a shared or work computer.</li><li>Later: <b>Import from another device</b>, then <b>Open a saved file</b>.</li></ol></div>
    <div class="hcard"><h3>Changed something?</h3><p>Copies don't update each other. After you change your details or add a drone, copy again (QR or a new file) to the other device.</p></div>
   </div>
   ${helpFig("import","The Import from another device box",[
    "<b>Paste the link</b> from the code and tap <b>Open</b>. Works on every phone, including iPhone.",
    "<b>Paste from clipboard</b> does the same in one tap.",
    "<b>Open a saved file</b> made with Save to a file. (On Android, a <b>Scan with camera</b> button shows above these.)"])}
   <div class="hpair"><div class="hcard"><h3>Safe to try</h3><p>Nothing is saved until you tap <b>Import</b>. The preview shows only the last digits of your numbers. Changed your mind? Tap <b>Undo</b> right after importing.</p></div>
    <div class="hcard"><h3>Keep it private</h3><p>The code and the file hold your name, certificate, phone, email and drone numbers. Don't post a screenshot of the code, and don't email or share the file. Your details never go to a SkyClear server.</p></div></div>
  </section>

  <section class="hsec" id="help-reading" aria-labelledby="hh-reading"><h2 id="hh-reading"><span class="hnum">6</span>Read the Pre-flight, Weather and Near You tabs</h2>
   <h3 class="hsub">The status</h3>
   <div class="hstats">
    ${helpBox("go","Go","Every check passed and you confirmed every checklist item.")}
    ${helpBox("warn","Go with cautions","OK to fly, but read the cautions (for example gusty wind or a TFR nearby).")}
    ${helpBox("info","Incomplete","Checklist items are still left. Finish them on Pilot &amp; LAANC.")}
    ${helpBox("hold","Hold","FAA permission is needed first. Get LAANC and enter the number.")}
    ${helpBox("stop","No-go","Something blocks the flight. The banner says what.")}</div>
   ${helpFig("status","The status banner and altitude line on Pre-flight",[
    "<b>Status</b>, with what to do and why. When there's something to fix, a button takes you there.",
    "<b>Standard LAANC request.</b> The estimate uses the lower of your planned altitude, the grid limit and any lower entered approval. Provisional estimates need review. Check FAA notices and your actual authorization before flying. Further Coordination does not raise this estimate.",
    "<b>Request limit.</b> SkyClear caps the requested altitude at the lowest ceiling for the pin and drawn area. For a higher Part 107 request, select Further Coordination and enter the altitude. FAA review is required. Changing the pin or area resets this choice.",
    "<b>Planning limit.</b> SkyClear’s estimate at the launch point. Check your whole flight area and follow the altitude in your authorization.",
    "<b>Grid ceiling at pin.</b> The saved FAA map value in feet above ground at the pin. It does not grant permission to fly. Zero means no automatic LAANC approval.",
    "<b>Equals.</b> The same height above sea level (MSL), the way charts show it.",
    "<b>Ground here.</b> USGS estimates ground height at the pin. If that lookup fails, SkyClear tries Open Topo Data once and labels the backup result. Add 58 ft of ground elevation to a 200 ft AGL request for 258 ft MSL at that pin. Terrain can change across the flight area. Enter AGL in your LAANC app.",
    "<b>Authorization.</b> <b>LAANC needed</b> in controlled airspace near airports, until you enter an approved LAANC number. <b>None needed</b> elsewhere."])}
   <div class="hpair"><div class="hcard"><h3><span class="hico hico-tfr" aria-hidden="true"></span>TFRs</h3><p>Temporary flight restrictions: areas closed for a while (VIP visits, fires, stadium events). Inside an active one is <b>no-go</b>; within 5 miles is a caution. Red within 5 mi, orange to 10 mi, dotted = not active during your flight.</p></div>
    <div class="hcard"><h3><span class="hico hico-obs" aria-hidden="true"></span>Obstacles</h3><p>Towers, buildings, poles and wind turbines from the FAA list, drawn as triangles. Tap one for its height and distance. Trees and most cranes aren't in it. A note only: they never change the status.</p></div></div>
   <h3 class="hsub">The Weather tab</h3>
   <p><b>Best Time to Fly</b> compares daylight windows for your flight duration using a nearby airport forecast already loaded by SkyClear. The top pick appears in Flight Readiness Summary. The Weather tab shows up to three options in your device time zone. Forecasts older than eight hours and weather downloads older than one hour are excluded. Check your authorization and TFRs separately for a new time.</p>
   ${helpFig("weather","The Weather tab",[
    "<b>Stations.</b> The 3 nearest weather stations and how far they are. Tap one to see its report.",
    "<b>Observed at.</b> Where and when. Over 75 minutes old is <b>STALE</b>; over 2 hours is <b>OLD</b>.",
    "<b>Wind.</b> The arrow starts where the wind comes from. Speed and gusts are next to it.",
    "<b>The numbers:</b> visibility, cloud ceiling, temperature, dew point, altimeter (air pressure) and the flight category (VFR, MVFR, IFR, LIFR).",
    "<b>Raw METAR</b>, the original report. A plain-English reading is just above it."])}
   <h3 class="hsub">The Near You tab</h3>
   <p class="hsum">Reference only, so it never changes your status. <b>Where you are standing</b> shows your position and ground height. <b>Around you</b> lists airports and airspace within your search radius. <b>Nearby towers</b> shows the 3 nearest towers and frequencies. <b>California TFRs</b> loads the statewide list when you tap Check California TFRs. Tap a name in the row at the top to jump to it.</p>
   <p class="htip">Need to ask for LAANC? Open <b>Pilot &amp; LAANC</b> and tap Aloft Air Control or AirHub Portal. For costs, phone apps, support and the step-by-step guide, open <a href="#resources:guides" data-goto="res:guides">Resources</a>.</p>
   <p class="htip">Further down: the <b>forecast (TAF)</b> for your planned flight time, an <b>outbound heading</b> tool for headwind and tailwind, and the full report line by line. The Weather tab is for reading; the weather checks on the Pre-flight tab are what count toward the status.</p>
  </section>
  <p class="hdisc"><b>Planning aid only.</b> SkyClear is not an FAA authorization. You, the pilot, are responsible for the flight.</p>
  <p class="hend"><button type="button" class="hback" id="helpback2">← Back to SkyClear</button></p>
 </div>`;
}
function helpInit(){const v=$("#view-help");if(v)v.innerHTML=helpHTML()}
function helpOpen(){if(parseHash(location.hash).tab!=="help")HELP_FROM=location.hash||"#preflight";location.hash="#help"}
function helpBack(){const to=HELP_FROM&&parseHash(HELP_FROM).tab!=="help"?HELP_FROM:"#preflight";location.hash=to}
document.addEventListener("click",e=>{
  if(e.target.closest("#helpbtn")){e.preventDefault();if(parseHash(location.hash).tab==="help")helpBack();else helpOpen();return}
  if(e.target.closest("#helpback,#helpback2")){e.preventDefault();helpBack();return}
  const a=e.target.closest("[data-help]");if(a){e.preventDefault();const h="#help:"+a.dataset.help;if(location.hash===h)showTab();else location.hash=h}
});
document.addEventListener("keydown",e=>{if(e.key==="Escape"&&parseHash(location.hash).tab==="help"&&!document.querySelector("dialog[open]"))helpBack()});
