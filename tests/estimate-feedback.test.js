/* Tests for netlify/functions/estimate-feedback.js and tools/calibration-report.js.
 * Run: node tests/estimate-feedback.test.js  (no network: nothing reaches Google) */
"use strict";
const assert = require("assert");
const fn = require("../netlify/functions/estimate-feedback.js");
const cal = require("../tools/calibration-report.js");
const { CONSENT_VERSION } = fn._test;

let ipN = 0;
function ev(body, headers) {
  ipN++;
  return { httpMethod: "POST", headers: Object.assign({ origin: "https://crash2claim.com", "x-nf-client-connection-ip": "198.51.100." + ipN }, headers || {}), body: JSON.stringify(body) };
}
function payload(over, est) {
  return Object.assign({
    quoteTotal: "1,250", parts: "", labor: "600", paint: "450", quoteSource: "independent_shop", replaced: "no",
    consent: true, consentVersion: CONSENT_VERSION, elapsedMs: 6000,
    estimate: Object.assign({ zones: ["front_bumper"], damage: "dent", airbags: false, drivable: true, year: 2021, make: "Honda", model: "Civic", zip3: "334", predictedLow: 400, predictedHigh: 1200, confidence: "medium", configVersion: "2026-12-14.1" }, est || {}),
  }, over || {});
}
const cases = [];
const test = (name, f) => cases.push([name, f]);

test("rejects non-POST and foreign origins", async () => {
  assert.strictEqual((await fn.handler({ httpMethod: "GET", headers: {} })).statusCode, 405);
  assert.strictEqual((await fn.handler(ev(payload(), { origin: "https://evil.example" }))).statusCode, 403);
});
test("honeypot and too-fast submissions look successful but store nothing", async () => {
  delete process.env.FEEDBACK_SHEET_ID;
  assert.strictEqual((await fn.handler(ev(payload({ company: "x" })))).statusCode, 200);
  assert.strictEqual((await fn.handler(ev(payload({ elapsedMs: 100 })))).statusCode, 200);
});
test("consent is required", async () => {
  const r = await fn.handler(ev(payload({ consent: false })));
  assert.strictEqual(r.statusCode, 400); assert.strictEqual(JSON.parse(r.body).error, "consent_required");
});
test("quote total must be $50–$100,000", async () => {
  for (const q of ["10", "250000", "abc", ""]) assert.strictEqual(JSON.parse((await fn.handler(ev(payload({ quoteTotal: q })))).body).error, "invalid_total", q);
});
test("split cannot exceed the total", async () => {
  assert.strictEqual(JSON.parse((await fn.handler(ev(payload({ parts: "900", labor: "600" })))).body).error, "split_exceeds_total");
});
test("unknown areas, damage types or full ZIPs are rejected", async () => {
  assert.strictEqual(JSON.parse((await fn.handler(ev(payload({}, { zones: ["front_bumper", "nope"] })))).body).error, "invalid_zones");
  assert.strictEqual(JSON.parse((await fn.handler(ev(payload({}, { damage: "melted" })))).body).error, "invalid_damage");
  assert.strictEqual(JSON.parse((await fn.handler(ev(payload({}, { zip3: "33432" })))).body).error, "invalid_zip");
});
test("valid feedback without configuration answers 503 and stores nothing", async () => {
  delete process.env.FEEDBACK_SHEET_ID;
  const r = await fn.handler(ev(payload()));
  assert.strictEqual(r.statusCode, 503); assert.strictEqual(JSON.parse(r.body).error, "not_configured");
});
test("validation keeps no personal fields", () => {
  const v = fn._test.validate(Object.assign(payload(), { email: "a@b.com", phone: "5550100000", name: "Pat" }));
  assert.strictEqual(v.total, 1250); assert.strictEqual(v.split.labor, 600); assert.strictEqual(v.split.parts, "");
  const cols = fn._test.COLUMNS;
  ["email", "phone", "first_name", "name", "ip", "user_agent", "zip"].forEach((k) => assert(!cols.includes(k), k));
});
test("rate limit: sixth request from one IP in 10 minutes is refused", async () => {
  const h = { "x-nf-client-connection-ip": "192.0.2.77" };
  let last;
  for (let i = 0; i < 6; i++) last = await fn.handler({ httpMethod: "POST", headers: Object.assign({ origin: "https://crash2claim.com" }, h), body: JSON.stringify(payload({ consent: false })) });
  assert.strictEqual(last.statusCode, 429);
});

test("calibration: CSV parsing handles quotes and commas", () => {
  const rows = cal.parseCsv('a,b\n"x,1","say ""hi"""\n');
  assert.deepStrictEqual(rows, [{ a: "x,1", b: 'say "hi"' }]);
});
test("calibration: coverage and median ratio", () => {
  const head = "quote_total,predicted_low,predicted_high,damage,zones,config_version\n";
  const body = [
    "500,400,1200,dent,front_bumper,v1", // inside
    "1600,400,1200,dent,front_bumper,v1", // above
    "300,400,1200,dent,front_bumper,v1", // below
    "800,400,1200,dent,\"front_bumper,hood\",v1", // inside, multi-area
  ].join("\n");
  const rep = cal.analyze(cal.parseCsv(head + body));
  const all = rep.groups.find((g) => g.group === "all");
  assert.strictEqual(all.n, 4); assert.strictEqual(all.coverage, 0.5); assert.strictEqual(all.below, 0.25); assert.strictEqual(all.above, 0.25);
  assert.strictEqual(all.medianRatio, (500 / 800 + 800 / 800) / 2);
  const part = rep.groups.find((g) => g.group === "part:bumper:dent");
  assert.strictEqual(part.n, 3); assert.strictEqual(part.enough, false);
  assert(cal.format(rep).includes("too few"));
});

(async () => {
  let passed = 0;
  for (const [name, f] of cases) { await f(); passed++; console.log("ok -", name); }
  console.log(passed + " passed");
})().catch((e) => { console.error(e); process.exit(1); });
