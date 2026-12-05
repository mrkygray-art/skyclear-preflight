/* ---- "How to use SkyClear" help page (Ky's Task 2, 2026-12-04) ----
   Opened from the "?" button next to the status chip (every tab), route #help, sections #help:flights|location|profile|reading.
   Static text + real screenshots in /help/*.webp with numbered callouts. Callout positions come from HELP_SPOTS
   (src/data/help_spots.json, written by the screenshot script tmp/skyclear-check/helpshots.js). Re-shoot when the screens change. */
const HELP_NAV=[["flights","Add flights"],["location","GPS or manual entry"],["profile","Pilot & aircraft info"],["reading","Read Pre-flight & Weather"]];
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
   <p class="hlead">Four short guides. Tap one to jump there.</p>
   <nav class="hchips" aria-label="Help sections">${HELP_NAV.map(([k,l],i)=>`<a href="#help:${k}" data-help="${k}"><span class="hnum">${i+1}</span>${esc(l)}</a>`).join("")}</nav></div>
  <p class="hdisc"><b>Planning aid only.</b> SkyClear is not an FAA authorization. You, the pilot, are responsible for the flight. Check the official FAA sources before you fly.</p>

  <section class="hsec" id="help-flights" aria-labelledby="hh-flights"><h2 id="hh-flights"><span class="hnum">1</span>Add flights</h2>
   <p class="hsum">Plan one flight or a whole week. <b>Each flight has its own</b> place, time, flight type, altitude, drone, checklist, LAANC request and go / no-go status. Your pilot details are shared by all of them.</p>
   ${helpFig("flights","The Flights panel, opened from the flight bar",[
    "<b>Flight bar.</b> At the top of every tab: the open flight, its time and its status. Tap it to open or close the Flights panel.",
    "<b>+ Add flight.</b> A new flight at the same place with the same drone. Change its name, time, type and altitude right here.",
    "<b>Duplicate this flight.</b> Pick a new date and time and tap <b>Make the copy</b>. Same place, drone, altitude and purpose; the checklist, authorization and status start fresh.",
    "<b>Remove this flight.</b> It moves to the Archive. Tap <b>Undo</b> within 10 seconds, or <b>Restore</b> it from the Archive later. Nothing is deleted unless you tap <b>Delete for good</b>.",
    "<b>Today · Week · Archive.</b> Week lists only the days that have flights. The number is how many flights are in each list.",
    "<b>Re-check.</b> Each flight shows when it was last checked. After an hour it turns <b>STALE</b> because weather, TFRs and LAANC change. Re-check runs every check again for that flight."])}
   <p class="htip">Tap a flight in the list to open it. The whole app (map, status, checklist, LAANC) switches to that flight.</p>
  </section>

  <section class="hsec" id="help-location" aria-labelledby="hh-location"><h2 id="hh-location"><span class="hnum">2</span>GPS or manual entry</h2>
   <div class="hpair"><div class="hcard"><h3>Use my GPS</h3><p><b>Where you are standing right now.</b> Best at the launch site, on the day.</p><ul><li>Your phone asks to share your location. Allow it.</li><li>A GPS fix over 5 minutes old is a <b>no-go</b>. Tap Use my GPS again at the launch point.</li></ul></div>
    <div class="hcard"><h3>Manual entry</h3><p><b>For planning ahead</b>, from home or the office, or when GPS isn't available.</p><ul><li>Address or place, a preset, latitude and longitude, or a pin on the map.</li><li>Before you launch, switch to GPS at the site.</li></ul></div></div>
   ${helpFig("location","The location bar on the Pre-flight tab",[
    "<b>Use my GPS.</b> Your exact spot now.",
    "<b>Address or place.</b> Type a street, city or place name and tap <b>Find</b>.",
    "<b>Preset.</b> Ready-made spots at Los Angeles-area airports (LAX, Santa Monica, Van Nuys and more).",
    "<b>Latitude and longitude.</b> Type exact numbers and tap <b>Go</b>."])}
   ${helpFig("map","The map with its buttons",[
    "<b>Drop pin.</b> Tap it, tap the map where you'll launch, then tap <b>Confirm pin</b>.",
    "<b>TFRs</b> switches the flight restriction areas on and off.",
    "<b>Obstacles</b> switches the towers and buildings on and off.",
    "<b>The map.</b> Pinch or use + / − to zoom. Tap your pin or a TFR for details."])}
  </section>

  <section class="hsec" id="help-profile" aria-labelledby="hh-profile"><h2 id="hh-profile"><span class="hnum">3</span>Add your pilot and aircraft info</h2>
   <p class="hsum">Fill it in <b>once</b> on the <a href="#pilot" data-tab="pilot">Pilot &amp; LAANC</a> tab. It's saved <b>on this device only</b>: never sent to a server, no account.</p>
   ${helpFig("pilot","The Pilot & LAANC tab",[
    "<b>Pilot.</b> Name, certificate number (Part 107 or TRUST), certificate issued and last recurrent training dates, phone, email (optional). They go into your pre-flight record and LAANC request.",
    "<b>Aircraft.</b> Search or pick maker, model and configuration, or add one by hand from its manual. Add the FAA registration number and expiry. The drone's wind and temperature limits are checked against the weather.",
    "<b>Remote ID.</b> How the drone broadcasts (built in, module, or an FRIA site) and its serial or session ID. Saved with each drone.",
    "<b>Pre-flight checklist.</b> 18 items to confirm for every flight. Each flight keeps its own ticks."])}
   <div class="hcard"><h3>Buttons above the Pilot section</h3><ul>
    <li><b>Copy to another device (QR)</b>: scan it with your other phone or computer.</li>
    <li><b>Save to a file</b>: keep a copy on your phone or computer. The file holds personal details; keep it private.</li>
    <li><b>Import from another device</b>: scan, paste the link, or open a saved file.</li>
    <li><b>Clear saved info</b>: remove your details from this device. Your flights stay.</li></ul></div>
  </section>

  <section class="hsec" id="help-reading" aria-labelledby="hh-reading"><h2 id="hh-reading"><span class="hnum">4</span>Read the Pre-flight and Weather tabs</h2>
   <h3 class="hsub">The status</h3>
   <div class="hstats">
    ${helpBox("go","Go","Every check passed and you confirmed every checklist item.")}
    ${helpBox("warn","Go with cautions","OK to fly, but read the cautions (for example gusty wind or a TFR nearby).")}
    ${helpBox("info","Incomplete","Checklist items are still left. Finish them on Pilot &amp; LAANC.")}
    ${helpBox("hold","Hold","FAA permission is needed first. Get LAANC and enter the number.")}
    ${helpBox("stop","No-go","Something blocks the flight. The banner says what.")}</div>
   ${helpFig("status","The status banner and altitude line on Pre-flight",[
    "<b>Status</b>, with what to do and why. When there's something to fix, a button takes you there.",
    "<b>Fly up to.</b> The highest you can fly here, in feet above the ground. In controlled airspace it's the FAA LAANC grid ceiling; elsewhere 400 ft. 0 ft means no automatic LAANC here.",
    "<b>Equals.</b> The same height above sea level (MSL), the way charts show it.",
    "<b>Ground here.</b> The ground's height above sea level.",
    "<b>Authorization.</b> <b>LAANC needed</b> in controlled airspace near airports, until you enter an approved LAANC number. <b>None needed</b> elsewhere."])}
   <div class="hpair"><div class="hcard"><h3><span class="hico hico-tfr" aria-hidden="true"></span>TFRs</h3><p>Temporary flight restrictions: areas closed for a while (VIP visits, fires, stadium events). Inside an active one is <b>no-go</b>; within 5 miles is a caution. Red within 5 mi, orange to 10 mi, dotted = not active during your flight.</p></div>
    <div class="hcard"><h3><span class="hico hico-obs" aria-hidden="true"></span>Obstacles</h3><p>Towers, buildings, poles and wind turbines from the FAA list, drawn as triangles. Tap one for its height and distance. Trees and most cranes aren't in it. A note only: they never change the status.</p></div></div>
   <h3 class="hsub">The Weather tab</h3>
   ${helpFig("weather","The Weather tab",[
    "<b>Stations.</b> The 3 nearest weather stations and how far they are. Tap one to see its report.",
    "<b>Observed at.</b> Where and when. Over 75 minutes old is <b>STALE</b>; over 2 hours is <b>OLD</b>.",
    "<b>Wind.</b> The arrow starts where the wind comes from. Speed and gusts are next to it.",
    "<b>The numbers:</b> visibility, cloud ceiling, temperature, dew point, altimeter (air pressure) and the flight category (VFR, MVFR, IFR, LIFR).",
    "<b>Raw METAR</b>, the original report. A plain-English reading is just above it."])}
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
