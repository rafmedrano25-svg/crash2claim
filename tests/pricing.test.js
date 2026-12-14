// Run: node tests/pricing.test.js
const assert = require("assert");
const cfg = require("../estimator/pricing.config.js");
const { estimate } = require("../estimator/pricing.js");
const { stateForZip } = require("../estimator/zip-states.js");
const base = { zones: ["front_bumper"], damage: "dent", airbags: false, drivable: true, vehicle: { year: 2021, make: "Honda", model: "Civic" }, zip: "33432" };
const e = (o, c) => estimate(Object.assign({}, base, o), c || cfg, { stateForZip });
const sum = (r) => Object.values(r.lines).reduce((a, x) => [a[0] + x[0], a[1] + x[1]], [0, 0]);
let n = 0; const t = (name, fn) => { fn(); n++; console.log("ok -", name); };

t("config: every range cites a known source", () => {
  for (const [k, kind] of Object.entries(cfg.kinds)) {
    for (const [d, en] of Object.entries(kind)) {
      if (typeof en !== "object") continue;
      if (en.unpriced) { assert(en.note, k + "." + d + " unpriced needs a note"); continue; }
      assert(en.src && en.src.length, k + "." + d + " has no source");
      en.src.forEach((s) => assert(cfg.sources[s], k + "." + d + " cites unknown source " + s));
      ["parts", "labor", "paint", "combined"].forEach((c) => { if (en[c]) assert(en[c][0] <= en[c][1], k + "." + d + "." + c); });
    }
  }
  Object.values(cfg.sources).forEach((s) => assert(/^https:\/\//.test(s.url) && s.date && s.quality));
  Object.values(cfg.zones).forEach((k) => assert(cfg.kinds[k], "zone kind " + k));
});
t("bumper dent uses the sourced split (labor $150–600, paint $250–600)", () => {
  const r = e({}); assert.deepStrictEqual(r.lines.labor, [150, 600]); assert.deepStrictEqual(r.lines.paint, [250, 600]); assert(!r.lines.parts);
});
t("total is exactly the sum of the displayed lines", () => {
  ["scratch", "dent", "crack", "unsure"].forEach((d) => { const r = e({ damage: d, zones: ["front_bumper", "hood", "left_front_door"] }); assert.deepStrictEqual(r.total, sum(r)); });
});
t("totals are rounded to $50", () => { const r = e({ damage: "crack", zones: ["taillights"] }); r.total.forEach((v) => assert.strictEqual(v % 50, 0)); });
t("replacement (crack) costs more than a dent repair", () => {
  ["front_bumper", "hood", "left_front_fender", "left_front_door"].forEach((z) => { const d = e({ zones: [z] }).total, c = e({ zones: [z], damage: "crack" }).total; assert(c[1] > d[1], z); });
});
t("more areas cost more", () => { assert(e({ zones: ["front_bumper", "hood"] }).total[0] > e({}).total[0]); });
t("door replacement uses parts + labor + paint from its source", () => {
  const r = e({ zones: ["left_front_door"], damage: "crack" }); assert.deepStrictEqual(r.lines.parts, [400, 1200]); assert.deepStrictEqual(r.lines.labor, [200, 600]); assert.deepStrictEqual(r.lines.paint, [400, 1000]);
});
t("tail light labor comes from hours × the sourced labor rate", () => {
  const r = e({ zones: ["taillights"], damage: "crack" }); assert.deepStrictEqual(r.lines.labor, [50, 100]); // 0.5h×$68=34→50, 1h×$86→100
});
t("lights and glass price the same whatever the damage type", () => {
  assert.deepStrictEqual(e({ zones: ["windshield"], damage: "scratch" }).total, e({ zones: ["windshield"], damage: "crack" }).total);
});
t("glass has no separate paint line", () => { assert(!e({ zones: ["windshield"], damage: "crack" }).lines.paint); });
t("quarter panel replacement is never guessed", () => {
  const r = e({ zones: ["left_rear_quarter"], damage: "crack" });
  assert.deepStrictEqual(r.total, [0, 0]); assert.strictEqual(r.unpriced.length, 1); assert(r.factors.includes("unpriced_areas")); assert.strictEqual(r.days, null);
  const m = e({ zones: ["left_rear_quarter", "hood"], damage: "crack" }); assert(m.total[1] > 0); assert.strictEqual(m.unpriced[0].zone, "left_rear_quarter");
});
t("proxy prices are flagged (trunk lid uses hood figures)", () => {
  const r = e({ zones: ["trunk"], damage: "crack" }); assert(r.factors.includes("proxy_prices")); assert.strictEqual(r.proxies[0].zone, "trunk");
});
t("unsure spans the cheapest repair to the replacement", () => {
  const z = ["hood"]; const u = e({ zones: z, damage: "unsure" }).total, s = e({ zones: z, damage: "scratch" }).total, c = e({ zones: z, damage: "crack" }).total;
  assert(u[0] <= s[0] && u[1] >= c[1]);
});
t("unsure on a quarter panel flags that replacement is not priced", () => {
  const r = e({ zones: ["left_rear_quarter"], damage: "unsure" }); assert(r.total[1] > 0); assert(r.factors.includes("replacement_unpriced"));
});
t("no make-tier price multiplier: luxury lowers confidence only", () => {
  const lux = e({ damage: "crack", vehicle: { year: 2021, make: "BMW", model: "3 Series" } }), main = e({ damage: "crack" });
  assert.deepStrictEqual(lux.total, main.total); assert(lux.factors.includes("tier_luxury")); assert.notStrictEqual(lux.confidence, "high");
});
t("sourced-beta never claims high confidence", () => { assert.notStrictEqual(e({}).confidence, "high"); assert.strictEqual(e({}).confidence, "medium"); });
t("airbags: low confidence, no invented dollar figure", () => {
  const r = e({ airbags: true }); assert.strictEqual(r.confidence, "low"); const x = r.extras.find((y) => y.id === "airbags"); assert(x && x.range === null);
});
t("not drivable notes towing without a price", () => { const x = e({ drivable: false }).extras.find((y) => y.id === "towing"); assert(x && x.range === null); });
t("calibration extra only for sensor areas, with its source", () => {
  const x = e({}).extras.find((y) => y.id === "calibration"); assert.deepStrictEqual(x.range, [300, 800]); assert(x.src.length);
  assert(!e({ zones: ["hood"] }).extras.some((y) => y.id === "calibration"));
});
t("national figures until the regional index is loaded", () => {
  const r = e({}); assert.strictEqual(r.region.regional, false); assert.strictEqual(r.region.factor, 1); assert(r.factors.includes("national_rates")); assert.strictEqual(r.region.state, "FL");
});
t("regional index scales only the labor share", () => {
  const c2 = Object.assign({}, cfg, { laborIndex: { source: "test", byState: { FL: 1.2 } } });
  const nat = e({ zones: ["left_front_door"], damage: "crack" }), reg = e({ zones: ["left_front_door"], damage: "crack" }, c2);
  assert.deepStrictEqual(reg.lines.parts, nat.lines.parts); assert.deepStrictEqual(reg.lines.labor, [250, 700]); assert(reg.lines.paint[1] > nat.lines.paint[1]); assert(reg.region.regional);
});
t("repair time: in-shop days from the sources, more areas take longer", () => {
  const one = e({ zones: ["left_front_door"], damage: "scratch" }).days; assert.deepStrictEqual(one, [0.5, 3]);
  const two = e({ zones: ["left_front_door", "hood"], damage: "scratch" }).days; assert(two[1] > one[1]);
  assert(e({ zones: ["left_mirror"], damage: "crack" }).days[1] <= 1);
});
t("every result lists the sources it used", () => {
  const r = e({ zones: ["front_bumper", "windshield"], damage: "crack" }); const ids = r.sources.map((s) => s.id);
  assert(ids.includes("pricer_rear_bumper") && ids.includes("pricer_windshield")); r.sources.forEach((s) => assert(s.url && s.date));
});
t("unknown zones are ignored; none at all throws", () => { assert.throws(() => e({ zones: ["nope"] })); });
t("status and version come from config", () => { const r = e({}); assert.strictEqual(r.status, "sourced-beta"); assert.strictEqual(r.configVersion, cfg.version); });
t("ZIP prefixes map to states", () => {
  assert.strictEqual(stateForZip("33432"), "FL"); assert.strictEqual(stateForZip("90210"), "CA"); assert.strictEqual(stateForZip("10001"), "NY");
  assert.strictEqual(stateForZip("75201"), "TX"); assert.strictEqual(stateForZip("60601"), "IL"); assert.strictEqual(stateForZip("abc"), null);
});

// Regional labor index build (no network)
const li = require("../tools/build-labor-index.js");
t("labor index: ratio to national, clamped and rounded", () => {
  assert.deepStrictEqual(li.computeIndex(25, { CA: 30, MS: 15, TX: 25.4, XX: 0 }), { CA: 1.2, MS: 0.8, TX: 1.02 });
  assert.strictEqual(li.stateSeries("12"), "OEUS120000000000049302108"); assert.strictEqual(li.stateSeries("12").length, 25); assert.strictEqual(li.NATIONAL.length, 25);
});
t("labor index: writes between the config markers and the config still loads", () => {
  const fs = require("fs"), os = require("os"), path = require("path");
  const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "c2c-")), "pricing.config.js");
  fs.copyFileSync(require.resolve("../estimator/pricing.config.js"), tmp);
  li.writeConfig(tmp, "test source", { FL: 0.95 });
  const c = require(tmp); assert.strictEqual(c.laborIndex.byState.FL, 0.95); assert.strictEqual(c.laborIndex.source, "test source");
  assert.strictEqual(estimate(base, c, { stateForZip }).region.regional, true);
});

