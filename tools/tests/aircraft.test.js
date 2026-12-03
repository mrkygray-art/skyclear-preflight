// Tests for the aircraft-vs-weather logic in src/core.js (aircraftWx, acWxSources, manualProfile, densityAltFt) and the
// generated src/data/aircraft.json. Uses the real profiles. Run: node tools/tests/aircraft.test.js
const assert = require("assert");
const { aircraftWx, acWxSources, manualProfile, densityAltFt, toKt, decodeMetar, tafWindow } = require("../../src/core.js");
const DATA = require("../../src/data/aircraft.json");

let n = 0;
const t = (name, fn) => { fn(); n++; console.log("ok  " + name); };
const P = id => { const p = DATA.profiles.find(x => x.id === id); assert(p, "profile " + id); return p; };
// One observed source. wind in kt like a METAR; tempC; wx codes.
const obs = (o = {}) => Object.assign({ kind: "observed", station: "KHHR", name: "Hawthorne", distMi: 2.1, at: new Date("2026-12-03T18:53:00Z"), age: "ok",
  wind: { spd: 5, gust: null }, tempC: 18, altInHg: 30.01, wx: [], ltg: false }, o);
const item = (r, metric) => r.items.find(i => i.metric === metric);
const texts = r => r.items.map(i => i.title + ": " + i.text).join("\n");

// ---- data ----
t("aircraft.json: 43 profiles, unique stable IDs, every limit has a number, unit and source URL", () => {
  assert.equal(DATA.profiles.length, 43);
  const ids = DATA.profiles.map(p => p.id);
  assert.equal(new Set(ids).size, ids.length);
  assert(ids.includes("dji-m4td-prs-dock3"));
  DATA.profiles.forEach(p => p.limits.forEach(l => {
    assert(Number.isFinite(l.value), p.id + " " + l.key);
    assert(["m/s", "kt", "°C", "m"].includes(l.unit), p.id + " unit " + l.unit);
    assert(l.url, p.id + " " + l.key + " url");
  }));
});
t("blank workbook cells stay unknown (null), never 0", () => {
  const v = P("hoverair-versa");
  assert.equal(v.catalog.temp_min_c, null); assert.equal(v.catalog.temp_max_c, null);
  assert(!v.limits.some(l => l.key === "temp_min" || l.key === "temp_max"));
  const geo = P("eaglenxt-ebee-geo");
  assert.equal(geo.catalog.wind_ms, null);
  assert(!geo.limits.some(l => /wind|gust/.test(l.key)));
});
t("source units kept: Airobotics takeoff/landing limit stays 25 kt", () => {
  const l = P("airobotics-optimus").limits.find(l => l.key === "wind_launch_land");
  assert.equal(l.value, 25); assert.equal(l.unit, "kt"); assert.equal(l.phase, "takeoff_landing");
});
t("unit conversions use the brief's factors at full precision", () => {
  assert.equal(toKt(10.7, "m/s"), 10.7 * 1.943844492);
  assert(Math.abs(toKt(25, "mph") - 25 / 2.236936292 * 1.943844492) < 1e-12);
  assert.equal(toKt(25, "kt"), 25);
});

// ---- gusts ----
t("gust above a documented gust limit (Matternet M2, 12 m/s = 23.3 kt) is a firm warning", () => {
  const r = aircraftWx(P("matternet-m2"), [obs({ wind: { spd: 10, gust: 24 } })]);
  const g = item(r, "gust");
  assert.equal(g.status, "firm");
  assert.match(g.text, /Observed gusts 24 kt are above the published gust limit of 12 m\/s, about 23\.3 kt/);
  assert.match(g.text, /Check the flight manual/);
});
t("gust under a documented gust limit is not a warning", () => {
  const r = aircraftWx(P("matternet-m2"), [obs({ wind: { spd: 10, gust: 23 } })]);
  assert.equal(item(r, "gust").status, "ok");
  assert.match(item(r, "gust").text, /below the gust limit/);
});
t("gust exactly at a pilot-entered gust limit is firm (at or above)", () => {
  const m = manualProfile({ make: "Test", model: "One", gustValue: "20", windUnit: "kt" }).profile;
  const g = item(aircraftWx(m, [obs({ wind: { spd: 8, gust: 20 } })]), "gust");
  assert.equal(g.status, "firm");
  assert.match(g.text, /are at the pilot-entered gust limit of 20 kt/);
});
t("forecast gust over the limit says 'Forecast exceeds the published limit'", () => {
  const ref = new Date("2026-12-03T18:00:00Z");
  const w = tafWindow("TAF KHHR 031720Z 0318/0418 27012G26KT P6SM SKC", new Date("2026-12-03T20:00:00Z"), new Date("2026-12-03T21:00:00Z"), ref);
  const srcs = acWxSources(null, w, { name: "Hawthorne" });
  assert.equal(srcs.length, 1); assert.equal(srcs[0].kind, "forecast"); assert.equal(srcs[0].wind.gust, 26);
  const g = item(aircraftWx(P("skydio-x10-stock"), srcs), "gust");
  assert.equal(g.status, "firm");
  assert.match(g.text, /Forecast exceeds the published limit/);
});

