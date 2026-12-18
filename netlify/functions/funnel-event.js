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
];
const SOURCES = ["c2c_story_referral", "c2c_claim_direct", "c2c_organic"];
const ATTR = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "subid", "subid2", "gclid", "fbclid", "msclkid", "ttclid"];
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
    // Pseudonymous application reference (APP-<uuid>), never a name.
    applicant_id: /^APP-[A-Za-z0-9-]{6,60}$/.test(body.applicant_id || "") ? body.applicant_id : "",
    campaign_id: s(body.campaign_id, 60).replace(/[^a-z0-9_-]/gi, ""),
    advertiser_id: "",
    referrer_host: s(body.referrer_host, 100).replace(/[^a-z0-9.-]/gi, ""),
  };
  const attr = body.attribution && typeof body.attribution === "object" ? body.attribution : {};
  ATTR.forEach((k) => { rec[k] = s(attr[k], 200); });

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
  if (records.enabled(process.env)) {
    try { await records.append(process.env, built.record); } catch (e) { console.error("[funnel-event] sheet append failed: " + (e && e.message)); }
  }
  return http.json(200, { ok: true });
};

exports.buildRecord = buildRecord;
exports.EVENTS = EVENTS;
