// Tests for the "How to use SkyClear" route (src/core.js parseHash/tabHash). Run: node tools/tests/help.test.js
const assert = require("assert");
const { parseHash, tabHash } = require("../../src/core.js");
let n = 0;
const t = (name, fn) => { fn(); n++; console.log("ok  " + name); };
t("#help opens the help page", () => assert.deepStrictEqual(parseHash("#help"), { tab: "help", section: null }));
for (const s of ["flights", "location", "area", "profile", "devices", "reading"]) t("#help:" + s + " opens that section", () => assert.deepStrictEqual(parseHash("#help:" + s), { tab: "help", section: s }));
t("unknown help section falls back to the top", () => assert.deepStrictEqual(parseHash("#help:nope"), { tab: "help", section: null }));
t("pilot sections are not help sections", () => assert.deepStrictEqual(parseHash("#help:laanc"), { tab: "help", section: null }));
t("help sections don't leak into Pilot", () => assert.deepStrictEqual(parseHash("#pilot:reading"), { tab: "pilot", section: null }));
t("tabHash builds help links", () => { assert.strictEqual(tabHash("help"), "#help"); assert.strictEqual(tabHash("help", "reading"), "#help:reading"); });
t("other routes unchanged", () => { assert.deepStrictEqual(parseHash("#weather"), { tab: "wx", section: null }); assert.deepStrictEqual(parseHash(""), { tab: "pre", section: null }); });
console.log(`\n${n} passed`);
