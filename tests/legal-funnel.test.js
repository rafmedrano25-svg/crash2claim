/* Tests for the Share Your Story question options, the
 * potential_legal_candidate rules, legal call routing and internal
 * funnel events. Run: node tests/legal-funnel.test.js */
"use strict";
const assert = require("assert");
const Q = require("../legal-qualification.js");
const engine = require("../netlify/functions/_legal/engine.js");
const CAMPAIGNS = require("../netlify/functions/_legal/campaigns.js");
const funnel = require("../netlify/functions/funnel-event.js");
const story = require("../netlify/functions/submit-story-application.js");
global.APPLY_CONFIG = require("../config-apply.js");
const payload = require("../apply-payload.js");
const LF = require("../legal-funnel.config.js");

const cases = [];
const test = (name, f) => cases.push([name, f]);
const TODAY = new Date(2026, 11, 17);
const base = (o) => Object.assign({
  date_of_birth: "1990-05-01", state: "Florida",
  accident_timeframe: "1–3 months ago", situation_status: "My claim is still ongoing",
  injured: "Yes", has_hired_attorney: "No", primary_fault: "The other party",
  medical_treatment_timing: "Yes, immediately after the accident",
}, o || {});
const q = (o) => Q.classify(base(o), null, TODAY);

// ---------------- qualification ----------------
test("qualified: adult, recent, ongoing, injured, no attorney", () => assert.strictEqual(q().qualified, true));
test("has an attorney -> not qualified", () => assert.deepStrictEqual(q({ has_hired_attorney: "Yes" }).failed, ["has_hired_attorney"]));
test("previously had an attorney -> not qualified (rule is explicitly no attorney)", () => assert.strictEqual(q({ has_hired_attorney: "Previously had an attorney, but no longer represented" }).qualified, false));
test("settled / not filed / denied claim -> not qualified", () => {
  ["My claim has been settled", "I haven't filed a claim", "My claim was denied"].forEach((v) => assert.strictEqual(q({ situation_status: v }).qualified, false, v));
});
test("accident older than 2 years -> not qualified", () => assert.strictEqual(q({ accident_timeframe: "More than 2 years ago" }).qualified, false));
test("every timeframe within two years qualifies", () => {
  ["Within the last 30 days", "1–3 months ago", "3–6 months ago", "6–12 months ago", "1–2 years ago"].forEach((v) => assert.strictEqual(q({ accident_timeframe: v }).qualified, true, v));
});
test("no injuries -> not qualified", () => assert.strictEqual(q({ injured: "No" }).qualified, false));
test("unknown / ambiguous answers never qualify", () => {
  assert.strictEqual(q({ injured: "Not sure" }).qualified, false);
  assert.strictEqual(q({ accident_timeframe: "Not sure" }).qualified, false);
  assert.strictEqual(q({ situation_status: "Not sure" }).qualified, false);
  assert.strictEqual(q({ has_hired_attorney: "Not sure" }).qualified, false);
  assert.strictEqual(q({ injured: "" }).qualified, false);
  assert.strictEqual(q({ has_hired_attorney: undefined }).qualified, false);
  assert.strictEqual(q({ accident_timeframe: "Within the last year" }).qualified, false, "old labels never match");
});
test("age: under 18, 18th birthday today, missing or invalid DOB", () => {
  assert.strictEqual(q({ date_of_birth: "2008-12-18" }).qualified, false);
  assert.strictEqual(q({ date_of_birth: "2008-12-17" }).qualified, true);
  assert.strictEqual(q({ date_of_birth: "" }).qualified, false);
  assert.strictEqual(q({ date_of_birth: "1990-02-30" }).qualified, false);
  assert.strictEqual(q({ date_of_birth: "2030-01-01" }).qualified, false);
});
test("fault and treatment are recorded but not required by default", () => {
  assert.strictEqual(q({ primary_fault: "I was at fault", medical_treatment_timing: "No" }).qualified, true);
  assert.strictEqual(q({ primary_fault: "Not sure", medical_treatment_timing: "Prefer not to answer" }).qualified, true);
});
test("configurable: fault, treatment and GEO rules", () => {
  const r = Object.assign({}, Q.RULES, { primary_fault: ["other_party"], medical_treatment_timing: ["yes_immediate", "yes_later"], excludeStates: ["Florida"] });
  assert.deepStrictEqual(Q.classify(base({ primary_fault: "Both parties", medical_treatment_timing: "No" }), r, TODAY).failed, ["primary_fault", "medical_treatment_timing", "state"]);
});
test("option codes are unique and 'unsure' is never an accepted rule value", () => {
  Object.keys(Q.OPTIONS).forEach((f) => {
    const codes = Q.OPTIONS[f].map((o) => o[0]);
    assert.strictEqual(new Set(codes).size, codes.length, f);
    assert(!(Q.RULES[f] || []).includes("unsure"), f);
  });
});

