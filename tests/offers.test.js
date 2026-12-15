/* Tests for the estimator's sponsored options (netlify/functions/offers.js,
 * offer-click.js and _offers/engine.js). Run: node tests/offers.test.js */
"use strict";
const assert = require("assert");
const engine = require("../netlify/functions/_offers/engine.js");
const CONFIG = require("../netlify/functions/_offers/advertisers.js");
const offers = require("../netlify/functions/offers.js");
const click = require("../netlify/functions/offer-click.js");

const cases = [];
const test = (name, f) => cases.push([name, f]);
const ctx = (o) => Object.assign({ zip: "33301", state: "FL", vehicleType: "sedan", mid: 3000, allowDemo: false }, o || {});
const live = (o) => Object.assign({
  id: "acme", category: "repair", active: true, demo: false, name: "Acme Collision", location: "Miami",
  trackingUrl: "https://track.example.com/c/ABC/?sub1={click_id}&sub2={placement}&sub3={traffic_source}",
  trackingParams: { utm_source: "crash2claim" }, payout: { model: "CPC", amount: 4.5 }, dailyClickCap: 2,
  campaignId: "acme-repair", priority: 5, targeting: {}, damage: {},
}, o || {});
const cfg = (ads, extra) => Object.assign({}, CONFIG, { advertisers: ads }, extra || {});

