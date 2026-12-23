# SkyClear Pre-Flight

A drone pre-flight check for Southern California: airspace, LAANC, live aviation weather, altitude and a pilot checklist on one screen, ending in a GO / HOLD / NO-GO call and a self-certified pre-flight record.

**Live app: https://skyclear-preflight.vercel.app** (no sign-in; installs on a phone as an app)

![Pre-flight screen](docs/images/preflight.webp)

> **Independent study and planning tool.** Not an FAA product and not an authorization. The remote pilot in command stays responsible for every check. Not affiliated with the FAA, Aloft or Airspace Link.

## What it does

Built while studying for the FAA Part 107 remote pilot exam, to answer one question at the launch point: *can I fly here, right now, and how high?*

1. **Find the launch point.** On open it asks for the phone's GPS (and shows the fix accuracy). If GPS is refused it starts at LAX. You can also type an **address or place name** (it's looked up and turned into latitude and longitude; when there are several matches you pick one), choose a preset, type coordinates, or tap the map.
2. **Check the airspace.** The FAA's own airspace layer says whether controlled airspace (Class B, C, D or E) reaches the ground there, and the FAA UAS Facility Map gives the LAANC grid ceiling. The result is shown as *Fly up to ___ ft AGL*, the same number in feet MSL, and whether LAANC authorization is needed.
3. **Read the weather.** Live METAR and TAF from aviationweather.gov for the 3 nearest reporting stations, decoded element by element (wind, visibility, clouds, temperature), with the observation time and age (amber over 75 minutes, red over 2 hours), and checked against the Part 107 weather minimums.
4. **Check TFRs.** Temporary flight restrictions from the FAA (tfr.faa.gov), checked for your planned flight time: inside an active TFR that reaches drone altitude is NO-GO; a TFR within 5 miles is a caution and is named in the status banner; any TFR within 10 miles is listed and drawn on the map (a TFRs chip turns them on and off; ones not active during your flight are dotted). Tap a TFR, or the red TFR button on it, to highlight its whole area and see its altitudes and times in plain English: what it is (for example "VIP visit to Simi Valley, CA"), where the ring or area is ("the inner ring around LAX, about 12 mi"), when and for how long, the altitudes, whether you're inside, and which FAA areas it covers, or tap your pin for the airspace, LAANC ceiling, authorization and TFRs at that spot. Obstacles from the FAA Digital Obstacle File (towers, buildings, poles, wind turbines; not trees or most cranes) are drawn as triangles you can tap for type, height and distance, and counted within your Around you radius; they are a note only and never change the call. The row shows how old the data is and warns when it is more than 15 minutes old. The FAA says its TFR site may be incomplete, so SkyClear says so too and links the official sources. If the FAA feed can't be reached, the row says "Not checked". NOTAMs: a NOTAM check on the FAA NOTAM Management Service (NMS) is built and syncing every 3 minutes, but it runs on the FAA's pre-production (staging) data, so the live app does not use it yet; the NOTAMs row says "In testing" and links the FAA NOTAM Search. It will be switched on after the FAA approves production access.
5. **Run the checklist.** 18 pilot confirmations: certificate and recurrent training, registration and Remote ID, aircraft, TFRs, NOTAMs, people, line of sight.
6. **Get a call and a record.** GO, HOLD (for example, LAANC still needed) or NO-GO (a blocking condition, like a GPS fix more than 5 minutes old), plus a pre-flight record card with a SHA-256 fingerprint and a "Copy record text" button. The record is valid for 60 minutes.

| LAANC tab | Weather, decoded | On a phone |
|---|---|---|
| ![LAANC tab](docs/images/laanc.webp) | ![METAR and TAF](docs/images/weather.webp) | ![Phone](docs/images/phone.webp) |

## LAANC

