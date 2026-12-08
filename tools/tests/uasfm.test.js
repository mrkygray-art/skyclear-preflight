// Tests for rebuilding the saved FAA ceiling grid on the device (src/core.js uasfm*). Run: node tools/tests/uasfm.test.js
const assert = require("assert");
const fs = require("fs"), path = require("path");
const C = require("../../src/core.js");
let n = 0;
const t = (name, fn) => { fn(); n++; console.log("ok  " + name); };
// A FAA-style feature: one 1/120-degree square whose west/south edges are x/120, y/120.
const sq = (x, y, a, p = 6) => ({ attributes: a, geometry: { rings: [[[x / 120, y / 120], [x / 120, (y + 1) / 120], [(x + 1) / 120, (y + 1) / 120], [(x + 1) / 120, y / 120], [x / 120, y / 120]].map(v => v.map(c => +c.toFixed(p)))] } });
const feat = (x, y, ceil, extra) => sq(x, y, Object.assign({ CEILING: ceil, MAP_EFF: "12/10/2026", APT1_ICAO: "KLAX", APT1_FAAID: "LAX", APT1_NAME: "Los Angeles Intl" }, extra));

t("one square: key is round(west*120),round(south*120), value is [ceiling, facility index]", () => {
  const a = C.uasfmNew(); C.uasfmAdd(a, [feat(-14209, 4073, 0)]);
  const d = C.uasfmFinish(a);
  assert.deepStrictEqual(d.c, { "-14209,4073": [0, 0] }); assert.deepStrictEqual(d.fac, [["KLAX", "Los Angeles Intl"]]);
  assert.strictEqual(d.mapEff, "12/10/2026"); assert.strictEqual(d.cell, 120); assert.strictEqual(d.v, 1);
});
t("overlapping squares: LOWEST ceiling wins and every facility is kept (sorted)", () => {
  const a = C.uasfmNew();
  C.uasfmAdd(a, [feat(100, 200, 200, { APT1_ICAO: "KBBB", APT1_NAME: "B" }), feat(100, 200, 100, { APT1_ICAO: "KAAA", APT1_NAME: "A" }), feat(100, 200, 400, { APT1_ICAO: "", APT1_FAAID: "ZZZ", APT1_NAME: "Z" })]);
  const d = C.uasfmFinish(a);
  assert.strictEqual(d.c["100,200"][0], 100);
  assert.deepStrictEqual(d.c["100,200"].slice(1).map(i => d.fac[i][0]), ["KAAA", "KBBB", "ZZZ"]);
});
t("uses FAA id when there is no ICAO, ignores empty facility slots, keeps ceiling 0", () => {
  const a = C.uasfmNew(); C.uasfmAdd(a, [sq(5, 6, { CEILING: "0", MAP_EFF: "1/2/2027", APT1_FAAID: "SMO", APT1_NAME: "Santa Monica", APT2_FAAID: null })]);
  const d = C.uasfmFinish(a); assert.deepStrictEqual(d.c["5,6"], [0, 0]); assert.deepStrictEqual(d.fac, [["SMO", "Santa Monica"]]);
});
t("MAP_EFF as a date number becomes M/D/YYYY (UTC); several dates give a sorted list", () => {
  assert.strictEqual(C.uasfmEffTxt(Date.UTC(2026, 11, 10)), "12/10/2026");
  const a = C.uasfmNew(); C.uasfmAdd(a, [feat(1, 1, 100, { MAP_EFF: "12/10/2026" }), feat(2, 1, 100, { MAP_EFF: "10/29/2026" })]);
  assert.deepStrictEqual(C.uasfmFinish(a).mapEff, ["10/29/2026", "12/10/2026"]);
});
t("bad features (no geometry, no ceiling, not a grid square) are counted, not added", () => {
  const a = C.uasfmNew();
  C.uasfmAdd(a, [{ attributes: { CEILING: 100 } }, feat(1, 1, "x"), { attributes: { CEILING: 100 }, geometry: { rings: [[[0, 0], [0, 0.5], [0.5, 0.5], [0.5, 0], [0, 0]]] } }, feat(3, 3, 50)]);
  assert.strictEqual(a.total, 4); assert.strictEqual(a.bad, 3); assert.deepStrictEqual(Object.keys(C.uasfmFinish(a).c), ["3,3"]);
});
t("check: ok for a normal refresh; refuses empty, mostly-bad, much smaller, undated, and older maps", () => {
  const mk = (feats) => { const a = C.uasfmNew(); C.uasfmAdd(a, feats); return [C.uasfmFinish(a), a] };
  const many = Array.from({ length: 200 }, (_, i) => feat(i, 0, 100));
  let [d, a] = mk(many);
  assert.strictEqual(C.uasfmCheck(d, a, { n: 200, eff: new Date(2026, 9, 29) }).ok, true);
  assert.strictEqual(C.uasfmCheck(d, a, null).ok, true);
  [d, a] = mk([]); assert.strictEqual(C.uasfmCheck(d, a, null).ok, false);
  [d, a] = mk(many.slice(0, 100).concat(Array.from({ length: 50 }, () => ({ attributes: {} })))); assert.ok(/not in the expected format/.test(C.uasfmCheck(d, a, null).reason));
  [d, a] = mk(many.slice(0, 100)); assert.ok(/only 100 squares/.test(C.uasfmCheck(d, a, { n: 200, eff: null }).reason));
  [d, a] = mk(many.map(f => feat(0, 0, 1, { MAP_EFF: "" }))); assert.ok(/no map effective date/.test(C.uasfmCheck(d, a, null).reason));
  [d, a] = mk(many); assert.ok(/older/.test(C.uasfmCheck(d, a, { n: 200, eff: new Date(2027, 0, 1) }).reason));
});
t("round trip on the shipped file: rebuilding from its own squares reproduces every ceiling and facility", () => {
  const f = path.join(__dirname, "../../data/uasfm_ca_lv.json"); if (!fs.existsSync(f)) return;
  const s = JSON.parse(fs.readFileSync(f, "utf8")), feats = [];
  for (const k in s.c) { const [x, y] = k.split(",").map(Number), v = s.c[k], ids = v.slice(1).map(i => s.fac[i]);
    const at = { CEILING: v[0], MAP_EFF: s.mapEff }; ids.slice(0, 5).forEach((p, i) => { at["APT" + (i + 1) + "_ICAO"] = p[0]; at["APT" + (i + 1) + "_NAME"] = p[1] }); feats.push(sq(x, y, at)) }
  const a = C.uasfmNew(); C.uasfmAdd(a, feats); const d = C.uasfmFinish(a);
  assert.strictEqual(a.bad, 0); assert.strictEqual(Object.keys(d.c).length, Object.keys(s.c).length);
  for (const k in s.c) { assert.strictEqual(d.c[k][0], s.c[k][0], k); assert.deepStrictEqual(d.c[k].slice(1).map(i => d.fac[i][0]).sort(), s.c[k].slice(1).map(i => s.fac[i][0]).sort(), k) }
  assert.ok(C.uasfmCheck(d, a, { n: Object.keys(s.c).length, eff: C.uasfmLatest(s.mapEff) }).ok);
});
console.log(n + " tests passed");
