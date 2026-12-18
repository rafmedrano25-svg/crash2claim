/* Tests for the shared questionnaire (questionnaire.js), the
 * potential_legal_candidate rules, the Share Your Story server row
 * and payload, legal call routing and internal funnel events.
 * Run: node tests/legal-funnel.test.js */
"use strict";
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const Q = require("../questionnaire.js");
const engine = require("../netlify/functions/_legal/engine.js");
const CAMPAIGNS = require("../netlify/functions/_legal/campaigns.js");
const funnel = require("../netlify/functions/funnel-event.js");
const story = require("../netlify/functions/submit-story-application.js");
global.APPLY_CONFIG = require("../config-apply.js");
const payload = require("../apply-payload.js");
const LF = require("../legal-funnel.config.js");
const CLAIM = require("../claim/claim.config.js");

const cases = [];
const test = (name, f) => cases.push([name, f]);
const TODAY = new Date(2026, 11, 17);
const read = (f) => fs.readFileSync(path.join(__dirname, "..", f), "utf8");

// Answers as the browser holds them (codes by question id).
const codes = (o) => Object.assign({
  dob: "1990-05-01", state: "FL", accidentAge: "1_3m", claimStatus: "ongoing",
  injured: "yes", attorney: "looking", fault: "other_party", treatment: "yes_immediate",
}, o || {});
const q = (o) => Q.classify(codes(o), null, TODAY);
// The same applicant as the recruitment Sheet stores them (labels).
const sheet = (o) => Object.assign({
  date_of_birth: "1990-05-01", state: "Florida",
  accident_timeframe: "1–3 months ago", situation_status: "My claim is still ongoing",
  injured: "Yes", has_hired_attorney: "Looking for an attorney", primary_fault: "The other party",
  medical_treatment_timing: "Yes, immediately after the accident",
}, o || {});

// ---------------- shared questionnaire ----------------
test("one core sequence for both funnels, in the required order", () => {
  assert.deepStrictEqual(Q.CORE.map((x) => x.id), ["accidentType", "name", "dob", "state", "accidentAge", "claimStatus", "circumstance", "fault", "injured", "treatment", "attorney"]);
  assert.deepStrictEqual(CLAIM.questions, Q.CORE.filter((x) => x.type !== "name"), "the Claim Calculator uses the same question objects");
  assert.strictEqual(Q.EXTRA.camera.title, "Are you comfortable participating in a recorded video interview?");
});
test("attorney question: exact wording and the five cards", () => {
  const a = Q.question("attorney");
  assert.strictEqual(a.title, "Are you currently represented by an attorney for this accident?");
  assert.deepStrictEqual(a.options.map((o) => o[1] + " — " + o[2]), [
    "Looking for an attorney — I don't currently have one.",
    "Not actively searching for an attorney — I don't currently have one.",
    "Looking to switch attorneys — I have an attorney but want someone else.",
    "Already have an attorney — I'm represented for this accident.",
    "Case already settled — I've already settled my claim for this accident.",
  ]);
});
test("representation status and search intent are separate signals", () => {
  assert.deepStrictEqual(["looking", "not_searching", "switching", "represented", "settled"].map(Q.representation), ["unrepresented", "unrepresented", "represented", "represented", "settled"]);
  assert.deepStrictEqual(["looking", "not_searching", "switching", "represented", "settled"].map(Q.searchIntent), ["looking", "not_searching", "switching", "none", "none"]);
  assert.strictEqual(Q.representation("Looking to switch attorneys"), "represented", "labels work too");
});
test("option codes are unique, labels unique, 'unsure' never an accepted rule value", () => {
  Q.CORE.concat([Q.EXTRA.camera]).filter((x) => x.options).forEach((x) => {
    const c = x.options.map((o) => o[0]), l = x.options.map((o) => o[1]);
    assert.strictEqual(new Set(c).size, c.length, x.id);
    assert.strictEqual(new Set(l).size, l.length, x.id);
    assert(!(Q.RULES[x.id] || []).includes("unsure"), x.id);
  });
});