// ---- resistance only ----
t("resistance only: gusts shown beside the rating as an advisory, with the brief's wording", () => {
  const r = aircraftWx(P("dji-flip"), [obs({ wind: { spd: 9, gust: 14 } })]);
  const g = item(r, "gust");
  assert.equal(g.status, "advisory");
  assert.match(g.text, /^Gusts 14 kt vs rated 10\.7 m\/s, about 20\.8 kt/);
  assert.match(g.text, /not a gust limit: review it against the flight manual/);
});
t("sustained wind at or above a max-wind-resistance rating is an advisory, never firm", () => {
  const r = aircraftWx(P("dji-neo"), [obs({ wind: { spd: 16, gust: null } })]); // 8 m/s = 15.55 kt
  assert.equal(item(r, "wind").status, "advisory");
  assert.match(item(r, "wind").text, /above the published limit of 8 m\/s, about 15\.6 kt/);
  assert.equal(aircraftWx(P("dji-neo"), [obs({ wind: { spd: 15, gust: null } })]).items.find(i => i.metric === "wind").status, "ok");
});

// ---- phase ----
t("takeoff/landing-only limit is labelled and not used as an in-flight limit (Mavic 3 Enterprise)", () => {
  const r = aircraftWx(P("dji-m3e-prs"), [obs({ wind: { spd: 25, gust: null } })]);
  const tol = item(r, "wind_tol"), w = item(r, "wind");
  assert.equal(tol.status, "advisory"); assert.match(tol.title, /takeoff and landing only/);
  assert.match(tol.text, /takeoff and landing only/);
  assert.equal(w.status, "unknown"); assert.match(w.text, /No published sustained-wind limit for this aircraft in flight/);
});
t("separate in-flight and takeoff/landing limits (Matrice 3D, 12 and 8 m/s)", () => {
  const r = aircraftWx(P("dji-m3d-prs-dock2"), [obs({ wind: { spd: 18, gust: null } })]); // 15.6 < 18 < 23.3
  assert.equal(item(r, "wind").status, "ok"); assert.match(item(r, "wind").text, /\(in flight\)/);
  assert.equal(item(r, "wind_tol").status, "advisory");
});
t("a limit for both phases is labelled that way (Matrice 4TD Dock 3)", () => {
  const r = aircraftWx(P("dji-m4td-prs-dock3"), [obs({ wind: { spd: 5 } })]);
  assert.match(item(r, "wind").text, /in flight and at takeoff\/landing/);
  assert.equal(item(r, "wind_tol"), undefined);
});

// ---- missing values ----
t("aircraft with no wind or temperature data: those metrics stay unknown (eBee GEO)", () => {
  const r = aircraftWx(P("eaglenxt-ebee-geo"), [obs({ wind: { spd: 12, gust: 20 } })]);
  assert.equal(item(r, "wind").status, "unknown");
  assert.equal(item(r, "gust").status, "unknown");
  assert.equal(item(r, "temp").status, "unknown");
  assert(r.unknown.includes("wind") && r.unknown.includes("temperature"));
});
t("weather missing: wind and temperature not reported are unknown, not passed", () => {
  const r = aircraftWx(P("dji-air-3"), [obs({ wind: null, tempC: null })]);
  assert.equal(item(r, "wind").status, "unknown"); assert.equal(item(r, "gust").status, "unknown"); assert.equal(item(r, "temp").status, "unknown");
});
t("no weather at all: 'Local conditions need review' and nothing passes", () => {
  const r = aircraftWx(P("dji-air-3"), []);
  assert.match(item(r, "source").text, /Local conditions need review/);
  assert(!r.items.some(i => i.status === "ok"));
  assert.deepEqual(r.checked, []);
  assert.match(r.summary, /^Nothing could be evaluated\. Unknown: /);
});
t("stale observation: source shown with location and time, flagged unknown", () => {
  const r = aircraftWx(P("dji-air-3"), [obs({ age: "stale" })]);
  const s = item(r, "source");
  assert.equal(s.status, "unknown");
  assert.match(s.text, /Observed at KHHR Hawthorne, 2\.1 mi from your launch point, observed 18:53Z\. Over 75 minutes old\. Airport observations can differ/);
});
t("one end of the temperature range unknown stays unknown", () => {
  const m = manualProfile({ make: "Test", model: "Two", tempMax: "40" }).profile;
  assert.equal(item(aircraftWx(m, [obs({ tempC: 20 })]), "temp").status, "unknown");
  assert.equal(item(aircraftWx(m, [obs({ tempC: 41 })]), "temp").status, "advisory");
});

