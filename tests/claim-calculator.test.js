/* Tests for the Claim Calculator server side (claim-match, claim-submit,
 * _claim/engine, _claim/delivery). Run: node tests/claim-calculator.test.js
 * No network: fetch is replaced in every test that could reach it, and
 * all contact data is synthetic. */
"use strict";
const assert = require("assert");
const CLAIM = require("../claim/claim.config.js");
const CAMPAIGNS = require("../netlify/functions/_claim/campaigns.js");
const CONSENT = require("../netlify/functions/_claim/consent.js");
const engine = require("../netlify/functions/_claim/engine.js");
const delivery = require("../netlify/functions/_claim/delivery.js");
const storeMod = require("../netlify/functions/_claim/store.js");
const match = require("../netlify/functions/claim-match.js");
const submit = require("../netlify/functions/claim-submit.js");

const cases = [];
function test(name, f) { cases.push([name, f]); }

const PREVIEW = { origin: "https://deploy-preview-14--crash2claim.netlify.app", host: "deploy-preview-14--crash2claim.netlify.app" };
const PROD = { origin: "https://crash2claim.com", host: "crash2claim.com" };
let ipN = 0;
function ev(body, headers) {
  ipN++;
  return { httpMethod: "POST", headers: Object.assign({}, PREVIEW, { "x-nf-client-connection-ip": "198.51.100." + (ipN % 250), "user-agent": "test" }, headers || {}), body: JSON.stringify(body) };
}
const ANSWERS = { accidentAge: "3_6m", state: "FL", fault: "no", treatment: "hospital", represented: "no", accidentType: "rear_end" };
let n = 0;
function uuid() { n++; return "00000000-0000-4000-8000-" + String(n).padStart(12, "0"); }
function phone() { return "305555" + String(1000 + n).slice(-4); }
function body(over) {
  const c = CAMPAIGNS.campaigns[0];
  const id = uuid();
  return Object.assign({
    submissionId: id, matchKey: c.id, answers: Object.assign({}, ANSWERS),
    contact: { firstName: "Testy", lastName: "Synthetic", phone: phone(), email: "synthetic@example.com" },
    consent: { agreed: true, version: c.consentVersion, text: CONSENT.render(c.consentVersion, c.advertiser.name), checkedAt: new Date().toISOString() },
    pageUrl: "https://deploy-preview-14--crash2claim.netlify.app/tools/claim-calculator?utm_source=test",
    attribution: { utm_source: "test", sub1: "abc", evil: "dropped" }, elapsedMs: 20000,
  }, over || {});
}
const parse = (r) => JSON.parse(r.body);
let fetchCalls = 0;
submit._test.setFetch(async () => { fetchCalls++; throw new Error("network must not be used"); });

// A real-looking campaign for gate and adapter tests (never in config).
function liveCampaign(over) {
  return Object.assign({
    id: "t-live", active: true, demo: false, priority: 5, deliveryApproved: true,
    advertiser: { id: "t-adv", name: "Test Firm LLP", privacyUrl: "https://example.com/privacy" },
    campaignId: "CMP-1", sourceId: "c2c", subId: "cc", consentVersion: "claim-consent-v1-draft",
    rules: {}, caps: {}, delivery: { method: "http_post", url: "https://advertiser.example/leads", auth: { type: "bearer", tokenEnv: "T_TOKEN" },
      fieldMap: { "c.first": "contact.firstName", "c.phone": { path: "contact.phone", format: "e164" }, src: { const: "c2c" }, fault: { path: "answers.fault", map: { no: "N" } } },
      response: { acceptPath: "status", acceptValues: ["ok"], leadIdPath: "id", reasonPath: "reason" } },
  }, over || {});
}