// ---------------- qualification ----------------
test("qualified: adult, within 2 years, ongoing, injured, not represented", () => {
  assert.strictEqual(q().qualified, true);
  assert.strictEqual(q({ attorney: "not_searching" }).qualified, true, "not searching still qualifies");
});
test("represented, switching or settled -> not qualified", () => {
  ["switching", "represented", "settled"].forEach((v) => assert.deepStrictEqual(q({ attorney: v }).failed, ["attorney"], v));
});
test("settled / not filed / denied claim -> not qualified", () => {
  ["settled", "not_filed", "denied"].forEach((v) => assert.strictEqual(q({ claimStatus: v }).qualified, false, v));
});
test("accident older than 2 years -> not qualified; every range within two years qualifies", () => {
  assert.strictEqual(q({ accidentAge: "over_2y" }).qualified, false);
  ["under_30d", "1_3m", "3_6m", "6_12m", "1_2y"].forEach((v) => assert.strictEqual(q({ accidentAge: v }).qualified, true, v));
});
test("no injuries -> not qualified", () => assert.strictEqual(q({ injured: "no" }).qualified, false));
test("unknown / ambiguous answers never qualify", () => {
  ["injured", "accidentAge", "claimStatus"].forEach((k) => assert.strictEqual(q({ [k]: "unsure" }).qualified, false, k));
  assert.strictEqual(q({ injured: "" }).qualified, false);
  assert.strictEqual(q({ attorney: undefined }).qualified, false);
  assert.strictEqual(q({ attorney: "No" }).qualified, false, "old labels never match");
});
test("age: under 18, 18th birthday today, missing or invalid DOB", () => {
  assert.strictEqual(q({ dob: "2008-12-18" }).qualified, false);
  assert.strictEqual(q({ dob: "2008-12-17" }).qualified, true);
  assert.strictEqual(q({ dob: "" }).qualified, false);
  assert.strictEqual(q({ dob: "1990-02-30" }).qualified, false);
  assert.strictEqual(q({ dob: "2030-01-01" }).qualified, false);
});
test("fault and treatment are recorded but not required by default", () => {
  assert.strictEqual(q({ fault: "me", treatment: "no" }).qualified, true);
  assert.strictEqual(q({ fault: "unsure", treatment: "prefer_not" }).qualified, true);
});
test("configurable: fault, treatment and GEO rules", () => {
  const r = Object.assign({}, Q.RULES, { fault: ["other_party"], treatment: ["yes_immediate", "yes_later"], excludeStates: ["FL"] });
  assert.deepStrictEqual(Q.classify(codes({ fault: "both", treatment: "no" }), r, TODAY).failed, ["fault", "treatment", "state"]);
});
test("browser codes and Sheet labels classify the same way", () => {
  assert.strictEqual(Q.classify(codes(), null, TODAY).qualified, true);
  assert.strictEqual(story.computeLegalCandidate(sheet()), true);
  assert.strictEqual(story.computeLegalCandidate(sheet({ has_hired_attorney: "Already have an attorney" })), false);
});

