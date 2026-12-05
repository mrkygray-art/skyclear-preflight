// Tests for the flight area geometry and checks (src/core.js fa*). Run: node tools/tests/area.test.js
const assert = require("assert");
const C = require("../../src/core.js");
let n = 0;
const t = (name, fn) => { fn(); n++; console.log("ok  " + name); };
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, (msg || "") + " expected " + b + " got " + a);
const LAX = { lat: 33.9425, lon: -118.4081 };
const FT = 0.3048;

t("haversine: 1 minute of latitude is about 1,852 m (1 nautical mile)", () => near(C.faDistM([34, -118], [34 + 1 / 60, -118]), 1853.2, 2));
t("destination point goes the right distance", () => { const p = C.faDest(LAX.lat, LAX.lon, 1000, 63); near(C.faDistM([LAX.lat, LAX.lon], p), 1000, 0.01) });

t("circle by hand: radius 1,000 ft = 3,141,593 sq ft = 72.12 acres, perimeter 6,283 ft", () => {
  const a = C.faNew("circle", { center: LAX, radiusM: 1000 * FT }), m = C.faMetrics(a);
  near(m.sqft, 3141593, 5); near(m.acres, 72.12, 0.01); near(m.perimFt, 6283.2, 0.5); assert.strictEqual(m.ring.length, 32);
  m.ring.forEach(p => near(C.faDistM([LAX.lat, LAX.lon], p), 1000 * FT, 0.01));
});
t("square: center-to-corner 500 ft gives sides of 707 ft and 500,000 sq ft", () => {
  const v = C.faRegular(LAX, 500 * FT, 4, 0), a = C.faNew("square", { verts: v }), m = C.faMetrics(a);
  for (let i = 0; i < 4; i++) near(C.faDistM(v[i], v[(i + 1) % 4]) / FT, 707.1, 0.5);
  near(m.sqft, 500000, 300); assert.strictEqual(m.corners, 4);
  near(m.center[0], LAX.lat, 1e-6); near(m.center[1], LAX.lon, 1e-6);
});
t("octagon is regular: 8 equal sides, all corners the same distance from the center", () => {
  const v = C.faRegular(LAX, 300, 8, 10); assert.strictEqual(v.length, 8);
  const s0 = C.faDistM(v[0], v[1]); for (let i = 0; i < 8; i++) { near(C.faDistM(v[i], v[(i + 1) % 8]), s0, 0.05); near(C.faDistM([LAX.lat, LAX.lon], v[i]), 300, 0.01) }
  near(C.faMetrics(C.faNew("octagon", { verts: v })).areaM2, 2 * Math.SQRT2 * 300 * 300, 15); // regular octagon area = 2*sqrt(2)*R^2
});
t("rectangle by hand: 0.01 deg lat x 0.01 deg lon at 34 N is about 1,112 m x 922 m", () => {
  const v = C.faRectangle([34.00, -118.00], [34.01, -117.99]), m = C.faMetrics(C.faNew("rectangle", { verts: v }));
  near(C.faDistM(v[0], v[3]), 1112.0, 1); near(C.faDistM(v[0], v[1]), 921.9, 1); near(m.areaM2, 1112.0 * 921.9, 2500);
});
t("rotation keeps the size and the center", () => {
  const v = C.faRegular(LAX, 400, 4, 0), r = C.faRotate(v, 30, [LAX.lat, LAX.lon]);
  r.forEach(p => near(C.faDistM([LAX.lat, LAX.lon], p), 400, 0.2));
  near(C.faMetrics(C.faNew("polygon", { verts: r })).areaM2, C.faMetrics(C.faNew("polygon", { verts: v })).areaM2, 5);
});
t("validation: fewer than 3 corners is refused", () => { const v = C.faValidate(C.faNew("polygon", { verts: [[34, -118], [34.001, -118]] })); assert.ok(!v.ok); assert.match(v.errors[0], /at least 3 corners/) });
t("validation: a bow-tie (crossing edges) is refused", () => { const v = C.faValidate(C.faNew("polygon", { verts: [[34, -118], [34.001, -117.999], [34, -117.999], [34.001, -118]] })); assert.ok(!v.ok); assert.match(v.errors[0], /cross/) });
t("validation: a normal polygon and circle pass", () => { assert.ok(C.faValidate(C.faNew("polygon", { verts: [[34, -118], [34.001, -118], [34.001, -117.999]] })).ok); assert.ok(C.faValidate(C.faNew("circle", { center: LAX, radiusM: 50 })).ok) });
t("validation: a circle needs a radius", () => assert.strictEqual(C.faNew("circle", { center: LAX, radiusM: 0 }), null));
t("point inside: polygon and circle", () => {
  const sq = C.faNew("square", { verts: C.faRegular(LAX, 300, 4, 0) }), ci = C.faNew("circle", { center: LAX, radiusM: 300 });
  assert.ok(C.faContains(sq, LAX.lat, LAX.lon)); assert.ok(!C.faContains(sq, LAX.lat + 0.01, LAX.lon));
  const edge = C.faDest(LAX.lat, LAX.lon, 290, 90), out = C.faDest(LAX.lat, LAX.lon, 310, 90);
  assert.ok(C.faContains(ci, edge[0], edge[1])); assert.ok(!C.faContains(ci, out[0], out[1]));
});
t("GeoJSON: Polygon, longitude first, closed ring", () => {
  const g = C.faGeoJSON(C.faNew("polygon", { verts: [[34, -118], [34.001, -118], [34.001, -117.999]] }));
  assert.strictEqual(g.type, "Feature"); assert.strictEqual(g.geometry.type, "Polygon");
  const r = g.geometry.coordinates[0]; assert.strictEqual(r.length, 4); assert.deepStrictEqual(r[0], r[3]); assert.deepStrictEqual(r[0], [-118, 34]);
});
t("GeoJSON circle: 33-point closed ring plus radius_ft", () => { const g = C.faGeoJSON(C.faNew("circle", { center: LAX, radiusM: 100 * FT })); assert.strictEqual(g.geometry.coordinates[0].length, 33); assert.strictEqual(g.properties.radius_ft, 100) });
t("size warning: over 640 acres", () => { const a = C.faNew("circle", { center: LAX, radiusM: 1000 }); assert.ok(C.faWarnings(a, LAX).some(w => /acres/.test(w))) });
t("size warning: part of the area over 1 mile from launch", () => { const c = C.faDest(LAX.lat, LAX.lon, 1700, 0), a = C.faNew("circle", { center: { lat: c[0], lon: c[1] }, radiusM: 50 }); assert.ok(C.faWarnings(a, LAX).some(w => /mi from the launch/.test(w))) });
t("size warning: a small area near launch has none", () => assert.deepStrictEqual(C.faWarnings(C.faNew("circle", { center: LAX, radiusM: 150 }), LAX), []));
t("cells: a small square inside one 1/120-degree square touches 1 cell", () => {
  const c = { lat: (Math.floor(34 * 120) + 0.5) / 120, lon: (Math.floor(-118 * 120) + 0.5) / 120 };
  assert.deepStrictEqual(C.faCells(C.faNew("square", { verts: C.faRegular(c, 50, 4, 0) })), [Math.floor(c.lon * 120) + "," + Math.floor(c.lat * 120)]);
});
t("cells: an area across a grid line touches both cells", () => {
  const c = { lat: Math.floor(34 * 120) / 120, lon: (Math.floor(-118 * 120) + 0.5) / 120 };
  assert.strictEqual(C.faCells(C.faNew("square", { verts: C.faRegular(c, 50, 4, 0) })).length, 2);
});
const baseIn = (extra) => Object.assign({ tfrState: "live", tfrs: [], tfrRadiusMi: 10, cellCeil: () => ({ k: "ok", ceil: 200 }), obsState: "live", obstacles: [], obsRadiusMi: 5, launch: LAX }, extra || {});
const sq = () => C.faNew("square", { verts: C.faRegular(LAX, 300, 4, 0) });
t("checks: all clear gives three green notes and suggests the ceiling", () => {
  const r = C.faChecks(sq(), baseIn()); assert.deepStrictEqual(r.list.map(x => x.k), ["ok", "ok", "ok"]); assert.strictEqual(r.suggestFt, 200);
});
t("checks: lowest ceiling among touched squares", () => {
  let i = 0; const r = C.faChecks(C.faNew("circle", { center: LAX, radiusM: 1500 }), baseIn({ cellCeil: () => ({ k: "ok", ceil: [100, 200, 50, 400][i++ % 4] }) }));
  assert.strictEqual(r.suggestFt, 50); assert.match(r.list[1].txt, /Up to 50 ft/);
});
t("checks: a 0 ft square makes it a note (further coordination)", () => { const r = C.faChecks(sq(), baseIn({ cellCeil: () => ({ k: "ok", ceil: 0 }) })); assert.strictEqual(r.list[1].k, "note"); assert.strictEqual(r.suggestFt, 0) });
t("checks: TFR overlap is a note with its name", () => {
  const tfr = { name: "VIP visit", ring: C.faCirclePts({ lat: LAX.lat + 0.004, lon: LAX.lon }, 600) };
  const r = C.faChecks(sq(), baseIn({ tfrs: [tfr] })); assert.strictEqual(r.list[0].k, "note"); assert.match(r.list[0].txt, /VIP visit/);
});
t("checks: a TFR nearby but not touching is OK", () => { const tfr = { name: "Far", ring: C.faCirclePts({ lat: LAX.lat + 0.05, lon: LAX.lon }, 600) }; assert.strictEqual(C.faChecks(sq(), baseIn({ tfrs: [tfr] })).list[0].k, "ok") });
t("checks: obstacles inside counted, tallest named; outside ignored", () => {
  const r = C.faChecks(sq(), baseIn({ obstacles: [{ lat: LAX.lat, lon: LAX.lon, agl: 120, type: "Tower" }, { lat: LAX.lat + 0.0005, lon: LAX.lon, agl: 60, type: "Pole" }, { lat: LAX.lat + 0.05, lon: LAX.lon, agl: 900, type: "Tower" }] }));
  assert.strictEqual(r.list[2].k, "note"); assert.strictEqual(r.list[2].count, 2); assert.strictEqual(r.list[2].tallest, 120);
});
t("checks: data not loaded says Not checked", () => { const r = C.faChecks(sq(), baseIn({ tfrState: "error", cellCeil: null, obsState: "error" })); assert.deepStrictEqual(r.list.map(x => x.k), ["unk", "unk", "unk"]) });
t("checks: an invalid area gets no checks", () => assert.deepStrictEqual(C.faChecks(C.faNew("polygon", { verts: [[34, -118], [34.001, -118]] }), baseIn()).list, []));
t("parse: malformed areas are dropped, good ones kept", () => {
  assert.strictEqual(C.faParse({ version: 2, type: "circle" }), null); assert.strictEqual(C.faParse({ version: 1, type: "polygon", verts: [[1, "x"]] }), null);
  const a = C.faParse({ version: 1, type: "circle", center: LAX, radiusM: 10, createdAt: "2026-12-05T00:00:00Z" }); assert.ok(a.id && a.updatedAt === "2026-12-05T00:00:00Z");
});
t("flights: a new flight carries an area and Duplicate copies it with a new id", () => {
  const a = C.faNew("circle", { center: LAX, radiusM: 100 }), f = C.newFlight({ loc: { lat: LAX.lat, lon: LAX.lon, src: "preset", label: "LAX" }, area: a }, new Date());
  assert.strictEqual(f.area.radiusM, 100); const d = C.duplicateFlight(f, "2026-12-06T09:00", new Date());
  assert.strictEqual(d.area.radiusM, 100); assert.notStrictEqual(d.area.id, f.area.id);
  assert.strictEqual(C.newFlight({ loc: { lat: 1, lon: 1 } }, new Date()).area, null);
});
t("flights: a saved list with an area loads unchanged; old lists without areas still load", () => {
  const a = C.faNew("circle", { center: LAX, radiusM: 100 }), raw = JSON.stringify({ version: 1, activeId: "x", flights: [{ id: "x", loc: { lat: 1, lon: 2 }, area: a }, { id: "y", loc: { lat: 1, lon: 2 } }] });
  const r = C.parseFlightStore(raw); assert.ok(r.ok); assert.strictEqual(r.data.flights[0].area.radiusM, 100); assert.strictEqual(r.data.flights[1].area, undefined);
});
t("text: coordinates and summary", () => { const a = sq(), s = C.faCoordsText(a); assert.match(s, /Corners:\n1\. 33\.9/); assert.match(C.faSummary(a), /^Square, 4 corners, .* acres, center 33\.94250, -118\.40810$/) });
t("record summary: polygon lists every corner on one line, circle gives center + radius, bad shape adds nothing", () => {
  const base = { ftype: "commercial", purpose: "Inspection", model: "DJI Air 3", reg: "FA3999999", ridType: "std", ridId: "1581F", light: "Daytime", alt: 200, near: "Hawthorne", lat: 33.9, lon: -118.3, pilot: "Sample Pilot", cert: "TRST1" };
  const r = C.airhubSummary(Object.assign({ area: sq() }, base));
  assert.match(r.text, /GPS: 33\.90000, -118\.30000\. FLIGHT AREA: square, 4 corners \(.* acres, perimeter .*\), corners 33\.9\d{5}, -118\.4\d{5}; .*\. PILOT: Sample Pilot/);
  assert.strictEqual((r.text.match(/; /g) || []).length, 3); assert.ok(!/\n/.test(r.text)); assert.deepStrictEqual(r.missing, []);
  const c = C.airhubSummary(Object.assign({ area: C.faNew("circle", { center: LAX, radiusM: 304.8 }) }, base)).text;
  assert.match(c, /FLIGHT AREA: circle, radius 1,000 ft \(72 acres, perimeter 1\.19 mi\), center 33\.942500, -118\.408100\. PILOT/);
  const bow = C.faNew("polygon", { verts: [[33.94, -118.41], [33.95, -118.40], [33.94, -118.40], [33.95, -118.41]] });
  assert.ok(!/FLIGHT AREA/.test(C.airhubSummary(Object.assign({ area: bow }, base)).text));
  assert.ok(!/FLIGHT AREA/.test(C.airhubSummary(base).text));
});
console.log(`\n${n} passed`);