// ---------------- engine ----------------
test("validateAnswers accepts every configured option and rejects others", () => {
  assert.ok(!engine.validateAnswers(ANSWERS).error);
  assert.strictEqual(engine.validateAnswers(Object.assign({}, ANSWERS, { state: "ZZ" })).error, "invalid_state");
  assert.strictEqual(engine.validateAnswers(Object.assign({}, ANSWERS, { fault: "maybe" })).error, "invalid_fault");
  assert.strictEqual(CLAIM.optionValues("state").length, 51, "50 states + DC");
});
test("rules: state lists, exclusions, answer lists, empty = any", () => {
  const c = liveCampaign({ rules: { states: ["FL"], excludeStates: ["GA"], represented: ["no"], accidentTypes: [] } });
  assert.deepStrictEqual(engine.reasons(c, ANSWERS, {}), []);
  assert.deepStrictEqual(engine.reasons(c, Object.assign({}, ANSWERS, { state: "TX" }), {}), ["state"]);
  assert.ok(engine.reasons(c, Object.assign({}, ANSWERS, { represented: "yes" }), {}).includes("represented"));
  const ex = liveCampaign({ rules: { excludeStates: ["FL"] } });
  assert.deepStrictEqual(engine.reasons(ex, ANSWERS, {}), ["state_excluded"]);
});
test("inactive, demo outside preview, missing recipient are never matched", () => {
  assert.deepStrictEqual(engine.reasons(liveCampaign({ active: false }), ANSWERS, {}), ["inactive"]);
  assert.ok(engine.reasons(liveCampaign({ demo: true }), ANSWERS, { allowDemo: false }).includes("demo_not_allowed"));
  assert.ok(engine.reasons(liveCampaign({ advertiser: { id: "x", name: "" } }), ANSWERS, {}).includes("no_recipient_name"));
});
test("caps: daily and monthly", () => {
  const c = liveCampaign({ caps: { daily: 2, monthly: 10 } });
  assert.ok(engine.reasons(c, ANSWERS, { counts: () => ({ day: 2, month: 2 }) }).includes("daily_cap"));
  assert.ok(engine.reasons(c, ANSWERS, { counts: () => ({ day: 0, month: 10 }) }).includes("monthly_cap"));
  assert.deepStrictEqual(engine.reasons(c, ANSWERS, { counts: () => ({ day: 1, month: 9 }) }), []);
});
test("priority: highest first, ties keep config order", () => {
  const list = [liveCampaign({ id: "a", priority: 1 }), liveCampaign({ id: "b", priority: 9 }), liveCampaign({ id: "c", priority: 9 })];
  assert.deepStrictEqual(engine.eligible(list, ANSWERS, {}).map((c) => c.id), ["b", "c", "a"]);
});
test("publicMatch exposes no rules, payouts or delivery settings", () => {
  const p = engine.publicMatch(liveCampaign());
  assert.deepStrictEqual(Object.keys(p).sort(), ["available", "consent", "demo", "matchKey", "recipient", "requireAccidentDate"]);
  assert.ok(p.consent.text.includes("Test Firm LLP"));
  assert.ok(!JSON.stringify(p).includes("advertiser.example"));
});
test("exact accident date must fit the chosen range", () => {
  const now = Date.parse("2026-12-16T12:00:00Z");
  assert.ok(engine.dateFitsAge("2026-08-01", "3_6m", now));
  assert.ok(!engine.dateFitsAge("2026-12-01", "3_6m", now));
  assert.ok(!engine.dateFitsAge("2027-01-01", "under_30d", now));
  assert.ok(!engine.dateFitsAge("garbage", "3_6m", now));
});
test("shipped config: only the demo campaign is active, nothing approved for delivery", () => {
  const active = CAMPAIGNS.campaigns.filter((c) => c.active);
  assert.ok(active.every((c) => c.demo), "a non-demo campaign is active");
  assert.ok(CAMPAIGNS.campaigns.every((c) => c.deliveryApproved !== true), "a campaign is approved for delivery");
  assert.ok(Object.values(CONSENT.VERSIONS).every((v) => v.approved !== true), "a consent version is marked approved");
  // Credentials only as environment variable NAMES (keys ending in "Env").
  (function walk(o, path) {
    Object.keys(o || {}).forEach((k) => {
      const v = o[k];
      if (v && typeof v === "object") return walk(v, path + "." + k);
      if (/token|secret|password|api_?key|authorization/i.test(k) && !/Env$/.test(k)) assert.fail("credential field in campaigns.js: " + path + "." + k);
    });
  })(CAMPAIGNS, "campaigns");
});

