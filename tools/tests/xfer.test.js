// Tests for the QR profile transfer (src/core.js). Run: node tools/tests/xfer.test.js
const assert = require("assert");
const { buildTransfer, checkTransfer, b64urlFromBytes, bytesFromB64url, maskTail, qrEncode, XFER_PREFIX } = require("../../src/core.js");
let n = 0;
const t = (name, fn) => { fn(); n++; console.log("ok  " + name); };
const profile = { pilot: "Sample Pilot", cert: "TRST00000000000", certDate: "", trnDate: "2026-01-02", phone: "3105550100", email: "a@b.co", ftype: "recreational", model: "x", reg: "should-not-travel-here" };
const manual = [{ id: "pilot-abc12", saved: "Dec 3, 2026", make: "Acme", model: "Hawk", windValue: "10", windUnit: "m/s", gustValue: "", tempMin: "", tempMax: "", tempUnit: "°C", hasIP: false, rainApproved: false }];
const src = { profile, acId: "dji-air-3", drones: { "dji-air-3": { reg: "FA3999999", regExp: "", ridType: "std", ridId: "4564654654", updatedAt: "x" } }, manual };
const now = new Date("2026-12-04T10:00:00Z");

t("package holds pilot details, drone numbers and hand-added aircraft, nothing else", () => {
  const p = buildTransfer(src, now);
  assert.deepEqual(Object.keys(p), ["v", "at", "p", "a", "d", "m"]);
  assert.deepEqual(p.p, { pilot: "Sample Pilot", cert: "TRST00000000000", trnDate: "2026-01-02", phone: "3105550100", email: "a@b.co", ftype: "recreational" });
  assert.deepEqual(p.d, { "dji-air-3": { reg: "FA3999999", ridType: "std", ridId: "4564654654" } });
  assert.equal(p.m.length, 1); assert.equal(p.a, "dji-air-3");
});
t("a good package passes the check unchanged", () => {
  const r = checkTransfer(JSON.parse(JSON.stringify(buildTransfer(src, now))));
  assert.ok(r.ok); assert.deepEqual(r.dropped, []); assert.equal(r.data.p.cert, "TRST00000000000"); assert.equal(r.data.d["dji-air-3"].regExp, "");
});
t("unknown fields are ignored; bad values are dropped and listed", () => {
  const p = buildTransfer(src, now); p.p.certDate = "<script>"; p.p.ftype = "military"; p.p.evil = "x"; p.extra = { a: 1 };
  p.d["../x"] = { reg: "A" }; p.d["dji-air-3"].ridType = "bad"; p.m.push({ id: "nope", make: "a", model: "b" }); p.m.push({ id: "pilot-zz", make: "", model: "" });
  const r = checkTransfer(p);
  assert.ok(r.ok); assert.ok(!("evil" in r.data.p)); assert.ok(!("certDate" in r.data.p)); assert.ok(!("ftype" in r.data.p)); assert.ok(!("extra" in r.data));
  assert.ok(!("../x" in r.data.d)); assert.equal(r.data.d["dji-air-3"].ridType, ""); assert.equal(r.data.m.length, 1);
  assert.ok(r.dropped.length >= 5, r.dropped.join(","));
});
t("wrong version, non-objects and empty packages are refused", () => {
  assert.equal(checkTransfer({ v: 2, p: { pilot: "x" } }).ok, false); assert.equal(checkTransfer([]).ok, false); assert.equal(checkTransfer("x").ok, false);
  assert.equal(checkTransfer({ v: 1, p: {}, d: {}, m: [] }).ok, false);
});
t("over-long values are refused", () => { const r = checkTransfer({ v: 1, p: { pilot: "x".repeat(500), cert: "ok" } }); assert.ok(!r.data.p.pilot && r.data.p.cert === "ok"); });
t("base64url round trip, and damaged text is refused", () => {
  const u = new Uint8Array([0, 1, 250, 255, 62, 63, 10]); assert.deepEqual([...bytesFromB64url(b64urlFromBytes(u))], [...u]);
  assert.match(b64urlFromBytes(u), /^[A-Za-z0-9_-]+$/); assert.throws(() => bytesFromB64url("a b+/"));
});
t("masked values show only the last digits", () => { assert.equal(maskTail("TRST83110924345", 4), "••••••4345"); assert.equal(maskTail("12", 4), "12"); });
t("a typical profile link fits a phone-readable QR code", () => {
  const url = "https://skyclear-preflight.vercel.app/#" + XFER_PREFIX + "j" + b64urlFromBytes(new TextEncoder().encode(JSON.stringify(buildTransfer(src, now))));
  const q = qrEncode(url, "M"); assert.ok(q.version <= 25, "version " + q.version + " for " + url.length + " characters");
});
console.log("\n" + n + " tests passed");