// ---- temperature ----
t("temperature edges: range is inclusive (DJI Flip -10 to 40 °C)", () => {
  const st = c => item(aircraftWx(P("dji-flip"), [obs({ tempC: c })]), "temp").status;
  assert.equal(st(-10), "ok"); assert.equal(st(40), "ok");
  assert.equal(st(-11), "advisory"); assert.equal(st(41), "advisory");
  assert.match(item(aircraftWx(P("dji-flip"), [obs({ tempC: 41 })]), "temp").text, /41 °C \(105\.8 °F\) is outside the published flight range \(-10 °C \(14 °F\) to 40 °C \(104 °F\)\)/);
});
t("a published 0 °C minimum is a real limit (DJI Mini 4K)", () => {
  assert.equal(item(aircraftWx(P("dji-mini-4k"), [obs({ tempC: -1 })]), "temp").status, "advisory");
  assert.equal(item(aircraftWx(P("dji-mini-4k"), [obs({ tempC: 0 })]), "temp").status, "ok");
});
t("battery and charging limits are a separate note", () => {
  assert.equal(item(aircraftWx(P("dji-flip"), [obs()]), "battery").status, "info");
});
t("forecast periods carry no temperature: they don't turn a known observation unknown", () => {
  const f = { kind: "forecast", station: "KHHR", wind: { spd: 5, gust: null }, wx: [], tempC: undefined, altInHg: undefined, period: { kind: "base" } };
  assert.equal(item(aircraftWx(P("dji-flip"), [obs({ tempC: 18 }), f]), "temp").status, "ok");
});

// ---- rain ----
t("rain, no IP rating: 'Not rated for precipitation. Avoid.' (firm)", () => {
  const r = item(aircraftWx(P("dji-air-3"), [obs({ wx: ["-RA"] })]), "rain");
  assert.equal(r.status, "firm"); assert.match(r.text, /Not rated for precipitation\. Avoid\./);
});
t("rain, IP rating: water-resistant advisory; an IP code alone does not permit rain", () => {
  const r = item(aircraftWx(P("dji-m30"), [obs({ wx: ["RA"] })]), "rain");
  assert.equal(r.status, "advisory");
  assert.match(r.text, /Water-resistant \(IP55\)\. Check the flight manual for precipitation limits\./);
});
t("rain, pilot marked approved for rain: normal advisory", () => {
  const m = manualProfile({ make: "Test", model: "Rain", rainApproved: true }).profile;
  const r = item(aircraftWx(m, [obs({ wx: ["-DZ"] })]), "rain");
  assert.equal(r.status, "advisory"); assert.match(r.text, /approved for rain per its flight manual/);
});
t("eBee TAC (no IP, 'Light-rain resistance'): no-IP warning plus the manufacturer's note (Ky, 2026-12-03)", () => {
  const r = item(aircraftWx(P("eaglenxt-ebee-tac"), [obs({ wx: ["-RA"] })]), "rain");
  assert.equal(r.status, "firm"); assert.match(r.text, /Avoid\. Manufacturer note: Light-rain resistance\./);
});
t("no precipitation reported: ok", () => {
  assert.equal(item(aircraftWx(P("dji-air-3"), [obs({ wx: ["BR"] })]), "rain").status, "ok");
});

// ---- hazards for any aircraft ----
t("thunderstorm, hail, freezing rain and lightning always warn, even on a rain-rated aircraft", () => {
  const m = manualProfile({ make: "Test", model: "Rain", hasIP: true, rainApproved: true }).profile;
  const r = aircraftWx(m, [obs({ wx: ["TSRA", "GR"] }), obs({ station: "KLAX", wx: ["FZRA"], ltg: true })]);
  const sev = r.items.filter(i => i.metric === "severe").map(i => i.status + " " + i.title);
  assert.deepEqual(sev.sort(), ["firm Freezing precipitation or icing", "firm Hail", "firm Lightning", "firm Thunderstorm"]);
});
t("lightning in METAR remarks is picked up from the raw report", () => {
  const s = acWxSources(decodeMetar("KHHR 031853Z 27008KT 10SM SCT050 18/10 A3001 RMK AO2 LTG DSNT W"), null, { age: "ok" });
  assert.equal(s[0].ltg, true);
});