// ---------------- server row ----------------
test("server: new columns appended at the end, existing columns unchanged", () => {
  const C = story.COLUMNS;
  assert.strictEqual(C.indexOf("full_us_verification_passed"), 58);
  assert.deepStrictEqual(C.slice(59), ["last_name", "accident_type", "accident_circumstance", "accident_details", "injured", "potential_legal_candidate", "qualification_version", "personalization_notice_version"]);
  assert.strictEqual(C.indexOf("phone"), 20);
  assert.strictEqual(C.indexOf("email"), 21);
});
test("server: potential_legal_candidate recomputed, never trusted from the browser", () => {
  const row = (a) => { const r = story.buildRow(Object.assign(base(), a), "SRV-1", new Date().toISOString()); return (k) => r[story.COLUMNS.indexOf(k)]; };
  let get = row({ potential_legal_candidate: "No" });
  assert.strictEqual(get("potential_legal_candidate"), "Yes");
  assert.strictEqual(get("qualification_version"), Q.VERSION);
  assert.strictEqual(get("lead_status"), "", "retired HOT LEAD never matches the new answers");
  get = row({ has_hired_attorney: "Yes", potential_legal_candidate: "Yes" });
  assert.strictEqual(get("potential_legal_candidate"), "No");
});

// ---------------- payload ----------------
test("payload: first/last name split, answers as labels, story_summary filled", () => {
  global.window = undefined;
  const p = payload.buildApplicationPayload({
    first_name: "Sam", last_name: "Rivera", accident_type: "Car accident", accident_circumstance: "Other", accident_details: "Hit a deer",
    has_hired_attorney: "No", injured: "Yes", incentive_terms_shown: false, personalization_notice_version: "pn-v1",
  }, "APP-x", false);
  assert.strictEqual(p.first_name, "Sam");
  assert.strictEqual(p.last_name, "Rivera");
  assert.strictEqual(p.story_summary, "Car accident — Other. Hit a deer");
  assert.strictEqual(p.has_hired_attorney, "No");
  assert.strictEqual(p.interested_in_attorney, "");
  assert.strictEqual(p.consent_disclosure_version, "v9-general");
  assert.strictEqual(p.personalization_notice_version, "pn-v1");
  assert(!("potential_legal_candidate" in p), "classification is server-side only");
  assert.strictEqual(payload.storySummary({ accident_type: "Truck accident", accident_circumstance: "Sideswipe" }), "Truck accident — Sideswipe");
});

// ---------------- routing ----------------
const ctx = (o) => Object.assign({ source: "c2c_story_referral", state: "Florida", candidate: true, now: new Date(), allowDemo: false, envEnabled: false }, o || {});
const live = (o) => Object.assign({
  id: "acme", name: "Acme", campaignId: "A1", type: "call", active: true, status: "active", demo: false, priority: 5,
  advertiser: { id: "acme-law", name: "Acme Law", description: "a law firm", privacyUrl: "" },
  phone: { provider: "static", tel: "+13055550123", display: "(305) 555-0123" },
  acceptedSources: ["c2c_story_referral", "c2c_claim_direct"], states: ["FL"], excludeStates: [], requiresCandidate: true,
  hours: null, caps: {}, consent: { required: true, version: "v1", text: "I understand {advertiser}." },
  fallback: "resources", approvals: { advertiserApprovedTrafficModel: true, complianceReviewed: true },
}, o || {});
const cfg = (list, o) => Object.assign({ routingEnabled: true, defaultFallback: "resources", campaigns: list }, o || {});