// ---------------- claim-match ----------------
test("match: preview gets the demo attorney", async () => {
  const r = parse(await match.handler(ev({ answers: ANSWERS })));
  assert.strictEqual(r.available, true); assert.strictEqual(r.demo, true); assert.ok(r.consent.text.includes(r.recipient.name));
});
test("match: production never sees demo campaigns (no advertiser today)", async () => {
  const r = parse(await match.handler(ev({ answers: ANSWERS }, PROD)));
  assert.deepStrictEqual(r, { available: false });
});
test("match: answers outside the demo rules -> not available, no reason given", async () => {
  const r = parse(await match.handler(ev({ answers: Object.assign({}, ANSWERS, { represented: "yes" }) })));
  assert.deepStrictEqual(r, { available: false });
});
test("match: rejects foreign origin, GET and bad answers", async () => {
  assert.strictEqual((await match.handler(ev({ answers: ANSWERS }, { origin: "https://evil.example" }))).statusCode, 403);
  assert.strictEqual((await match.handler({ httpMethod: "GET", headers: PREVIEW })).statusCode, 405);
  assert.strictEqual((await match.handler(ev({ answers: { state: "FL" } }))).statusCode, 400);
});

// ---------------- claim-submit ----------------
test("submit: valid preview lead is a dry run, accepted, nothing transmitted", async () => {
  const before = fetchCalls;
  const r = await submit.handler(ev(body()));
  const d = parse(r);
  assert.strictEqual(r.statusCode, 200); assert.strictEqual(d.status, "accepted"); assert.strictEqual(d.dryRun, true);
  assert.ok(/^C2C-MVA-[0-9A-F]{8}-[0-9A-F]{8}$/.test(d.leadId));
  assert.strictEqual(fetchCalls, before);
});
test("submit: idempotent — same submissionId returns the same lead and counts once", async () => {
  const b = body();
  const counts0 = storeMod.get().counts(b.matchKey).day;
  const a = parse(await submit.handler(ev(b)));
  const again = parse(await submit.handler(ev(b)));
  assert.deepStrictEqual(a, again);
  assert.strictEqual(storeMod.get().counts(b.matchKey).day, counts0 + 1);
});
test("submit: same phone again for the same advertiser -> duplicate", async () => {
  const b1 = body(); const b2 = body(); b2.contact.phone = b1.contact.phone;
  assert.strictEqual(parse(await submit.handler(ev(b1))).status, "accepted");
  assert.strictEqual(parse(await submit.handler(ev(b2))).status, "duplicate");
});
test("submit: honeypot and too-fast submissions get a fake success, nothing stored", async () => {
  for (const over of [{ company: "Acme" }, { elapsedMs: 900 }]) {
    const d = parse(await submit.handler(ev(body(over))));
    assert.strictEqual(d.status, "accepted"); assert.strictEqual(d.leadId, "");
  }
});
test("submit: consent must be agreed, current version and exact text", async () => {
  const b = body();
  for (const consent of [Object.assign({}, b.consent, { agreed: false }), Object.assign({}, b.consent, { version: "old" }), Object.assign({}, b.consent, { text: b.consent.text + " " })]) {
    const r = await submit.handler(ev(body({ consent })));
    assert.strictEqual(r.statusCode, 400); assert.strictEqual(parse(r).error, "consent_required");
  }
});
test("submit: contact validation", async () => {
  const bad = [[{ firstName: "" }, "invalid_first_name"], [{ lastName: "<script>" }, "invalid_last_name"], [{ phone: "123" }, "invalid_phone"], [{ phone: "1234567890" }, "invalid_phone"], [{ email: "nope" }, "invalid_email"]];
  for (const [over, err] of bad) {
    const b = body(); Object.assign(b.contact, over);
    assert.strictEqual(parse(await submit.handler(ev(b))).error, err);
  }
  const ok = body(); ok.contact.email = ""; // email is optional
  assert.strictEqual(parse(await submit.handler(ev(ok))).status, "accepted");
});
test("submit: campaign no longer eligible (or demo on production) -> unavailable", async () => {
  const r = await submit.handler(ev(body({ answers: Object.assign({}, ANSWERS, { represented: "yes" }) })));
  assert.strictEqual(r.statusCode, 409); assert.strictEqual(parse(r).status, "unavailable");
  const p = await submit.handler(ev(body(), PROD));
  assert.strictEqual(p.statusCode, 409);
});
test("submit: rate limited after 5 per 10 minutes per IP", async () => {
  const ip = { "x-nf-client-connection-ip": "203.0.113.77" };
  const codes = [];
  for (let i = 0; i < 7; i++) codes.push((await submit.handler(ev(body(), ip))).statusCode);
  assert.ok(codes.slice(0, 5).every((c) => c !== 429)); assert.strictEqual(codes[6], 429);
});
test("submit: logs never contain names, phone numbers, emails or answers", async () => {
  const lines = []; const orig = console.log; console.log = (...a) => lines.push(a.join(" "));
  const b = body();
  try { await submit.handler(ev(b)); } finally { console.log = orig; }
  const text = lines.join("\n") + JSON.stringify(storeMod.get().logs);
  for (const s of ["Testy", "Synthetic", b.contact.phone, "example.com", "hospital", "rear_end"]) assert.ok(!text.includes(s), "log contains " + s);
});