// Vehicle types
const ZONES = require("../estimator/zones.js");
t("every damage-area button maps to a zone in the pricing config, with a label", () => {
  ZONES.TYPE_IDS.forEach((type) => ZONES.TYPES[type].areas.forEach((z) => { assert(cfg.zones[z], type + ": " + z); assert(ZONES.LABELS[z], "label " + z); }));
  ["sedan", "suv", "pickup"].forEach((type) => assert(ZONES.TYPES[type].areas.length <= 13, "keep step 2 short"));
});
t("per-area items: broken parts use the sourced replacement ranges", () => {
  const r = e({ items: [{ zone: "front_bumper", damage: "crack" }, { zone: "headlights", damage: "crack" }], vehicle: { type: "sedan", year: 2019, make: "Honda", model: "Civic" } });
  const row = (z) => r.zones.filter((x) => x.zone === z)[0];
  assert.deepStrictEqual(row("front_bumper").combined, [800, 2500]);
  assert.deepStrictEqual(row("headlights").total, [350, 1000]);
  const sum = Object.keys(r.lines).reduce((acc, k) => [acc[0] + r.lines[k][0], acc[1] + r.lines[k][1]], [0, 0]);
  assert.deepStrictEqual(r.total, sum, "headline = sum of displayed lines");
});
t("severe impact: priced as replacement, flagged for inspection, low confidence", () => {
  const base = { items: [{ zone: "left_front_door", damage: "crack", inspect: true }], vehicle: { type: "sedan", year: 2019, make: "Honda", model: "Civic" } };
  const r = e(Object.assign({ structural: true, airbags: true, drivable: false }, base));
  assert.strictEqual(r.major, true); assert.strictEqual(r.confidence, "low");
  ["structural", "airbags", "towing"].forEach((x) => assert(r.extras.some((y) => y.id === x), x));
  assert(r.factors.indexOf("inspection_advised") !== -1);
  assert.deepStrictEqual(e(base).total, r.total, "flags change confidence and notes, never the sourced prices");
});
t("motorcycle areas are never priced", () => {
  const r = e({ zones: ["moto_tank", "moto_fairing"], vehicle: { type: "motorcycle", year: 2021, make: "Honda", model: "CBR500R" } });
  assert.deepStrictEqual(r.total, [0, 0]); assert.strictEqual(r.unpriced.length, 2); assert.strictEqual(r.vehicleType, "motorcycle");
});
t("SUV and pickup: same sourced ranges, lower confidence with a note", () => {
  const suv = e({ zones: ["liftgate"], damage: "dent", vehicle: { type: "suv", year: 2021, make: "Honda", model: "CR-V" } });
  assert.deepStrictEqual(suv.total, [150, 1000]); assert(suv.factors.includes("large_vehicle")); assert.strictEqual(suv.confidence, "low");
  assert.strictEqual(e({ zones: ["tailgate"], damage: "crack", vehicle: { type: "pickup" } }).unpriced.length, 1);
});
console.log(n + " passed");