test("shipped config: live routing off; only the demo campaign matches, and only on previews", () => {
  assert.strictEqual(CAMPAIGNS.routingEnabled, false);
  assert.strictEqual(engine.select(CAMPAIGNS, ctx({ envEnabled: true })).available, false, "production");
  const r = engine.select(CAMPAIGNS, ctx({ allowDemo: true }));
  assert.strictEqual(r.available, true);
  assert.strictEqual(r.campaign.demo, true);
  CAMPAIGNS.campaigns.filter((c) => !c.demo).forEach((c) => assert(c.active === false && c.status === "paused" && !c.approvals.complianceReviewed, c.id));
});
test("live campaign needs config switch + env var + both approvals", () => {
  assert.strictEqual(engine.select(cfg([live()]), ctx({ envEnabled: true })).available, true);
  assert.strictEqual(engine.select(cfg([live()]), ctx()).available, false);
  assert.strictEqual(engine.select(cfg([live()], { routingEnabled: false }), ctx({ envEnabled: true })).available, false);
  assert.strictEqual(engine.select(cfg([live({ approvals: { advertiserApprovedTrafficModel: true, complianceReviewed: false } })]), ctx({ envEnabled: true })).available, false);
});
test("inactive / paused campaign -> fallback, no call", () => {
  const r = engine.select(cfg([live({ status: "paused" })]), ctx({ envEnabled: true }));
  assert.strictEqual(r.available, false);
  assert.strictEqual(r.fallback, "resources");
  assert.strictEqual(engine.select(cfg([live({ active: false })]), ctx({ envEnabled: true })).available, false);
});
test("source, candidate and GEO targeting", () => {
  const on = (o, c) => engine.select(cfg([live(c)]), ctx(Object.assign({ envEnabled: true }, o)));
  assert.strictEqual(on({ source: "c2c_organic" }).available, false);
  assert.strictEqual(on({ candidate: false }).reason, "not_candidate");
  assert.strictEqual(on({ source: "c2c_claim_direct", candidate: false }).available, true, "candidate rule is for story referrals");
  assert.strictEqual(on({ state: "GA" }).available, false);
  assert.strictEqual(on({ state: "fl" }).available, true);
  assert.strictEqual(on({ state: "" }).reason, "state_needed");
  assert.strictEqual(on({}, { states: [], excludeStates: ["FL"] }).available, false);
  assert.strictEqual(on({ source: "bogus", candidate: false }, { acceptedSources: ["c2c_organic"] }).available, true, "unknown source counts as organic");
});
test("operating hours and time zone", () => {
  const hours = { timeZone: "America/New_York", days: [1, 2, 3, 4, 5], open: "09:00", close: "18:00" };
  const at = (iso) => engine.select(cfg([live({ hours })]), ctx({ envEnabled: true, now: new Date(iso) }));
  assert.strictEqual(at("2026-12-16T15:00:00Z").available, true, "Wed 10:00 ET");
  assert.strictEqual(at("2026-12-16T13:30:00Z").reason, "closed", "Wed 08:30 ET");
  assert.strictEqual(at("2026-12-16T23:00:00Z").available, false, "Wed 18:00 ET");
  assert.strictEqual(at("2026-12-19T15:00:00Z").available, false, "Saturday");
  assert.strictEqual(engine.isOpen({ timeZone: "Not/AZone" }, new Date()), false);
});
test("availability indicator and benefits only when confirmed / verified", () => {
  const hours = { timeZone: "America/New_York", days: [], open: "00:00", close: "24:00" };
  let v = engine.publicView(live({ hours, availabilityConfirmed: false, benefits: ["Free initial case review"], benefitsVerified: false }));
  assert.strictEqual(v.availableNow, false);
  assert.deepStrictEqual(v.benefits, []);
  v = engine.publicView(live({ hours, availabilityConfirmed: true, benefits: ["Free initial case review"], benefitsVerified: true }));
  assert.strictEqual(v.availableNow, true);
  assert.deepStrictEqual(v.benefits, ["Free initial case review"]);
  assert.strictEqual(engine.publicView(live({ availabilityConfirmed: true, hours: null })).availableNow, false, "no hours = not confirmed");
});
test("public view exposes no rules, approvals or caps; consent names the advertiser", () => {
  const v = engine.publicView(live());
  ["acceptedSources", "states", "approvals", "caps", "campaignId", "requiresCandidate"].forEach((k) => assert(!(k in v), k));
  assert.strictEqual(v.consent.text, "I understand Acme Law.");
  assert.strictEqual(v.phone.tel, "+13055550123");
});
test("lead transmission type is refused; bad phone refused", () => {
  assert.strictEqual(engine.rejectReason(live({ type: "lead" }), ctx({ routingEnabled: true })), "unsupported_type");
  assert.strictEqual(engine.rejectReason(live({ phone: { tel: "555" } }), ctx({ routingEnabled: true })), "no_phone");
});
test("daily caps only enforced with a persistent store", () => {
  const c = live({ caps: { dailyCallClicks: 2 } });
  assert.strictEqual(engine.rejectReason(c, ctx({ routingEnabled: true, persistentStore: true, dailyClicks: { acme: 2 } })), "cap");
  assert.strictEqual(engine.rejectReason(c, ctx({ routingEnabled: true, persistentStore: false, dailyClicks: { acme: 9 } })), "");
});

