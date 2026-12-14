/* Tests for netlify/functions/lead-capture.js. Run: node tests/lead-capture.test.js
 * No network: every case stops before the Google Sheets call. */
"use strict";
const assert = require("assert");
const LEADS = require("../leads/leads.config.js");
const fn = require("../netlify/functions/lead-capture.js");

let passed = 0;
const cases = [];
function test(name, f) { cases.push([name, f]); }

const ORIGIN = { origin: "https://crash2claim.com", "x-nf-client-connection-ip": "203.0.113.1" };
let ipN = 0;
function ev(body, headers) {
  ipN++;
  return { httpMethod: "POST", headers: Object.assign({}, ORIGIN, { "x-nf-client-connection-ip": "203.0.113." + ipN }, headers || {}), body: JSON.stringify(body) };
}
function payload(over) {
  const names = ["Test Partner"];
  return Object.assign({
    category: "body_shop", partnerIds: ["test-partner"], firstName: "Pat", email: "pat@example.com",
    phone: "(555) 010-0000", zip: "33432", consent: true, consentVersion: LEADS.consent.version,
    consentText: LEADS.consentText("body_shop", names), elapsedMs: 9000, source: "repair_estimator",
  }, over || {});
}
const TEST_PARTNER = { id: "test-partner", name: "Test Partner", category: "body_shop", enabled: true, legalReviewApproved: true, disclosure: "Test", privacyUrl: "https://example.com/privacy" };
function withPartner(f) {
  return async () => { LEADS.partners.push(TEST_PARTNER); try { await f(); } finally { LEADS.partners.pop(); } };
}

test("rejects non-POST", async () => { assert.strictEqual((await fn.handler({ httpMethod: "GET", headers: ORIGIN })).statusCode, 405); });
test("rejects foreign origin", async () => { assert.strictEqual((await fn.handler(ev(payload(), { origin: "https://evil.example" }))).statusCode, 403); });
test("accepts deploy-preview origin", async () => {
  const r = await fn.handler(ev(payload(), { origin: "https://deploy-preview-3--crash2claim.netlify.app" }));
  assert.notStrictEqual(r.statusCode, 403);
});
test("honeypot gets a fake success and stores nothing", async () => {
  const r = await fn.handler(ev(payload({ company: "x" })));
  assert.strictEqual(r.statusCode, 200); assert.ok(!JSON.parse(r.body).leadId);
});
test("too-fast submission gets a fake success", async () => {
  const r = await fn.handler(ev(payload({ elapsedMs: 500 })));
  assert.strictEqual(r.statusCode, 200); assert.ok(!JSON.parse(r.body).leadId);
});
test("no live partners -> 409 no_partners (current config)", async () => {
  const r = await fn.handler(ev(payload()));
  assert.strictEqual(r.statusCode, 409); assert.strictEqual(JSON.parse(r.body).error, "no_partners");
});
test("partner without legal approval is not live", async () => {
  LEADS.partners.push(Object.assign({}, TEST_PARTNER, { legalReviewApproved: false }));
  try { assert.strictEqual(fn._test.validate(payload()).error, "no_partners"); } finally { LEADS.partners.pop(); }
});
test("unknown category rejected", async () => { assert.strictEqual(fn._test.validate(payload({ category: "x" })).error, "invalid_category"); });
test("valid lead passes validation", withPartner(async () => {
  const v = fn._test.validate(payload());
  assert.ok(!v.error, v.error); assert.strictEqual(v.phone, "5550100000");
}));
test("unknown partner id rejected", withPartner(async () => { assert.strictEqual(fn._test.validate(payload({ partnerIds: ["test-partner", "ghost"] })).error, "invalid_partners"); }));
test("bad email / phone / zip rejected", withPartner(async () => {
  assert.strictEqual(fn._test.validate(payload({ email: "nope" })).error, "invalid_email");
  assert.strictEqual(fn._test.validate(payload({ phone: "123" })).error, "invalid_phone");
  assert.strictEqual(fn._test.validate(payload({ zip: "33" })).error, "invalid_zip");
}));
test("consent must be checked, current version, exact text", withPartner(async () => {
  assert.strictEqual(fn._test.validate(payload({ consent: false })).error, "consent_required");
  assert.strictEqual(fn._test.validate(payload({ consentVersion: "old" })).error, "consent_required");
  assert.strictEqual(fn._test.validate(payload({ consentText: "I agree" })).error, "consent_required");
}));
test("valid lead without Sheets env -> 503 not_configured", withPartner(async () => {
  delete process.env.LEADS_SHEET_ID;
  const r = await fn.handler(ev(payload()));
  assert.strictEqual(r.statusCode, 503);
}));
test("rate limit after 5 from one IP", async () => {
  const h = { "x-nf-client-connection-ip": "198.51.100.9" };
  const mk = () => ({ httpMethod: "POST", headers: Object.assign({}, ORIGIN, h), body: JSON.stringify(payload()) });
  for (let i = 0; i < 5; i++) await fn.handler(mk());
  assert.strictEqual((await fn.handler(mk())).statusCode, 429);
});
test("columns include consent and attribution", async () => {
  ["consent_version", "consent_text", "consent_at", "utm_source", "fbclid", "partner_ids"].forEach((c) => assert.ok(fn._test.COLUMNS.includes(c), c));
});

(async () => {
  const origErr = console.error; console.error = () => {};
  for (const [name, f] of cases) {
    try { await f(); passed++; } catch (e) { console.error = origErr; console.error("FAIL", name, e.message); process.exitCode = 1; console.error = () => {}; }
  }
  console.error = origErr;
  console.log(passed + " passed" + (passed !== cases.length ? ", " + (cases.length - passed) + " failed" : ""));
})();
