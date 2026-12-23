// Tests for the TFR import (api/_tfr). Fixtures are real FAA samples saved 2026-11-26 (plus one broken file).
// Run: node tools/tests/tfr.test.js        Live smoke test against tfr.faa.gov: RUN_LIVE=1 node tools/tests/tfr.test.js
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const { parseList, parseShapes, parseDetail, coord } = require("../../api/_tfr/parse");
const { checkRadius, checkPoint, activeDuring, nextStart, distanceMi } = require("../../api/_tfr/check");
const { makeStore, resetForTests } = require("../../api/_tfr/store");
const F = (n) => fs.readFileSync(path.join(__dirname, "fixtures/tfr", n), "utf8");

let n = 0;
const tests = [];
const t = (name, fn) => tests.push([name, fn]);
const H = 3600000;

// ---- parse ----
t("list and shapes validate (real samples)", () => {
  const list = parseList(JSON.parse(F("list.json")));
  assert.ok(list.length > 10 && list.every((x) => /^\d+\/\d+$/.test(x.notam_id)));
  assert.ok(parseShapes(JSON.parse(F("shapes.json"))).features.length > 10);
});
t("unknown list shape fails visibly", () => {
  assert.throws(() => parseList({ not: "a list" }));
  assert.throws(() => parseList([{ notam_id: "../../etc" }]));
  assert.throws(() => parseShapes({ type: "Nope" }));
});
t("coordinates: N/S/E/W", () => { assert.equal(coord("39.97750645N"), 39.97750645); assert.equal(coord("086.13W"), -86.13); assert.ok(isNaN(coord("abc"))); });
t("circle TFR with a daily schedule (Carmel, IN)", () => {
  const d = parseDetail(F("daily-circle.xml"));
  assert.equal(d.areas.length, 1);
  const a = d.areas[0];
  assert.ok(a.polygon && a.polygon.coordinates[0].length >= 30);
  assert.deepEqual(a.lower, { ft: 0, ref: "AGL" }); assert.deepEqual(a.upper, { ft: 400, ref: "AGL" });
  assert.deepEqual(a.schedule.daily, { start: "20:30", end: "02:00" });
});
t("launch TFR: AGL floor, MSL ceiling", () => { const a = parseDetail(F("launch-polygon.xml")).areas[0]; assert.equal(a.upper.ref, "MSL"); assert.equal(a.upper.ft, 18000); });
t("multi-area TFR keeps each area's own times", () => {
  const d = parseDetail(F("multi-area.xml"));
  assert.equal(d.areas.length, 3);
  assert.notEqual(d.areas[0].schedule.from, d.areas[2].schedule.from);
});
t("TFR with no end date (Disneyland) parses with open-ended times", () => {
  const a = parseDetail(F("no-end-date.xml")).areas[0];
  assert.ok(a.polygon); assert.equal(a.schedule.to, null); assert.equal(a.upper.ft, 3000);
});
t("unparseable geometry is kept as area-unknown, not dropped", () => {
  const d = parseDetail(F("unparseable.xml"));
  assert.equal(d.areas.length, 1); assert.equal(d.areas[0].polygon, null);
  const hits = checkRadius([{ notamId: "9/9999", areas: d.areas }], 33.9, -118.3, 10, Date.now(), Date.now() + H);
  assert.equal(hits.length, 1); assert.equal(hits[0].areaKnown, false);
  assert.throws(() => parseDetail("<html>Page Not Found</html>"));
});

// ---- geometry ----
const disney = parseDetail(F("no-end-date.xml")).areas;
const DIS = { notamId: "6/6925", areas: disney };
t("point inside the Disneyland TFR", () => { assert.equal(distanceMi(33.8121, -117.919, disney[0].polygon), 0); });
t("point 1.5 mi outside: distance, not inside; radius 5 finds it, radius 1 does not", () => {
  const d = distanceMi(33.746, -117.867, disney[0].polygon);
  assert.ok(d > 1.3 && d < 1.7, String(d));
  assert.equal(checkRadius([DIS], 33.746, -117.867, 5, Date.now(), Date.now() + H).length, 1);
  assert.equal(checkRadius([DIS], 33.746, -117.867, 1, Date.now(), Date.now() + H).length, 0);
});
t("boundary: a point on the edge counts as inside", () => {
  const [lon, lat] = disney[0].polygon.coordinates[0][0];
  assert.equal(distanceMi(lat, lon, disney[0].polygon), 0);
});

