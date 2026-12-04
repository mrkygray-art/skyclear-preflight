// Tests for the flights list helpers (src/core.js). Run: node tools/tests/flights.test.js
const assert = require("assert");
const { parseDroneStore, droneDetails, otherReg, FLIGHTS_VERSION, parseFlightStore, newFlight, duplicateFlight, flightDay, flightStale, groupFlights, flightLoc } = require("../../src/core.js");
let n = 0;
const t = (name, fn) => { fn(); n++; console.log("ok  " + name); };
const now = new Date(2026, 11, 3, 10, 0); // Thu Dec 3 2026, 10:00 local
const loc = { lat: 33.902, lon: -118.367, src: "gps", acc: 12, label: "My position", fixAt: 1, junk: { a: 1 }, stale: undefined };
const mk = (start, extra) => Object.assign(newFlight({ start, loc }, now), extra || {});

t("nothing saved yet = no data, not an error", () => { assert.deepEqual(parseFlightStore(null), { ok: true, data: null }); });
t("unreadable or unknown saved data is refused (so it is never overwritten)", () => {
  assert.equal(parseFlightStore("{not json").ok, false);
  assert.equal(parseFlightStore(JSON.stringify({ version: 2, flights: [] })).ok, false);
  assert.equal(parseFlightStore(JSON.stringify({ version: 1 })).ok, false);
  assert.equal(parseFlightStore(JSON.stringify({ version: 1, flights: [{ id: "x" }] })).ok, false);
});
t("a good save round-trips", () => {
  const f = mk("2026-12-03T13:15"), r = parseFlightStore(JSON.stringify({ version: FLIGHTS_VERSION, activeId: f.id, flights: [f] }));
  assert.ok(r.ok); assert.equal(r.data.activeId, f.id); assert.deepEqual(r.data.flights[0], f);
});
t("new flight: stable id, timestamps, version-ready fields, location trimmed to plain values", () => {
  const f = mk("2026-12-03T13:15");
  assert.match(f.id, /^f-[a-z0-9]+$/); assert.equal(f.createdAt, now.toISOString()); assert.equal(f.updatedAt, f.createdAt);
  assert.deepEqual(f.loc, { lat: 33.902, lon: -118.367, acc: 12, src: "gps", label: "My position", fixAt: 1 });
  assert.equal(f.archived, false); assert.equal(f.check, null);
  assert.notEqual(mk("x").id, mk("x").id);
});
t("a flight holds no pilot identifiers", () => {
  const f = newFlight({ start: "2026-12-03T13:15", loc, cert: "TRST123", pilot: "Name", reg: "FA3", ridId: "999" }, now);
  assert.ok(!/TRST123|FA3|"999"|Name/.test(JSON.stringify(f)));
});
t("duplicate: new id and time, same place/drone/altitude, fresh checklist, authorization and check", () => {
  const f = mk("2026-12-03T13:15", { name: "Roof job", alt: "200", acId: "dji-air-3", model: "DJI Air 3", manual: { a: true }, laanc: "ABC123", check: { at: now.toISOString() } });
  const d = duplicateFlight(f, "2026-12-04T09:00", now);
  assert.notEqual(d.id, f.id); assert.equal(d.start, "2026-12-04T09:00");
  assert.equal(d.name, "Roof job"); assert.equal(d.alt, "200"); assert.equal(d.acId, "dji-air-3"); assert.deepEqual(d.loc, f.loc);
  assert.deepEqual(d.manual, {}); assert.equal(d.laanc, ""); assert.equal(d.check, null);
});
t("stale after 60 minutes, or never checked", () => {
  assert.equal(flightStale(null, now), true);
  assert.equal(flightStale({ at: new Date(now - 59 * 60000).toISOString() }, now), false);
  assert.equal(flightStale({ at: new Date(now - 61 * 60000).toISOString() }, now), true);
});
t("grouped by day: today, the next 7 days, earlier, later, archived", () => {
  const a = mk("2026-12-03T15:00"), b = mk("2026-12-03T08:00"), c = mk("2026-12-05T09:00"), d = mk("2026-12-01T09:00"), e = mk("2026-12-20T09:00"), x = mk("2026-12-03T11:00", { archived: true, archivedAt: now.toISOString() });
  const g = groupFlights([a, b, c, d, e, x], now);
  assert.deepEqual(g.today.map(f => f.id), [b.id, a.id]);
  assert.equal(g.days.length, 7); assert.equal(g.days[0].date, "2026-12-03"); assert.equal(g.days[2].flights[0].id, c.id);
  assert.deepEqual(g.earlier.map(f => f.id), [d.id]); assert.deepEqual(g.later.map(f => f.id), [e.id]); assert.deepEqual(g.archived.map(f => f.id), [x.id]);
});
t("flight day falls back to the created date", () => { assert.equal(flightDay(mk("")), "2026-12-03"); });
t("location keeps only plain values", () => { assert.deepEqual(flightLoc({ lat: 1, lon: 2, src: "pin", pin: true, pinOk: false, label: null, acc: NaN }), { lat: 1, lon: 2, src: "pin", pin: true, pinOk: false }); });
t("flight type belongs to the flight and survives a duplicate", () => {
  const f = newFlight({ start: "2026-12-03T13:15", loc, ftype: "recreational" }, now);
  assert.equal(f.ftype, "recreational"); assert.equal(duplicateFlight(f, "2026-12-04T09:00", now).ftype, "recreational");
});
t("drone details store: empty is fine, unreadable or unknown is refused", () => {
  assert.deepEqual(parseDroneStore(null), { ok: true, data: { version: 1, drones: {} } });
  assert.equal(parseDroneStore("{bad").ok, false); assert.equal(parseDroneStore(JSON.stringify({ version: 2, drones: {} })).ok, false);
  assert.equal(parseDroneStore(JSON.stringify({ version: 1, drones: [] })).ok, false);
});
t("drone details keep only registration and Remote ID", () => {
  assert.deepEqual(droneDetails({ reg: "FA3", ridType: "std", ridId: "9", pilot: "x", cert: "y" }), { reg: "FA3", regExp: "", ridType: "std", ridId: "9" });
});
t("another drone's registration is offered, never the same drone's", () => {
  const d = { a: { reg: "FA3A" }, b: { reg: "" } };
  assert.deepEqual(otherReg(d, "b", id => id.toUpperCase()), { id: "a", reg: "FA3A", name: "A" });
  assert.equal(otherReg(d, "a"), null);
});
console.log("\n" + n + " tests passed");