- When LAANC is needed, the Pre-flight screen shows **File LAANC** buttons for the FAA-approved providers (from the FAA's list; where the grid is 0 ft, only providers that offer further coordination).
- The LAANC grid ceiling comes from the FAA's own UAS Facility Map service. A 0 ft grid shows in red as "not available via LAANC"; if the FAA data can't load, the ceiling shows "not confirmed", never an assumed 400 ft.

- **Saved FAA ceiling data** (`data/uasfm_ca_lv.json`, an export of the FAA UAS Facility Map for California, western Nevada and the edges of Arizona and Oregon) is the fallback when the live FAA lookup fails, shown in amber with its date, and a cross-check: if live and saved differ, the lower ceiling is used. A **Ceiling grid** map toggle colors every LAANC grid square by its ceiling.

- **Flight type:** the LAANC request asks Recreational (49 U.S.C. 44809) or Commercial (Part 107), remembered on the device. Recreational asks for the TRUST certificate, and an altitude above the grid ceiling is stopped (Further Coordination is for Part 107 pilots only).
- **Pre-flight record summary:** under the record card (where authorization is needed), one paragraph for the AirHub Portal description box: flight type, purpose, drone, registration, Remote ID, day or night, max altitude, location ("near" a street you type, the searched address, or the town), GPS, the flight area when one is drawn (circle center and radius, or every corner) and pilot certificate, with a Copy button. Anything missing shows in [BRACKETS].

## Multiple flights

On the Pre-flight tab you set the **Project Address**, an optional **Client name**, and the flight's date and time; **New flight** starts another flight at the same place and **Save flight** saves the open one. The open flight (name, date and time, address, status) is named under the tabs on every page, with a **Change flight** button. The **Flights** tab is the list: Today, Week (by day) and Archive, each flight with its own status badge (marked STALE when its last check is over an hour old) and Record, Re-check, Duplicate (to a new date and time) and Remove buttons; removed flights go to the Archive with Undo and Restore, never a silent delete. Each flight keeps its own location, date and time, altitude, purpose, flight type (recreational or commercial), drone, checklist, LAANC number, status and weather snapshot. Pilot details are shared by all flights; the FAA registration and Remote ID are saved with each drone, so picking another drone brings its numbers with it. Everything stays on the device (`skyclear.flights.v1`, `skyclear.drones.v1`, each with a version number); a flight's plan (place, time, altitude, drone, client) never holds certificate, registration or Remote ID numbers, but its saved pre-flight record does: like a paper record, it lists the pilot's name and certificate number and the drone's registration and Remote ID as they were at that check, on this device only. The checklist ticks are kept per flight. All saving goes through one storage module (`src/store.js`).

## Flight area

**Draw flight area** above the map draws where the drone will fly, not just the launch point: circle, square, rectangle, octagon (press and drag) or a polygon (tap each corner). Drag corners, tap a + halfway along a side to add one, tap a corner to delete it (3 minimum), move or rotate the whole area, or type a circle's center and radius or a list of corners. One finger draws on a phone; two fingers still move the map. A shape whose sides cross is refused with a message.

The "Flight area" section on Pre-flight lists the center, size (acres and square feet), perimeter and every corner to 6 decimals (a circle also gets 32 boundary points), with a caution above 640 acres or more than 1 mile from launch. Three **advice-only** checks cover the whole area: TFRs that overlap it, the lowest LAANC grid ceiling inside it (with a suggested maximum altitude) and FAA obstacles inside it. They never change the GO / HOLD / NO-GO call, which still comes from the launch point. Buttons copy the coordinates, export GeoJSON, or fill the area into the LAANC request (nothing is sent). The area is saved with each flight (`flight.area`, versioned) and shows on the pre-flight record and the record summary. Built on Leaflet alone; geometry in `src/core.js` (`fa*`), drawing in `src/area.js`.

## How to use SkyClear (help page)

The **?** button next to the status chip (on every tab) opens a visual guide at `#help`: adding flights, GPS or manual location, drawing the flight area, the pilot and aircraft profile, moving or backing up your details, and how to read the Pre-flight status, altitude line, TFRs, obstacles and the Weather tab. It uses real phone screenshots with numbered callouts and keeps the planning-aid disclaimer at the top and bottom.

## Your aircraft vs the weather

- **Aircraft picker** (Pilot & LAANC, Aircraft section): search, or pick manufacturer, then model, then configuration (parachutes, docks and guards change the limits). 43 profiles from `docs/SkyClear_Drone_Weather_Specs.xlsx`, each tagged **Manufacturer spec** with its source links. Anything not listed can be **added manually** from the flight manual (wind with a unit, gust if known, temperature range, IP rating, approved for rain); it is saved on the device and tagged **Pilot-entered**.
- **On Pre-flight**, once an aircraft is picked, "Your aircraft vs the weather" compares it with the observation and the forecast for the planned flight: gusts at or above a documented gust limit, rain on an aircraft with no IP rating, and hail, thunderstorms, lightning or freezing precipitation are red; wind over a maker's rating, gusts beside a rating, temperature outside the published range, takeoff/landing-only limits and density altitude are amber for review; missing values stay **unknown**. It names the station and the time used. It is advisory: it never changes the GO / HOLD / NO-GO call, and with no aircraft picked Pre-flight is unchanged.
- **Data:** the workbook is the editing copy; `python scripts/build-aircraft-json.py` turns it into `src/data/aircraft.json` (source units kept, blanks left unknown, stops on anything it can't map), and `build.py` builds it into the page. Tests: `node tools/tests/aircraft.test.js`.

## Getting around Pre-flight

A row of section links stays pinned under the tab bar (Map, Here, Around, Towers, Weather, Aircraft, Airspace, Altitude, Chart on a phone); the section you're reading is highlighted, and each has its own link, for example `#preflight:weather`. The weather summary and the weather checks are one Weather section.

## LAANC tab

- Shows whether the current spot needs LAANC and the altitude to ask for.
- Step-by-step request guides for two FAA-approved apps, **Aloft Air Control** and **Airspace Link AirHub Portal**, with support contacts checked on each company's own website. No contact detail is shown unless the company publishes it.
- A field for the LAANC authorization number. Once entered, the airspace check passes and the number goes on the record.

## Weather tab

Between Pre-flight and Pilot & LAANC (Pre-flight's Weather section starts with a compact summary and a View Weather button). For the selected launch point it shows the reporting station ("Observed at KHHR") with its distance and direction, observation time and report age (stale after 75 minutes, old after 2 hours); a wind compass (the arrow starts at the direction the wind comes from; calm, variable or missing wind is shown as text); visibility, ceiling, temperature, dew point and altimeter with the raw METAR; the TAF forecast for the planned flight window, labelled separately from the observation; and an optional outbound heading that works out the headwind or tailwind going out and coming back. Weather and airspace authorization are shown as separate lines, and nothing on the tab changes the GO / HOLD / NO-GO call. The full METAR and TAF, element by element, are on this tab too.

## Resources tab

Quick links to FAA TFRs, FAA NOTAM Search, METARs for the 3 nearest stations, and California State Parks drone rules, plus a directory of official sources (LAANC apps, FAA UAS Facility Maps, DroneZone, Remote ID, TRUST, Chart Supplement, NWS, Flight Service), phone numbers (911, the FAA UAS Support Center, 1-800-WX-BRIEF) a short 14 CFR 107.49 preflight reference, and a guide to FAA Part 107 operational waivers: links to Aviation Safety Hub, the FAA filing guide and DroneZone, the four filing steps (plan at least 90 days ahead), the 12 rules a waiver can cover, and when LAANC Further Coordination is enough instead.

## Rules the app follows

- **The FAA is the source of truth.** Airspace, frequencies and altitudes come from FAA charts and FAA data layers. Nothing is invented: when a value isn't known, the app says *not confirmed*.
- **Weather is live or clearly labeled.** If the weather relay fails, the app shows labeled SAMPLE text and never presents it as live. The offline cache never stores weather.
- **GPS accuracy is checked, not just trusted.** The FAA airspace and LAANC grid layers are queried inside the GPS accuracy circle. If a different airspace or ceiling lies inside it, or the fix is rough (worse than ±50 m, like a computer's Wi-Fi location), the position is amber, the lower ceiling is used, and the app asks for a confirmed pin on the launch spot. Weak accuracy alone never blocks; only a missing fix or one older than 5 minutes is NO-GO.
- **An address is a starting point, not a GPS fix.** A looked-up position is marked as an address lookup with a caution, and the app asks for GPS at the launch point.
- **Moving your details to another device.** On Pilot & LAANC: **Copy to another device (QR)** shows a QR code; the data sits after the `#` in the link, so it never reaches a server, and it is cleared from the address bar on arrival. **Import from another device** (inside the installed app too) scans the code with the camera where the browser can (Android Chrome), or takes the pasted link on any phone including iPhone. **Save to a file** writes the same details to a JSON file to keep, and **Open a saved file** brings them back. Every import shows a preview with the numbers partly hidden, saves nothing until you tap Import, and can be undone. Flights are not included.
- **Pilot details stay on the device.** Name, certificate, drone (including aircraft added by hand) and Remote ID are saved in the browser on that phone or computer only (with a Clear button). Nothing is sent to a server, and there are no accounts or analytics.

## How it's built

- **No framework, no build step on Vercel.** `index.html` is generated from `src/template.html`, `src/core.js` (airports, decoders, sun times, flight-area geometry), `src/store.js` (the one storage module), `src/help.js` (help page), `src/area.js` (flight-area drawing) and `src/ui.js` (UI, map, loading) by `python3 src/build.py`.
- **`api/wx.js`:** a small Vercel serverless relay to aviationweather.gov (the API doesn't allow calls straight from a web page). Only `metar` and `taf` are allowed, inputs are checked, and responses are cached for 60 seconds.
- **`api/laanc.js`:** backup relay for the FAA LAANC grid and Class Airspace layers (the browser asks the FAA directly first).
- **`api/nms-sync.js`, `api/airspace-check.js` + `api/_nms/` (in testing):** NOTAM check on the FAA NOTAM Management Service. A pilot requests a refresh with a POST to `airspace-check`. A shared five-minute Redis cooldown limits refreshes. GET reads the cached snapshot. The retired `nms-sync` endpoint acknowledges old scheduled deliveries without contacting Redis or the FAA. TFR and drone-activity (UAS) notices are kept; their areas and altitude limits are read from the NOTAM text, because the service's map point is only a placeholder. Last good copy kept on errors; stale after 10 minutes. While on FAA staging data, `airspace-check` refuses to answer on the live site and the app shows it only on preview builds, labeled TEST DATA. Tests: `node tools/tests/nms.test.js`, `node tools/tests/nms-sync.test.js`.
- **Obstacles:** `data/dof/` is built by `tools/dof/make_dof.py` from the FAA Digital Obstacle File (new edition every 56 days), split into 0.25° squares so the app only downloads the ones near the pin. Tests: `node tools/tests/obstacles.test.js`.
- **`api/tfr.js` + `api/_tfr/`:** TFR import from tfr.faa.gov (active list, map shapes, detail XML for times and altitude limits). Responses are validated with zod, distances use Turf, the last good copy is kept when the FAA fails, and stale data is flagged. Tests: `node tools/tests/tfr.test.js`.
- **Map:** Leaflet 1.9.4 over Esri World Street Map, with FAA charts as overlays: the Las Vegas and Phoenix sectionals (`v/`, `p/`, cut the same way), the full Los Angeles sectional (`l/`, cut from the FAA's own georeferenced GeoTIFF with the legend, tables and Basin inset removed), plus the San Francisco sectional (`s/`) and the San Diego terminal area chart (`d/`), georeferenced from FAA PDFs. All are WebP tiles.
- **`api/geo.js`:** address lookup relay. It asks OpenStreetMap's Nominatim first (addresses and place names, United States only, © OpenStreetMap contributors), then the US Census Bureau geocoder if OpenStreetMap finds nothing. No keys; results are cached for a day, and matches within about 200 m of each other are merged.
- **Airport data:** every public-use airport in the chart coverage (366) from the FAA's NASR 28-day data (class, tower/ground/ATIS/CTAF frequencies, hours, elevation, weather station), generated into `src/airports_nasr.js` by `tools/nasr/make_airports.py`. The app flags when the 28-day cycle has ended.
- **Other public data:** USGS elevation service (ground elevation), National Weather Service (place name), FAA airspace and UAS Facility Map layers on ArcGIS.
- **Installable app (PWA):** `manifest.webmanifest`, app icons, and `sw.js`, a network-first service worker for the app shell only. It never touches `/api/` or other sites.

## Known gaps

- Airport data and charts cover the Los Angeles, San Francisco, Las Vegas and Phoenix sectionals and the San Diego TAC. The saved ceiling backup covers California, western Nevada and the edges of Arizona and Oregon, so most of Arizona relies on the live FAA lookup.
- The aircraft catalog has 43 profiles and leaves out many models (manual entry covers them); a few profiles have no published temperature or wind value, which the app shows as unknown.
- NOTAMs are not used on the live site yet (the NOTAM check is in testing on FAA staging data) and special use airspace is not read; the app links the FAA NOTAM Search. Nationwide TFRs without a map shape are listed, not placed.

## Run it locally

```
python3 src/build.py          # rebuild index.html after editing src/
npx vercel dev                # serves the site and the /api/wx relay
```

FAA charts are U.S. government works. Map tiles © Esri.
