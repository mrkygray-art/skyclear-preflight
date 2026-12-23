// Tests for the 2026-12-08 review fixes (altitude vs ceiling, area ceiling, altitude source, start time, elevation, GPS accuracy).
// Run: node tools/tests/review.test.js
const assert = require("assert");
const C = require("../../src/core.js");

let n = 0;
const t = (name, fn) => { fn(); n++; console.log("ok  " + name); };
const profile = { pilot: "Pat Pilot", cert: "1234567", model: "Mavic 3", reg: "FA3ABCDEFG", ridType: "std", ridId: "1581F" };

// ---- Fix 1: requested altitude vs the LAANC grid ceiling ----
t("acceptance 1: 250 ft with a 100 ft ceiling = red warning text", () => {
  const a = C.altCeilState(250, { k: "ok", ft: 100 });
  assert.equal(a.k, "over");
  assert.equal(a.txt, "Requested 250 ft exceeds the facility map ceiling of 100 ft. LAANC will likely not auto-approve.");
});
t("acceptance 1: the badge count includes the altitude item", () => {
  const laanc = { needed: true, done: false };
  const without = C.pilotIssues(profile, laanc, {});
  const withAlt = C.pilotIssues(profile, laanc, { alt: C.altCeilState(250, { k: "ok", ft: 100 }) });
  assert.equal(withAlt.length, without.length + 1);
  const it = withAlt.find(i => i.id === "alt");
  assert.ok(it, "alt item present");
  assert.equal(it.section, "laanc");
  assert.match(it.msg, /250 ft is above the 100 ft ceiling/);
});
t("no ceiling data = 'Ceiling unknown', never a pass, and it is counted", () => {
  for (const ceil of [null, { k: "unk", ft: null }, { k: "checking", ft: null }, { k: "ok", ft: NaN }]) {
    const a = C.altCeilState(200, ceil);
    assert.equal(a.k, "unk");
    assert.match(a.txt, /^Ceiling unknown/);
  }
  const iss = C.pilotIssues(profile, { needed: true, done: false }, { alt: C.altCeilState(200, { k: "unk", ft: null }) });
  assert.ok(iss.some(i => i.id === "alt" && /Ceiling unknown/.test(i.msg)));
});
t("controlled airspace with no grid = no auto-approval (counted)", () => {
  const a = C.altCeilState(100, { k: "nogrid", ft: null });
  assert.equal(a.k, "nogrid");
  assert.ok(C.pilotIssues(profile, { needed: true, done: false }, { alt: a }).some(i => i.id === "alt"));
});
t("at or below the ceiling passes; 0 ft grid flags any altitude", () => {
  assert.equal(C.altCeilState(100, { k: "ok", ft: 100 }).k, "ok");
  assert.equal(C.altCeilState(50, { k: "ok", ft: 100 }).k, "ok");
  assert.equal(C.altCeilState(50, { k: "zero", ft: 0 }).k, "over");
});
t("no altitude entered = nothing to say; no item outside LAANC or once authorized", () => {
  assert.equal(C.altCeilState("", { k: "ok", ft: 100 }).k, "none");
  const over = { alt: C.altCeilState(250, { k: "ok", ft: 100 }) };
  assert.ok(!C.pilotIssues(profile, { needed: false, done: true }, over).some(i => i.id === "alt"));
  assert.ok(!C.pilotIssues(profile, { needed: true, done: true, authOk: true }, over).some(i => i.id === "alt"));
});

