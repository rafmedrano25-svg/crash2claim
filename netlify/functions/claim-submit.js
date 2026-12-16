/**
 * Claim Calculator: lead submission
 * -----------------------------------------------------------------
 * POST {
 *   submissionId,             UUID made by the page per contact form
 *   matchKey,                 campaign id from claim-match
 *   answers: {...},           the six answers again
 *   accidentDate,             "YYYY-MM-DD", only if the campaign asks
 *   contact: { firstName, lastName, phone, email },
 *   consent: { agreed: true, version, text, checkedAt },
 *   pageUrl, referrer, attribution: {...}, trustedformCertUrl,
 *   test, elapsedMs, company (honeypot)
 * }
 * Response: { status: "accepted" | "rejected" | "duplicate" |
 *             "unavailable", leadId, dryRun }
 *
 * Order of checks: origin, size, bots (honeypot / too fast), rate
 * limit, idempotency (same submissionId = same answer, nothing sent
 * twice), validation, the qualification engine again (the advertiser
 * must still be available), consent text and version, duplicate
 * phone for the same advertiser, then delivery. Delivery is a dry
 * run unless every gate in _claim/delivery.js passes, which none can
 * today.
 *
 * Logs carry the lead ID, campaign and outcome only: never names,
 * phone numbers, email addresses or answers.
 * -----------------------------------------------------------------
 */
"use strict";

const crypto = require("crypto");
const CAMPAIGNS = require("./_claim/campaigns.js");
const CONSENT = require("./_claim/consent.js");
const engine = require("./_claim/engine.js");
const delivery = require("./_claim/delivery.js");
const records = require("./_claim/records.js");
const storeMod = require("./_claim/store.js");
const http = require("./_claim/http.js");