// ---- density altitude ----
t("density altitude: FAA rule of thumb, compared only when a ceiling is published", () => {
  assert.equal(densityAltFt(5000, 29.92, 35), 5000 + 120 * (35 - 5));
  const sk = aircraftWx(P("skydio-2-plus"), [obs({ tempC: 35, altInHg: 29.92 })], { groundFt: 14000, altAglFt: 400 });
  assert.equal(item(sk, "da").status, "advisory"); // 14,400 ft + 120*(35-(-13.8)) > 15,000 ft
  assert.equal(item(aircraftWx(P("skydio-2-plus"), [obs()], { groundFt: 100, altAglFt: 200 }), "da").status, "ok");
  assert.equal(item(aircraftWx(P("skydio-2-plus"), [obs()], {}), "da").status, "unknown");
  assert.equal(item(aircraftWx(P("skydio-2-plus"), [obs()], { groundFt: null, altAglFt: 400 }), "da").status, "unknown"); // null is not 0 ft
  assert.equal(item(aircraftWx(P("skydio-2-plus"), [obs({ altInHg: null })], { groundFt: 100 }), "da").status, "unknown");
  assert.equal(item(aircraftWx(P("dji-air-3"), [obs()], { groundFt: 100 }), "da"), undefined);
});

// ---- parachute chart ----
t("Skydio X10 parachute: chart end points shown, no interpolation, manual chart governs", () => {
  const r = aircraftWx(P("skydio-x10-prs"), [obs({ wind: { spd: 10, gust: null } })]);
  const o = item(r, "oop");
  assert.equal(o.status, "advisory");
  assert.match(o.text, /Category 2: 4 m\/s, about 7\.8 kt at sea level down to 2\.4 m\/s, about 4\.7 kt at 15,000 ft density altitude/);
  assert.match(o.text, /use the parachute manual chart for the actual density altitude/);
  assert.equal(item(aircraftWx(P("skydio-x10-prs"), [obs({ wind: { spd: 0 } })]), "oop").status, "info");
});

// ---- summary and wording ----
t("nothing triggered: 'No evaluated threshold triggered' lists only what was checked and what is unknown", () => {
  const r = aircraftWx(P("dji-air-3"), [obs()]);
  assert.equal(r.triggered, 0);
  assert.equal(r.summary, "No evaluated threshold triggered. Checked: wind, gusts, temperature and precipitation.");
  const v = aircraftWx(P("hoverair-versa"), [obs()]);
  assert.match(v.summary, /Unknown: temperature/);
});
t("never 'safe to fly', 'cleared' or 'safe' in any message", () => {
  const all = DATA.profiles.flatMap(p => [obs(), obs({ wind: { spd: 30, gust: 40 }, tempC: 50, wx: ["+TSRA"] })].map(o => aircraftWx(p, [o], { groundFt: 500, altAglFt: 400 })));
  all.forEach(r => { const s = texts(r) + r.summary; assert.doesNotMatch(s, /safe|cleared|undefined|NaN|null/i, s); });
});

// ---- manual entry ----
t("manual entry: make and model required, numbers checked, min below max, units kept as entered", () => {
  assert.deepEqual(manualProfile({}).errors, ["Enter the make.", "Enter the model."]);
  assert(manualProfile({ make: "A", model: "B", windValue: "0" }).errors[0].includes("above 0"));
  assert(manualProfile({ make: "A", model: "B", tempMin: "40", tempMax: "0" }).errors[0].includes("below the maximum"));
  const m = manualProfile({ make: "Autel", model: "Nano", windValue: "24", windUnit: "mph", tempMin: "32", tempMax: "104", tempUnit: "°F", hasIP: false }).profile;
  assert.equal(m.source, "pilot");
  assert.deepEqual(m.limits.map(l => [l.key, l.value, l.unit]), [["wind", 24, "mph"], ["temp_min", 32, "°F"], ["temp_max", 104, "°F"]]);
  assert.equal(item(aircraftWx(m, [obs({ tempC: -1 })]), "temp").status, "advisory"); // 32 °F = 0 °C
  assert.equal(item(aircraftWx(m, [obs({ wind: { spd: 21 } })]), "wind").status, "advisory"); // 24 mph = 20.86 kt
  assert.equal(item(aircraftWx(m, [obs({ wind: { spd: 20 } })]), "wind").status, "ok");
});

console.log(`\n${n} tests passed`);
