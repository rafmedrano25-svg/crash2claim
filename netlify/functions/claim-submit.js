/**
 * Claim Calculator: first-party inquiry submission
 * -----------------------------------------------------------------
 * POST {
 *   submissionId,             UUID made by the page per contact form
 *   sessionId,                the visit's first-party UUID (attribution.js)
 *   answers: {...},           the shared questionnaire answers (codes)
 *   contact: { firstName, lastName, phone, email },
 *   consent: { agreed: true, version, text, checkedAt },
 *   pageUrl, referrer, attribution: {...}, trustedformCertUrl,
 *   test, elapsedMs, company (honeypot)
 * }
 * Response: { status: "accepted" | "duplicate", leadId, dryRun }
 *           ("duplicate": same phone within 30 days; not stored again)
 *           503 { status: "collection_disabled" } on crash2claim.com
 *           while collection is off
 *
 * Every completed questionnaire is accepted, whether or not an
 * advertiser campaign matches. The inquiry (answers + contact +
 * consent evidence) is ONE record in the first-party store
 * (_claim/records.js), and is stored only when every collection gate
 * passes (collectionGates below). None pass today:
 *   - CLAIM_INQUIRY_COLLECTION=enabled (unset)
 *   - the consent version is approved (claim/consent.js: draft)
 *   - the inquiry records sheet is configured (CLAIM_LEADS_SHEET_ID)
 * Until then a deploy preview gets a dry run (validated, logged by
 * lead ID only, nothing stored) and crash2claim.com says requests
 * can't be accepted yet, so nobody is told a request was received
 * when it wasn't.
 *
 * Third-party distribution is separate and blocked: the consent is
 * first-party only (Crash2Claim calls and texts), so
 * delivery.liveGates() always fails. A matching campaign is only
 * noted on the record (eligible_campaign).
 *
 * Logs carry the lead ID and outcome only: never names, phone
 * numbers, email addresses or answers.
 * -----------------------------------------------------------------
 */
"use strict";

const elig = require("./_legal/eligibility.js");
const crypto = require("crypto");
const CAMPAIGNS = require("./_claim/campaigns.js");
const CONSENT = require("../../claim/consent.js");
const engine = require("./_claim/engine.js");
const delivery = require("./_claim/delivery.js");
const records = require("./_claim/records.js");
const storeMod = require("./_claim/store.js");
const http = require("./_claim/http.js");
const Q = require("../../questionnaire.js");

