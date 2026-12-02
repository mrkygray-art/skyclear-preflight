// Tests for the plain-English TFR box helpers in src/core.js. Run: node tools/tests/tfrtext.test.js
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const { tfrPlainTitle, shapeInfo, ringNames, durTxt } = require("../../src/core.js");
const { parseDetail } = require("../../api/_tfr/parse");
let n = 0;
const t = (name, fn) => { fn(); n++; console.log("ok  " + name); };
// a 64-point circle of radius r NM around a point (like the FAA's TFR circles)
const circle = (lat, lon, rNM) => { const R = 3440.065, d = rNM / R, la = lat * Math.PI / 180, lo = lon * Math.PI / 180, ring = [];
  for (let i = 0; i <= 64; i++) { const b = (i % 64) / 64 * 2 * Math.PI, la2 = Math.asin(Math.sin(la) * Math.cos(d) + Math.cos(la) * Math.sin(d) * Math.cos(b));
    ring.push([(lo + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(la), Math.cos(d) - Math.sin(la) * Math.sin(la2))) * 180 / Math.PI, la2 * 180 / Math.PI]); }
  return ring; };

t("VIP title in plain words: place and date from the FAA name", () => {
  const x = tfrPlainTitle("261204 Simi Valley, CA VIP", "VIP");
  assert.equal(x.vip, true); assert.equal(x.place, "Simi Valley, CA");
  assert.equal(x.text, "VIP visit to Simi Valley, CA on Fri, Dec 4, 2026");
});
t("other titles stay as the FAA wrote them; blank names fall back to the type", () => {
  assert.equal(tfrPlainTitle("2026 Disneyland", "SECURITY").text, "2026 Disneyland");
  assert.equal(tfrPlainTitle("", "HAZARDS").text, "Hazard (for example a fire, rescue or launch)");
  assert.equal(tfrPlainTitle("991399 Nowhere VIP", "VIP").vip, true); // month 13 is not a date: not parsed as a VIP date
  assert.equal(tfrPlainTitle("991399 Nowhere VIP", "VIP").place, null);
});
t("shapeInfo: a 10 NM circle is a circle of about 11.5 mi; the Disneyland TFR (3 NM) too", () => {
  const s = shapeInfo(circle(33.94, -118.41, 10));
  assert.equal(s.circle, true); assert.ok(Math.abs(s.rMi - 11.51) < 0.1, String(s.rMi));
  assert.ok(Math.abs(s.lat - 33.94) < 0.01 && Math.abs(s.lon + 118.41) < 0.01);
  const d = parseDetail(fs.readFileSync(path.join(__dirname, "fixtures/tfr/no-end-date.xml"), "utf8")).areas[0];
  const ds = shapeInfo(d.polygon.coordinates[0]); assert.equal(ds.circle, true); assert.ok(Math.abs(ds.rMi - 3.45) < 0.1, String(ds.rMi));
});
t("shapeInfo: a polygon (launch TFR) is not called a circle", () => {
  const a = parseDetail(fs.readFileSync(path.join(__dirname, "fixtures/tfr/launch-polygon.xml"), "utf8")).areas[0];
  assert.equal(shapeInfo(a.polygon.coordinates[0]).circle, false);
});
t("ringNames: nested rings around one centre are inner and outer; a ring elsewhere has no name", () => {
  const lax10 = shapeInfo(circle(33.94, -118.41, 10)), lax30 = shapeInfo(circle(33.94, -118.41, 30)), simi = shapeInfo(circle(34.25, -118.81, 30));
  assert.deepEqual(ringNames([lax30, simi, lax10]), ["outer", "", "inner"]);
  assert.deepEqual(ringNames([lax10, shapeInfo(circle(33.94, -118.41, 20)), lax30]), ["inner", "middle", "outer"]);
});
t("durations in plain words", () => {
  assert.equal(durTxt(75 * 60000), "1 h 15 min"); assert.equal(durTxt(45 * 60000), "45 min");
  assert.equal(durTxt(2 * 86400000), "2 days"); assert.equal(durTxt(26 * 3600000), "1 day 2 h"); assert.equal(durTxt(0), "");
});
console.log("\n" + n + " tests passed");
