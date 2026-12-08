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

console.log(n + " tests passed");
