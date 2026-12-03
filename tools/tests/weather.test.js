// Tests for the Weather tab helpers in src/core.js: wind (calm, variable, missing, wind-from convention),
// headwind/tailwind components, heading input, TAF periods for a planned flight window, and the #weather route.
// Run: node tools/tests/weather.test.js
const assert = require("assert");
const { windInfo, windComponents, parseHeading, tafWindow, tafTime, compass16, parseHash, tabHash, decodeMetar } = require("../../src/core.js");

let n = 0;
const t = (name, fn) => { fn(); n++; console.log("ok  " + name); };

t("route: #weather opens the Weather tab and round-trips", () => {
  assert.deepEqual(parseHash("#weather"), { tab: "wx", section: null });
  assert.equal(tabHash("wx"), "#weather");
  assert.deepEqual(parseHash("#preflight"), { tab: "pre", section: null });
});
t("route: Pre-flight section links #preflight:<section> (Ky, 2026-12-03)", () => {
  assert.deepEqual(parseHash("#preflight:weather"), { tab: "pre", section: "weather" });
  assert.deepEqual(parseHash("#preflight:aircraft"), { tab: "pre", section: "aircraft" });
  assert.deepEqual(parseHash("#preflight:nonsense"), { tab: "pre", section: null });
  assert.equal(tabHash("pre", "altitude"), "#preflight:altitude");
  assert.deepEqual(parseHash("#pilot:aircraft"), { tab: "pilot", section: "aircraft" });
});
t("wind from a decoded METAR: direction is where it blows FROM, degrees true", () => {
  const m = decodeMetar("KHHR 301953Z 27010G18KT 10SM CLR 20/10 A3001");
  const w = windInfo(m.wind);
  assert.equal(w.kind, "dir"); assert.equal(w.dir, 270); assert.equal(w.spd, 10); assert.equal(w.gst, 18);
  assert.equal(w.text, "From 270° at 10 kt, gusting 18 kt");
  assert.equal(compass16(270), "W"); assert.equal(compass16(359), "N"); assert.equal(compass16(22), "NNE");
});
t("calm, variable and missing wind: text only, no direction", () => {
  assert.equal(windInfo(decodeMetar("KHHR 301953Z 00000KT 10SM CLR 20/10 A3001").wind).kind, "calm");
  const v = windInfo(decodeMetar("KHHR 301953Z VRB04KT 10SM CLR 20/10 A3001").wind);
  assert.equal(v.kind, "variable"); assert.equal(v.dir, undefined); assert.equal(v.text, "Variable at 4 kt");
  assert.equal(windInfo(decodeMetar("KHHR 301953Z 10SM CLR 20/10 A3001").wind).kind, "none");
  assert.equal(windInfo(null).kind, "none");
});
t("no gust reported: gust is null (shown as not reported)", () => {
  const w = windInfo(decodeMetar("KHHR 301953Z 25008KT 10SM CLR 20/10 A3001").wind);
  assert.equal(w.gst, null); assert.equal(w.text, "From 250° at 8 kt");
});
t("brief example: wind from 270 at 10 kt, heading 270 = 10 kt headwind out, 10 kt tailwind back", () => {
  const c = windComponents(windInfo({ dir: "270", spd: 10 }), "270");
  assert.equal(c.ok, true);
  assert.deepEqual(c.out, { hdg: 270, head: 10, gust: null });
  assert.deepEqual(c.back, { hdg: 90, head: -10, gust: null });
});
t("crosswind heading gives zero head/tail; gusts are worked out separately", () => {
  const c = windComponents(windInfo({ dir: "270", spd: 10, gst: 20 }), "360");
  assert.equal(c.out.head, 0); assert.equal(c.back.head, 0);
  const d = windComponents(windInfo({ dir: "300", spd: 10, gst: 20 }), "270");
  assert.equal(d.out.head, 8.7); assert.equal(d.out.gust, 17.3); assert.equal(d.back.head, -8.7);
});
t("north is handled consistently: 0 and 360 are the same heading; wind from 360", () => {
  assert.equal(parseHeading("360"), 0); assert.equal(parseHeading("0"), 0);
  const a = windComponents(windInfo({ dir: "360", spd: 12 }), "360"), b = windComponents(windInfo({ dir: "360", spd: 12 }), "0");
  assert.deepEqual(a, b); assert.equal(a.out.head, 12); assert.equal(a.back.hdg, 180);
  assert.equal(windComponents(windInfo({ dir: "010", spd: 10 }), "350").out.head, 9.4);
});
t("heading validation", () => {
  for (const bad of ["", "abc", "-5", "361", "1000", "12e1"]) assert.equal(parseHeading(bad), null, bad);
  assert.match(windComponents(windInfo({ dir: "270", spd: 10 }), "400").reason, /0 to 360/);
});
t("variable, calm or missing direction: components unavailable with a reason", () => {
  assert.match(windComponents(windInfo({ dir: "VRB", spd: 5 }), "270").reason, /variable/);
  assert.match(windComponents(windInfo({ dir: "000", spd: 0 }), "270").reason, /Calm/);
  assert.match(windComponents(windInfo(null), "270").reason, /isn't reported/);
});

// ---- TAF periods ----
const REF = new Date("2026-11-30T19:00:00Z");
const TAF = "TAF KLAX 301720Z 3018/0124 25010KT P6SM FEW020\n  FM302200 26012G20KT P6SM SCT025\n  TEMPO 3023/0102 3SM BR BKN008\n  FM010600 VRB03KT 5SM BR OVC006";
t("TAF times: day/hour near the reference date, hour 24 and month rollover", () => {
  assert.equal(tafTime("30", "18", REF).toISOString(), "2026-11-30T18:00:00.000Z");
  assert.equal(tafTime("01", "24", REF).toISOString(), "2026-12-02T00:00:00.000Z");
  assert.equal(tafTime("31", "06", new Date("2026-12-31T02:00:00Z")).toISOString(), "2026-12-31T06:00:00.000Z");
});
t("planned window inside the base forecast", () => {
  const w = tafWindow(TAF, new Date("2026-11-30T19:00:00Z"), new Date("2026-11-30T20:00:00Z"), REF);
  assert.equal(w.covers, "full"); assert.equal(w.station, "KLAX");
  assert.deepEqual(w.groups.map((g) => g.kind), ["base"]);
  assert.equal(w.groups[0].wind.spd, 10); assert.equal(w.groups[0].cat, "VFR");
});
t("window across a FM change and a TEMPO: both main periods, then the TEMPO", () => {
  const w = tafWindow(TAF, new Date("2026-11-30T21:30:00Z"), new Date("2026-11-30T23:30:00Z"), REF);
  assert.deepEqual(w.groups.map((g) => g.kind), ["base", "FM", "TEMPO"]);
  assert.equal(w.groups[1].from.toISOString(), "2026-11-30T22:00:00.000Z");
  assert.equal(w.groups[1].wind.gust, 20);
  assert.equal(w.groups[2].overlay, true); assert.equal(w.groups[2].cat, "IFR");
});
t("window past the end of the forecast: none; straddling the end: partial", () => {
  assert.equal(tafWindow(TAF, new Date("2026-12-02T03:00:00Z"), new Date("2026-12-02T04:00:00Z"), REF).covers, "none");
  assert.equal(tafWindow(TAF, new Date("2026-12-01T23:00:00Z"), new Date("2026-12-02T01:00:00Z"), REF).covers, "partial");
});
t("no TAF or an unreadable one gives null", () => {
  assert.equal(tafWindow("", REF, REF, REF), null);
  assert.equal(tafWindow("TAF KLAX garbage", REF, REF, REF), null);
});

console.log("\n" + n + " tests passed");