// ---- Fix 2: lowest ceiling across the drawn area ----
const cell = (key, ft, src) => Object.assign({ key }, ft == null ? { k: "unk", ft: null, src: null } : { k: "ok", ft, src: src || "live" });
t("acceptance 2: cells 100/200/0 -> 0 is the lowest and it is flagged", () => {
  const r = C.areaCeil([cell("1,1", 100), cell("2,1", 200), cell("3,1", 0)], { k: "ok", ft: 200, src: "live" });
  assert.equal(r.ft, 0); assert.equal(r.k, "zero"); assert.equal(r.n, 3);
  assert.deepEqual(r.lowestKeys, ["3,1"]);
  assert.match(C.areaCeilTxt(r), /^Lowest ceiling 0 ft AGL \(3 cells\): no automatic LAANC in part of the area$/);
  assert.equal(C.altCeilState(50, r).k, "over", "any altitude is above a 0 ft cell");
});
t("'Lowest ceiling 100 ft AGL (4 cells)'", () => {
  const r = C.areaCeil([cell("a", 200), cell("b", 100), cell("c", 400), cell("d", 300)], { k: "ok", ft: 200 });
  assert.equal(C.areaCeilTxt(r), "Lowest ceiling 100 ft AGL (4 cells)");
});
t("the launch point counts too (lower launch value wins)", () => {
  const r = C.areaCeil([cell("a", 200), cell("b", 300)], { k: "ok", ft: 50 });
  assert.equal(r.ft, 50); assert.deepEqual(r.lowestKeys, []);
});
t("an unchecked cell makes the answer unknown, keeping the lowest found", () => {
  const r = C.areaCeil([cell("a", 200), cell("b", null)], { k: "ok", ft: 200 });
  assert.equal(r.k, "unk"); assert.equal(r.ft, null); assert.equal(r.lowestKnown, 200);
  assert.match(C.areaCeilTxt(r), /Ceiling unknown: 1 of 2 cells not checked \(lowest found 200 ft AGL\)/);
  assert.equal(C.altCeilState(150, r).k, "unk");
});
t("controlled launch point with no grid stays 'nogrid' (stricter)", () => {
  assert.equal(C.areaCeil([cell("a", 200)], { k: "nogrid", ft: null }).k, "nogrid");
});
t("cellCeil: live vs saved, lower wins; no data = unknown", () => {
  assert.deepEqual([C.cellCeil({ ft: 200 }, { k: "ok", ceil: 100 }).ft, C.cellCeil({ ft: 200 }, { k: "ok", ceil: 100 }).src], [100, "saved-lower"]);
  assert.equal(C.cellCeil({ ft: 100 }, { k: "ok", ceil: 200 }).src, "live");
  assert.equal(C.cellCeil(null, { k: "nogrid" }).k, "nogrid");
  assert.equal(C.cellCeil(null, { k: "ok", ceil: 150 }).ft, 150, "live says no cell, saved has one: use the number");
  assert.equal(C.cellCeil(undefined, { k: "ok", ceil: 150 }).src, "saved");
  assert.equal(C.cellCeil(undefined, { k: "outside" }).k, "unk");
  assert.equal(C.cellCeil(undefined, null).k, "unk");
});

// ---- Fix 3: altitude source and the map's value ----
t("acceptance 3: typed altitude then a map edit -> ask (never overwrite silently)", () => {
  const d = C.altSyncDecision("250", "user", 100, "");
  assert.deepEqual(d, { action: "ask", from: 250, value: 100 });
});
t("altitude set from the map follows the map without asking", () => {
  assert.deepEqual(C.altSyncDecision("200", "map", 100, ""), { action: "set", value: 100 });
});
t("nothing to do: same value, default altitude, no usable map value (0 or unknown)", () => {
  assert.equal(C.altSyncDecision("100", "user", 100).action, "none");
  assert.equal(C.altSyncDecision("", "", 100).action, "none");
  assert.equal(C.altSyncDecision("250", "user", null).action, "none");
  assert.equal(C.altSyncDecision("250", "map", 0).action, "none", "a 0 ft cell never becomes a requested altitude");
});
t("Keep is remembered for the same pair, asked again when the map value changes", () => {
  assert.equal(C.altSyncDecision("250", "user", 100, "250|100").action, "none");
  assert.equal(C.altSyncDecision("250", "user", 200, "250|100").action, "ask");
});
t("flights keep the altitude source (and only known values)", () => {
  assert.equal(C.newFlight({ alt: "250", altSrc: "user" }).altSrc, "user");
  assert.equal(C.newFlight({ alt: "250", altSrc: "bogus" }).altSrc, "");
  assert.equal(C.duplicateFlight(C.newFlight({ alt: "100", altSrc: "map", loc: { lat: 34, lon: -118 } }), "2026-12-09T10:00").altSrc, "map");
});