// ---------------- server row ----------------
test("server: new columns appended at the end, existing columns unchanged", () => {
  const C = story.COLUMNS;
  assert.strictEqual(C.indexOf("full_us_verification_passed"), 58);
  assert.deepStrictEqual(C.slice(59), ["last_name", "accident_type", "accident_circumstance", "accident_details", "injured", "potential_legal_candidate", "qualification_version", "personalization_notice_version", "attorney_status", "attorney_search_intent"]);
  assert.strictEqual(C.indexOf("phone"), 20);
  assert.strictEqual(C.indexOf("email"), 21);
});
test("server: classification recomputed, never trusted from the browser", () => {
  const row = (a) => { const r = story.buildRow(Object.assign(sheet(), a), "SRV-1", new Date().toISOString()); return (k) => r[story.COLUMNS.indexOf(k)]; };
  let get = row({ potential_legal_candidate: "No", attorney_status: "x" });
  assert.strictEqual(get("potential_legal_candidate"), "Yes");
  assert.strictEqual(get("qualification_version"), Q.VERSION);
  assert.strictEqual(get("attorney_status"), "unrepresented");
  assert.strictEqual(get("attorney_search_intent"), "looking");
  assert.strictEqual(get("lead_status"), "", "retired HOT LEAD never matches the new answers");
  get = row({ has_hired_attorney: "Looking to switch attorneys", potential_legal_candidate: "Yes" });
  assert.strictEqual(get("potential_legal_candidate"), "No");
  assert.strictEqual(get("attorney_status"), "represented");
  assert.strictEqual(get("attorney_search_intent"), "switching");
});
test("server: previews never write to the recruitment Sheet (no email / interview automation)", async () => {
  const pv = (host) => story.isPreviewDryRun({ headers: { host } });
  assert.strictEqual(pv("deploy-preview-18--crash2claim.netlify.app"), true);
  assert.strictEqual(pv("localhost:8795"), true);
  assert.strictEqual(pv("crash2claim.com"), false);
  assert.strictEqual(pv("www.crash2claim.com"), false);
  assert.strictEqual(pv(""), false, "unknown host keeps writing (production safety)");
  const realFetch = global.fetch;
  let calls = 0;
  global.fetch = async () => { calls++; throw new Error("no network in a preview"); };
  try {
    const r = await story.handler({ httpMethod: "POST", headers: { host: "deploy-preview-18--crash2claim.netlify.app" }, body: JSON.stringify({ applicant_id: "APP-t", phone: "(305) 555-0123", email: "t@example.com" }) });
    const d = JSON.parse(r.body);
    assert.strictEqual(r.statusCode, 200);
    assert.strictEqual(d.ok, true);
    assert.strictEqual(d.dryRun, true);
    assert.strictEqual(calls, 0, "no verification lookups, no Sheets calls");
  } finally { global.fetch = realFetch; }
});
test("server: story eligibility pass only for qualified applicants; TrustedForm URL never kept", async () => {
  const H2 = { host: "deploy-preview-18--crash2claim.netlify.app" };
  const send = (o) => story.handler({ httpMethod: "POST", headers: H2, body: JSON.stringify(Object.assign({ applicant_id: "APP-q", phone: "(305) 555-0123", email: "t@example.com", trustedform_cert_url: "https://cert.trustedform.com/abc" }, sheet({ state: "Georgia" }), o || {})) }).then((r) => JSON.parse(r.body));
  let d = await send();
  const p = eligibility.verify(d.route_token, { headers: H2 });
  assert(p, "qualified applicant gets a pass");
  assert.strictEqual(p.src, "c2c_story_referral");
  assert.strictEqual(p.st, "GA");
  assert.deepStrictEqual([p.qa.accidentAge, p.qa.attorney, p.qa.injured], ["1_3m", "looking", "yes"], "labels normalized to codes");
  d = await send({ has_hired_attorney: "I already have an attorney" });
  assert.strictEqual(d.route_token, "", "represented: no pass");
  d = await send({ injured: "No" });
  assert.strictEqual(d.route_token, "", "not injured: no pass");
  // The recruitment row never carries a certificate URL.
  const row = story.buildRow(Object.assign({ trustedform_cert_url: "" }, sheet()), "S1", new Date());
  assert.strictEqual(row[story.COLUMNS.indexOf("trustedform_cert_url")], "");
  assert(story.COLUMNS.indexOf("trustedform_cert_url") !== -1, "column kept for the Sheet / n8n layout");
});
test("published stories: discreet compensation note, no amount", () => {
  fs.readdirSync(path.join(__dirname, "..", "story-pages")).forEach((f) => {
    const html = read("story-pages/" + f);
    const m = html.match(/<p class="ui-story-disclosure">([^<]*)<\/p>/);
    assert(m, f);
    assert(/was compensated by Crash2Claim for taking part in this interview/.test(m[1]), f);
    assert(!/\$|\d/.test(m[1].replace(/Crash2Claim/g, "")), "no amount: " + f);
    assert(!/unpaid|uncompensated|volunteer/i.test(html), f);
  });
});
test("TrustedForm removed from the storytelling application", () => {
  const app = read("apply-app.js") + read("apply.html");
  assert(!/api\.trustedform\.com|xxTrustedFormCertUrl|data-tf-element-role|initTrustedForm/.test(app));
  assert.strictEqual(CLAIM.trustedForm.enabled, false, "still off on the Claim Calculator");
});

// ---------------- payload ----------------
test("payload: codes stored as the labels the applicant chose; names split; summary filled", () => {
  global.window = undefined;
  const p = payload.buildApplicationPayload(Object.assign(codes({ circumstance: "other", circumstanceDetails: "Hit a deer", camera: "yes" }), {
    firstName: "Sam", lastName: "Rivera", accidentType: "car", incentive_terms_shown: false, personalization_notice_version: "pn-v1",
  }), "APP-x", false);
  assert.strictEqual(p.first_name, "Sam");
  assert.strictEqual(p.last_name, "Rivera");
  assert.strictEqual(p.state, "Florida");
  assert.strictEqual(p.accident_timeframe, "1–3 months ago");
  assert.strictEqual(p.situation_status, "My claim is still ongoing");
  assert.strictEqual(p.story_summary, "Car accident — Other. Hit a deer");
  assert.strictEqual(p.has_hired_attorney, "Looking for an attorney");
  assert.strictEqual(p.on_camera_comfort, "Yes");
  assert.strictEqual(p.age_18_confirmation, "Yes");
  assert.strictEqual(p.payment_intent, "");
  assert.strictEqual(p.interested_in_attorney, "");
  assert.strictEqual(p.attorney_contact_consent, "No");
  assert.strictEqual(p.consent_disclosure_version, "v9-general");
  assert.strictEqual(p.personalization_notice_version, "pn-v1");
  assert(!("potential_legal_candidate" in p), "classification is server-side only");
  assert.strictEqual(story.computeLegalCandidate(p), true, "the Sheet labels classify like the answers");
  const paid = payload.buildApplicationPayload(Object.assign(codes(), { incentive_terms_shown: true }), "APP-y", false);
  assert.strictEqual(paid.consent_disclosure_version, "v10-reward");
  assert.strictEqual(paid.consent_disclosure_shown, APPLY_CONFIG.RECRUITMENT_CONSENT);
});

