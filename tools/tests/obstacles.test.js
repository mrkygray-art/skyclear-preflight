// Tests for the obstacle data (data/dof, built by tools/dof/make_dof.py from the FAA Digital Obstacle File)
// and the obstacle helpers in src/core.js. Run: node tools/tests/obstacles.test.js
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const { obsNear, obsSummary, obsTypeName, explainStatus, distMi } = require("../../src/core.js");
const DOF = path.join(__dirname, "../../data/dof");
const idx = JSON.parse(fs.readFileSync(path.join(DOF, "index.json"), "utf8"));
const cell = (k) => JSON.parse(fs.readFileSync(path.join(DOF, "c", k + ".json"), "utf8"));

let n = 0;
const t = (name, fn) => { fn(); n++; console.log("ok  " + name); };

t("index: FAA source, currency date, every listed square has a file, counts add up", () => {
  assert.equal(idx.source, "FAA Digital Obstacle File");
  assert.match(idx.currency, /^\d\d\/\d\d\/\d\d$/);
  let total = 0;
  for (const k of idx.cells) { const c = cell(k); total += c.length; }
  assert.equal(total, idx.count);
  assert.equal(fs.readdirSync(path.join(DOF, "c")).length, idx.cells.length);
  assert.ok(idx.count > 60000, String(idx.count));
});
t("rows are inside their square and have sane heights", () => {
  for (const k of idx.cells.slice(0, 200)) {
    const [ky, kx] = k.split("_").map(Number);
    for (const o of cell(k)) {
      assert.equal(Math.floor(o[0] * 4), ky); assert.equal(Math.floor(o[1] * 4), kx);
      assert.ok(o[2] >= 0 && o[2] < 16000, "agl " + o[2]); // tethered balloons (Fort Huachuca, Yuma) reach about 14,000 ft AGL assert.ok(o[3] > -300 && o[3] < 16000, "amsl " + o[3]);
    }
  }
});
t("below-sea-level obstacles (Imperial Valley) are included", () => {
  const all = idx.cells.filter((k) => k.startsWith("131_")).flatMap(cell);
  assert.ok(all.some((o) => o[3] < 0));
});
const HHR = { lat: 33.9164, lon: -118.3526 };
const near = (r) => {
  const keys = []; for (let y = Math.floor((HHR.lat - 0.2) * 4); y <= Math.floor((HHR.lat + 0.2) * 4); y++) for (let x = Math.floor((HHR.lon - 0.25) * 4); x <= Math.floor((HHR.lon + 0.25) * 4); x++) if (idx.cells.includes(y + "_" + x)) keys.push(y + "_" + x);
  return obsNear(keys.flatMap(cell), idx.types, HHR.lat, HHR.lon, r);
};
t("obsNear: only within the radius, nearest first, with distance and bearing", () => {
  const l3 = near(3), l5 = near(5);
  assert.ok(l3.length > 10 && l5.length > l3.length, l3.length + " " + l5.length);
  assert.ok(l3.every((o) => o.mi <= 3 && Math.abs(o.mi - distMi(HHR.lat, HHR.lon, o.lat, o.lon)) < 1e-9));
  for (let i = 1; i < l3.length; i++) assert.ok(l3[i].mi >= l3[i - 1].mi);
  assert.ok(l3.every((o) => o.brg >= 0 && o.brg < 360 && typeof o.type === "string"));
});
t("obsSummary: count, tallest and nearest; empty list is safe", () => {
  const s = obsSummary(near(3));
  assert.deepEqual(s.nearest, near(3)[0]); assert.ok(near(3).every((o) => o.agl <= s.tallest.agl));
  assert.deepEqual(obsSummary([]), { count: 0, tallest: null, nearest: null });
});
t("type names in plain words", () => {
  assert.equal(obsTypeName("T-L TWR"), "transmission line tower"); assert.equal(obsTypeName("BLDG"), "building"); assert.equal(obsTypeName("TOWER"), "tower");
});
t("the obstacle note never changes the call or the action", () => {
  const base = { controlled: true, classes: ["D"], airports: [{ id: "HHR", name: "Hawthorne" }], ceil: { k: "ok", ft: 200, src: "live" }, groundFt: 70, now: new Date(), left: 0, fails: [], cautions: [] };
  for (const ov of [{ k: "hold", t: "Hold", d: "x" }, { k: "go", t: "Go", d: "x" }, { k: "stop", t: "No-go", d: "x" }]) {
    const st = { ...base, ov, auth: { state: "none" }, missing: {} };
    const a = explainStatus(st), b = explainStatus({ ...st, obsNote: { count: 42, r: 3, agl: 340, type: "tower", mi: "0.8", dir: "NE" } });
    assert.equal(b.status, a.status); assert.equal(b.action, a.action); assert.deepEqual(b.fixLink, a.fixLink);
    assert.match(b.why, /Obstacle note, not a blocker: the FAA lists 42 obstacles within 3 mi; the tallest is a 340 ft AGL tower 0\.8 mi NE\./);
  }
  assert.doesNotMatch(explainStatus({ ...base, ov: { k: "hold", t: "Hold", d: "x" }, auth: { state: "none" }, missing: {}, obsNote: null }).why, /Obstacle note/);
});

console.log("\n" + n + " tests passed");