// ---- time ----
const s = (from, to, daily) => ({ from, to, daily: daily || null });
t("expired areas are dropped; future ones are kept but not active", () => {
  const now = Date.parse("2026-11-26T12:00:00Z");
  const area = (sch) => ({ name: "A", polygon: disney[0].polygon, lower: null, upper: null, schedule: sch });
  assert.equal(checkRadius([{ notamId: "1/1", areas: [area(s("2026-11-01T00:00:00Z", "2026-11-02T00:00:00Z"))] }], 33.8121, -117.919, 1, now, now + H).length, 0);
  const fut = checkRadius([{ notamId: "1/2", areas: [area(s("2026-11-27T00:00:00Z", "2026-11-28T00:00:00Z"))] }], 33.8121, -117.919, 1, now, now + H);
  assert.equal(fut.length, 1); assert.equal(fut[0].areas[0].activeDuringFlight, false); assert.equal(fut[0].areas[0].nextStart, "2026-11-27T00:00:00.000Z");
});
t("daily window across midnight UTC (20:30-02:00)", () => {
  const sch = s("2026-11-26T20:30:00Z", "2026-12-25T02:00:00Z", { start: "20:30", end: "02:00" });
  const at = (iso) => Date.parse(iso);
  assert.equal(activeDuring(sch, at("2026-11-30T23:00:00Z"), at("2026-11-30T23:30:00Z")), true);
  assert.equal(activeDuring(sch, at("2026-12-01T01:00:00Z"), at("2026-12-01T01:30:00Z")), true); // after midnight
  assert.equal(activeDuring(sch, at("2026-11-30T12:00:00Z"), at("2026-11-30T13:00:00Z")), false);
  assert.equal(nextStart(sch, at("2026-11-30T12:00:00Z")), "2026-11-30T20:30:00.000Z");
});
t("checkPoint: active at the time, inside", () => {
  const now = Date.now();
  assert.equal(checkPoint([DIS], 33.8121, -117.919, now).length, 1);
  assert.equal(checkPoint([DIS], 33.746, -117.867, now).length, 0);
});

const { tfrWindow } = require("../../src/core");
t("expired and invalid flight times are skipped locally", () => {
  const now = Date.parse("2026-12-23T12:00:00Z");
  for (const [start, minutes] of [[now-H,60],[now-24*H,30],[NaN,60],[now,0],[now,10081],[now+2400*H,1]]) {
    assert.ok(tfrWindow(start,minutes,now).reason);
  }
});
t("the remaining flight window keeps the original end and never reverses", () => {
  const now = Date.parse("2026-12-23T12:03:00Z");
  const w = tfrWindow(now-2*H,125,now);
  assert.equal(Date.parse(w.from),now-3*60000);
  assert.equal(Date.parse(w.to),now+5*60000);
  const future = tfrWindow(now+H,60,now);
  assert.equal(Date.parse(future.from),now+H);
  assert.equal(Date.parse(future.to),now+2*H);
});

// ---- store: stale and failure ----
function fakeSource(seq) { let i = 0; return { fetchList: async () => { const v = seq[Math.min(i++, seq.length - 1)]; if (v instanceof Error) throw v; return v; }, fetchShapes: async () => ({ type: "FeatureCollection", features: [] }), fetchDetail: async () => ({ name: "", areas: [] }) }; }
const LIST = (k) => Array.from({ length: k }, (_, j) => ({ notam_id: "6/" + (100 + j), type: "HAZARDS", facility: "", state: "CA", description: "x", creation_date: "" }));
t("overlapping requests share downloads and respect the five-minute cooldown", async () => {
  resetForTests();
  let clock = 0, lists = 0, details = 0;
  const source = fakeSource([]);
  source.fetchList = async () => { lists++; return LIST(1); };
  source.fetchDetail = async () => { details++; return { areas: [] }; };
  const st = makeStore(source, () => clock);
  const [a,b] = await Promise.all([st.dataset(),st.dataset()]);
  await Promise.all([st.detailFor(a.list[0]),st.detailFor(b.list[0])]);
  clock = 299999;
  await st.dataset();
  assert.equal(lists, 1);
  assert.equal(details, 1);
  clock++;
  await st.dataset();
  assert.equal(lists, 2);
});
t("a failed first download cannot cause a retry storm", async () => {
  resetForTests();
  let clock = 0;
  const st = makeStore(fakeSource([new Error("down"),LIST(1)]), () => clock);
  assert.equal((await st.dataset()).list, null);
  clock = 299999;
  assert.equal((await st.dataset()).list, null);
  clock++;
  assert.equal((await st.dataset()).list.length, 1);
});
t("fetch failure keeps the last good copy and flags stale", async () => {
  resetForTests(); let clock = 0; const st = makeStore(fakeSource([LIST(10), new Error("FAA TFR server HTTP 503")]), () => clock);
  let d = await st.dataset(); assert.equal(d.list.length, 10); assert.equal(d.stale, false);
  clock += 6 * 60000; d = await st.dataset();
  assert.equal(d.list.length, 10); assert.equal(d.stale, true); assert.match(d.error, /503/);
});
t("an empty response does not wipe the store", async () => {
  resetForTests(); let clock = 0; const st = makeStore(fakeSource([LIST(10), []]), () => clock);
  await st.dataset(); clock += 6 * 60000; const d = await st.dataset();
  assert.equal(d.list.length, 10); assert.equal(d.stale, true); assert.match(d.error, /empty/);
});
t("a sudden drop of more than half is treated as a bad response", async () => {
  resetForTests(); let clock = 0; const st = makeStore(fakeSource([LIST(40), LIST(5)]), () => clock);
  await st.dataset(); clock += 6 * 60000; const d = await st.dataset();
  assert.equal(d.list.length, 40); assert.match(d.error, /dropped/);
});
t("data older than 15 minutes is stale even without an error", async () => {
  resetForTests(); let clock = 0; const st = makeStore(fakeSource([LIST(10), new Error("down")]), () => clock);
  await st.dataset(); clock += 16 * 60000; const d = await st.dataset(); assert.equal(d.stale, true);
});
t("first fetch failing gives no data at all (no fake 'clear')", async () => {
  resetForTests(); const st = makeStore(fakeSource([new Error("down")]), () => 0); const d = await st.dataset();
  assert.equal(d.list, null); assert.equal(d.stale, true);
});