// ---------------- no dollar amounts in the story application ----------------
test("no $ amounts anywhere in the story application flow, either version", () => {
  ["apply-app.js", "apply-payload.js", "config-apply.js", "questionnaire.js", "legal-call.js", "legal-funnel.config.js", "legal-options.html"].forEach((f) => {
    assert(!/\$\s?\d/.test(read(f)), f + " contains a dollar amount");
    assert(!/gift card/i.test(read(f)), f + " mentions a gift card");
  });
  assert(!/\$\s?\d/.test(read("apply.html").replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/, "")), "apply.html");
  assert(/reward/i.test(APPLY_CONFIG.RECRUITMENT_CONSENT), "reward version keeps generic reward-eligibility terms");
  assert(/not a law firm/.test(APPLY_CONFIG.RECRUITMENT_CONSENT) && /not a law firm/.test(APPLY_CONFIG.RECRUITMENT_CONSENT_GENERAL));
});

// ---------------- offer card + call page copy ----------------
test("offer card and call page: the approved wording", () => {
  assert.strictEqual(LF.offer.headline, "Would you like to explore legal resources?");
  assert.strictEqual(LF.offer.body, "If you\u2019re interested in speaking with an attorney about your accident, you can explore your legal options through an independent legal professional.");
  assert.strictEqual(LF.offer.primary, "Yes, I\u2019d Like to Speak With an Attorney");
  assert.strictEqual(LF.offer.secondary, "No Thanks");
  assert.strictEqual(LF.offer.disclosure.story, "Advertisement. If you choose to call, you\u2019ll speak with an independent law firm that pays Crash2Claim to advertise. Crash2Claim is not a law firm or lawyer referral service and doesn\u2019t recommend any attorney. This is completely optional and does not affect your interview, publication selection or reward eligibility.");
  ["story", "claim"].forEach((f) => assert(/^Advertisement\./.test(LF.offer.disclosure[f]) && /not a law firm or lawyer referral service/.test(LF.offer.disclosure[f]), f));
  const call = read("legal-call.js");
  assert(/Connect With an <span class="lc-hl">Attorney<\/span>/.test(call));
  assert(/Tap to call/.test(call) && /href="tel:/.test(call));
  assert(!/location\.href\s*=\s*["']tel:|setTimeout\([^)]*tel:/.test(call), "never dials automatically");
  assert(LF.callImage && /Illustrative/.test(LF.callImage.caption), "stock image is labeled illustrative");
  assert(fs.existsSync(path.join(__dirname, "..", LF.callImage.src)));
});

// ---------------- routing ----------------
const eligibility = require("../netlify/functions/_legal/eligibility.js");
// A verified eligibility pass as legal-route hands it to the engine.
const passFor = (o) => Object.assign({ v: 1, src: "c2c_story_referral", st: "GA", qv: Q.VERSION, qa: { accidentAge: "1_3m", claimStatus: "ongoing", injured: "yes", attorney: "looking" }, ref: "APP-1", exp: Date.now() + 60000 }, o || {});
const ctx = (o) => {
  const c = Object.assign({ source: "c2c_story_referral", state: "Georgia", candidate: true, now: new Date(), allowDemo: false, envEnabled: false }, o || {});
  if (!("pass" in (o || {}))) c.pass = passFor({ src: c.source, st: eligibility.stateCode(c.state) });
  return c;
};
const live = (o) => Object.assign({
  id: "acme", name: "Acme", campaignId: "A1", type: "call", active: true, status: "active", demo: false, priority: 5,
  advertiser: { id: "acme-law", name: "Acme Law", description: "a law firm", privacyUrl: "", responsibleAttorney: "Pat Lee, Esq.", office: "Atlanta, GA" },
  phone: { provider: "static", tel: "+13055550123", display: "(305) 555-0123" },
  acceptedSources: ["c2c_story_referral", "c2c_claim_direct"], states: ["GA"], excludeStates: [], requiresCandidate: true,
  hours: null, caps: {}, consent: { required: true, version: "v1", text: "I understand {advertiser}." },
  fallback: "resources", approvals: { advertiserApprovedTrafficModel: true, complianceReviewed: true },
}, o || {});
const cfg = (list, o) => Object.assign({ routingEnabled: true, defaultFallback: "resources", approvedStates: ["GA", "OH", "FL", "NY", "TX"], heldStates: ["TX"], campaigns: list }, o || {});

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
  assert.strictEqual(on({ source: "c2c_claim_direct" }).available, true);
  assert.strictEqual(on({ state: "OH" }).available, false, "campaign states narrow the approved list");
  assert.strictEqual(on({ state: "ga" }).available, true);
  assert.strictEqual(on({}, { states: [], excludeStates: ["GA"] }).available, false);
  assert.strictEqual(on({}, { states: [] }).available, true, "empty campaign states = every approved state");
  assert.strictEqual(on({ state: "OH" }, { states: [] }).available, true);
  // Demo campaigns (previews only) still honor the browser's candidate flag.
  const demo = live({ demo: true, states: [] });
  assert.strictEqual(engine.select(cfg([demo]), ctx({ allowDemo: true, candidate: false, pass: null })).reason, "not_candidate");
  assert.strictEqual(engine.select(cfg([demo]), ctx({ allowDemo: true, source: "c2c_claim_direct", candidate: false, pass: null })).available, true, "candidate rule is for story referrals");
});
test("commercial states: FL and NY never routed; held and unapproved states blocked", () => {
  const on = (st, o, c) => engine.select(cfg([live(Object.assign({ states: [] }, c))], o), ctx({ envEnabled: true, state: st }));
  assert.strictEqual(on("GA").available, true);
  ["FL", "NY"].forEach((st) => {
    assert.strictEqual(on(st).available, false, st + " even when approved and targeted");
    assert.strictEqual(on(st, {}, { states: [st] }).available, false, st);
  });
  assert.deepStrictEqual(engine.BLOCKED_STATES, ["FL", "NY"]);
  assert.strictEqual(on("TX").available, false, "held overrides approved");
  assert.strictEqual(on("CA").available, false, "not approved");
  assert.strictEqual(on("GA", { approvedStates: [] }).available, false, "empty approved list = no live routing");
  // Shipped policy: nothing approved yet; FL/NY excluded in the template too.
  assert.deepStrictEqual(CAMPAIGNS.approvedStates, []);
  ["TX", "CA", "CO", "WA", "NV", "NJ", "SC", "LA"].forEach((st) => assert(CAMPAIGNS.heldStates.indexOf(st) !== -1, st));
  CAMPAIGNS.campaigns.filter((c) => !c.demo).forEach((c) => assert(c.excludeStates.indexOf("FL") !== -1 && c.excludeStates.indexOf("NY") !== -1, c.id));
});
test("server-side verification: live campaigns need a pass for the same source; state comes from the pass", () => {
  const sel = (o) => engine.select(cfg([live({ states: [] })]), ctx(Object.assign({ envEnabled: true }, o)));
  assert.strictEqual(sel({ pass: null }).available, false, "no pass");
  assert.strictEqual(sel({ source: "c2c_claim_direct", pass: passFor({ src: "c2c_story_referral" }) }).available, false, "pass for another source");
  assert.strictEqual(sel({ state: "Georgia", pass: passFor({ st: "FL" }) }).available, false, "browser state ignored: pass says FL");
  assert.strictEqual(sel({ state: "Florida", pass: passFor({ st: "GA" }) }).available, true, "browser state ignored: pass says GA");
});
test("eligibility pass: issued only for qualified answers; signed, expiring, source-bound", () => {
  const dev = { production: false, env: {} };
  const t = eligibility.issue(Object.assign({ source: "c2c_claim_direct", answers: codes({ state: "GA" }), ref: "C2C-1" }, dev));
  assert(t && t.split(".").length === 2);
  const p = eligibility.verify(t, dev);
  assert.strictEqual(p.src, "c2c_claim_direct");
  assert.strictEqual(p.st, "GA");
  assert.strictEqual(p.qa.attorney, "looking");
  assert(!/1990|dob|phone|email/i.test(Buffer.from(t.split(".")[0], "base64").toString()), "no personal data in the pass");
  assert.strictEqual(eligibility.issue(Object.assign({ source: "c2c_claim_direct", answers: codes({ attorney: "represented" }) }, dev)), "", "not qualified -> no pass");
  assert.strictEqual(eligibility.issue(Object.assign({ source: "c2c_claim_direct", answers: codes({ injured: "no" }) }, dev)), "");
  // Tampering, expiry and the production secret.
  const [body, sig] = t.split(".");
  const forged = Buffer.from(JSON.stringify(Object.assign({}, p, { st: "OH" }))).toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
  assert.strictEqual(eligibility.verify(forged + "." + sig, dev), null, "edited payload");
  assert.strictEqual(eligibility.verify(t, Object.assign({ now: Date.now() + eligibility.TTL_MS + 1000 }, dev)), null, "expired");
  assert.strictEqual(eligibility.verify(t, { production: true, env: {} }), null, "production without LEGAL_ROUTE_SECRET accepts nothing");
  assert.strictEqual(eligibility.issue({ source: "c2c_claim_direct", answers: codes(), production: true, env: {} }), "", "production without secret issues nothing");
  const prodEnv = { production: true, env: { LEGAL_ROUTE_SECRET: "x".repeat(40) } };
  const pt = eligibility.issue(Object.assign({ source: "c2c_story_referral", answers: codes({ state: "OH" }) }, prodEnv));
  assert(eligibility.verify(pt, prodEnv));
  assert.strictEqual(eligibility.verify(t, prodEnv), null, "preview passes are rejected on production");
  assert.strictEqual(body.length > 0, true);
});
test("campaign-specific qualification narrows the shared rules (server-side, from the pass)", () => {
  const sel = (q, qa) => engine.select(cfg([live({ states: [], qualification: q })]), ctx({ envEnabled: true, pass: passFor({ qa }) }));
  assert.strictEqual(sel({ accidentAge: ["under_30d", "1_3m"] }, { accidentAge: "1_3m" }).available, true);
  assert.strictEqual(sel({ accidentAge: ["under_30d"] }, { accidentAge: "1_3m" }).reason, "qualification");
  assert.strictEqual(sel({ attorney: ["not_searching"] }, { attorney: "looking" }).available, false);
  assert.strictEqual(sel({ accidentAge: [] }, { accidentAge: "1_2y" }).available, true, "empty list = no extra rule");
  assert.strictEqual(sel({}, {}).available, true);
});
test("static tracking number and sponsor disclosure required for live campaigns", () => {
  const r = (c) => engine.rejectReason(live(c), Object.assign(ctx({ routingEnabled: true }), { config: cfg([]) }));
  assert.strictEqual(r({}), "");
  assert.strictEqual(r({ phone: { provider: "retreaver", tel: "+13055550123" } }), "unsupported_provider");
  assert.strictEqual(r({ advertiser: { id: "a", name: "Acme Law", office: "Atlanta, GA" } }), "no_disclosure");
  assert.strictEqual(r({ advertiser: { id: "a", name: "Acme Law", responsibleAttorney: "Pat Lee" } }), "no_disclosure");
  const v = engine.publicView(live());
  assert.strictEqual(v.advertiser.responsibleAttorney, "Pat Lee, Esq.");
  assert.strictEqual(v.advertiser.office, "Atlanta, GA");
  const call = read("legal-call.js");
  assert(/Paid attorney advertisement/.test(call) && /Responsible attorney: /.test(call));
  assert(/fixed advertising fee/.test(call) && /not a law firm or lawyer referral service/.test(call));
  assert(/should not be based solely on advertisements/.test(call));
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
  const c2 = Object.assign(ctx({ routingEnabled: true }), { config: cfg([]) });
  assert.strictEqual(engine.rejectReason(live({ type: "lead" }), c2), "unsupported_type");
  assert.strictEqual(engine.rejectReason(live({ phone: { provider: "static", tel: "555" } }), c2), "no_phone");
});
test("daily caps are left to the advertiser's call-tracking platform (never block here)", () => {
  const c = live({ caps: { dailyCalls: 2 } });
  assert.strictEqual(engine.rejectReason(c, Object.assign(ctx({ routingEnabled: true }), { config: cfg([]) })), "");
  assert(/call-tracking platform/.test(read("netlify/functions/_legal/campaigns.js")));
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
  const r = funnel.buildRecord({ event: "legal_consent_captured", source: "c2c_claim_direct", campaign_id: "demo-call-preview", consent_version: "lc-call-v2", consent_at: "2026-12-17T15:00:00.000Z" }, H).record;
  assert.strictEqual(r.consent_version, "lc-call-v2");
  assert.strictEqual(r.consent_recipient, "demo-advertiser");
  assert.strictEqual(r.consent_at, "2026-12-17T15:00:00.000Z");
  assert(/Sample Participating Law Firm/.test(r.consent_text));
  assert.strictEqual(funnel.buildRecord({ event: "legal_consent_captured", campaign_id: "demo-call-preview", consent_version: "old" }, H).error, "consent_version_mismatch");
  assert.strictEqual(funnel.buildRecord({ event: "legal_consent_captured", campaign_id: "nope", consent_version: "lc-call-v2" }, H).error, "no_consent_for_campaign");
});

// ---------------- browser config ----------------
test("offer display is live everywhere and decoupled from commercial routing", () => {
  assert.strictEqual(LF.offerMode, "live");
  ["crash2claim.com", "www.crash2claim.com", "deploy-preview-18--crash2claim.netlify.app", "localhost"].forEach((h) => assert.strictEqual(LF.offerAllowed(h), true, h));
  // Display eligibility = shared qualification rules + excluded states.
  assert.strictEqual(LF.offerEligible(Q, codes({ state: "GA" })), true);
  assert.strictEqual(LF.offerEligible(Q, codes({ state: "Georgia" })), true, "state name");
  assert.strictEqual(LF.offerEligible(Q, codes({ state: "FL" })), false, "Florida excluded");
  assert.strictEqual(LF.offerEligible(Q, codes({ state: "New York" })), false, "New York excluded");
  assert.strictEqual(LF.offerEligible(Q, codes({ state: "GA", attorney: "represented" })), false);
  assert.strictEqual(LF.offerEligible(Q, codes({ state: "GA", injured: "no" })), false);
  assert.strictEqual(LF.offerEligible(Q, codes({ state: "GA", claimStatus: "not_filed" })), false);
  // Routing is still off: production returns no campaign.
  assert.strictEqual(CAMPAIGNS.routingEnabled, false);
  assert.deepStrictEqual(CAMPAIGNS.approvedStates, []);
  const app = read("apply-app.js"), claimApp = read("claim/app.js");
  assert(/LF\.offerEligible\(Q, STATE\.answers\)/.test(app) && /LF\.offerEligible\(QQ, S\.answers\)/.test(claimApp));
  assert(!/route\.available/.test(app) && !/route\.available/.test(claimApp), "offer display never waits for an advertiser");
});
test("call page without an advertiser: full design, disabled button, no number or advertiser", () => {
  const call = read("legal-call.js");
  const m = call.match(/function unavailableHtml[\s\S]*?\n  \}\n/)[0];
  assert(/Connect With an <span class="lc-hl">Attorney<\/span>/.test(m) && /imageHtml\(\{\}\)/.test(m));
  assert(/<button[^>]*lc-call--off[^>]*disabled/.test(m), "disabled button, not a tel: link");
  assert(!/tel:|lc-avail|lc-call-num|adv\.name|c\.advertiser|lcConsent/.test(m), "no number, availability or advertiser");
  assert.strictEqual(LF.unavailableText, "Phone consultations are currently unavailable.");
  assert(/whenUnavailable = "placeholder"/.test(read("legal-options.html")));
});