test("placement order follows the configured midpoint rules", () => {
  assert.deepStrictEqual(engine.categoryOrder(999, CONFIG), ["repair", "insurance", "buyout"]);
  assert.deepStrictEqual(engine.categoryOrder(1000, CONFIG), ["repair", "buyout", "insurance"]);
  assert.deepStrictEqual(engine.categoryOrder(4999, CONFIG), ["repair", "buyout", "insurance"]);
  assert.deepStrictEqual(engine.categoryOrder(5000, CONFIG), ["buyout", "repair", "insurance"]);
  assert.deepStrictEqual(engine.categoryOrder(9999, CONFIG), ["buyout", "repair", "insurance"]);
  assert.deepStrictEqual(engine.categoryOrder(10000, CONFIG), ["buyout", "insurance", "repair"]);
  assert.deepStrictEqual(engine.categoryOrder(null, CONFIG), CONFIG.defaultOrder);
});
test("damage buckets", () => {
  assert.deepStrictEqual([null, 500, 2500, 6000, 25000].map(engine.damageBucket), ["not_priced", "under_1k", "1k_5k", "5k_10k", "10k_plus"]);
});
test("sample advertisers never show on the production host", async () => {
  const prod = JSON.parse((await offers.handler({ httpMethod: "GET", headers: { host: "crash2claim.com" }, queryStringParameters: { zip: "33301", vt: "sedan", mid: "3000" } })).body);
  assert.deepStrictEqual(prod.categories, []); assert.strictEqual(prod.demo, false);
  const www = JSON.parse((await offers.handler({ httpMethod: "GET", headers: { host: "www.crash2claim.com" }, queryStringParameters: {} })).body);
  assert.deepStrictEqual(www.categories, []);
  const prev = JSON.parse((await offers.handler({ httpMethod: "GET", headers: { host: "deploy-preview-3--crash2claim.netlify.app" }, queryStringParameters: { zip: "33301", vt: "sedan", mid: "3000" } })).body);
  assert.strictEqual(prev.categories.length, 3); assert.strictEqual(prev.demo, true);
  assert.deepStrictEqual(prev.categories.map((c) => c.category), ["repair", "buyout", "insurance"]);
  prev.categories.forEach((c) => assert(!c.advertisers[0].clickUrl, "sample cards have no outbound link"));
});
test("the page never receives payouts, caps, tracking links or targeting", () => {
  const [c] = engine.select(cfg([live()]), ctx());
  const ad = c.advertisers[0];
  ["payout", "dailyClickCap", "trackingUrl", "destinationUrl", "trackingParams", "targeting", "damage", "priority", "active"].forEach((k) => assert(!(k in ad), k));
  assert(/^\/\.netlify\/functions\/offer-click\?/.test(ad.clickUrl)); assert(!/track\.example/.test(JSON.stringify(ad)));
});
test("targeting: state, ZIP prefix, vehicle type and damage range", () => {
  const sel = (a, c) => engine.select(cfg([live(a)]), ctx(c)).length;
  assert.strictEqual(sel({ targeting: { states: ["FL"] } }), 1);
  assert.strictEqual(sel({ targeting: { states: ["TX"] } }), 0);
  assert.strictEqual(sel({ targeting: { zipPrefixes: ["333"] } }), 1);
  assert.strictEqual(sel({ targeting: { zipPrefixes: ["900"] } }), 0);
  assert.strictEqual(sel({ targeting: { vehicleTypes: ["motorcycle"] } }), 0);
  assert.strictEqual(sel({ targeting: { vehicleTypes: ["motorcycle"] } }, { vehicleType: "motorcycle" }), 1);
  assert.strictEqual(sel({ damage: { min: 5000 } }), 0);
  assert.strictEqual(sel({ damage: { max: 2000 } }), 0);
  assert.strictEqual(sel({ damage: { min: 1000, max: 5000 } }), 1);
  assert.strictEqual(sel({ damage: { min: 1000 } }, { mid: null }), 0, "unpriced estimates skip advertisers that need a minimum");
  assert.strictEqual(sel({ active: false }), 0);
  assert.strictEqual(sel({ trackingUrl: null, destinationUrl: null }), 0, "a live advertiser needs a link");
  assert.strictEqual(sel({ name: "" }), 0, "a live advertiser needs a name");
});
test("one card per category by default, highest priority first", () => {
  const out = engine.select(cfg([live({ id: "a", priority: 1 }), live({ id: "b", priority: 9 })]), ctx());
  assert.strictEqual(out.length, 1); assert.strictEqual(out[0].advertisers.length, 1); assert.strictEqual(out[0].advertisers[0].id, "b");
  assert.strictEqual(engine.select(cfg([live({ id: "a" }), live({ id: "b" })], { maxPerCategory: 2 }), ctx())[0].advertisers.length, 2);
});
test("categories without an eligible advertiser are hidden; positions stay 1..n", () => {
  const out = engine.select(cfg([live({ category: "insurance", id: "i" }), live({ category: "buyout", id: "b" })]), ctx({ mid: 1000 }));
  assert.deepStrictEqual(out.map((c) => [c.category, c.position]), [["buyout", 1], ["insurance", 2]]);
});
test("daily click cap removes the advertiser for the rest of the day", () => {
  assert.strictEqual(engine.select(cfg([live()]), ctx(), [], { acme: 2 }).length, 0);
  assert.strictEqual(engine.select(cfg([live()]), ctx(), [], { acme: 1 }).length, 1);
});
test("ratings and phone numbers only when complete", () => {
  const ad = engine.publicView(live({ rating: { value: 4.8 }, phone: { display: "(305) 555-0100" } }), ctx());
  assert(!ad.rating && !ad.phone);
  const ok = engine.publicView(live({ rating: { value: 4.8, count: 10, source: "Google" }, phone: { display: "(305) 555-0100", tel: "+13055550100" }, sellingPoints: ["a", "b", "c", "d"] }), ctx());
  assert(ok.rating && ok.phone); assert.strictEqual(ok.sellingPoints.length, 3);
});
test("tracking link: macros filled, params added, only http(s)", () => {
  const url = new URL(engine.trackingLink(live(), { click_id: "abc", placement: "2", traffic_source: "facebook" }));
  assert.strictEqual(url.searchParams.get("sub1"), "abc"); assert.strictEqual(url.searchParams.get("sub2"), "2");
  assert.strictEqual(url.searchParams.get("sub3"), "facebook"); assert.strictEqual(url.searchParams.get("utm_source"), "crash2claim");
  assert.strictEqual(engine.trackingLink(live({ trackingUrl: "javascript:alert(1)" }), {}), null);
  assert(engine.trackingLink(live({ trackingUrl: null, destinationUrl: "https://acme.example/" }), {}).startsWith("https://acme.example/"));
});
test("click endpoint: redirects live advertisers, never sample ones", async () => {
  CONFIG.advertisers.push(live({ id: "test-live" }));
  try {
    const r = await click.handler({ queryStringParameters: { a: "test-live", p: "1", src: "facebook", vt: "sedan", b: "1k_5k" } });
    assert.strictEqual(r.statusCode, 302);
    const loc = new URL(r.headers.Location);
    assert.strictEqual(loc.host, "track.example.com"); assert(/^[0-9a-f-]{36}$/.test(loc.searchParams.get("sub1")));
    assert.strictEqual(loc.searchParams.get("sub2"), "estimator-results"); assert.strictEqual(loc.searchParams.get("sub3"), "facebook");
    const bad = await click.handler({ queryStringParameters: { a: "test-live", src: "<script>" } });
    assert.strictEqual(new URL(bad.headers.Location).searchParams.get("sub3"), "direct");
  } finally { CONFIG.advertisers.pop(); }
  const sample = await click.handler({ queryStringParameters: { a: "sample-repair" } });
  assert.strictEqual(sample.headers.Location, "/tools/repair-estimator");
  const unknown = await click.handler({ queryStringParameters: { a: "nope" } });
  assert.strictEqual(unknown.headers.Location, "/tools/repair-estimator");
});
test("everflow-style link: unique click id per click, sub IDs filled", async () => {
  CONFIG.advertisers.push(live({ id: "ef-test", trackingUrl: "https://www.trk.example.com/ABCD123/XYZ987/?sub1={click_id}&sub2={placement}&sub3={traffic_source}&sub4={vehicle_type}&sub5={damage_bucket}&source_id={position}" }));
  try {
    const q = { a: "ef-test", p: "2", src: "google", vt: "suv", b: "5k_10k" };
    const a = new URL((await click.handler({ queryStringParameters: q })).headers.Location);
    const b = new URL((await click.handler({ queryStringParameters: q })).headers.Location);
    assert.notStrictEqual(a.searchParams.get("sub1"), b.searchParams.get("sub1"));
    assert.deepStrictEqual(["sub2", "sub3", "sub4", "sub5", "source_id"].map((k) => a.searchParams.get(k)), ["estimator-results", "google", "suv", "5k_10k", "2"]);
  } finally { CONFIG.advertisers.pop(); }
});
test("inactive starter entries stay hidden until filled in and activated", () => {
  const starters = CONFIG.advertisers.filter((a) => !a.demo);
  assert.deepStrictEqual(starters.map((a) => a.category).sort(), ["buyout", "insurance", "repair"]);
  starters.forEach((a) => assert.strictEqual(engine.eligible(a, ctx({ allowDemo: true })), false));
  assert.strictEqual(engine.eligible(Object.assign({}, starters[0], { active: true }), ctx()), false, "active but no name/link: still hidden");
});
test("advertiser config: valid categories, unique ids, analytics-safe campaign ids", () => {
  const ids = new Set();
  CONFIG.advertisers.forEach((a) => {
    assert(engine.CATEGORIES.includes(a.category), a.id); assert(!ids.has(a.id), "duplicate " + a.id); ids.add(a.id);
    assert(/^[a-z0-9-]+$/.test(a.id)); assert(!/\d{8,}/.test(String(a.campaignId || "")), "campaignId with a long digit run is dropped by analytics");
    if (!a.demo && a.active) assert(a.trackingUrl || a.destinationUrl, a.id + " needs a link");
  });
});

(async () => {
  let passed = 0;
  for (const [name, f] of cases) { await f(); passed++; console.log("ok -", name); }
  console.log(passed + " passed");
})().catch((e) => { console.error(e); process.exit(1); });