// ---------------- events ----------------
const H = { host: "deploy-preview-18--crash2claim.netlify.app" };
test("events: allowlist only; payable-call confirmation cannot come from the browser", () => {
  assert.strictEqual(funnel.buildRecord({ event: "legal_payable_call_confirmed" }, H).error, "unknown_event");
  assert.strictEqual(funnel.buildRecord({ event: "anything" }, H).error, "unknown_event");
  ["story_application_started", "story_application_completed", "legal_offer_displayed", "legal_offer_selected", "legal_offer_declined", "legal_call_initiated"].forEach((e) => assert(funnel.buildRecord({ event: e }, H).record, e));
});
test("events: no personal or qualification data is ever recorded", () => {
  const r = funnel.buildRecord({
    event: "legal_call_initiated", source: "c2c_story_referral", applicant_id: "APP-1234-abcd", campaign_id: "demo-call-preview",
    email: "x@y.com", phone: "3055550123", date_of_birth: "1990-01-01", injured: "Yes", potential_legal_candidate: true, first_name: "Sam",
    attribution: { utm_source: "facebook", gclid: "abc", email: "x@y.com" },
  }, H).record;
  const json = JSON.stringify(r);
  ["x@y.com", "3055550123", "1990-01-01", "Sam", "potential", "injured"].forEach((s) => assert(!json.includes(s), s));
  assert.strictEqual(r.utm_source, "facebook", "original attribution preserved");
  assert.strictEqual(r.source, "c2c_story_referral");
  assert.strictEqual(r.advertiser_id, "demo-advertiser", "from server config");
  assert.strictEqual(funnel.buildRecord({ event: "legal_page_viewed", applicant_id: "Sam Rivera" }, H).record.applicant_id, "");
});
test("consent record: timestamp, version, verbatim text, source and recipient from server config", () => {
  const r = funnel.buildRecord({ event: "legal_consent_captured", source: "c2c_claim_direct", campaign_id: "demo-call-preview", consent_version: "lc-call-v1", consent_at: "2026-12-17T15:00:00.000Z" }, H).record;
  assert.strictEqual(r.consent_version, "lc-call-v1");
  assert.strictEqual(r.consent_recipient, "demo-advertiser");
  assert.strictEqual(r.consent_at, "2026-12-17T15:00:00.000Z");
  assert(/Sample Participating Law Firm/.test(r.consent_text));
  assert.strictEqual(funnel.buildRecord({ event: "legal_consent_captured", campaign_id: "demo-call-preview", consent_version: "old" }, H).error, "consent_version_mismatch");
  assert.strictEqual(funnel.buildRecord({ event: "legal_consent_captured", campaign_id: "nope", consent_version: "lc-call-v1" }, H).error, "no_consent_for_campaign");
});

// ---------------- browser config ----------------
test("offer + notice: off on crash2claim.com, on for previews (offerMode preview)", () => {
  assert.strictEqual(LF.offerMode, "preview");
  assert.strictEqual(LF.offerAllowed("crash2claim.com"), false);
  assert.strictEqual(LF.offerAllowed("www.crash2claim.com"), false);
  assert.strictEqual(LF.offerAllowed("deploy-preview-18--crash2claim.netlify.app"), true);
  assert.strictEqual(LF.offerAllowed("localhost"), true);
});

let failed = 0;
for (const [name, f] of cases) {
  try { f(); console.log("ok - " + name); } catch (e) { failed++; console.log("FAIL - " + name + "\n  " + (e && e.message)); }
}
console.log(failed ? failed + " failed" : cases.length + " passed");
process.exit(failed ? 1 : 0);