// ---------------- deploy context (preview detection) ----------------
const deploy = require("../netlify/functions/_shared/deploy.js");
const http = require("../netlify/functions/_claim/http.js");
const legalRoute = require("../netlify/functions/legal-route.js");
test("deploy context: the build's CONTEXT decides, crash2claim.com is never a preview", () => {
  const H = (host) => ({ host });
  // Netlify deploy preview: preview whatever Host header the function gets.
  assert.strictEqual(deploy.isPreview(H("deploy-preview-18--crash2claim.netlify.app"), "deploy-preview"), true);
  assert.strictEqual(deploy.isPreview(H(""), "deploy-preview"), true, "missing Host header on a preview");
  assert.strictEqual(deploy.isPreview(H("crash2claim.netlify.app"), "deploy-preview"), true, "unexpected Host header on a preview");
  assert.strictEqual(deploy.isPreview(H("x--crash2claim.netlify.app"), "branch-deploy"), true);
  // Production deploy: never, even through a permalink host.
  assert.strictEqual(deploy.isPreview(H("crash2claim.com"), "production"), false);
  assert.strictEqual(deploy.isPreview(H("6b24--crash2claim.netlify.app"), "production"), false);
  assert.strictEqual(deploy.isPreview(H("localhost:8888"), "production"), false);
  // The production domain is never a preview, whatever the context says.
  assert.strictEqual(deploy.isPreview(H("crash2claim.com"), "deploy-preview"), false);
  assert.strictEqual(deploy.isPreview(H("www.crash2claim.com"), "branch-deploy"), false);
  // No context (local runs): by host.
  assert.strictEqual(deploy.isPreview(H("localhost:8795"), ""), true);
  assert.strictEqual(deploy.isPreview(H("deploy-preview-18--crash2claim.netlify.app"), ""), true);
  assert.strictEqual(deploy.isPreview(H("crash2claim.netlify.app"), ""), false, "the site's own netlify.app address is production");
  assert.strictEqual(deploy.isPreview(H(""), ""), false);
  assert.strictEqual(deploy.isPreview({ Host: "localhost" }, ""), true, "header name in any case");
});
test("deploy context: committed file is empty; the build writes it only on Netlify", () => {
  assert.strictEqual(JSON.parse(read("netlify/functions/_shared/deploy-context.json")).context, "");
  const b = read("tools/build.js");
  assert(/process\.env\.NETLIFY === "true"/.test(b) && /deploy-context\.json/.test(b));
  assert(/require\("\.\/deploy-context\.json"\)/.test(read("netlify/functions/_shared/deploy.js")), "static require so Netlify bundles it");
  assert(/deploy\.isPreview/.test(read("netlify/functions/_claim/http.js")));
});
test("story: the page's preview dry-run request only skips writes, never on production", () => {
  const ev = (host) => ({ headers: { host } });
  assert.strictEqual(story.isPreviewDryRun(ev("crash2claim.com"), { preview_dry_run: true }), false, "ignored on crash2claim.com");
  assert.strictEqual(story.isPreviewDryRun(ev("www.crash2claim.com"), { preview_dry_run: true }), false);
  assert.strictEqual(story.isPreviewDryRun(ev("odd-host.example"), { preview_dry_run: true }), true, "off production it can only skip a write");
  assert.strictEqual(story.isPreviewDryRun(ev("odd-host.example"), {}), false);
  assert.strictEqual(story.isPreviewDryRun(ev("odd-host.example"), { preview_dry_run: "true" }), false, "boolean true only");
});
test("legal-route: sample campaign on previews and localhost only", async () => {
  const call = (host, origin) => legalRoute.handler({ httpMethod: "POST", headers: { host, origin: origin || "https://" + host }, body: JSON.stringify({ source: "c2c_story_referral", state: "Florida", candidate: true }) }).then((r) => JSON.parse(r.body));
  let d = await call("deploy-preview-18--crash2claim.netlify.app");
  assert.strictEqual(d.available, true);
  assert.strictEqual(d.campaign.demo, true);
  d = await call("crash2claim.com");
  assert.strictEqual(d.available, false, "routing stays disabled on production");
  d = await call("localhost:8795", "http://localhost:8795");
  assert.strictEqual(d.available, true);
  assert.strictEqual(http.allowDemo({ host: "crash2claim.com" }), false);
});
test("legal-route: production never returns a campaign, even for a forged or preview pass", async () => {
  const H2 = { host: "deploy-preview-18--crash2claim.netlify.app" };
  const previewPass = eligibility.issue({ source: "c2c_claim_direct", answers: codes({ state: "GA" }), headers: H2 });
  assert(previewPass);
  const call = (host, token) => legalRoute.handler({ httpMethod: "POST", headers: { host, origin: "https://" + host }, body: JSON.stringify({ source: "c2c_claim_direct", token }) }).then((r) => JSON.parse(r.body));
  assert.strictEqual((await call("crash2claim.com", previewPass)).available, false);
  assert.strictEqual((await call("crash2claim.com", "abc.def")).available, false);
  const d = await call("deploy-preview-18--crash2claim.netlify.app", previewPass);
  assert.strictEqual(d.available, true);
  assert.strictEqual(d.campaign.demo, true, "previews only ever get the demo campaign");
});
test("browser: preview hosts and the simulated campaign (never on crash2claim.com)", () => {
  assert.strictEqual(LF.isPreviewHost("deploy-preview-18--crash2claim.netlify.app"), true);
  assert.strictEqual(LF.isPreviewHost("localhost"), true);
  assert.strictEqual(LF.isPreviewHost("crash2claim.com"), false);
  assert.strictEqual(LF.isPreviewHost("www.crash2claim.com"), false);
  assert.strictEqual(LF.isPreviewHost("crash2claim.netlify.app"), false);
  const c = LF.previewCampaign;
  assert.strictEqual(c.demo, true, "demo: the call button never dials");
  assert.strictEqual(c.simulated, true);
  assert(/^\+1555555010\d$/.test(c.phone.tel), "fictional 555-01xx number");
  const lc = read("legal-call.js");
  assert(/var preview = LF\.isPreviewHost\(window\.location\.hostname\)/.test(lc));
  assert(/if \(preview && candidateOk && LF\.previewCampaign\)/.test(lc), "simulation only on preview hosts");
  // Direct preview links are gated to preview hosts.
  assert(/!LF\.isPreviewHost\(window\.location\.hostname\)\) return;/.test(read("apply-app.js")));
  assert(/!LF\.isPreviewHost\(window\.location\.hostname\)\) return;/.test(read("claim/app.js")));
  assert(/q\.get\("preview"\) === "story" && LF\.isPreviewHost/.test(read("legal-options.html")));
});
test("offer card: phone icon on the Yes button; no dollar amounts", () => {
  const lc = read("legal-call.js");
  assert(/class="lo-yes" id="loYes">' \+ PHONE_ICON/.test(lc));
  assert(!/\$\d/.test(JSON.stringify(LF.offer)));
});

(async () => {
  let failed = 0;
  for (const [name, f] of cases) {
    try { await f(); console.log("ok - " + name); } catch (e) { failed++; console.log("FAIL - " + name + "\n  " + (e && e.message)); }
  }
  console.log(failed ? failed + " failed" : cases.length + " passed");
  process.exit(failed ? 1 : 0);
})();