const MIN_FILL_MS = 5000; // elapsedMs counts from "Check My Claim"
const limited = http.limiter(5, 10 * 60 * 1000);
const NAME_RE = /^[\p{L}][\p{L}' .-]{0,49}$/u;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TF_RE = /^https:\/\/cert\.trustedform\.com\/[A-Za-z0-9]+$/;

let fetchImpl = null; // tests replace fetch here
let envOverride = null;
function env() { return envOverride || process.env; }

function log(entry) {
  try { storeMod.get().log(entry); } catch (e) {}
  console.log("[claim-submit] " + JSON.stringify(entry));
}

/** US phone: 10 digits, valid area code and exchange (NANP). */
function normPhone(v) {
  const d = String(v || "").replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
  if (!/^[2-9]\d{2}[2-9]\d{6}$/.test(d)) return "";
  if (/^(\d)\1{9}$/.test(d)) return "";
  return d;
}

function validateContact(c) {
  c = c && typeof c === "object" ? c : {};
  const firstName = http.str(c.firstName, 50).replace(/\s+/g, " ");
  const lastName = http.str(c.lastName, 50).replace(/\s+/g, " ");
  const phone = normPhone(http.str(c.phone, 30));
  const email = http.str(c.email, 254).toLowerCase();
  if (!NAME_RE.test(firstName)) return { error: "invalid_first_name" };
  if (!NAME_RE.test(lastName)) return { error: "invalid_last_name" };
  if (!phone) return { error: "invalid_phone" };
  if (email && !EMAIL_RE.test(email)) return { error: "invalid_email" };
  return { contact: { firstName, lastName, phone, email } };
}

function cleanAttribution(a) {
  const out = {};
  if (!a || typeof a !== "object") return out;
  records.ATTRIBUTION_KEYS.forEach((k) => { const v = http.str(a[k], 200); if (v) out[k] = v; });
  return out;
}

function leadIdFor(submissionId) {
  const h = crypto.createHash("sha256").update("c2c-claim:" + submissionId.toLowerCase()).digest("hex");
  return "C2C-MVA-" + h.slice(0, 8).toUpperCase() + "-" + h.slice(8, 16).toUpperCase();
}

function fingerprint(phone, advertiserId) {
  return crypto.createHash("sha256").update("dup:" + advertiserId + ":" + phone).digest("hex");
}

async function countsFor(store, campaigns) {
  const out = {};
  for (const c of campaigns) out[c.id] = await store.counts(c.id);
  return (id) => out[id] || { day: 0, month: 0 };
}

exports.handler = async function (event) {
  if (event.httpMethod !== "POST") return http.json(405, { error: "method_not_allowed" });
  const headers = event.headers || {};
  if (!http.originOk(headers)) return http.json(403, { error: "forbidden" });
  const p = http.parse(event, 8192);
  if (p.error) return p.error;
  const input = p.body;

  // Bots: answer like a success; nothing is stored or sent.
  if (input.company || !(Number(input.elapsedMs) >= MIN_FILL_MS)) return http.json(200, { status: "accepted", leadId: "" });

  const ip = http.clientIp(headers);
  if (limited(ip)) return http.json(429, { error: "rate_limited" });

  const submissionId = http.str(input.submissionId, 40);
  if (!UUID_RE.test(submissionId)) return http.json(400, { error: "invalid_submission_id" });
  const store = storeMod.get();
  const prior = await store.getResult(submissionId);
  if (prior) return http.json(200, prior);

  const va = engine.validateAnswers(input.answers);
  if (va.error) return http.json(400, { error: va.error });
  const answers = va.answers;
  const vc = validateContact(input.contact);
  if (vc.error) return http.json(400, { error: vc.error });
  const contact = vc.contact;

  // The advertiser must still be available for these answers.
  const ctx = { allowDemo: http.allowDemo(headers), counts: await countsFor(store, CAMPAIGNS.campaigns) };
  const campaign = engine.eligible(CAMPAIGNS.campaigns, answers, ctx).filter((c) => c.id === http.str(input.matchKey, 80))[0];
  const leadId = leadIdFor(submissionId);
  if (!campaign) {
    log({ event: "unavailable", leadId });
    return http.json(409, { status: "unavailable", leadId });
  }

  let accidentDate = "";
  if (campaign.requireAccidentDate) {
    accidentDate = http.str(input.accidentDate, 10);
    if (!engine.dateFitsAge(accidentDate, answers.accidentAge)) return http.json(400, { error: "invalid_accident_date" });
  }

  // Consent: the exact text the server rendered for this recipient.
  const consent = input.consent && typeof input.consent === "object" ? input.consent : {};
  const expected = CONSENT.render(campaign.consentVersion, campaign.advertiser.name);
  if (consent.agreed !== true || consent.version !== campaign.consentVersion || consent.text !== expected) {
    return http.json(400, { error: "consent_required" });
  }

  const now = new Date();
  const e = env();
  const test = input.test === true;
  const fp = fingerprint(contact.phone, campaign.advertiser.id);
  const attribution = cleanAttribution(input.attribution);
  const pageUrl = http.str(input.pageUrl, 500);
  const checkedAt = http.str(consent.checkedAt, 40);
  const tf = http.str(input.trustedformCertUrl, 200);

  // Canonical lead: the source for every advertiser field map.
  const lead = {
    lead: { id: leadId, submittedAt: now.toISOString(), test, source: "claim_calculator" },
    campaign: { key: campaign.id, campaignId: campaign.campaignId || "", sourceId: campaign.sourceId || "", subId: campaign.subId || "", advertiserId: campaign.advertiser.id },
    contact,
    answers: Object.assign({}, answers, { accidentDate }),
    consent: {
      agreed: true, version: campaign.consentVersion, text: expected,
      timestamp: /^\d{4}-\d{2}-\d{2}T/.test(checkedAt) ? checkedAt : now.toISOString(),
      receivedAt: now.toISOString(), recipient: campaign.advertiser.name,
      pageUrl, ip, userAgent: http.str(http.header(headers, "user-agent"), 300),
      trustedformCertUrl: TF_RE.test(tf) ? tf : "",
    },
    attribution,
  };

  let result;
  let mode = "dry_run";
  let gates = [];
  if (await store.seenWithin(fp, campaign.duplicateWindowDays || 30)) {
    result = { status: "duplicate" };
    mode = "skipped";
  } else {
    gates = delivery.liveGates({ campaign, env: e, host: http.host(headers), store, recordsEnabled: records.enabled(e), test });
    const payload = delivery.mapFields(lead, (campaign.delivery || {}).fieldMap);
    if (gates.length === 0) {
      mode = "live";
      result = await delivery.send(campaign, payload, e, leadId, fetchImpl);
    } else {
      // Dry run: the payload is built (so mappings are exercised) but
      // never transmitted. Only its field names are logged.
      result = { status: "accepted", dryRun: true, payloadFields: Object.keys(payload).length };
    }
  }

  if (result.status === "accepted") {
    await store.markSeen(fp);
    await store.countAccepted(campaign.id);
  }

  log({
    event: "delivery", leadId, campaign: campaign.id, campaignId: campaign.campaignId || "", mode,
    status: result.status, httpStatus: result.httpStatus || null, reason: result.reason || "",
    gates, ms: result.ms || 0, test, at: now.toISOString(),
  });

  if (records.enabled(e) && result.status !== "duplicate") {
    const days = records.retentionDays(e);
    const row = {
      received_at: now.toISOString(), lead_id: leadId, status: result.status, delivery_mode: mode,
      delivery_notes: mode === "live" ? (result.reason || "") : gates.join(" "), test_lead: test ? "TEST" : "LIVE",
      campaign_key: campaign.id, advertiser_id: campaign.advertiser.id, recipient_name: campaign.advertiser.name,
      campaign_id: campaign.campaignId || "", advertiser_lead_id: result.advertiserLeadId || "",
      first_name: contact.firstName, last_name: contact.lastName, phone: contact.phone, email: contact.email,
      accident_state: answers.state, accident_age: answers.accidentAge, accident_date: accidentDate,
      fault: answers.fault, treatment: answers.treatment, represented: answers.represented, accident_type: answers.accidentType,
      consent_version: lead.consent.version, consent_text: lead.consent.text, consent_checked_at: lead.consent.timestamp,
      consent_ip: ip, consent_user_agent: lead.consent.userAgent, submission_url: pageUrl,
      referrer: http.str(input.referrer, 300), trustedform_cert_url: lead.consent.trustedformCertUrl,
      delete_after: new Date(now.getTime() + days * 86400000).toISOString().slice(0, 10),
    };
    records.ATTRIBUTION_KEYS.forEach((k) => { row[k] = attribution[k] || ""; });
    try { await records.append(e, row); } catch (err) { log({ event: "record_failed", leadId, error: err && err.message }); }
  }

  // Delivery errors may be retried with the same submissionId, so
  // they are not cached; final answers are.
  if (result.status === "error") return http.json(502, { status: "error", leadId });
  const response = { status: result.status, leadId, dryRun: mode === "dry_run" };
  await store.saveResult(submissionId, response);
  return http.json(200, response);
};

exports._test = {
  validateContact, normPhone, leadIdFor, fingerprint,
  setFetch: (f) => { fetchImpl = f; },
  setEnv: (e) => { envOverride = e; },
};