const MIN_FILL_MS = 5000; // elapsedMs counts from "Check My Claim"
const DUPLICATE_DAYS = 30;
const limited = http.limiter(5, 10 * 60 * 1000);
const NAME_RE = /^[\p{L}][\p{L}' .-]{0,49}$/u;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TF_RE = /^https:\/\/cert\.trustedform\.com\/[A-Za-z0-9]+$/;
const PRODUCTION_HOSTS = /^(www\.)?crash2claim\.com$/i;

let fetchImpl = null; // tests replace fetch here
let envOverride = null;
let appendImpl = null; // tests replace the records store here
let lookupImpl = null;
function env() { return envOverride || process.env; }

function log(entry) {
  try { storeMod.get().log(entry); } catch (e) {}
  console.log("[claim-submit] " + JSON.stringify(entry));
}

/** US phone: 10 digits, valid area code and exchange (NANP). */
function normPhone(v) {
  const d = String(v || "").replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
  if (!/^[2-9]\d{2}[2-9]\d{6}$/.test(d) || /^(\d)\1{9}$/.test(d)) return "";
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
  if (!EMAIL_RE.test(email)) return { error: "invalid_email" };
  return { contact: { firstName, lastName, phone, email } };
}

/** Every reason a real inquiry may not be stored ([] = collect). */
function collectionGates(e, consentVersion, host) {
  const out = [];
  // Only crash2claim.com stores inquiries: deploy previews and other
  // hosts always get a dry run, even if they share the site's env vars.
  if (!PRODUCTION_HOSTS.test(host || "")) out.push("not_production_host");
  const c = CONSENT.get(consentVersion);
  if ((e || {}).CLAIM_INQUIRY_COLLECTION !== "enabled") out.push("collection_switch_off");
  if (!c || c.approved !== true) out.push("consent_not_approved");
  if (!records.enabled(e || {})) out.push("inquiry_records_not_configured");
  return out;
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

function fingerprint(phone) {
  return crypto.createHash("sha256").update("inquiry:" + phone).digest("hex");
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

  // Bots: answer like a success; nothing is stored or sent. Logged (the
  // reason only), so a real lead dropped by mistake can be noticed.
  if (input.company || !(Number(input.elapsedMs) >= MIN_FILL_MS)) {
    log({ event: "inquiry", mode: "bot_not_stored", reason: input.company ? "hidden_field" : "too_fast", at: new Date().toISOString() });
    return http.json(200, { status: "accepted", leadId: "" });
  }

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

  // Consent: the current version, word for word.
  const consent = input.consent && typeof input.consent === "object" ? input.consent : {};
  const version = CONSENT.current;
  if (consent.agreed !== true || consent.version !== version || consent.text !== CONSENT.text(version)) {
    return http.json(400, { error: "consent_required" });
  }

  const e = env();
  const host = http.host(headers);
  const leadId = leadIdFor(submissionId);
  const now = new Date();
  const test = input.test === true;

  const gates = collectionGates(e, version, host);
  if (gates.length) {
    log({ event: "inquiry", leadId, mode: "dry_run", gates, test, at: now.toISOString() });
    if (PRODUCTION_HOSTS.test(host)) return http.json(503, { status: "collection_disabled" });
    const res = { status: "accepted", leadId, dryRun: true };
    await store.saveResult(submissionId, res);
    return http.json(200, res);
  }

  // Duplicates: the same submission (retry or double click reaching
  // another server instance) or the same phone within DUPLICATE_DAYS
  // is not stored again. The sheet is checked so this holds across
  // instances; if it can't be read, the in-memory check still applies.
  let found = { leadId: false, recentPhone: false };
  try { found = await (lookupImpl || records.lookup)(e, leadId, contact.phone, DUPLICATE_DAYS); }
  catch (err) { log({ event: "lookup_failed", leadId, error: err && err.message }); }
  if (found.leadId) {
    const res = { status: "accepted", leadId, dryRun: false };
    await store.saveResult(submissionId, res);
    return http.json(200, res);
  }
  if (found.recentPhone || await store.seenWithin(fingerprint(contact.phone), DUPLICATE_DAYS)) {
    log({ event: "inquiry", leadId, mode: "duplicate_not_stored", test, at: now.toISOString() });
    const res = { status: "duplicate", leadId, dryRun: false };
    await store.saveResult(submissionId, res);
    return http.json(200, res);
  }
  const duplicate = false;
  const attribution = cleanAttribution(input.attribution);
  const pageUrl = http.str(input.pageUrl, 500);
  const checkedAt = http.str(consent.checkedAt, 40);
  const tf = http.str(input.trustedformCertUrl, 200);

  // Which campaign would fit (recorded only). Distribution stays off:
  // the first-party consent fails delivery.liveGates().
  const ctx = { allowDemo: http.allowDemo(headers), counts: await countsFor(store, CAMPAIGNS.campaigns) };
  const campaign = engine.match(CAMPAIGNS.campaigns, answers, ctx);
  let distribution = "no_eligible_campaign";
  if (campaign) {
    const dg = delivery.liveGates({ campaign, consentVersion: version, env: e, host, store, recordsEnabled: true, test });
    distribution = dg.length ? "blocked: " + dg.join(" ") : "eligible";
    if (!dg.length) {
      // Unreachable while the consent is first-party only. Kept so an
      // approved attorney-sharing consent can enable it later.
      const lead = {
        lead: { id: leadId, submittedAt: now.toISOString(), test, source: "claim_calculator" },
        campaign: { key: campaign.id, campaignId: campaign.campaignId || "", sourceId: campaign.sourceId || "", subId: campaign.subId || "", advertiserId: campaign.advertiser.id },
        contact, answers,
        consent: { agreed: true, version, text: CONSENT.text(version), timestamp: checkedAt || now.toISOString(), pageUrl, trustedformCertUrl: TF_RE.test(tf) ? tf : "" },
        attribution,
      };
      const r = await delivery.send(campaign, delivery.mapFields(lead, (campaign.delivery || {}).fieldMap), e, leadId, fetchImpl);
      distribution = "sent: " + r.status + (r.reason ? " " + r.reason : "");
      if (r.status === "accepted") await store.countAccepted(campaign.id);
    }
  }

  const days = records.retentionDays(e);
  const row = {
    received_at: now.toISOString(), lead_id: leadId, status: duplicate ? "duplicate" : "new", test_lead: test ? "TEST" : "LIVE",
    first_name: contact.firstName, last_name: contact.lastName, phone: contact.phone, email: contact.email,
    accident_state: answers.state, accident_age: answers.accidentAge, fault: answers.fault, treatment: answers.treatment,
    represented: Q.representation(answers.attorney), accident_type: answers.accidentType,
    date_of_birth: answers.dob, claim_status: answers.claimStatus, accident_circumstance: answers.circumstance,
    accident_details: answers.circumstanceDetails, injured: answers.injured,
    attorney_answer: answers.attorney, attorney_search_intent: Q.searchIntent(answers.attorney),
    potential_legal_candidate: Q.classify(answers).qualified ? "yes" : "no", qualification_version: Q.VERSION,
    commercial_eligibility: elig.leadCategory(Q.classify(answers).qualified, answers.state),
    consent_version: version, consent_text: CONSENT.text(version), consent_scope: (CONSENT.get(version) || {}).scope || "first_party_calls_texts",
    consent_checked_at: /^\d{4}-\d{2}-\d{2}T/.test(checkedAt) ? checkedAt : now.toISOString(),
    submission_url: pageUrl, referrer: http.str(input.referrer, 300),
    trustedform_cert_url: TF_RE.test(tf) ? tf : "",
    eligible_campaign: campaign ? campaign.id : "", distribution,
    delete_after: new Date(now.getTime() + days * 86400000).toISOString().slice(0, 10),
  };
  records.ATTRIBUTION_KEYS.forEach((k) => { row[k] = attribution[k] || ""; });
  const sid = http.str(input.sessionId, 40);
  row.session_id = UUID_RE.test(sid) ? sid.toLowerCase() : "";
  const lp = http.str((input.attribution || {}).landing_page, 120);
  row.landing_page = /^\/[a-z0-9/_.-]{0,119}$/i.test(lp) ? lp : "";

  try {
    const out = await (appendImpl || records.append)(e, row);
    // Header status: logged only when something was written or is off.
    if (out && out.header && out.header !== "ok") log({ event: "sheet_header", leadId, result: out.header });
  } catch (err) {
    log({ event: "record_failed", leadId, error: err && err.message });
    return http.json(502, { status: "error", leadId });
  }
  await store.markSeen(fingerprint(contact.phone));
  log({ event: "inquiry", leadId, mode: "stored", status: row.status, eligible: row.eligible_campaign, distribution, test, at: now.toISOString() });

  const res = { status: duplicate ? "duplicate" : "accepted", leadId, dryRun: false };
  await store.saveResult(submissionId, res);
  return http.json(200, res);
};

exports._test = {
  validateContact, normPhone, leadIdFor, collectionGates,
  setFetch: (f) => { fetchImpl = f; },
  setEnv: (e) => { envOverride = e; },
  setAppend: (f) => { appendImpl = f; },
  setLookup: (f) => { lookupImpl = f; },
};
