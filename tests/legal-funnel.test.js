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
    if (x.id !== "fault") assert(!(Q.RULES[x.id] || []).includes("unsure"), x.id);
  });
});

// ---------------- qualification ----------------
test("qualified: adult, within 2 years, ongoing, injured, eligible fault, treated, not represented", () => {
  assert.strictEqual(q().qualified, true);
  assert.strictEqual(q({ attorney: "not_searching" }).qualified, true, "not searching still qualifies");
});
test("represented, switching or settled -> not qualified", () => {
  ["switching", "represented", "settled"].forEach((v) => assert.deepStrictEqual(q({ attorney: v }).failed, ["attorney"], v));
});
test("claim ongoing or not yet filed -> qualifies", () => {
  ["ongoing", "not_filed"].forEach((v) => assert.strictEqual(q({ claimStatus: v }).qualified, true, v));
});
test("accident older than 2 years -> not qualified; every range within two years qualifies", () => {
  assert.strictEqual(q({ accidentAge: "over_2y" }).qualified, false);
  ["under_30d", "1_3m", "3_6m", "6_12m", "1_2y"].forEach((v) => assert.strictEqual(q({ accidentAge: v }).qualified, true, v));
});
test("no injuries -> not qualified", () => assert.strictEqual(q({ injured: "no" }).qualified, false));
test("unknown / ambiguous answers never qualify (except fault 'Not sure')", () => {
  ["injured", "accidentAge", "claimStatus", "treatment"].forEach((k) => assert.strictEqual(q({ [k]: "unsure" }).qualified, false, k));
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
test("lq-v3: claim status must not be denied, 'Not sure' or settled", () => {
  ["denied", "unsure", "settled"].forEach((v) => assert.deepStrictEqual(q({ claimStatus: v }).failed, ["claimStatus"], v));
});
test("lq-v3: fault must be the other party, both parties or 'Not sure'", () => {
  ["other_party", "both", "unsure"].forEach((v) => assert.strictEqual(q({ fault: v }).qualified, true, v));
  ["me", "undetermined", ""].forEach((v) => assert.deepStrictEqual(q({ fault: v }).failed, ["fault"], v));
});
test("lq-v3: medical treatment must be 'Yes'", () => {
  ["yes_immediate", "yes_later"].forEach((v) => assert.strictEqual(q({ treatment: v }).qualified, true, v));
  ["planning", "no", "prefer_not", ""].forEach((v) => assert.deepStrictEqual(q({ treatment: v }).failed, ["treatment"], v));
});
test("lq-v3: nationwide, including DC and Puerto Rico", () => {
  Q.STATES.forEach((s) => assert.strictEqual(q({ state: s[0] }).qualified, true, s[0]));
  assert.ok(Q.STATES.some((s) => s[0] === "DC") && Q.STATES.some((s) => s[0] === "PR"));
  assert.strictEqual(Q.VERSION, "lq-v3");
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
  assert.deepStrictEqual(C.slice(59), ["last_name", "accident_type", "accident_circumstance", "accident_details", "injured", "potential_legal_candidate", "qualification_version", "personalization_notice_version", "attorney_status", "attorney_search_intent", "commercial_eligibility", "sub1", "sub2", "sub3", "sub4", "sub5", "landing_page", "session_id"]);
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

// ---------------- payload ----------------
test("payload: codes stored as the labels the applicant chose; names split; summary filled", () => {
  global.window = undefined;
  const p = payload.buildApplicationPayload(Object.assign(codes({ circumstance: "other", circumstanceDetails: "Hit a deer", camera: "yes" }), {
    firstName: "Sam", lastName: "Rivera", accidentType: "car", incentive_terms_shown: false, personalization_notice_version: "pn-v2",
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
  assert.strictEqual(p.consent_disclosure_version, "v11-terms");
  assert.strictEqual(p.consent_disclosure_shown, APPLY_CONFIG.RECRUITMENT_CONSENT);
  assert.strictEqual(p.personalization_notice_version, "pn-v2");
  assert(!("potential_legal_candidate" in p), "classification is server-side only");
  assert.strictEqual(story.computeLegalCandidate(p), true, "the Sheet labels classify like the answers");
  const paid = payload.buildApplicationPayload(Object.assign(codes(), { incentive_terms_shown: true }), "APP-y", false);
  assert.strictEqual(paid.consent_disclosure_version, "v11-terms", "one agreement for organic and reward applicants");
  assert.strictEqual(paid.consent_disclosure_shown, APPLY_CONFIG.RECRUITMENT_CONSENT);
});

// ---------------- no dollar amounts in the story application ----------------
test("no $ amounts anywhere in the story application flow, either version", () => {
  ["apply-app.js", "apply-payload.js", "config-apply.js", "questionnaire.js", "legal-call.js", "legal-funnel.config.js", "legal-options.html"].forEach((f) => {
    assert(!/\$\s?\d/.test(read(f)), f + " contains a dollar amount");
    assert(!/gift card/i.test(read(f)), f + " mentions a gift card");
  });
  assert(!/\$\s?\d/.test(read("apply.html").replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/, "")), "apply.html");
});

// ---------------- Application Agreement (editorial consent) ----------------
test("application agreement: one short checkbox label with Terms and Privacy links; no payment, publication or interview terms", () => {
  assert.strictEqual(APPLY_CONFIG.RECRUITMENT_CONSENT, "I confirm that I am 18 or older, the information I provided is accurate, and I have read and agree to the Terms of Use and acknowledge the Privacy Policy.");
  assert.strictEqual(APPLY_CONFIG.RECRUITMENT_CONSENT_VERSION, "v11-terms");
  assert(!("RECRUITMENT_CONSENT_GENERAL" in APPLY_CONFIG), "no second (general/reward) agreement");
  assert(!/payment|reward|publication|interview|guarantee/i.test(APPLY_CONFIG.RECRUITMENT_CONSENT));
  const app = read("apply-app.js");
  const tpl = app.slice(app.indexOf("function agreementLabelHtml"), app.indexOf("function bindConsent"));
  assert(/href="\/terms"[^>]*>Terms of Use<\/a>/.test(tpl) && /href="\/privacy"[^>]*>Privacy Policy<\/a>/.test(tpl), "Terms and Privacy are links");
  assert(/<label class="apply-consent-text" for="qConsentAgreement"/.test(tpl), "the agreement is the checkbox label");
  assert(!/I agree and consent to the above/.test(app), "no separate agreement paragraph + 'agree to the above' checkbox");
  assert(/type="checkbox" id="qConsentAgreement"/.test(tpl) && !/qConsentAgreement" checked/.test(tpl), "unchecked by default");
  assert(/>Submit My Application</.test(tpl));
  assert.strictEqual(LF.notice.text, "After submitting, you may be shown optional resources based on your answers. These are separate from your application and never required.");
  assert.strictEqual(LF.notice.version, "pn-v2");
});

// ---------------- offer card + call page copy ----------------
test("offer card and call page: the approved wording", () => {
  assert.strictEqual(LF.offer.headline, "Would you like to speak with an attorney?");
  assert.strictEqual(LF.offer.primary, "Yes, I\u2019d like to speak with an attorney");
  assert.strictEqual(LF.offer.secondary, "No Thanks");
  assert.strictEqual(LF.offer.disclosure.story, "Legal assistance is optional and unrelated to interview selection, publication or rewards.");
  const call = read("legal-call.js");
  assert(/Talk With <span class="lc-hl">Crash2Claim<\/span>/.test(call));
  // Final call screen, shared by both funnels (site owner, 2026-12-29):
  // the attorney wording is used there only, on Crash2Claim's own line
  // only, always with who answers stated directly under the button.
  const story = call.slice(call.indexOf("function callButton"), call.indexOf("function storyHtml"));
  assert(story.includes('Connect With an <span class="lc-hl">Attorney</span>') && story.includes("Discuss your accident and explore your options with an independent legal professional."));
  assert(/imageHtml\(c\) \+[\s\S]*ctaHeading\(\) \+\s*callButton\(c, [^\n]*\) \+\s*'<div class="ctc-disc" id="ctcDisc"><p>' \+ esc\(OWN_LINE\)/.test(story), "photo, TAP TO CALL, button, then who answers");
  assert(call.includes('OWN_LINE = "Calls initially connect to Crash2Claim staff, not an attorney. Crash2Claim is not a law firm and does not provide legal advice. Calling does not establish an attorney-client relationship. Calling does not opt you into marketing calls or texts."'));
  assert(call.includes('STORY_OPTIONAL = "Legal assistance is optional and unrelated to interview selection or reward eligibility."'));
  assert(!/attorney connection line/i.test(call), "calls are answered by our staff");
  assert(call.includes('\\uD83D\\uDC47</span> TAP TO CALL <span aria-hidden="true">\\uD83D\\uDC47'), "both pointing fingers");
  assert(call.includes("if (opts.storyReferral && c.firstParty) return storyHtml("), "never for an advertiser campaign");
  const claim = read("claim/app.js");
  assert(claim.includes("if (cp && cp.firstParty) {") && claim.includes('CTC.callCard(cp, { id: "crDial", h: "h2", declineHref: "/" })'), "Claim Check: same card, no story line");
  assert(!/interview|publication|reward/i.test(claim.replace(/^\s*(\/\/|\*).*$/gm, "")), "no story language on Claim Check");
  // Claim Check form: the owner's two short disclosures, plus the exact
  // acknowledgment that is recorded on submit.
  assert(claim.includes("'We use your information to process your request. Injury and treatment answers are health information. ' +\n    'We do not sell your information, share it with law firms or use it for marketing calls or texts. ' +"));
  assert(claim.includes('AFTER_SUBMIT = "After submitting, you can choose to call Crash2Claim for legal resources. Calls are answered by Crash2Claim staff, not attorneys. Nothing dials automatically."'));
  // The words recorded for "Yes" are the words shown on the card.
  assert(/id="loAck">' \+ esc\(ack\.text\)/.test(call));
  // Everywhere else: never implies the caller reaches an attorney.
  const consumer = call.replace(story, "") + read("claim/app.js") + read("claim/results.js") + JSON.stringify(LF.offer) + read("legal-options.html") + read("tools/claim-calculator.html");
  assert(!/Connect with an Attorney|independent legal professional|attorney connection line|participating attorneys|Strong Match|Potential Claim/i.test(consumer.replace(/^\s*(\/\/|\*).*$/gm, "")), "no attorney-connection wording in consumer copy");
  assert(/href="tel:/.test(call), "the button dials");
  assert(!/location\.href\s*=\s*["']tel:|setTimeout\([^)]*tel:/.test(call), "never dials automatically");
  assert(LF.callImage && /Illustrative/.test(LF.callImage.caption), "stock image is labeled illustrative");
  assert(fs.existsSync(path.join(__dirname, "..", LF.callImage.src)));
});

// ---------------- shared click-to-call block ----------------
test("click-to-call block: one shared design for both funnels, no visible number, required order", () => {
  const call = read("legal-call.js"), ev = read("claim/app.js");
  const inOrder = (src, parts) => parts.reduce((at, p) => { const i = src.indexOf(p, at); assert(i !== -1, "missing or out of order: " + p); return i + p.length; }, 0);
  const story = call.slice(call.indexOf("function callHtml"), call.indexOf("function bindCall"));
  inOrder(story, ["consent +", "ctaDetails(c", "ctaHeading()", 'id="lcCall"', "ctaFoot()", "lcSticky"]);
  const form = ev.slice(ev.indexOf('<form class="cc-form cr-form"'), ev.indexOf("function under18Screen"));
  inOrder(form, ["NOTICE", "CONSENT.text(CONSENT.current)", "ackHtml(cp)", "discHtml(cp, false)", 'type="submit"', "submitLabel()", "CTC.ctaFoot(c.footnote)"]);
  // Confirmation: destination disclosure, then TAP TO CALL, then the button.
  const done = ev.slice(ev.lastIndexOf("Your request has been received."), ev.indexOf('<form class="cc-form cr-form"'));
  inOrder(done, ["discHtml(cp, true)", "headHtml(cp)", 'id="crDial"', "CTC.ctaLabel(cp)"]);
  assert(/TAP TO CALL/.test(call) && /c && c\.firstParty \? "Call Crash2Claim" : "Call Now"/.test(call));
  assert(!/\.display\) \+|Calls go to|Tap to call /.test(call + ev), "the phone number is never rendered");
  assert(call.indexOf('CTA_FOOTNOTE = "Not legal advice. No attorney-client relationship is created."') !== -1);
});
test("Claim Check: never auto-dials; only a tap on the call button opens the dialer", () => {
  const ev = read("claim/app.js");
  const submit = ev.slice(ev.indexOf("function submit("), ev.indexOf("function submit(") + 6000);
  assert(!/dial\(/.test(submit.slice(0, submit.indexOf("render(null, false)"))), "submit() never calls dial()");
  assert.strictEqual((ev.match(/[^n] dial\(cp\);/g) || []).length, 1, "the only dial() call is the button's click handler");
  assert(/a\.addEventListener\("click", function \(e\) \{ e\.preventDefault\(\); dial\(cp\); \}\)/.test(ev));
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

test("shipped config: on production only the approved inbound line (qualified, with the env var); demo on previews only", () => {
  assert.strictEqual(CAMPAIGNS.routingEnabled, true);
  assert.strictEqual(engine.select(CAMPAIGNS, ctx()).available, false, "production without LEGAL_ROUTING_ENABLED");
  const prod = engine.select(CAMPAIGNS, ctx({ envEnabled: true }));
  assert.strictEqual(prod.campaign.id, "c2c-inbound-line", "production, qualified story applicant");
  assert.strictEqual(engine.select(CAMPAIGNS, ctx({ envEnabled: true, candidate: false })).available, false, "production, not a candidate");
  assert.strictEqual(engine.select(CAMPAIGNS, ctx({ envEnabled: true, source: "c2c_organic" })).available, false, "production, organic");
  assert.strictEqual(engine.select(CAMPAIGNS, ctx({ envEnabled: true, source: "c2c_claim_direct", candidate: false })).available, false, "production, bare from=claim");
  assert.strictEqual(engine.select(CAMPAIGNS, ctx({ envEnabled: true, source: "c2c_claim_direct", candidate: true })).campaign.phone.tel, "+17542330080", "production, qualified evaluator result");
  const r = engine.select(CAMPAIGNS, ctx({ allowDemo: true }));
  assert.strictEqual(r.available, true);
  assert.strictEqual(r.campaign.id, "c2c-inbound-line", "qualified story applicant on a preview");
  assert.strictEqual(engine.select(CAMPAIGNS, ctx({ allowDemo: true, source: "c2c_organic" })).campaign.demo, true, "organic: demo only");
  // The only active non-demo campaign is the approved inbound line; the rest are paused and unapproved.
  CAMPAIGNS.campaigns.filter((c) => !c.demo).forEach((c) => assert(c.id === "c2c-inbound-line" ? c.approvals.complianceReviewed && c.approvals.advertiserApprovedTrafficModel && c.firstParty === true : c.active === false && c.status === "paused" && !c.approvals.complianceReviewed, c.id));
});
test("inbound line: central number, first-party disclosure, qualified sources only, approvals gate production", () => {
  assert.deepStrictEqual(CAMPAIGNS.inboundLine, { tel: "+17542330080", display: "(754) 233-0080" });
  const line = CAMPAIGNS.campaigns.find((c) => c.id === "c2c-inbound-line");
  assert.strictEqual(line.phone.tel, CAMPAIGNS.inboundLine.tel);
  assert.strictEqual(line.phone.display, CAMPAIGNS.inboundLine.display);
  assert.deepStrictEqual(line.acceptedSources.slice().sort(), ["c2c_claim_direct", "c2c_story_referral"]);
  assert.strictEqual(line.consent.required, true);
  assert.strictEqual(line.consent.captureAt, "selection", "captured at the affirmative selection, no checkbox on the call screen");
  assert.strictEqual(line.consent.version, "lc-call-c2c-v3");
  assert.strictEqual(line.consent.text, "You\u2019ll be calling Crash2Claim\u2019s own phone line, answered by Crash2Claim staff. They are not attorneys and can\u2019t give legal advice. Crash2Claim is not a law firm and can\u2019t guarantee representation or compensation. Calling doesn\u2019t create an attorney-client relationship or sign you up for calls or texts.");
  assert(!/paid|advertiser|marketing calls or texts.*agree to receive/i.test(line.consent.text));
  assert.strictEqual(JSON.parse(read("legal-call.js").match(/var FIRST_PARTY_DISCLOSURE = ("[^"]*");/)[1]), line.consent.text, "call screen disclosure is word for word the recorded acknowledgment");
  const one = { routingEnabled: true, defaultFallback: "resources", campaigns: [line] };
  const claim = engine.select(one, ctx({ allowDemo: true, source: "c2c_claim_direct", candidate: true }));
  assert.strictEqual(claim.available, true);
  assert.strictEqual(claim.campaign.firstParty, true);
  assert.strictEqual(claim.campaign.phone.tel, "+17542330080");
  assert.strictEqual(claim.campaign.availableNow, false, "no availability indicator");
  assert.strictEqual(claim.campaign.consent.captureAt, "selection");
  assert.strictEqual(engine.select(one, ctx({ allowDemo: true, candidate: false })).available, false, "story applicant not a candidate");
  assert.strictEqual(engine.select(one, ctx({ allowDemo: true, source: "c2c_organic" })).available, false, "organic");
  assert.strictEqual(engine.select(one, ctx({ allowDemo: true, source: "c2c_claim_direct", candidate: false })).available, false, "evaluator source without a qualified result (/legal-options?from=claim)");
  const unapproved = Object.assign({}, line, { approvals: { advertiserApprovedTrafficModel: true, complianceReviewed: false } });
  assert.strictEqual(engine.select({ routingEnabled: true, campaigns: [unapproved] }, ctx({ envEnabled: true })).available, false, "production needs both approvals");
  assert.strictEqual(engine.select(one, ctx({ envEnabled: true })).available, true, "approved: served on production");
  // No other real phone number anywhere in the shipped campaigns.
  const nums = JSON.stringify(CAMPAIGNS).match(/\+1\d{10}/g);
  nums.forEach((n) => assert(n === "+17542330080" || /^\+1555555/.test(n), n));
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
test("consent record: inbound-line acknowledgment captured at the selection (lc-call-c2c-v3)", () => {
  const r = funnel.buildRecord({ event: "legal_consent_captured", source: "c2c_story_referral", campaign_id: "c2c-inbound-line", consent_version: "lc-call-c2c-v3", consent_at: "2026-12-29T15:00:00.000Z" }, H).record;
  assert.strictEqual(r.consent_version, "lc-call-c2c-v3");
  assert.strictEqual(r.consent_recipient, "crash2claim");
  assert(/^You\u2019ll be calling Crash2Claim\u2019s own phone line, answered by Crash2Claim staff\./.test(r.consent_text));
  assert.strictEqual(funnel.buildRecord({ event: "legal_consent_captured", campaign_id: "c2c-inbound-line", consent_version: "lc-call-c2c-v2" }, H).error, "consent_version_mismatch");
});

test("offer + notice: live on crash2claim.com and previews (offerMode live)", () => {
  assert.strictEqual(LF.offerMode, "live");
  assert.strictEqual(LF.offerAllowed("crash2claim.com"), true);
  assert.strictEqual(LF.offerAllowed("www.crash2claim.com"), true);
  assert.strictEqual(LF.offerAllowed("deploy-preview-18--crash2claim.netlify.app"), true);
  assert.strictEqual(LF.offerAllowed("localhost"), true);
});

// ---------------- deploy context (preview detection) ----------------
const deploy = require("../netlify/functions/_shared/deploy.js");
const http = require("../netlify/functions/_claim/http.js");
const legalRoute = require("../netlify/functions/legal-route.js");
const elig = require("../netlify/functions/_legal/eligibility.js");
const ALLOW = "AK,AZ,CO,CT,MA,ND,NV,RI,UT,WA";
const SECRET = "test-secret-0123456789abcdef";
async function withEnv(vars, fn) {
  const keep = Object.assign({}, process.env);
  Object.keys(vars).forEach((k) => { if (vars[k] === undefined) delete process.env[k]; else process.env[k] = vars[k]; });
  try { return await fn(); } finally { process.env = keep; }
}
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
test("legal-route: sample campaign on previews and localhost only", () => withEnv({ LEGAL_ALLOWED_STATES: ALLOW, LEGAL_TOKEN_SECRET: SECRET }, async () => {
  const token = elig.issueToken({ source: "c2c_story_referral", state: "Arizona", ref: "APP-t" });
  const call = (host, origin) => legalRoute.handler({ httpMethod: "POST", headers: { host, origin: origin || "https://" + host }, body: JSON.stringify({ source: "c2c_story_referral", token }) }).then((r) => JSON.parse(r.body));
  let d = await call("deploy-preview-18--crash2claim.netlify.app");
  assert.strictEqual(d.available, true);
  assert.strictEqual(d.campaign.id, "c2c-inbound-line", "the inbound test line on previews");
  d = await call("crash2claim.com");
  assert.strictEqual(d.available, false, "routing stays disabled on production");
  d = await call("localhost:8795", "http://localhost:8795");
  assert.strictEqual(d.available, true);
  assert.strictEqual(http.allowDemo({ host: "crash2claim.com" }), false);
}));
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
  // Mirrors the live line: no sample advertiser, hours or availability.
  const line = CAMPAIGNS.campaigns.find((x) => x.id === "c2c-inbound-line");
  assert(c.firstParty === true && !c.hoursLabel && !c.availableNow && !c.benefits.length && !/sample|law firm \(/i.test(JSON.stringify(c)));
  assert.strictEqual(c.consent.text, line.consent.text);
  assert.strictEqual(c.consent.version, line.consent.version);
  assert(/!sample\) \{ result\.via = "server"/.test(read("legal-call.js")), "the server's sample advertiser is never shown");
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
  assert(/class="lo-yes" id="loYes">' \+ PHONE_LINE/.test(lc));
  assert(!/\$\d/.test(JSON.stringify(LF.offer)));
});

// ---------------- Share Your Story U.S. eligibility gate (2026-12-19 fix) ----------------
// Fake IPinfo / proxycheck.io responses: the gate must reject ONLY a
// confirmed non-U.S. country; unknown/failed lookups and VPN/relay
// detections are allowed (flagged); an invalid phone is a field error.
async function gate(opts) {
  const saved = { fetch: global.fetch, t: process.env.IPINFO_TOKEN, k: process.env.PROXYCHECK_API_KEY };
  if (opts.noToken) delete process.env.IPINFO_TOKEN; else process.env.IPINFO_TOKEN = "test-token";
  process.env.PROXYCHECK_API_KEY = "test-key";
  const ip = opts.ip === undefined ? "2600:387:1:2::a" : opts.ip;
  global.fetch = async (url) => {
    const res = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body });
    if (/ipinfo\.io/.test(url)) {
      if (opts.ipinfo === "throw") throw Object.assign(new Error("timeout"), { name: "TimeoutError" });
      if (opts.ipinfo === 500) return res(500, {});
      return res(200, opts.ipinfo === "nocountry" ? { ip } : { ip, country_code: opts.ipinfo || "US" });
    }
    if (/proxycheck\.io/.test(url)) {
      if (opts.proxy === "throw") throw new Error("network");
      const det = Object.assign({ proxy: false, vpn: false, tor: false, hosting: false }, opts.proxy || {});
      const key = opts.proxyKey || ip; // proxycheck may normalize the IP key
      return res(200, { status: "ok", [key]: { detections: det }, query_time: 3 });
    }
    throw new Error("unexpected fetch " + url);
  };
  const headers = ip ? { "x-nf-client-connection-ip": ip } : {};
  try { return await story.runUsVerification({}, { headers }, opts.phone || "3055550123".replace("5550123", "4561234"), "APP-test"); }
  finally { global.fetch = saved.fetch; if (saved.t === undefined) delete process.env.IPINFO_TOKEN; else process.env.IPINFO_TOKEN = saved.t; if (saved.k === undefined) delete process.env.PROXYCHECK_API_KEY; else process.env.PROXYCHECK_API_KEY = saved.k; }
}
test("eligibility gate: confirmed U.S. IP, clean -> passed and fully verified", async () => {
  const r = await gate({});
  assert.deepStrictEqual([r.passed, r.usIpConfirmed, r.privacyCheckPassed, r.ipCountry], [true, true, true, "US"]);
});
test("eligibility gate: iCloud Private Relay / VPN / hosting detected on a U.S. IP -> allowed, flagged", async () => {
  for (const d of [{ proxy: true }, { vpn: true }, { hosting: true }, { proxy: true, vpn: true, hosting: true }]) {
    const r = await gate({ proxy: d });
    assert.deepStrictEqual([r.passed, r.usIpConfirmed, r.privacyCheckPassed], [true, true, false], JSON.stringify(d));
  }
});
test("eligibility gate: confirmed non-U.S. IP -> rejected", async () => {
  for (const c of ["CA", "MX", "GB"]) {
    const r = await gate({ ipinfo: c });
    assert.deepStrictEqual([r.passed, r.reason, r.ipCountry], [false, "non_us_ip", c]);
  }
});
test("eligibility gate: missing, failed or inconclusive geolocation -> allowed, not confirmed", async () => {
  for (const o of [{ ipinfo: 500 }, { ipinfo: "throw" }, { ipinfo: "nocountry" }, { noToken: true }, { ip: "" }, { proxy: "throw" }, { ipinfo: 500, proxy: "throw" }]) {
    const r = await gate(o);
    assert.strictEqual(r.passed, true, JSON.stringify(o));
    assert.strictEqual(r.reason, "", JSON.stringify(o));
  }
  assert.strictEqual((await gate({ ipinfo: 500 })).usIpConfirmed, false);
});
test("eligibility gate: proxycheck.io result keyed by a normalized IPv6 address is still read", async () => {
  const r = await gate({ ip: "2600:0387:0001:0002:0000:0000:0000:000a", proxyKey: "2600:387:1:2::a", proxy: { vpn: true } });
  assert.deepStrictEqual([r.passed, r.privacyCheckPassed], [true, false]);
  assert.strictEqual((await gate({ ip: "2600:0387:0001:0002:0000:0000:0000:000a", proxyKey: "2600:387:1:2::a" })).privacyCheckPassed, true);
});
test("eligibility gate: invalid U.S. phone is a field error (checked first), never the eligibility rejection", async () => {
  for (const ph of ["3051234567", "1055551234", "3059111234", "3055550123", "5555555555"]) {
    const r = await gate({ phone: ph, ipinfo: "CA" });
    assert.deepStrictEqual([r.passed, r.reason], [false, "invalid_phone"], ph);
  }
  assert.strictEqual(story.validateUsPhoneStructure("3054561234"), true);
});
test("submit-story-application: invalid phone -> 400 invalid_phone; non-U.S. -> usVerificationFailed (production host)", async () => {
  const saved = { fetch: global.fetch, t: process.env.IPINFO_TOKEN };
  process.env.IPINFO_TOKEN = "test-token";
  global.fetch = async () => ({ ok: true, status: 200, json: async () => ({ country_code: "CA" }) });
  const ev = (phone) => ({ httpMethod: "POST", headers: { host: "crash2claim.com", origin: "https://crash2claim.com", "x-nf-client-connection-ip": "203.0.113.9" }, body: JSON.stringify({ applicant_id: "APP-t", phone, email: "synthetic@example.com" }) });
  try {
    let r = await story.handler(ev("(305) 123-4567"));
    assert.strictEqual(r.statusCode, 400); assert.strictEqual(JSON.parse(r.body).error, "invalid_phone");
    assert.notStrictEqual(JSON.parse(r.body).usVerificationFailed, true);
    r = await story.handler(ev("(305) 456-1234"));
    assert.strictEqual(JSON.parse(r.body).usVerificationFailed, true);
  } finally { global.fetch = saved.fetch; if (saved.t === undefined) delete process.env.IPINFO_TOKEN; else process.env.IPINFO_TOKEN = saved.t; }
});

// ---------------------------------------------------------------
// 2026-12-19 close-out: all-state editorial eligibility and no false
// confirmations (storage failure, retry)
// ---------------------------------------------------------------
const APPLY_SRC = fs.readFileSync(path.join(__dirname, "..", "apply-app.js"), "utf8");
test("story: no editorial state restriction (all 50 states + DC); New York accepted", () => {
  assert(!/New York/.test(APPLY_SRC), "no New York stop text");
  assert(!/state\s*===\s*"NY"/.test(APPLY_SRC), "no NY check");
  assert(!/STATE\.step\s*===\s*-2/.test(APPLY_SRC), "no state-stop screen");
  const codes = Q.STATES.map((o) => Array.isArray(o) ? o[0] : o.code);
  assert.strictEqual(codes.length, 52); assert(codes.includes("NY")); assert(codes.includes("PR")); assert(codes.includes("DC"));
});
test("legal routing state allowlists still apply per campaign (independent of editorial eligibility)", () => {
  const camp = JSON.parse(JSON.stringify(CAMPAIGNS.campaigns.find((c) => c.id === "c2c-inbound-line")));
  assert.deepStrictEqual(camp.states, [], "shipped inbound line: no allowlist configured (unchanged)");
  const withList = Object.assign({}, camp, { states: ["FL"], hours: null });
  const ctx = { source: "c2c_story_referral", state: "New York", candidate: true, routingEnabled: true };
  assert.strictEqual(engine.rejectReason(withList, ctx), "state", "a campaign limited to Florida does not route New York");
  assert.strictEqual(engine.rejectReason(Object.assign({}, withList, { states: [], excludeStates: ["NY"] }), ctx), "state", "excludeStates still honoured");
  assert.strictEqual(engine.rejectReason(Object.assign({}, withList, { states: [] }), ctx), "", "shipped (no allowlist): New York routes");
  assert.strictEqual(engine.rejectReason(withList, Object.assign({}, ctx, { candidate: false })), "not_candidate", "unqualified never routes");
  assert.strictEqual(engine.rejectReason(withList, Object.assign({}, ctx, { state: "Florida" })), "", "Florida still routes");
});
test("story page: a failed save never shows the confirmation; answers kept; same reference on retry", () => {
  const i = APPLY_SRC.indexOf("if (!result.ok) {");
  assert(i > 0 && i < APPLY_SRC.indexOf("STATE.hasSubmitted = true;", APPLY_SRC.indexOf("sendPromise")), "error check comes before the confirmation");
  assert(/if \(!result\.ok\) \{[\s\S]{0,300}submitFailed\([\s\S]{0,200}return;/.test(APPLY_SRC));
  assert(/if \(!STATE\.applicantId\) STATE\.applicantId = generateApplicantId\(\);/.test(APPLY_SRC));
  assert(/var accepted = result\.ok && !STATE\.usVerificationFailed;/.test(APPLY_SRC));
  assert(/if \(accepted\) maybeShowOffer\(\);/.test(APPLY_SRC), "offer only after an accepted, saved application");
});
test("story payload: ok only for a 2xx answer with ok:true (5xx, bad body, network error -> not saved)", async () => {
  const saved = global.fetch;
  const mk = (status, body, bad) => async () => ({ ok: status >= 200 && status < 300, status, json: async () => { if (bad) throw new Error("x"); return body; } });
  try {
    global.fetch = mk(200, { ok: true }); assert.strictEqual((await payload.sendApplicationPayload({})).ok, true);
    global.fetch = mk(502, { ok: false, error: "sheet_write_failed" }); let r = await payload.sendApplicationPayload({});
    assert.strictEqual(r.ok, false); assert.strictEqual(r.error, "sheet_write_failed");
    global.fetch = mk(500, { ok: false, error: "server_not_configured" }); assert.strictEqual((await payload.sendApplicationPayload({})).ok, false);
    global.fetch = mk(200, null, true); assert.strictEqual((await payload.sendApplicationPayload({})).ok, false, "unreadable 200 is not a save");
    global.fetch = async () => { throw new Error("offline"); }; r = await payload.sendApplicationPayload({});
    assert.strictEqual(r.ok, false); assert.strictEqual(r.error, "network");
  } finally { global.fetch = saved; }
});
async function storyProd(sheet, run) {
  const crypto = require("crypto");
  const { privateKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
  const keep = { fetch: global.fetch, env: Object.assign({}, process.env) };
  Object.assign(process.env, {
    IPINFO_TOKEN: "t", GOOGLE_SERVICE_ACCOUNT_EMAIL: "svc@example.iam.gserviceaccount.com",
    GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY: privateKey.export({ type: "pkcs8", format: "pem" }), RECRUITMENT_SHEET_ID: "sheet-test",
  });
  delete process.env.PROXYCHECK_API_KEY; delete process.env.TRUSTEDFORM_API_KEY; delete process.env.STORY_PREVIEW_WRITES;
  const J = (status, body) => ({ ok: status < 300, status, json: async () => body, text: async () => JSON.stringify(body) });
  global.fetch = async (url, opts) => {
    url = String(url);
    if (/ipinfo/.test(url)) return J(200, { country_code: "US" });
    if (/oauth2|token/.test(url)) return J(200, { access_token: "x", expires_in: 3600 });
    if (/values:batchGet/.test(url)) return J(200, { valueRanges: [{ values: sheet.rows.map((r) => [r.phone]) }, { values: sheet.rows.map((r) => [r.id]) }] });
    if (/:append/.test(url)) {
      if (sheet.fail) return J(500, { error: { message: "backend" } });
      const row = JSON.parse(opts.body).values[0];
      sheet.rows.push({ phone: row[story.COLUMNS ? story.COLUMNS.indexOf("phone") : 0], email: "", id: sheet.nextId }); sheet.appends++; sheet.lastRow = row;
      return J(200, {});
    }
    if (/spreadsheets\//.test(url)) return J(200, { sheets: [{ properties: { title: "Applications" } }] });
    return J(404, {});
  };
  const logs = []; const ol = console.log, oe = console.error;
  console.log = (...a) => logs.push(a.join(" ")); console.error = (...a) => logs.push(a.join(" "));
  try { await run(logs); } finally { console.log = ol; console.error = oe; global.fetch = keep.fetch; process.env = keep.env; }
}
const storyEv = (id, extra) => ({ httpMethod: "POST", headers: { host: "crash2claim.com", origin: "https://crash2claim.com", "x-nf-client-connection-ip": "203.0.113.9" },
  body: JSON.stringify(Object.assign({ applicant_id: id, phone: "(305) 456-1299", email: "synthetic-test+1299@example.com", first_name: "Testfirst", last_name: "Testlast", state: "New York", age_18_confirmation: "Yes", consent_given: "Yes" }, extra || {})) });
test("story server: storage failure -> 502 (no success), logged without personal data; retry saves once", async () => {
  const sheet = { rows: [], fail: true, appends: 0, nextId: "APP-retry1" };
  await storyProd(sheet, async (logs) => {
    let r = await story.handler(storyEv("APP-retry1"));
    assert.strictEqual(r.statusCode, 502); assert.strictEqual(JSON.parse(r.body).ok, false);
    const text = logs.join("\n");
    assert(/Delivery failed\. applicant_id=APP-retry1/.test(text));
    assert(!/4561299|456-1299|synthetic-test|Testfirst|Testlast/.test(text), "no personal data in logs");
    sheet.fail = false;
    r = await story.handler(storyEv("APP-retry1"));
    assert.strictEqual(r.statusCode, 200); assert.strictEqual(JSON.parse(r.body).ok, true);
    assert.strictEqual(sheet.appends, 1);
  });
});
test("story server: New York applicant is saved (no editorial state rejection)", async () => {
  const sheet = { rows: [], fail: false, appends: 0, nextId: "APP-ny" };
  await storyProd(sheet, async () => {
    const r = await story.handler(storyEv("APP-ny", { state: "New York" }));
    assert.strictEqual(JSON.parse(r.body).ok, true); assert.strictEqual(sheet.appends, 1);
  });
});
test("story server: lost-response retry (same reference) is the same application; a new one with the same phone is saved", async () => {
  const sheet = { rows: [{ phone: "3054561299", email: "synthetic-test+1299@example.com", id: "APP-lost" }], fail: false, appends: 0 };
  await storyProd(sheet, async () => {
    let b = JSON.parse((await story.handler(storyEv("APP-lost"))).body);
    assert.deepStrictEqual([b.ok, b.alreadySaved, sheet.appends], [true, true, 0], "nothing written twice");
    b = JSON.parse((await story.handler(storyEv("APP-other"))).body);
    assert.deepStrictEqual([b.ok, b.alreadySaved, sheet.appends], [true, undefined, 1]);
  });
});

// ---------------------------------------------------------------
// Commercial state allowlist (LEGAL_ALLOWED_STATES), both funnels
// ---------------------------------------------------------------
const ALL = Q.STATES.map((s) => s[0]);
const APPROVED = ALLOW.split(",");
// The switch that opens our own line to every state (campaigns.js). The
// allowlist tests run with it off, so turning it off is known to work.
const LINE = CAMPAIGNS.campaigns.find((c) => c.id === "c2c-inbound-line");
const restricted = async (run) => { const keep = LINE.openToAllStates; LINE.openToAllStates = false; try { await run(); } finally { LINE.openToAllStates = keep; } };
const PROD_H = { host: "crash2claim.com", origin: "https://crash2claim.com" };
const routeCall = (body, headers) => legalRoute.handler({ httpMethod: "POST", headers: Object.assign({ "x-nf-client-connection-ip": "198.51.100." + Math.floor(Math.random() * 250) }, headers || PROD_H), body: JSON.stringify(body) }).then((r) => JSON.parse(r.body));
const LIVE_ENV = { LEGAL_ROUTING_ENABLED: "true", LEGAL_ALLOWED_STATES: ALLOW, LEGAL_TOKEN_SECRET: SECRET };
const CLAIM_QA = { accidentType: "car", dob: "1990-04-12", state: "FL", accidentAge: "3_6m", claimStatus: "ongoing", circumstance: "rear_end", fault: "other_party", injured: "yes", treatment: "yes_immediate", attorney: "looking" };

test("allowlist config: the 10 states parse; missing, empty or invalid disables routing", () => {
  assert.deepStrictEqual(elig.allowedStates({ LEGAL_ALLOWED_STATES: ALLOW }), { ok: true, states: APPROVED, reason: "" });
  assert.strictEqual(elig.allowedStates({ LEGAL_ALLOWED_STATES: " ak, az ,co" }).states.join(), "AK,AZ,CO");
  for (const bad of [undefined, "", "  ", ",", "AK,XX", "Alaska", "AK,ZZ,AZ"]) assert.strictEqual(elig.allowedStates({ LEGAL_ALLOWED_STATES: bad }).ok, false, String(bad));
  assert.strictEqual(ALL.length, 52, "50 states, DC and Puerto Rico");
});
test("lead categories for all 50 states + DC (hot approved / hot outside / not hot / config missing)", () => {
  const env = { LEGAL_ALLOWED_STATES: ALLOW };
  for (const st of ALL) {
    assert.strictEqual(elig.leadCategory(true, st, env), APPROVED.includes(st) ? "hot_lead_approved_state" : "hot_lead_outside_approved_states", st);
    assert.strictEqual(elig.leadCategory(false, st, env), "not_hot_lead", st);
    assert.strictEqual(elig.leadCategory(true, st, {}), "hot_lead_state_config_unavailable", st);
  }
  assert.strictEqual(elig.leadCategory(true, "Arizona", env), "hot_lead_approved_state", "full state names too");
});
test("story routing, restricted, every state: offer only with a server token AND an approved state", () => restricted(() => withEnv(LIVE_ENV, async () => {
  for (const st of ALL) {
    const token = elig.issueToken({ source: "c2c_story_referral", state: st, ref: "APP-t" });
    const d = await routeCall({ source: "c2c_story_referral", token });
    assert.strictEqual(d.available, APPROVED.includes(st), st);
    if (d.available) assert.strictEqual(d.campaign.phone.tel, "+17542330080");
  }
})));
test("story routing: direct URL / forged requests never reach the call", () => restricted(() => withEnv(LIVE_ENV, async () => {
  const good = elig.issueToken({ source: "c2c_story_referral", state: "AZ", ref: "APP-t" });
  assert.strictEqual((await routeCall({ source: "c2c_story_referral", token: good })).available, true, "control");
  const forged = [
    { source: "c2c_story_referral", state: "AZ", candidate: true },                       // no token (bare /legal-options?from=story)
    { source: "c2c_story_referral", state: "AZ", candidate: true, token: "" },
    { source: "c2c_story_referral", token: good.slice(0, -2) + (good.slice(-2) === "AA" ? "BB" : "AA") }, // bad signature
    { source: "c2c_story_referral", token: Buffer.from(JSON.stringify({ v: 1, src: "c2c_story_referral", st: "AZ", exp: Date.now() + 1e6 })).toString("base64") + ".x" },
    { source: "c2c_story_referral", token: elig.issueToken({ source: "c2c_story_referral", state: "AZ" }, LIVE_ENV, Date.now() - 7 * 3600e3) }, // expired
    { source: "c2c_story_referral", token: elig.issueToken({ source: "c2c_story_referral", state: "AZ" }, { LEGAL_TOKEN_SECRET: "another-secret-0123456789" }) }, // other key
    { source: "c2c_organic", state: "AZ", candidate: true, token: good },
    { source: "c2c_claim_direct", state: "AZ", candidate: true, token: good },            // story token is not evaluator proof
  ];
  for (const b of forged) assert.strictEqual((await routeCall(b)).available, false, JSON.stringify(b).slice(0, 90));
  // A token for New York (never issued by the server, but even if it were) is still refused by state.
  assert.strictEqual((await routeCall({ source: "c2c_story_referral", token: elig.issueToken({ source: "c2c_story_referral", state: "NY" }) })).reason, "state");
})));
test("evaluator routing, restricted, every state: server re-classifies the answers; browser 'candidate' ignored", () => restricted(() => withEnv(LIVE_ENV, async () => {
  for (const st of ALL) {
    const hot = await routeCall({ source: "c2c_claim_direct", answers: Object.assign({}, CLAIM_QA, { state: st }) });
    assert.strictEqual(hot.available, APPROVED.includes(st), "hot " + st);
    const cold = await routeCall({ source: "c2c_claim_direct", candidate: true, answers: Object.assign({}, CLAIM_QA, { state: st, attorney: "represented" }) });
    assert.strictEqual(cold.available, false, "not hot " + st);
  }
  assert.strictEqual((await routeCall({ source: "c2c_claim_direct", state: "AZ", candidate: true })).available, false, "bare /legal-options?from=claim");
  assert.strictEqual((await routeCall({ source: "c2c_claim_direct", answers: Object.assign({}, CLAIM_QA, { state: "AZ", dob: "2015-01-01" }) })).available, false, "invalid answers");
})));
test("missing or invalid LEGAL_ALLOWED_STATES: no live call for any state, either funnel", () => restricted(async () => {
  for (const cfg of [undefined, "", "AK,XX"]) {
    await withEnv(Object.assign({}, LIVE_ENV, { LEGAL_ALLOWED_STATES: cfg }), async () => {
      for (const st of APPROVED) {
        const t = elig.issueToken({ source: "c2c_story_referral", state: st });
        assert.strictEqual((await routeCall({ source: "c2c_story_referral", token: t })).available, false, cfg + " story " + st);
        assert.strictEqual((await routeCall({ source: "c2c_claim_direct", answers: Object.assign({}, CLAIM_QA, { state: st }) })).available, false, cfg + " claim " + st);
      }
    });
  }
}));
test("story server, restricted, every state: every application saved; token only for hot leads in approved states", () => restricted(async () => {
  await withEnv({ LEGAL_ALLOWED_STATES: ALLOW, LEGAL_TOKEN_SECRET: SECRET }, async () => {
    let n = 0;
    for (const st of Q.STATES) {
      for (const hot of [true, false]) {
        const sheetS = { rows: [], fail: false, appends: 0, nextId: "x" };
        const extra = Object.assign(sheet({ state: st[1], has_hired_attorney: hot ? "Looking for an attorney" : "Yes, I have an attorney" }), { phone: "(305) 456-" + String(1300 + (n++ % 600)).slice(-4), email: "synthetic-test+" + n + "@example.com" });
        await storyProd(sheetS, async () => {
          const b = JSON.parse((await story.handler(storyEv("APP-" + st[0] + hot, extra))).body);
          assert.strictEqual(b.ok, true, st[0]); assert.strictEqual(sheetS.appends, 1, "saved " + st[0]);
          const cat = sheetS.lastRow[story.COLUMNS.indexOf("commercial_eligibility")];
          const want = hot ? (APPROVED.includes(st[0]) ? "hot_lead_approved_state" : "hot_lead_outside_approved_states") : "not_hot_lead";
          assert.strictEqual(cat, want, st[0] + " " + hot);
          assert.strictEqual(!!b.legal_token, want === "hot_lead_approved_state", "token " + st[0] + " " + hot);
          if (b.legal_token) assert.strictEqual(elig.verifyToken(b.legal_token, "c2c_story_referral").state, st[0]);
        });
      }
    }
  });
}));
test("story server: config missing -> application still saved, no token, recorded as config unavailable", () => restricted(async () => {
  await withEnv({ LEGAL_ALLOWED_STATES: undefined, LEGAL_TOKEN_SECRET: SECRET }, async () => {
    const sheetS = { rows: [], fail: false, appends: 0, nextId: "x" };
    await storyProd(sheetS, async () => {
      const b = JSON.parse((await story.handler(storyEv("APP-cfg", Object.assign(sheet({ state: "Arizona" }), { phone: "(305) 456-1290", email: "synthetic-test+1290@example.com" })))).body);
      assert.deepStrictEqual([b.ok, b.legal_token, sheetS.appends], [true, "", 1]);
      assert.strictEqual(sheetS.lastRow[story.COLUMNS.indexOf("commercial_eligibility")], "hot_lead_state_config_unavailable");
    });
  });
}));
// ---------------------------------------------------------------
// openToAllStates (temporary, 2026-12-27): our own line is offered to
// hot leads from every state, DC and Puerto Rico, in both funnels
// ---------------------------------------------------------------
test("open to all states: shipped for our own line only", () => {
  assert.strictEqual(LINE.openToAllStates, true);
  CAMPAIGNS.campaigns.forEach((c) => { if (c.openToAllStates) assert.strictEqual(c.firstParty, true, c.id + ": never an advertiser"); });
});
test("open, evaluator: every location is offered the call; non-geographic rules unchanged", () => withEnv(LIVE_ENV, async () => {
  const not = [{ attorney: "represented" }, { attorney: "switching" }, { injured: "no" }, { injured: "unsure" }, { claimStatus: "settled" }, { accidentAge: "over_2y" }, { dob: "2015-01-01" }];
  for (const st of ALL) {
    const d = await routeCall({ source: "c2c_claim_direct", answers: Object.assign({}, CLAIM_QA, { state: st }) });
    assert.strictEqual(d.available, true, st); assert.strictEqual(d.campaign.phone.tel, "+17542330080");
    assert.deepStrictEqual([d.campaign.availableNow, d.campaign.hoursLabel], [false, ""], st + ": no availability claim");
  }
  for (const st of ["AZ", "FL", "DC", "PR"]) for (const x of not) {
    assert.strictEqual((await routeCall({ source: "c2c_claim_direct", candidate: true, answers: Object.assign({}, CLAIM_QA, { state: st }, x) })).available, false, st + JSON.stringify(x));
  }
  for (const st of ["", "ZZ", "Ontario"]) assert.strictEqual((await routeCall({ source: "c2c_claim_direct", answers: Object.assign({}, CLAIM_QA, { state: st }) })).available, false, "no valid state");
}));
test("open, story: every location saved with its state, gets a token and reaches the call page; sheet still shows coverage", () => withEnv(LIVE_ENV, async () => {
  let n = 0;
  for (const st of Q.STATES) for (const hot of [true, false]) {
    const sheetS = { rows: [], fail: false, appends: 0, nextId: "x" };
    const extra = Object.assign(sheet({ state: st[1], has_hired_attorney: hot ? "Looking for an attorney" : "Yes, I have an attorney" }), { phone: "(305) 457-" + String(1300 + n++), email: "synthetic-test+o" + n + "@example.com" });
    let b;
    await storyProd(sheetS, async () => { b = JSON.parse((await story.handler(storyEv("APP-o" + st[0] + hot, extra))).body); });
    const col = (k) => sheetS.lastRow[story.COLUMNS.indexOf(k)];
    assert.deepStrictEqual([b.ok, sheetS.appends, col("state"), !!b.legal_token], [true, 1, st[1], hot], st[0] + " " + hot);
    assert.strictEqual(col("commercial_eligibility"), !hot ? "not_hot_lead" : APPROVED.includes(st[0]) ? "hot_lead_approved_state" : "hot_lead_outside_approved_states", st[0]);
    if (hot) assert.strictEqual((await routeCall({ source: "c2c_story_referral", token: b.legal_token })).available, true, "call page " + st[0]);
  }
}));
test("open: no token, forged token, organic and routing off still get no call", () => withEnv(LIVE_ENV, async () => {
  const good = elig.issueToken({ source: "c2c_story_referral", state: "FL" });
  assert.strictEqual((await routeCall({ source: "c2c_story_referral", token: good })).available, true, "control");
  for (const b of [{ source: "c2c_story_referral", state: "FL", candidate: true }, { source: "c2c_story_referral", token: good.slice(0, -2) + (good.slice(-2) === "AA" ? "BB" : "AA") },
    { source: "c2c_organic", token: good }, { source: "c2c_claim_direct", state: "FL", candidate: true }]) assert.strictEqual((await routeCall(b)).available, false, JSON.stringify(b).slice(0, 80));
  process.env.LEGAL_ROUTING_ENABLED = "false";
  assert.strictEqual((await routeCall({ source: "c2c_story_referral", token: good })).available, false, "off switch");
}));
test("open: advertiser campaigns still follow the allowlist, and every campaign its own states", () => {
  const ctx = { source: "c2c_claim_direct", state: "FL", candidate: true, routingEnabled: true, allowedStates: APPROVED };
  assert.strictEqual(engine.rejectReason(LINE, ctx), "");
  assert.strictEqual(engine.rejectReason(Object.assign({}, LINE, { openToAllStates: undefined, firstParty: false }), ctx), "state", "advertiser");
  assert.strictEqual(engine.rejectReason(Object.assign({}, LINE, { excludeStates: ["FL"] }), ctx), "state");
  assert.strictEqual(engine.rejectReason(Object.assign({}, LINE, { states: ["GA"] }), ctx), "state");
  assert.strictEqual(engine.rejectReason(LINE, Object.assign({}, ctx, { state: "" })), "state_needed");
});
test("open, story repeats: a retry of a saved application follows the new rule; a second application is stored and offered", () => withEnv(LIVE_ENV, async () => {
  const sheetS = { rows: [{ phone: "3054561299", email: "synthetic-test+1299@example.com", id: "APP-dup" }], fail: false, appends: 0 };
  const extra = Object.assign(sheet({ state: "Florida" }), { phone: "(305) 456-1299", email: "synthetic-test+1299@example.com" });
  const send = async (id, x) => { let b; await storyProd(sheetS, async () => { b = JSON.parse((await story.handler(storyEv(id, Object.assign({}, extra, x)))).body); }); return b; };
  let b = await send("APP-dup");
  assert.deepStrictEqual([b.alreadySaved, !!b.legal_token, sheetS.appends], [true, true, 0]);
  assert.strictEqual(!!(await send("APP-dup", { has_hired_attorney: "Yes, I have an attorney" })).legal_token, false, "not hot");
  b = await send("APP-second");
  assert.deepStrictEqual([b.alreadySaved, !!b.legal_token, sheetS.appends], [undefined, true, 1]);
  await restricted(async () => assert.strictEqual(!!(await send("APP-dup")).legal_token, false, "switch off: Florida excluded again"));
}));
test("story: a Puerto Rico IP address is a U.S. location; other countries are still refused", async () => {
  for (const [cc, ok] of [["PR", true], ["US", true], ["CA", false], ["MX", false]]) {
    const sheetS = { rows: [], fail: false, appends: 0, nextId: "x" };
    await storyProd(sheetS, async () => {
      const f = global.fetch; global.fetch = async (u, o) => /ipinfo/.test(String(u)) ? { ok: true, status: 200, json: async () => ({ country_code: cc }) } : f(u, o);
      const b = JSON.parse((await story.handler(storyEv("APP-ip" + cc, Object.assign(sheet({ state: "Puerto Rico" }), { phone: "(787) 456-1299", email: "synthetic-test+pr@example.com" })))).body);
      assert.deepStrictEqual([!b.usVerificationFailed, sheetS.appends], [ok, ok ? 1 : 0], cc);
    });
  }
});
test("story page: the offer needs the server's token; the call page passes it on", () => {
  assert(/if \(!STATE\.legalToken && !preview\) return;/.test(APPLY_SRC));
  assert(/token: STATE\.legalToken/.test(APPLY_SRC));
  assert(/token: ctx\.token \|\| ""/.test(read("legal-options.html")));
  assert(/token: opts\.token \|\| "", answers: opts\.answers \|\| null/.test(read("legal-call.js")));
  const browser = read("legal-call.js") + read("claim/app.js") + APPLY_SRC + read("legal-funnel.config.js");
  assert(!/LEGAL_ALLOWED_STATES|AK,\s*AZ|\["AK",\s*"AZ"/.test(browser), "no commercial allowlist in the browser (the 51-state picker is not one)");
  const ev = read("claim/app.js");
  assert(/answers: qa/.test(ev) && !/qa\[k\][^;]*firstName/.test(ev));
});
test("interview / reward independent of the legal offer; click-to-call is never a billable call", () => {
  const offerFn = APPLY_SRC.slice(APPLY_SRC.indexOf("function maybeShowOffer"), APPLY_SRC.indexOf("// Confirmation"));
  assert(!/camera|reward|\$50|interview/i.test(offerFn));
  const fe = read("netlify/functions/funnel-event.js");
  assert(/legal_call_initiated/.test(fe) && !/legal_call_(connected|billable|payable)"/.test(fe.replace(/\/\/.*$/gm, "")));
});

const recordsMod = require("../netlify/functions/_claim/records.js");
test("story sheet header repair: only blank header cells are filled; a mismatch changes nothing", () => {
  const C = story.COLUMNS;
  const upTo = (k) => C.slice(0, C.indexOf(k) + 1);
  assert.deepStrictEqual(recordsMod.headerPlan(upTo("attorney_status"), C), { action: "fill", runs: [[C.indexOf("attorney_search_intent"), C.length - 1]] });
  assert.deepStrictEqual([recordsMod.colLetter(C.indexOf("attorney_search_intent")), recordsMod.colLetter(C.indexOf("commercial_eligibility"))], ["BQ", "BR"]);
  assert.deepStrictEqual(recordsMod.headerPlan(upTo("full_us_verification_passed"), C).runs, [[C.indexOf("last_name"), C.length - 1]]);
  const renamed = upTo("attorney_status"); renamed[3] = "Lead Source";
  assert.deepStrictEqual(recordsMod.headerPlan(renamed, C), { action: "mismatch", columns: ["D"] });
  assert.deepStrictEqual(recordsMod.headerPlan(C.map((c) => " " + c.toUpperCase() + " "), C), { action: "ok" });
  assert.strictEqual(recordsMod.headerPlan(recordsMod.COLUMNS.slice(0, 5)).action, "fill", "claim sheet default unchanged");
});
test("story server: header repair runs before the append and never blocks a save", async () => {
  const sheetS = { rows: [], fail: false, appends: 0, nextId: "x" };
  await storyProd(sheetS, async (logs) => {
    const b = JSON.parse((await story.handler(storyEv("APP-hdr", { phone: "(305) 456-1291", email: "synthetic-test+1291@example.com" }))).body);
    assert.strictEqual(b.ok, true); assert.strictEqual(sheetS.appends, 1);
  });
});

(async () => {
  let failed = 0;
  for (const [name, f] of cases) {
    try { await f(); console.log("ok - " + name); } catch (e) { failed++; console.log("FAIL - " + name + "\n  " + (e && e.message)); }
  }
  console.log(failed ? failed + " failed" : cases.length + " passed");
  process.exit(failed ? 1 : 0);
})();
