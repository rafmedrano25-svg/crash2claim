/**
 * Internal funnel tracking: story application + legal assistance
 * -----------------------------------------------------------------
 * POST /.netlify/functions/funnel-event
 * Records one allowlisted event (see EVENTS) with no personal data;
 * see _legal/records.js for where it goes. This is first-party only:
 * nothing here is sent to Google, Meta or any advertiser.
 *
 * "legal_payable_call_confirmed" is reserved for advertiser call
 * reporting (not connected yet) and is refused from the browser.
 *
 * Join keys (no personal data): session_id is the visit's first-party
 * UUID (attribution.js getSessionId()); applicant_id is the lead ID of
 * either funnel (Share Your Story "APP-...", Free Case Evaluator
 * "C2C-MVA-..."); click_id is a UUID made for each call-button tap,
 * kept for matching a future call-tracking record (Retreaver) to the
 * tap. With the utm_* / sub1-sub5 values they tie a call back to the
 * campaign, ad set, ad and lead.
 *
 * Funnel steps (evaluator_* and story_* events) carry only the step
 * number, the question's ID (never the answer) and, for a submission,
 * its outcome. No qualification result or tier is recorded here (the
 * lead rows hold that). Step events can go to their own Sheet
 * (FUNNEL_STEPS_SHEET_ID), see _legal/records.js.
 * -----------------------------------------------------------------
 */
"use strict";

const http = require("./_claim/http.js");
const records = require("./_legal/records.js");
const CAMPAIGNS = require("./_legal/campaigns.js");

const EVENTS = [
  "story_application_started",
  "story_application_completed",
  "legal_offer_displayed",
  "legal_offer_selected",
  "legal_offer_declined",
  "legal_page_viewed",
  "legal_consent_captured",
  "legal_call_initiated",
  "legal_call_declined",
  "legal_clickout_initiated",
  // First-party funnel measurement (never sent to Google or Meta)
  "evaluator_page_viewed",
  "evaluator_started",
  "evaluator_step_completed",
  "evaluator_completed",
  "evaluator_submit_result",
  "story_page_viewed",
  "story_step_completed",
];
// Question / screen IDs a step event may name (the IDs, never answers).
const STEP_IDS = ["begin", "accidentType", "name", "dob", "state", "accidentAge", "claimStatus", "circumstance", "fault", "injured", "treatment", "attorney", "camera", "contact", "consent"];
// Outcomes of a submission attempt (evaluator_submit_result).
const RESULTS = ["accepted", "duplicate", "validation", "consent_required", "rate_limited", "collection_disabled", "error", "network"];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Lead IDs of both funnels: Share Your Story and Free Case Evaluator.
const LEAD_ID_RE = /^(APP-[A-Za-z0-9-]{6,60}|C2C-MVA-[0-9A-F]{8}-[0-9A-F]{8})$/;
const SOURCES = ["c2c_story_referral", "c2c_claim_direct", "c2c_organic"];
const ATTR = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "subid", "subid2", "gclid", "fbclid", "msclkid", "ttclid", "sub1", "sub2", "sub3", "sub4", "sub5"];
const limited = http.limiter(60, 60000);

function buildRecord(body, headers, now) {
  const s = (v, n) => http.str(v, n);
  const event = s(body.event, 40);
  if (EVENTS.indexOf(event) === -1) return { error: "unknown_event" };
  const rec = {
    received_at: (now || new Date()).toISOString(),
    event,
    test: body.test === true ? "TRUE" : "FALSE",
    demo: body.demo === true ? "TRUE" : "FALSE",
    host: http.host(headers),
    page: s(body.page, 40).replace(/[^a-z0-9/_-]/gi, ""),
    source: SOURCES.indexOf(body.source) !== -1 ? body.source : "",
    // Pseudonymous lead reference (APP-... or C2C-MVA-...), never a name.
    applicant_id: LEAD_ID_RE.test(body.applicant_id || "") ? body.applicant_id : "",
    session_id: UUID_RE.test(body.session_id || "") ? String(body.session_id).toLowerCase() : "",
    click_id: event === "legal_call_initiated" && UUID_RE.test(body.click_id || "") ? String(body.click_id).toLowerCase() : "",
    step: Number.isInteger(body.step) && body.step >= 0 && body.step <= 30 ? String(body.step) : "",
    step_id: STEP_IDS.indexOf(body.step_id) !== -1 ? body.step_id : "",
    result: event === "evaluator_submit_result" && RESULTS.indexOf(body.result) !== -1 ? body.result : "",
    campaign_id: s(body.campaign_id, 60).replace(/[^a-z0-9_-]/gi, ""),
    advertiser_id: "",
    referrer_host: s(body.referrer_host, 100).replace(/[^a-z0-9.-]/gi, ""),
  };
  const attr = body.attribution && typeof body.attribution === "object" ? body.attribution : {};
  ATTR.forEach((k) => { rec[k] = /@/.test(String(attr[k] || "")) ? "" : s(attr[k], 200); });
  // Entry page of the ad click: a site path only (no query, no #).
  const lp = s(attr.landing_page, 120);
  rec.landing_page = /^\/[a-z0-9/_.-]{0,119}$/i.test(lp) ? lp : "";

  // Campaign facts come from the server config, never the browser.
  const camp = (CAMPAIGNS.campaigns || []).filter((c) => c.id === rec.campaign_id)[0];
  if (rec.campaign_id && !camp) rec.campaign_id = "";
  if (camp) rec.advertiser_id = (camp.advertiser && camp.advertiser.id) || "";

  if (event === "legal_consent_captured") {
    if (!camp || !camp.consent || !camp.consent.required) return { error: "no_consent_for_campaign" };
    if (body.consent_version !== camp.consent.version) return { error: "consent_version_mismatch" };
    rec.consent_version = camp.consent.version;
    rec.consent_text = String(camp.consent.text || "").replace(/\{advertiser\}/g, (camp.advertiser && camp.advertiser.name) || "");
    rec.consent_recipient = rec.advertiser_id;
    rec.consent_at = /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(body.consent_at || "") ? body.consent_at : rec.received_at;
  }
  return { record: rec };
}

exports.handler = async function (event) {
  if (event.httpMethod !== "POST") return http.json(405, { ok: false });
  if (!http.originOk(event.headers)) return http.json(403, { ok: false });
  if (limited(http.clientIp(event.headers))) return http.json(429, { ok: false });
  const parsed = http.parse(event, 4000);
  if (parsed.error) return parsed.error;
  const built = buildRecord(parsed.body, event.headers);
  if (built.error) return http.json(400, { ok: false, error: built.error });

  console.log("[funnel-event] " + JSON.stringify(built.record));
  if (records.enabled(process.env, built.record.event)) {
    try { await records.append(process.env, built.record); } catch (e) { console.error("[funnel-event] sheet append failed: " + (e && e.message)); }
  }
  return http.json(200, { ok: true });
};

exports.buildRecord = buildRecord;
exports.EVENTS = EVENTS;
exports.STEP_IDS = STEP_IDS;
exports.RESULTS = RESULTS;