// ---- Fix 4: planned start ----
t("acceptance 4: the default start is the next quarter hour, always in the future", () => {
  const cases = [["2026-12-08T10:00:00", "10:15"], ["2026-12-08T10:00:01", "10:15"], ["2026-12-08T10:14:59", "10:15"], ["2026-12-08T10:15:00", "10:30"], ["2026-12-08T10:52:10", "11:00"], ["2026-12-08T23:50:00", "00:00"]];
  for (const [now, want] of cases) {
    const n = new Date(now), d = C.nextQuarter(n);
    assert.ok(d > n, now + " -> future");
    assert.equal(String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0"), want, now);
    assert.equal(d.getSeconds(), 0);
    assert.equal(C.startCheck(d, n).k, "ok");
  }
});
t("acceptance 4: a start in the past is a validation error (field + to-do list)", () => {
  const now = new Date("2026-12-08T10:00:00");
  const c = C.startCheck(new Date("2026-12-08T09:30:00"), now);
  assert.equal(c.k, "past"); assert.match(c.txt, /in the past \(30 min ago\)/);
  const iss = C.pilotIssues(profile, { needed: false, done: true }, { start: c });
  assert.ok(iss.some(i => i.id === "start" && i.section === "flight"), "listed outside LAANC airspace too");
  assert.ok(C.pilotIssues(profile, { needed: true, done: false }, { start: c }).some(i => i.id === "start" && i.section === "laanc"));
  // validateRequest agrees
  const v = C.validateRequest({ start: new Date("2026-12-08T09:30:00"), durMin: 60, alt: 100, purpose: "x", ftype: "commercial", phone: "3105551212" }, { now, ceil: { k: "ok", ft: 200 } });
  assert.ok(v.errors.some(e => /in the past/.test(e)));
});
t("within a minute is not 'past'; over 90 days is flagged; no start = nothing", () => {
  const now = new Date("2026-12-08T10:00:00");
  assert.equal(C.startCheck(new Date("2026-12-08T09:59:30"), now).k, "ok");
  assert.equal(C.startCheck(new Date("2027-04-01T10:00:00"), now).k, "far");
  assert.equal(C.startCheck(null, now).k, "none");
});
t("time zone label names the zone", () => { assert.match(C.tzLabel(new Date("2026-12-08T10:00:00")), /^[A-Z][A-Za-z0-9+:\-]+/); });

// ---- Fix 5: ground elevation unknown, not zero ----
t("acceptance 5: a failed elevation lookup = 'Unknown', never 0", () => {
  for (const err of ["timed out", "not reachable", "no value returned"]) {
    const v = C.elevView({ ft: null, src: "", err });
    assert.equal(v.txt, "Unknown"); assert.equal(v.k, "unk"); assert.equal(v.ft, null);
  }
  assert.equal(C.elevView({ ft: null, src: "" }).txt, "Loading…", "still loading is not Unknown and not 0");
  assert.equal(C.elevView({ ft: 77, at: new Date() }).txt, "77 ft MSL");
  assert.equal(C.elevView({ ft: 0, at: new Date() }).txt, "0 ft MSL", "a real sea-level reading stays 0");
});
t("an empty or no-data USGS answer is null, not 0", () => {
  for (const j of [{ value: null }, { value: "" }, {}, null, { value: -1000000 }, { value: "abc" }, { value: "  " }, 0, { value: [] }, { value: false }]) assert.strictEqual(C.parseElev(j), null, JSON.stringify(j));
  assert.strictEqual(C.parseElev({ value: "123.4" }), 123.4);
  assert.strictEqual(C.parseElev({ value: 0 }), 0);
});
t("MSL conversions say 'unavailable' when the ground is unknown", () => {
  assert.equal(C.mslTxt(200, null), "MSL unavailable");
  assert.equal(C.mslTxt(200, 58), "258 ft MSL");
  assert.equal(C.mslTxt(90, 58), "148 ft MSL");
  assert.equal(C.mslTxt(200, -10), "190 ft MSL");
  assert.equal(C.mslTxt(200, 77), "277 ft MSL");
  const r = C.explainStatus({ controlled: true, classes: ["D"], airports: [], ceil: { k: "ok", ft: 200, src: "live" }, groundFt: null, now: new Date(), left: 0, fails: [], cautions: [], ov: { k: "hold", t: "Hold", d: "x" }, auth: { state: "none" } });
  assert.match(r.why, /MSL unavailable/); assert.doesNotMatch(r.why, /\b0 ft MSL|\b200 ft above sea level/);
  const g = C.explainStatus({ controlled: true, classes: ["D"], airports: [], ceil: { k: "ok", ft: 200 }, groundFt: null, now: new Date(), left: 0, fails: [], cautions: [], ov: { k: "go", t: "GO", d: "x" }, auth: { state: "ok", num: "A1", alt: 150, to: new Date() } });
  assert.match(g.why, /150 ft AGL \(MSL unavailable: ground elevation unknown\)/);
});

// ---- Fix 6: GPS accuracy ----
t("acceptance 6: GPS accuracy 71 m -> accuracy warning", () => {
  const w = C.gpsAccWarn(71);
  assert.ok(w); assert.equal(w.txt, "Location accuracy is ±71 m. Confirm or drag the pin.");
  assert.equal(C.gpsAccWarn(30), null, "30 m is the limit (not worse than 30)");
  assert.equal(C.gpsAccWarn(12), null);
  assert.equal(C.gpsAccWarn(null), null);
  assert.equal(C.GPS_WARN_M, 30);
});
t("neighbouring LAANC cell within the accuracy radius is found (with direction and distance)", () => {
  const y = Math.floor(33.902 * 120), x = Math.floor(-118.367 * 120);
  const lat = (y + 1) / 120 - 20 / 111320, lon = (x + 0.5) / 120; // 20 m south of the north edge, mid cell east-west
  const nb = C.nearCellEdges(lat, lon, 71);
  assert.equal(nb.length, 1); assert.equal(nb[0].dir, "N"); assert.equal(nb[0].key, x + "," + (y + 1)); assert.ok(Math.abs(nb[0].distM - 20) <= 1);
  assert.deepEqual(C.nearCellEdges(lat, lon, 10), [], "10 m accuracy: the edge is outside the circle");
  // a corner: north + east + the diagonal cell
  const nc = C.nearCellEdges((y + 1) / 120 - 15 / 111320, (x + 1) / 120 - 15 / (111320 * Math.cos(lat * Math.PI / 180)), 71);
  assert.deepEqual(nc.map(c => c.dir).sort(), ["E", "N", "NE"]);
});

console.log(n + " tests passed");