// ---------------- delivery ----------------
test("live gates: every condition is required", () => {
  const persistent = { persistent: true };
  const ok = { campaign: liveCampaign(), env: { CLAIM_LIVE_DELIVERY: "enabled" }, host: "crash2claim.com", store: persistent, recordsEnabled: true, test: false };
  // The draft consent is not approved, so even this is blocked today.
  assert.deepStrictEqual(delivery.liveGates(ok), ["consent_not_approved"]);
  const g = (over) => delivery.liveGates(Object.assign({}, ok, over));
  assert.ok(g({ env: {} }).includes("live_delivery_switch_off"));
  assert.ok(g({ host: "deploy-preview-1--crash2claim.netlify.app" }).includes("not_production_host"));
  assert.ok(g({ campaign: liveCampaign({ demo: true }) }).includes("demo_campaign"));
  assert.ok(g({ campaign: liveCampaign({ deliveryApproved: false }) }).includes("campaign_not_approved"));
  assert.ok(g({ store: { persistent: false } }).includes("store_not_persistent"));
  assert.ok(g({ recordsEnabled: false }).includes("lead_records_not_configured"));
  assert.ok(g({ test: true }).includes("test_lead"));
  assert.ok(g({ campaign: liveCampaign({ delivery: { method: "http_post", url: "http://insecure.example" } }) }).includes("no_delivery_url"));
});
test("field mapping: paths, constants, value maps, e164, nested keys, empties dropped", () => {
  const out = delivery.mapFields({ contact: { firstName: "Testy", phone: "3055550123", email: "" }, answers: { fault: "no" } },
    { "c.first": "contact.firstName", "c.phone": { path: "contact.phone", format: "e164" }, "c.email": "contact.email", src: { const: "c2c" }, fault: { path: "answers.fault", map: { no: "N" } } });
  assert.deepStrictEqual(out, { c: { first: "Testy", phone: "+13055550123" }, src: "c2c", fault: "N" });
});
test("adapter: sends auth + idempotency headers and reads accept / reject / errors", async () => {
  const c = liveCampaign();
  let seen;
  const mk = (status, data) => async (url, opts) => { seen = { url, opts }; return { status, json: async () => data }; };
  let r = await delivery.send(c, { a: 1 }, { T_TOKEN: "synthetic-token" }, "C2C-MVA-1", mk(200, { status: "ok", id: "ADV-9" }));
  assert.strictEqual(r.status, "accepted"); assert.strictEqual(r.advertiserLeadId, "ADV-9");
  assert.strictEqual(seen.opts.headers.Authorization, "Bearer synthetic-token");
  assert.strictEqual(seen.opts.headers["Idempotency-Key"], "C2C-MVA-1");
  r = await delivery.send(c, {}, {}, "x", mk(200, { status: "dup", reason: "duplicate lead" }));
  assert.strictEqual(r.status, "rejected"); assert.strictEqual(r.reason, "duplicate lead");
  r = await delivery.send(c, {}, {}, "x", mk(503, {}));
  assert.strictEqual(r.status, "error");
  r = await delivery.send(c, {}, {}, "x", async () => { throw new Error("down"); });
  assert.strictEqual(r.reason, "network_error");
});
test("webhook: HMAC signature of the exact body", () => {
  const d = { method: "webhook", signingSecretEnv: "S" };
  const h = delivery.headersFor(d, { S: "k" }, '{"a":1}', "id");
  const crypto = require("crypto");
  assert.strictEqual(h["X-C2C-Signature"], "sha256=" + crypto.createHmac("sha256", "k").update('{"a":1}').digest("hex"));
});

(async () => {
  let passed = 0;
  for (const [name, f] of cases) {
    try { await f(); passed++; console.log("ok -", name); }
    catch (e) { console.error("FAIL -", name, "\n ", e && e.stack); process.exitCode = 1; }
  }
  console.log(`${passed}/${cases.length} passed`);
})();