// ---- endpoint validation ----
t("endpoint rejects bad input", async () => {
  const f = require("../../api/tfr.js");
  const call = (q) => new Promise((r) => { const res = { status(c) { this.c = c; return this; }, json(o) { r([this.c, o]); }, setHeader() {} }; f({ query: q }, res); });
  assert.equal((await call({ lat: "x", lon: "1" }))[0], 400);
  assert.equal((await call({ lat: "33.9", lon: "-118.3", r: "50" }))[0], 400);
  assert.equal((await call({ lat: "33.9", lon: "-118.3", from: "yesterday" }))[0], 400);
});
// ---- state list mode (/api/tfr?state=CA): CA + nationwide only, distance from the map shape, visible failure ----
t("state list: CA + USA only, distance from shape, bad state rejected, failure is 502 not an empty list", async () => {
  const src = require("../../api/_tfr/source"), orig = { l: src.fetchList, s: src.fetchShapes };
  const f = require("../../api/tfr.js");
  const call = (q) => new Promise((r) => { const res = { status(c) { this.c = c; return this; }, json(o) { r([this.c, o]); }, setHeader() {} }; f({ query: q }, res); });
  try {
    assert.equal((await call({ state: "California" }))[0], 400);
    resetForTests();
    src.fetchList = async () => [
      { notam_id: "6/1", type: "SECURITY", facility: "ZLA", state: "CA", description: "Anaheim, CA", creation_date: "" },
      { notam_id: "6/2", type: "SECURITY", facility: "ZDC", state: "USA", description: "stadiums", creation_date: "" },
      { notam_id: "6/3", type: "HAZARDS", facility: "ZLA", state: "NV", description: "Las Vegas, NV", creation_date: "" },
      { notam_id: "6/4", type: "VIP", facility: "ZOA", state: "CA", description: "no shape", creation_date: "" }];
    const sq = (x, y) => ({ type: "Polygon", coordinates: [[[x, y], [x + 0.02, y], [x + 0.02, y + 0.02], [x, y + 0.02], [x, y]]] });
    src.fetchShapes = async () => ({ type: "FeatureCollection", features: [
      { type: "Feature", geometry: sq(-117.93, 33.80), properties: { NOTAM_KEY: "6/1-1-FDC-F" } },
      { type: "Feature", geometry: sq(-115.2, 36.1), properties: { NOTAM_KEY: "6/3-1-FDC-F" } }] });
    const [c, o] = await call({ state: "ca", lat: "33.81", lon: "-117.92" });
    assert.equal(c, 200); assert.equal(o.list, true); assert.equal(o.state, "CA");
    assert.deepEqual(o.items.map((x) => x.notamId), ["6/1", "6/2", "6/4"]);
    assert.equal(o.items[0].mi, 0); assert.equal(o.items[2].mi, null); assert.equal(o.items[2].mapped, false);
    assert.ok(o.fetchedAt && o.disclaimer && /tfr3\/\?page=detail_6_1$/.test(o.items[0].link));
    const [, o2] = await call({ state: "CA" }); assert.equal(o2.items[0].mi, null); // no position: no distance
    resetForTests();
    src.fetchList = async () => { throw new Error("FAA TFR server HTTP 503"); };
    const [c3, o3] = await call({ state: "CA" });
    assert.equal(c3, 502); assert.equal(o3.total, null); assert.ok(/503/.test(o3.error));
  } finally { src.fetchList = orig.l; src.fetchShapes = orig.s; resetForTests(); }
});
if (process.env.RUN_LIVE) t("LIVE: tfr.faa.gov returns data and the Disneyland TFR is found", async () => {
  const f = require("../../api/tfr.js");
  const [c, o] = await new Promise((r) => { const res = { status(c) { this.c = c; return this; }, json(o) { r([this.c, o]); }, setHeader() {} }; f({ query: { lat: "33.8121", lon: "-117.919" } }, res); });
  assert.equal(c, 200); assert.ok(o.total > 0); console.log("     live: " + o.total + " TFRs, " + o.matches.length + " near Disneyland: " + o.matches.map((m) => m.notamId + " " + m.name).join(", "));
});

(async () => {
  for (const [name, fn] of tests) { await fn(); n++; console.log("ok  " + name); }
  console.log("\n" + n + " tests passed" + (process.env.RUN_LIVE ? " (including live)" : " (live test skipped; RUN_LIVE=1 to run it)"));
})().catch((e) => { console.error(e); process.exit(1); });
