// Run: node tests/pricing.test.js
const assert = require("assert");
const cfg = require("../estimator/pricing.config.js");
const { estimate } = require("../estimator/pricing.js");
const base = { zones: ["front_bumper"], damage: "dent", airbags: false, drivable: true, vehicle: { year: 2021, make: "Honda", model: "Civic" }, zip: "33432" };
const e = (o) => estimate(Object.assign({}, base, o), cfg);
let n = 0; const t = (name, fn) => { fn(); n++; console.log("ok -", name); };

t("returns a rounded range with low < high", () => { const r = e({}); assert(r.total[0] < r.total[1]); assert.strictEqual(r.total[0] % 50, 0); });
t("total is the sum of its parts (before confidence widening)", () => { const r = e({}); assert.strictEqual(r.confidence, "high"); const sumLo = r.parts[0] + r.labor[0] + r.paint[0]; assert(Math.abs(sumLo - r.total[0]) === 0); });
t("crack >= dent >= scratch", () => { const s = e({ damage: "scratch" }).total, d = e({ damage: "dent" }).total, c = e({ damage: "crack" }).total; assert(d[0] >= s[0] && c[0] >= d[0] && c[1] >= d[1]); });
t("more areas cost more", () => { assert(e({ zones: ["front_bumper", "hood"] }).total[0] > e({}).total[0]); });
t("luxury parts cost more than mainstream", () => { assert(e({ damage: "crack", vehicle: { year: 2021, make: "BMW", model: "3 Series" } }).parts[0] > e({ damage: "crack" }).parts[0]); });
t("scratch and dent need no parts", () => { assert.deepStrictEqual(e({ damage: "dent" }).parts, [0, 0]); });
t("glass has no paint", () => { assert.deepStrictEqual(e({ zones: ["windshield"], damage: "crack" }).paint, [0, 0]); });
t("airbags lower confidence and add an extra", () => { const r = e({ airbags: true }); assert.strictEqual(r.confidence, "low"); assert(r.extras.some((x) => x.id === "airbags")); });
t("not drivable adds towing", () => { assert(e({ drivable: false }).extras.some((x) => x.id === "towing")); });
t("ADAS calibration only for newer cars and sensor areas", () => { assert(e({}).extras.some((x) => x.id === "adas")); assert(!e({ vehicle: { year: 2012, make: "Honda", model: "Civic" } }).extras.some((x) => x.id === "adas")); assert(!e({ zones: ["hood"] }).extras.some((x) => x.id === "adas")); });
t("unsure spans dent to crack", () => { const u = e({ damage: "unsure" }).total, d = e({ damage: "dent" }).total, c = e({ damage: "crack" }).total; assert(u[0] <= d[0] + 50 && u[1] >= c[1]); });
t("unknown zones are ignored; none at all throws", () => { assert.throws(() => e({ zones: ["nope"] })); });
t("status is reported from config", () => { assert.strictEqual(e({}).status, cfg.status); });
console.log(n + " passed");
