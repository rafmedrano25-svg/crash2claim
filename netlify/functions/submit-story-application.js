/**
 * Crash2Claim — Recruitment Application Submission Function
 * -----------------------------------------------------------------
 * Server-side ONLY. Handles /apply recruitment applications and
 * appends one row to a SEPARATE Google Sheet from the case-evaluation
 * lead funnel. Does not read from, write to, or otherwise touch
 * submit-lead.js or the case-evaluation Sheet in any way.
 *
 * Credentials come exclusively from Netlify environment variables:
 *   GOOGLE_SERVICE_ACCOUNT_EMAIL          (reused — same Google
 *                                          Cloud service account)
 *   GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY    (reused)
 *   RECRUITMENT_SHEET_ID                  (NEW — separate spreadsheet
 *                                          for recruitment applicants,
 *                                          distinct from GOOGLE_SHEET_ID)
 * Nothing here is hard-coded, and none of these values are ever
 * sent back to the browser. No npm dependencies — Node's built-in
 * `crypto` and the platform's global `fetch` only, same as
 * submit-lead.js.
 * -----------------------------------------------------------------
 */

const elig = require("./_legal/eligibility.js");
const records = require("./_claim/records.js");
const crypto = require("crypto");
// Shared answer options + potential_legal_candidate rules (also used
// by /apply in the browser). Recomputed here so the stored value never
// trusts the browser.
const Q = require("../../questionnaire.js");

const SHEETS_SCOPE = "https://www.googleapis.com/auth/spreadsheets";
const TOKEN_URL = "https://oauth2.googleapis.com/token";

// Hard ceiling on the outbound TrustedForm Retain request (see
// retainTrustedFormCertificate() below) — an ActiveProspect outage or
// slow response must never be able to meaningfully delay the
// applicant's Crash2Claim submission. Not a retry budget: on timeout
// the call is simply abandoned and logged, never retried.
const RETAIN_REQUEST_TIMEOUT_MS = 5000;

// Column order MUST match the header row in the RECRUITMENT Google
// Sheet exactly. This is a completely separate column set from
// submit-lead.js's COLUMNS array.
//
// NEW (this revision) — two columns added, at two insertion points,
// as part of the qualification-flow update (recency window tightened
// to 12 months, case-status-gated attorney-representation question
// added, liability question added). The live Sheet's header row needs
// new columns inserted at each of these exact positions (not appended
// at the end):
//   1. "has_hired_attorney" — inserted between "situation_status" and
//      "interested_in_attorney" (this is where the attorney-
//      representation question sits in the flow: right after case
//      status, before the attorney-interest question).
//   2. "primary_fault" — inserted between "interested_in_attorney" and
//      "lead_status" (this is where the liability question sits in
//      the flow: right after attorney-interest, before the
//      HOT LEAD-only medical questions).
// Every column at or after "has_hired_attorney" shifts by 1 position;
// every column at or after "primary_fault" shifts by 1 further
// position (net +2 for everything from "lead_status" onward). No
// other columns move. lead_status is computed server-side in
// computeLeadStatus() below and is never read from the client
// payload.
//
// (Earlier revisions — "payment_intent" between "campaign" and
// "first_name"; "lead_status"/"injuries"/"medical_treatment_timing"/
// "had_car_insurance" between "interested_in_attorney" and
// "on_camera_comfort"; "interested_in_attorney" itself; and
// "server_submission_id"/"server_received_at" appended at the very
// end — are unchanged here.)
const COLUMNS = [
  "applicant_id",
  "application_date",
  "test_submission_label",
  "source",
  "campaign",
  "payment_intent", // answer to "If your interview is published, what would you do with the $50?"
  "first_name",
  "age_18_confirmation",
  "state",
  "accident_timeframe",
  "story_summary",
  "situation_status",
  "has_hired_attorney", // NEW — "Yes" / "No" / "" (blank unless recency within 12mo + situation_status = Still ongoing)
  "interested_in_attorney", // "Yes" / "No" / "" (blank unless has_hired_attorney = No)
  "primary_fault", // NEW — "Other person" / "Me" / "Not sure" / "" (blank unless interested_in_attorney = Yes)
  "lead_status", // server-computed "HOT LEAD" or "" (see computeLeadStatus())
  "injuries", // HOT LEAD only, comma-separated; "" otherwise
  "medical_treatment_timing", // NEW — HOT LEAD only; "" otherwise
  "had_car_insurance", // its question was removed in a later revision (see the append-only block below) — always "" going forward; column kept in place, unshifted
  "on_camera_comfort",
  "phone",
  "email",
  "applicant_status",
  "verification_status",
  "verification_type",
  "verification_date",
  "interview_status",
  "release_status",
  "payment_status",
  "content_status",
  "episode_number",
  "consent_given",
  "consent_timestamp",
  "consent_disclosure_shown",
  "consent_disclosure_version",
  "landing_page_url",
  "referrer",
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_content",
  "utm_term",
  "subid",
  "subid2",
  "gclid",
  "fbclid",
  "msclkid",
  "ttclid",
  "server_submission_id", // server-generated, authoritative (client applicant_id can't be trusted alone)
  "server_received_at", // server clock timestamp, authoritative
  // NEW (this revision) — appended at the very end rather than
  // inserted mid-table, so every existing column above keeps its
  // exact letter/position. Safest option: no reordering, no shifting,
  // no risk of misaligning historical rows against the new header.
  "address", // NEW — collected on the contact/payment page (Q8)
  "attorney_contact_consent", // NEW — "Yes"/"No", from the new consent step; independent of and separate from consent_given (Application Agreement)
  // NEW (this revision) — the old "Are you 18 or older?" Yes/No click
  // was replaced by a date-of-birth question; age_18_confirmation
  // (its existing column, position unchanged) is still populated the
  // same way it always was, now derived from the DOB client-side. This
  // column holds the raw DOB itself ("YYYY-MM-DD") as an additional,
  // append-only field — same safe pattern as address/attorney_contact_consent
  // above, so nothing existing shifts.
  "date_of_birth",
  // The old "Did you have car insurance when the accident happened?"
  // HOT LEAD-only question was removed entirely as of this revision.
  // Its column, "had_car_insurance" (see its position further up this
  // array, between medical_treatment_timing and on_camera_comfort), is
  // intentionally left in place rather than removed — removing/shifting
  // it would misalign every column after it against historical Sheet
  // rows. It will simply always be blank in every row submitted from
  // here forward.
  // NEW (TrustedForm integration) — appended at the very end, same
  // append-only pattern as every column above. ActiveProspect
  // TrustedForm compliance certificate URL, captured client-side for
  // EVERY applicant (see apply-app.js/apply-payload.js) — blank if
  // TrustedForm never loaded or never populated in time. Retention of
  // the certificate (the billed TrustedForm operation) is a separate,
  // HOT-LEAD-gated server-side step performed further down in this
  // file (see retainTrustedFormCertificate()) — it does not change
  // what is written to this column; the raw cert URL is written here
  // regardless of whether retention succeeds, fails, or is skipped.
  "trustedform_cert_url",
  // NEW (U.S. applicant verification) — appended at the very end,
  // same append-only pattern as every column above. Populated by
  // runUsVerification() (see below) and ONLY ever written for rows
  // that actually reach appendRow() — an application that fails
  // verification returns before appendRow() is ever called, so these
  // four columns are always "US" / "US" / "TRUE" / "TRUE" for every
  // row that exists in this Sheet.
  "ip_country", // ISO 3166-1 alpha-2 country code IPinfo Lite resolved for the applicant's originating IP (e.g. "US") — UNCHANGED, still live at its original position; never touched by the privacy-check addition below.
  "phone_country", // "US" when the phone passed NANP structural validation, "" otherwise (see validateUsPhoneStructure()) — UNCHANGED
  "phone_valid", // "TRUE" / "FALSE" — result of validateUsPhoneStructure() — UNCHANGED
  "us_verification_passed", // "TRUE" / "FALSE" — the overall gate result (ip_country === "US" AND phone_valid) — UNCHANGED; note this predates the proxycheck.io privacy check below and reflects only the IP-country + phone legs, exactly as it always has.
  // NEW (VPN/proxy/Tor/hosting privacy check, simplified Sheet output) —
  // appended at the very end, same append-only pattern as every column
  // above. The underlying verification GATE (see runUsVerification()/
  // verifyNoPrivacyDetection() below) already requires US IP + no VPN/
  // proxy/Tor/hosting + valid US phone, ALL of which must pass before
  // any row is ever written — a failure at any stage returns before
  // appendRow() is ever called. Per-check detail columns (privacy_check_
  // passed/vpn_detected/proxy_detected/tor_detected/hosting_detected)
  // were considered and deliberately NOT added, since they would be
  // redundant (always TRUE/FALSE/FALSE/FALSE/FALSE for every row that
  // exists). This single column is the one explicit marker that a row
  // passed the COMPLETE gate, including the privacy check that
  // us_verification_passed above does not cover.
  "full_us_verification_passed", // "TRUE" for every row in this Sheet — only ever set once runUsVerification() (IP + privacy + phone, in that order) has fully passed.
  // NEW (mobile funnel revision) — appended at the very end, same
  // append-only pattern. Add these header names to the Sheet in this
  // order, right after full_us_verification_passed.
  "last_name", // first_name now holds the first name only
  "accident_type", // "Car accident", "Truck accident", ...
  "accident_circumstance", // "Rear-end collision", ... (replaces the free-text story box)
  "accident_details", // optional short note, only offered for "Other"
  "injured", // "Yes" / "No" / "Not sure"
  "potential_legal_candidate", // "Yes" / "No" — server-computed, internal marketing indicator, NOT a legal determination
  "qualification_version", // rules version used (questionnaire.js VERSION)
  "personalization_notice_version", // "pn-v2" ("pn-v1" before 2026-12-20) when the optional-resources notice was shown on the consent step, else ""
  // NEW (standardized questionnaire) — appended after
  // personalization_notice_version. has_hired_attorney keeps the
  // chosen answer label; these split it into two separate signals.
  "attorney_status", // "unrepresented" / "represented" / "settled" — server-derived
  "attorney_search_intent", // "looking" / "not_searching" / "switching" / "none" — server-derived
  "commercial_eligibility", // hot_lead_approved_state / hot_lead_outside_approved_states / hot_lead_state_config_unavailable / not_hot_lead — server-derived (_legal/eligibility.js, LEGAL_ALLOWED_STATES); internal routing indicator only
  // NEW (2026-12-21, paid-traffic attribution) — appended at the very end.
  // Filled in automatically on an existing Sheet by the header repair.
  "sub1", // Meta campaign ID
  "sub2", // Meta ad set ID
  "sub3", // Meta ad ID
  "sub4", // Meta placement
  "sub5", // Meta site source name
  "landing_page", // path the ad click arrived on (no query string)
  "session_id", // the visit's first-party UUID (attribution.js): joins funnel events and future call records
];

// The appended attribution columns: plain values only, length-capped,
// never an email address; session_id must be a UUID and landing_page a
// site path, otherwise blank.
const ATTR_EXTRA = { sub1: 1, sub2: 1, sub3: 1, sub4: 1, sub5: 1 };
function cleanExtra(key, value) {
  var v = typeof value === "string" ? value.trim() : "";
  if (key === "session_id") return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v) ? v.toLowerCase() : "";
  if (key === "landing_page") return /^\/[a-z0-9/_.-]{0,119}$/i.test(v) ? v : "";
  v = v.slice(0, 200);
  return v.indexOf("@") === -1 ? v : "";
}

// Deploy previews and local servers never write to the recruitment
// Sheet (so a test can never start the email / interview automation
// that watches it). They answer like a successful submission with
// dryRun: true. Whether this is a preview is decided by the deploy
// context the build recorded (_shared/deploy.js), so it no longer
// depends on the Host header Netlify passes to the function. The page
// also asks for a dry run when it is served from a preview address
// (preview_dry_run); that request can only skip a write, and is
// ignored on the production deploy.
// Set STORY_PREVIEW_WRITES=enabled on a preview to test real writes.
const deploy = require("./_shared/deploy.js");
function isPreviewDryRun(event, applicant) {
  if (process.env.STORY_PREVIEW_WRITES === "enabled") return false;
  var headers = (event && event.headers) || {};
  if (deploy.isPreview(headers)) return true;
  var production = deploy.context() === "production" || deploy.PRODUCTION_HOSTS.test(deploy.requestHost(headers));
  return !production && !!(applicant && applicant.preview_dry_run === true);
}

// Duplicate detection: the same normalized phone number received within
// DUPLICATE_DAYS (the same rule as Claim Check, claim-submit.js).
// Nothing else (email, name, date of birth, IP address, browser) makes
// an application a duplicate. Columns are resolved by COLUMNS index
// rather than hard-coded letters, so if a column is ever
// inserted/removed above, the check keeps reading the right ones.
const DUPLICATE_DAYS = 30;
const DUPLICATE_CHECK_COLUMNS = ["phone", "applicant_id", "server_received_at", "application_date"];

exports.handler = async function (event) {
  if (event.httpMethod !== "POST") {
    return jsonResponse(405, { ok: false, error: "method_not_allowed" });
  }

  var applicant;
  try {
    applicant = JSON.parse(event.body || "{}");
  } catch (e) {
    return jsonResponse(400, { ok: false, error: "invalid_json" });
  }
  if (!applicant || typeof applicant !== "object") {
    return jsonResponse(400, { ok: false, error: "invalid_payload" });
  }

  // Traceability: every log line and response includes applicant_id
  // (a random, non-PII identifier generated client-side — see
  // apply-payload.js's generateApplicantId()) so a failure can always
  // be matched back to the specific submission attempt. Never logs
  // the applicant's name, phone, email, or story text.
  var applicantIdForLogging = (applicant && applicant.applicant_id) || "(missing)";

  // Phone validation — independent of, and prior to, everything else
  // below (including the Google credential/env checks), so a malformed
  // submission is rejected immediately and never reaches Sheets at
  // all. Never relies on the client's own validation (apply-app.js):
  // re-normalizes the same way — strip non-digits, then drop a leading
  // US "1" only when exactly 11 digits remain — and independently
  // requires exactly 10 digits remain. This only confirms the number
  // has a valid 10-digit structure; it does not verify the number is
  // real, active, or belongs to the applicant.
  var normalizedPhone = normalizePhone(applicant.phone);
  if (normalizedPhone.length !== 10) {
    console.log("[submit-story-application] Rejected: invalid phone number after normalization. applicant_id=" + applicantIdForLogging);
    return jsonResponse(400, { ok: false, error: "invalid_phone" });
  }
  // The value written to the Sheet is always this normalized 10-digit
  // form — never whatever raw formatting the client sent — regardless
  // of what the client did or didn't normalize on its end.
  applicant.phone = normalizedPhone;

  if (isPreviewDryRun(event, applicant)) {
    console.log("[submit-story-application] Preview dry run: nothing verified or written. applicant_id=" + applicantIdForLogging);
    return jsonResponse(200, { ok: true, duplicate: false, dryRun: true, applicant_id: applicantIdForLogging, legal_token: legalTokenFor(applicant) });
  }

  // -----------------------------------------------------------------
  // U.S. applicant verification gate (see runUsVerification() and its
  // helpers further down this file). ALL THREE of the following must
  // pass, checked in this exact order (each is short-circuited by the
  // one before it — a failure at any stage skips the remaining
  // stages entirely):
  //   1. The request's originating IP resolves to country "US" via a
  //      server-side IPinfo Lite lookup (verifyUsIp()).
  //   2. That SAME originating IP is not positively identified by
  //      proxycheck.io's v3 API as a VPN, proxy, Tor exit node, or
  //      hosting/datacenter address (verifyNoPrivacyDetection()) — a
  //      second, independent server-side check layered on top of the
  //      IPinfo country check, not a replacement for it.
  //   3. The already-10-digit-normalized phone additionally passes
  //      full NANP structural validation (area code/exchange rules,
  //      not a known placeholder/fictional number).
  // This runs BEFORE the Google credential check, BEFORE any Sheets
  // access, BEFORE HOT LEAD classification, and BEFORE the TrustedForm
  // Retain call below — a failure at any stage returns immediately
  // with a single generic response and none of that downstream logic
  // ever runs. The applicant is never told which check failed, or
  // that a privacy/anonymizer check exists at all; only the technical
  // reason is logged server-side (see runUsVerification() and its
  // helpers) for diagnosis.
  // -----------------------------------------------------------------
  //
  // 2026-12-19 production fix (iPhone/Safari applicants in the U.S.
  // were rejected): the gate now REJECTS ONLY on a CONFIRMED non-U.S.
  // IP country. Missing/failed/inconclusive geolocation and VPN/proxy/
  // relay detections (e.g. iCloud Private Relay, carrier IPv6 or CGNAT)
  // no longer reject: they are recorded in the existing verification
  // columns (us_verification_passed / full_us_verification_passed =
  // "FALSE") for review, and eligibility comes from the questionnaire
  // (U.S. state) and the U.S. phone. An invalid phone is a fixable
  // field error (400 invalid_phone), never the eligibility rejection.
  var verification = await runUsVerification(applicant, event, normalizedPhone, applicantIdForLogging);
  if (!verification.passed && verification.reason === "invalid_phone") {
    return jsonResponse(400, { ok: false, error: "invalid_phone", applicant_id: applicantIdForLogging });
  }
  if (!verification.passed) {
    return jsonResponse(200, {
      ok: true,
      duplicate: false,
      usVerificationFailed: true,
      applicant_id: applicantIdForLogging,
    });
  }
  // Only reached when verification passed — these four values are
  // therefore always "US" / "US" / "TRUE" / "TRUE" for every row this
  // function ever writes (see the ip_country/phone_country/phone_valid/
  // us_verification_passed entries in COLUMNS above). Set directly on
  // `applicant` so buildRow()'s existing generic COLUMNS-driven mapping
  // (`applicant[key]`) picks them up with no special-casing needed,
  // same pattern already used for `applicant.phone` just above.
  applicant.ip_country = verification.ipCountry;
  applicant.phone_country = verification.phoneCountry;
  applicant.phone_valid = verification.phoneValid ? "TRUE" : "FALSE";
  applicant.us_verification_passed = verification.usIpConfirmed ? "TRUE" : "FALSE";
  // Single simplified marker for the COMPLETE gate (IP country + no
  // VPN/proxy/Tor/hosting + phone) — see the COLUMNS comment above.
  // Hardcoded "TRUE" is correct and intentional, same reasoning as
  // us_verification_passed above: this line is only ever reached after
  // runUsVerification() has already returned passed === true, so there
  // is no "FALSE" case for a row that exists in the Sheet at all.
  // (Since the 2026-12-19 fix rows can also be "FALSE": U.S. IP not
  // confirmed, or a VPN/proxy/relay was detected. Review those rows.)
  applicant.full_us_verification_passed = verification.usIpConfirmed && verification.privacyCheckPassed ? "TRUE" : "FALSE";

  var email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
  var privateKeyRaw = process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY;
  var sheetId = process.env.RECRUITMENT_SHEET_ID;

  if (!email || !privateKeyRaw || !sheetId) {
    console.error("[submit-story-application] Missing one or more required environment variables.");
    return jsonResponse(500, { ok: false, error: "server_not_configured" });
  }

  var privateKey = normalizePrivateKey(privateKeyRaw);
  if (privateKey.indexOf("BEGIN PRIVATE KEY") === -1 && privateKey.indexOf("BEGIN RSA PRIVATE KEY") === -1) {
    console.error("[submit-story-application] GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY does not look like a valid PEM key after normalization (no BEGIN marker found).");
    return jsonResponse(500, { ok: false, error: "private_key_malformed" });
  }

  // Server-authoritative submission ID + timestamp. The client already
  // sends applicant_id/application_date, but those are client-generated
  // and can't be fully trusted (clock skew, replay, tampering). These
  // two are stamped here, at write time, and are what should be treated
  // as the source of truth for "when was this really received."
  var serverSubmissionId = "SRV-" + crypto.randomUUID();
  var serverReceivedAt = new Date().toISOString();

  try {
    var accessToken = await getGoogleAccessToken(email, privateKey);
    var sheetTabName = await getFirstSheetTitle(sheetId, accessToken);

    // Duplicate check: same phone as a row received within
    // DUPLICATE_DAYS. Fails OPEN — if the check itself errors
    // (permissions, transient API issue, etc.) we log it and fall
    // through to a normal append rather than blocking a legitimate
    // applicant. An error is never reported as a duplicate.
    var isDuplicate = false;
    try {
      isDuplicate = await checkForDuplicate(sheetId, sheetTabName, accessToken, normalizedPhone, applicant.applicant_id);
    } catch (dupErr) {
      console.error("[submit-story-application] Duplicate check failed, proceeding as non-duplicate. applicant_id=" + applicantIdForLogging + " reason=" + (dupErr && dupErr.message));
    }

    // A retry of a submission that WAS saved (its response was lost, so
    // the page kept the same applicant_id and asked again): it is the
    // same application, not a second one. Nothing new is written; the
    // page gets the same success it would have had the first time.
    if (isDuplicate === "same_submission") {
      console.log("[submit-story-application] Retry of an already-saved submission, no row written. applicant_id=" + applicantIdForLogging);
      return jsonResponse(200, { ok: true, duplicate: false, alreadySaved: true, applicant_id: applicantIdForLogging, legal_token: legalTokenFor(applicant) });
    }

    if (isDuplicate) {
      console.log("[submit-story-application] Duplicate detected, no row written. matched_field=phone window_days=" + DUPLICATE_DAYS + " applicant_id=" + applicantIdForLogging);
      return jsonResponse(200, { ok: true, duplicate: true, applicant_id: applicantIdForLogging });
    }

    // Header row: fill in ONLY blank header cells (columns added at the
    // end of COLUMNS) when every existing header matches its expected
    // column; never overwrites, moves or renames a header, never touches
    // data rows, and never blocks the application (same safe repair as
    // the Claim Calculator sheet). Data is written by position either way.
    var headerStatus = await records.ensureHeader(accessToken, sheetId, sheetTabName, COLUMNS);
    if (headerStatus !== "ok") console.log("[submit-story-application] Sheet header: " + headerStatus + " applicant_id=" + applicantIdForLogging);

    var row = buildRow(applicant, serverSubmissionId, serverReceivedAt);
    await appendRow(sheetId, sheetTabName, accessToken, row);
    console.log("[submit-story-application] Application saved. applicant_id=" + applicantIdForLogging);

    // TrustedForm Retain — HOT LEAD only. lead_status here is
    // RECOMPUTED via the same authoritative computeLeadStatus()
    // already used in buildRow() above (never a client-supplied
    // value), and retention only runs when a certificate URL was
    // actually captured. This call is fully non-blocking: it's
    // awaited (so it completes before this function's execution
        // context can be frozen/recycled) but retainTrustedFormCertificate()

    // fully catches its own errors and never throws, so a Retain
    // failure can never change the response already determined above
    // (the applicant's row is already written by this point either way).
    var leadStatusForRetain = computeLeadStatus(applicant);
    if (leadStatusForRetain === "HOT LEAD" && applicant.trustedform_cert_url) {
      await retainTrustedFormCertificate(applicant.trustedform_cert_url, applicant, applicantIdForLogging);
    }

    return jsonResponse(200, { ok: true, duplicate: false, applicant_id: applicantIdForLogging, legal_token: legalTokenFor(applicant) });
  } catch (err) {
    console.error("[submit-story-application] Delivery failed. applicant_id=" + applicantIdForLogging + " reason=" + (err && err.message));
    return jsonResponse(502, { ok: false, error: "sheet_write_failed", applicant_id: applicantIdForLogging });
  }
};

// Digits only, then strip a leading US country code (1) so
// "+1 (512) 555-1234", "15125551234", and "512-555-1234" all
// normalize to the same 10-digit value for comparison.
function normalizePhone(phone) {
  var digits = String(phone || "").replace(/\D/g, "");
  if (digits.length === 11 && digits.charAt(0) === "1") {
    digits = digits.slice(1);
  }
  return digits;
}

// -----------------------------------------------------------------
// U.S. applicant verification — server-side ONLY (see the gate call
// site in exports.handler above, right after phone normalization).
//
// Three independent checks, ALL required, run in this order:
//   1. verifyUsIp()                  — originating IP resolves to "US"
//   2. verifyNoPrivacyDetection()    — that SAME IP is not a positively
//                                      identified VPN/proxy/Tor/hosting
//                                      address (proxycheck.io v3)
//   3. validateUsPhoneStructure()    — phone is structurally a valid
//                                      NANP/+1 number
//
// Each helper reports a FAILED check on any missing IP, missing
// IPINFO_TOKEN/PROXYCHECK_API_KEY, provider error/timeout or malformed
// response. Since the 2026-12-19 fix the GATE (runUsVerification())
// treats those as inconclusive and lets the applicant through: only a
// confirmed non-U.S. country rejects. Nothing here throws — every failure path returns a normal
// "not passed" result so the caller in exports.handler always gets a
// clean, awaitable answer.
// -----------------------------------------------------------------

// Hard ceiling on the outbound IPinfo Lite request, same philosophy
// as RETAIN_REQUEST_TIMEOUT_MS above — an IPinfo outage or slow
// response must never be able to meaningfully delay (or hang) an
// applicant's submission. No retry: on timeout the lookup is simply
// treated as failed (fails closed — see verifyUsIp() below).
var IPINFO_REQUEST_TIMEOUT_MS = 5000;

// Netlify's own documented source for the real client IP on a
// Function invocation: this header is set by Netlify's edge/proxy
// layer itself on every request that reaches a Function, reflecting
// the actual TCP connection IP — Netlify overwrites it regardless of
// what (if anything) a client sends claiming to be this header, so it
// cannot be spoofed by modifying the request. This is Netlify's own
// documented/recommended source of truth for this value.
//   Source: https://answers.netlify.com/t/is-the-client-ip-header-going-to-be-supported-long-term/11203
// x-forwarded-for is used only as a fallback if that header is ever
// unexpectedly absent. Its first entry is meant to be the original
// client, but — unlike the Netlify-owned header above — that chain
// can in principle be influenced before it reaches Netlify's edge, so
// it is intentionally the SECOND choice here, never the primary one.
// This function deliberately does NOT fall back to any other header
// (e.g. a bare "x-real-ip"), and does NOT trust anything that would
// resolve to Netlify's own server/edge IP rather than the applicant's.
function getClientIp(event) {
  var headers = (event && event.headers) || {};
  var direct = headers["x-nf-client-connection-ip"] || headers["X-NF-Client-Connection-IP"];
  if (direct && String(direct).trim()) return String(direct).trim();

  var xff = headers["x-forwarded-for"] || headers["X-Forwarded-For"];
  if (xff) {
    var first = String(xff).split(",")[0].trim();
    if (first) return first;
  }
  return "";
}

// IPinfo Lite (https://ipinfo.io/developers/lite-api) — the free,
// country-level tier of IPinfo's API. Queried directly against the
// specific applicant IP determined by getClientIp() above (never the
// "/lite/me" self-lookup shortcut, which would resolve to Netlify's
// own outbound IP rather than the applicant's). IPINFO_TOKEN is read
// exclusively from the Netlify environment (process.env) and is never
// included in any response body, log line, or the data written to
// the Sheet.
//
// SCOPE NOTE: IPinfo Lite provides country-level geolocation and
// basic ASN/organization info only — it does NOT detect VPNs,
// proxies, hosting/datacenter IPs, or other anonymization services,
// and this function makes no such claim. It is intentionally kept as
// a single, isolated "does this IP resolve to US?" check. VPN/proxy/
// Tor/hosting detection is layered in as a separate, independent
// check — see verifyNoPrivacyDetection() below — without this
// function or its own contract changing at all.
async function verifyUsIp(ip, applicantIdForLogging) {
  if (!ip) {
    console.error("[submit-story-application] US verification: no client IP could be determined. applicant_id=" + applicantIdForLogging);
    return { passed: false, countryCode: "" };
  }

  var token = process.env.IPINFO_TOKEN;
  if (!token) {
    console.error("[submit-story-application] US verification: IPINFO_TOKEN is not configured. applicant_id=" + applicantIdForLogging);
    return { passed: false, countryCode: "" };
  }

  try {
    var url = "https://api.ipinfo.io/lite/" + encodeURIComponent(ip) + "?token=" + encodeURIComponent(token);
    var res = await fetch(url, {
      // No retry — an IPinfo outage or slow response must never be
      // able to meaningfully delay the applicant. On timeout this
      // simply fails closed, same as every other failure path below.
      signal: AbortSignal.timeout(IPINFO_REQUEST_TIMEOUT_MS),
    });

    if (!res.ok) {
      console.error("[submit-story-application] US verification: IPinfo request failed. applicant_id=" + applicantIdForLogging + " http_status=" + res.status);
      return { passed: false, countryCode: "" };
    }

    var data = await res.json();
    var countryCode = data && typeof data.country_code === "string" ? data.country_code.trim().toUpperCase() : "";
    if (!countryCode) {
      console.error("[submit-story-application] US verification: IPinfo response missing/malformed country_code. applicant_id=" + applicantIdForLogging);
      return { passed: false, countryCode: "" };
    }

    // conclusive: a country was actually determined. Every other path
    // in this function returns without it (inconclusive), and the gate
    // lets inconclusive lookups through (see runUsVerification()).
    return { passed: isUsCountry(countryCode), countryCode: countryCode, conclusive: true };
  } catch (err) {
    var reason = err && err.name === "TimeoutError" ? "timed_out_after_" + IPINFO_REQUEST_TIMEOUT_MS + "ms" : (err && err.message) || "unknown_error";
    console.error("[submit-story-application] US verification: IPinfo request threw or returned an unparseable response. applicant_id=" + applicantIdForLogging + " reason=" + reason);
    return { passed: false, countryCode: "" };
  }
}

// IP lookups give Puerto Rico its own country code; it is a U.S. location.
function isUsCountry(code) { return code === "US" || code === "PR"; }

// Known non-dialable / placeholder patterns — rejected even when they
// would otherwise pass the structural NANP checks in
// validateUsPhoneStructure() below. Covers the all-same-digit block
// (0000000000 ... 9999999999), the two obvious sequential runs, and
// NANPA's own reserved fictional-use block (555-0100 through
// 555-0199), which is set aside specifically so it is never assigned
// to a real subscriber and is the standard placeholder number used in
// film/TV/fiction.
function isPlaceholderUsPhoneNumber(digits10) {
  if (/^(\d)\1{9}$/.test(digits10)) return true; // all 10 digits identical
  if (digits10 === "1234567890" || digits10 === "0123456789" || digits10 === "9876543210") return true;
  var exchange = digits10.slice(3, 6);
  var line = digits10.slice(6, 10);
  if (exchange === "555" && line.charAt(0) === "0" && line.charAt(1) === "1") return true; // 555-01XX reserved fictional block
  return false;
}

// Structural NANP validation only — confirms the already-normalized
// 10-digit value is SHAPED like a valid U.S./+1 number: exactly 10
// digits, a valid area-code structure, a valid exchange-code
// structure, and not a known fictional/placeholder pattern. This does
// NOT verify the number is currently assigned, active, or actually
// owned/controlled by the applicant — confirming that would require a
// paid carrier-lookup API (e.g. Twilio Lookup), which is explicitly
// out of scope for this integration.
function validateUsPhoneStructure(digits10) {
  if (!/^[0-9]{10}$/.test(String(digits10 || ""))) return false;

  var areaCode = digits10.slice(0, 3);
  var exchange = digits10.slice(3, 6);

  // NANP area code: first digit must be 2-9 (never 0 or 1), and the
  // second+third digits can't both be "1" (an "N11" area code is
  // reserved for service codes like 411/611/911 and never assigned as
  // a real geographic area code).
  if (areaCode.charAt(0) < "2") return false;
  if (areaCode.charAt(1) === "1" && areaCode.charAt(2) === "1") return false;

  // NANP exchange code: same first-digit rule and N11 restriction.
  if (exchange.charAt(0) < "2") return false;
  if (exchange.charAt(1) === "1" && exchange.charAt(2) === "1") return false;

  if (isPlaceholderUsPhoneNumber(digits10)) return false;

  return true;
}

// Hard ceiling on the outbound proxycheck.io request, same philosophy
// as IPINFO_REQUEST_TIMEOUT_MS/RETAIN_REQUEST_TIMEOUT_MS above — a
// proxycheck.io outage or slow response must never be able to
// meaningfully delay (or hang) an applicant's submission. No retry: on
// timeout the lookup is simply treated as failed (fails closed — see
// verifyNoPrivacyDetection() below).
var PROXYCHECK_REQUEST_TIMEOUT_MS = 5000;

// proxycheck.io v3 API (https://proxycheck.io/api/#introduction_v3) —
// queried directly against the SAME applicant IP already determined by
// getClientIp() (never a separately-determined IP). Detects VPN,
// proxy, Tor exit node, and hosting/datacenter traffic using the
// documented v3 `detections` object, which — as of the stable v3
// release — returns real booleans (not the old v2 "yes"/"no" strings)
// for each category. This is a second, independent server-side check
// layered on top of (not a replacement for) the IPinfo Lite country
// check above — see verifyUsIp()'s SCOPE NOTE.
//
// PROXYCHECK_API_KEY is read exclusively from the Netlify environment
// (process.env) and is never included in any response body, log line,
// or the data written to the Sheet.
//
// Endpoint and response shape confirmed directly against the live,
// current v3 API (not assumed from older v2 documentation or
// third-party examples):
//   GET https://proxycheck.io/v3/<ip>?key=<PROXYCHECK_API_KEY>
// Live response shape:
//   {
//     "status": "ok",
//     "<ip>": {
//       "network": {...}, "location": {...}, "device_estimate": {...},
//       "detections": {
//         "proxy": false, "vpn": false, "compromised": false,
//         "scraper": false, "tor": false, "hosting": false,
//         "anonymous": false, "risk": 0, "confidence": 100,
//         "first_seen": null, "last_seen": null, "times_seen": null
//       },
//       "detection_history": null, "attack_history": null,
//       "operator": null, "last_updated": "..."
//     },
//     "query_time": 5
//   }
// Per proxycheck.io's own documented v3 status/HTTP-code contract:
// "ok" and "warning" both carry a fully-populated result at HTTP 200
// and are treated as valid data here; "denied" (HTTP 429/401/403 —
// rate-limited, bad key, or blocked) and "error" (HTTP 400 —
// malformed request) both mean no reliable detection data was
// returned and are treated as a FAILED (fail-closed) check, exactly
// like any other error path below. res.ok (a non-2xx status) already
// catches every "denied"/"error" case, since proxycheck.io's v3 API
// (unlike v2) returns real HTTP status codes for those rather than
// hiding them inside a 200 response body.
//
// BLOCKING RULE: an applicant is rejected only when proxycheck.io
// POSITIVELY identifies (detections.<field> === true) the IP as a
// VPN, a proxy, a Tor exit node, or hosting/datacenter
// infrastructure — the four fields the current v3 API documents as
// reliable positive-detection booleans, and the same four this
// project's Google Sheet records (see COLUMNS above). Ordinary
// residential/business/wireless IPs, and IPs proxycheck.io simply has
// no data on, always pass this check. `compromised` and `scraper` are
// separate v3 detection categories and are intentionally NOT used for
// blocking here — they fall outside "VPN/proxy/Tor/anonymizer" as
// scoped for this task, and using them would risk blocking ordinary
// traffic proxycheck.io merely suspects of unrelated abuse.
//
// SCOPE NOTE (VPN/proxy limitation, same posture as verifyUsIp()
// above): proxycheck.io's positive detections reflect what it has
// observed and catalogued — like any such provider, it cannot
// guarantee detection of every VPN/proxy/Tor/anonymizer service in
// existence, only the ones in its database. This function makes no
// stronger claim than that.
async function verifyNoPrivacyDetection(ip, applicantIdForLogging) {
  var failedResult = { passed: false, vpn: false, proxy: false, tor: false, hosting: false };

  if (!ip) {
    console.error("[submit-story-application] Privacy check: no client IP could be determined. applicant_id=" + applicantIdForLogging);
    return failedResult;
  }

  var apiKey = process.env.PROXYCHECK_API_KEY;
  if (!apiKey) {
    console.error("[submit-story-application] Privacy check: PROXYCHECK_API_KEY is not configured. applicant_id=" + applicantIdForLogging);
    return failedResult;
  }

  try {
    var url = "https://proxycheck.io/v3/" + encodeURIComponent(ip) + "?key=" + encodeURIComponent(apiKey);
    var res = await fetch(url, {
      // No retry — a proxycheck.io outage or slow response must never
      // be able to meaningfully delay the applicant. On timeout this
      // simply fails closed, same as every other failure path below.
      signal: AbortSignal.timeout(PROXYCHECK_REQUEST_TIMEOUT_MS),
    });

    if (!res.ok) {
      console.error("[submit-story-application] Privacy check: proxycheck.io request failed. applicant_id=" + applicantIdForLogging + " http_status=" + res.status);
      return failedResult;
    }

    var data = await res.json();
    if (!data || (data.status !== "ok" && data.status !== "warning")) {
      console.error("[submit-story-application] Privacy check: proxycheck.io returned a non-ok status. applicant_id=" + applicantIdForLogging + " status=" + (data && data.status));
      return failedResult;
    }

    // The result is keyed by the IP; proxycheck.io may normalize the
    // key (e.g. IPv6 compression/case), so fall back to the only entry
    // that carries a detections object.
    var ipResult = data[ip];
    if (!ipResult || !ipResult.detections) {
      var keys = Object.keys(data).filter(function (k) { return data[k] && typeof data[k] === "object" && data[k].detections; });
      if (keys.length === 1) ipResult = data[keys[0]];
    }
    var detections = ipResult && ipResult.detections;
    if (
      !detections ||
      typeof detections.vpn !== "boolean" ||
      typeof detections.proxy !== "boolean" ||
      typeof detections.tor !== "boolean" ||
      typeof detections.hosting !== "boolean"
    ) {
      console.error("[submit-story-application] Privacy check: proxycheck.io response missing/malformed detections object. applicant_id=" + applicantIdForLogging);
      return failedResult;
    }

    var vpn = detections.vpn === true;
    var proxy = detections.proxy === true;
    var tor = detections.tor === true;
    var hosting = detections.hosting === true;

    return { passed: !vpn && !proxy && !tor && !hosting, vpn: vpn, proxy: proxy, tor: tor, hosting: hosting };
  } catch (err) {
    var reason = err && err.name === "TimeoutError" ? "timed_out_after_" + PROXYCHECK_REQUEST_TIMEOUT_MS + "ms" : (err && err.message) || "unknown_error";
    console.error("[submit-story-application] Privacy check: proxycheck.io request threw or returned an unparseable response. applicant_id=" + applicantIdForLogging + " reason=" + reason);
    return failedResult;
  }
}

// The single combined gate called from exports.handler. Runs the
// three checks in the required order — US IP, then privacy/VPN
// check, then phone — short-circuiting at the first failure (each
// stage only runs once the ones before it have passed), exactly per
// the requested architecture. Returns everything needed to populate
// the five append-only Sheet columns (ip_country/phone_country/
// phone_valid/us_verification_passed/full_us_verification_passed —
// the caller only writes those when `passed` is true, see the gate
// call site above) plus the per-check privacy detail (privacyCheckPassed/
// vpnDetected/proxyDetected/torDetected/hostingDetected) used only for
// the log line below and by direct callers/tests — those detail flags
// are intentionally NOT persisted to the Sheet as their own columns
// (see the COLUMNS comment above), since they'd be redundant: a row
// only ever exists here once every one of them is already known-good.
async function runUsVerification(applicant, event, normalizedPhone, applicantIdForLogging) {
  // Policy (2026-12-19 production fix; replaces the earlier fail-closed
  // gate that rejected U.S. applicants whose lookups were inconclusive
  // or who browse through iCloud Private Relay / a VPN):
  //   1. Phone first: an invalid U.S. number is a field error the
  //      applicant can fix (reason "invalid_phone"), not a rejection.
  //   2. IP country: reject ONLY when IPinfo positively resolves the
  //      IP to a country other than "US". No IP, no token, timeout,
  //      HTTP error or missing country = inconclusive = allowed.
  //   3. Privacy check (proxycheck.io): recorded, never rejects.
  //      iCloud Private Relay, VPNs and some carrier networks are
  //      detected as proxies/VPNs while the person is in the U.S.
  // Eligibility is then validated by the questionnaire (U.S. state,
  // age) and the U.S. phone. Rows that weren't fully confirmed are
  // marked us_verification_passed / full_us_verification_passed
  // "FALSE" for review.
  var phoneValid = validateUsPhoneStructure(normalizedPhone);
  if (!phoneValid) {
    console.log("[submit-story-application] Invalid U.S. phone number (field error, not an eligibility rejection). applicant_id=" + applicantIdForLogging);
    return { passed: false, reason: "invalid_phone", ipCountry: "", phoneCountry: "", phoneValid: false, usIpConfirmed: false, privacyCheckPassed: false };
  }

  var ip = getClientIp(event);
  var ipResult = await verifyUsIp(ip, applicantIdForLogging);
  if (ipResult.conclusive === true && !isUsCountry(ipResult.countryCode)) {
    console.log(
      "[submit-story-application] US verification FAILED: IP confirmed outside the U.S. — application not submitted downstream (no Sheets write, no HOT LEAD, no TrustedForm Retain). applicant_id=" + applicantIdForLogging +
      " ip_country=" + ipResult.countryCode
    );
    return { passed: false, reason: "non_us_ip", ipCountry: ipResult.countryCode, phoneCountry: "US", phoneValid: true, usIpConfirmed: false, privacyCheckPassed: false };
  }

  var privacyResult = await verifyNoPrivacyDetection(ip, applicantIdForLogging);
  var usIpConfirmed = ipResult.conclusive === true && isUsCountry(ipResult.countryCode);
  if (!usIpConfirmed || !privacyResult.passed) {
    console.log(
      "[submit-story-application] US verification inconclusive — allowed, flagged for review. applicant_id=" + applicantIdForLogging +
      " ip_country=" + (ipResult.countryCode || "(undetermined)") +
      " privacy_check_passed=" + privacyResult.passed +
      " vpn_detected=" + privacyResult.vpn + " proxy_detected=" + privacyResult.proxy +
      " tor_detected=" + privacyResult.tor + " hosting_detected=" + privacyResult.hosting
    );
  }
  return {
    passed: true,
    reason: "",
    ipCountry: ipResult.countryCode || "",
    phoneCountry: "US",
    phoneValid: true,
    usIpConfirmed: usIpConfirmed,
    privacyCheckPassed: privacyResult.passed,
    vpnDetected: privacyResult.vpn,
    proxyDetected: privacyResult.proxy,
    torDetected: privacyResult.tor,
    hostingDetected: privacyResult.hosting,
  };
}

function columnIndexToLetter(index) {
  var letter = "";
  var n = index + 1;
  while (n > 0) {
    var rem = (n - 1) % 26;
    letter = String.fromCharCode(65 + rem) + letter;
    n = Math.floor((n - 1) / 26);
  }
  return letter;
}

// Reads the phone, applicant ID and received-date columns (row 2
// onward, skipping the header) in one batchGet and looks for the
// incoming normalized phone. Returns
//   "same_submission"  a row has this phone AND this request's own
//                      applicant_id: a retry of a saved submission
//   true               another application has this phone and was
//                      received within DUPLICATE_DAYS
//   false              no match, or only older ones
// A matching row with no readable date is not counted as a duplicate:
// an extra row can be cleaned up, a lost applicant can't.
async function checkForDuplicate(sheetId, sheetTabName, accessToken, normalizedPhone, applicantId, now) {
  if (!normalizedPhone) return false;

  // Raw values: a date cell arrives as its serial number whatever the
  // column's display format is.
  var url =
    "https://sheets.googleapis.com/v4/spreadsheets/" +
    sheetId +
    "/values:batchGet?valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=SERIAL_NUMBER" +
    DUPLICATE_CHECK_COLUMNS.map(function (key) {
      var letter = columnIndexToLetter(COLUMNS.indexOf(key));
      return "&ranges=" + encodeURIComponent(sheetTabName + "!" + letter + "2:" + letter);
    }).join("");

  var res = await fetch(url, { headers: { Authorization: "Bearer " + accessToken } });
  if (!res.ok) {
    throw new Error("duplicate_check_read_failed_" + res.status);
  }
  var data = await res.json();
  var valueRanges = (data && data.valueRanges) || [];
  var phones = flattenColumn(valueRanges[0]);
  var ids = flattenColumn(valueRanges[1]);
  var received = flattenColumn(valueRanges[2]);
  var applied = flattenColumn(valueRanges[3]);

  var since = (now || Date.now()) - DUPLICATE_DAYS * 86400000;
  var recent = false;
  for (var i = 0; i < phones.length; i++) {
    if (normalizePhone(phones[i]) !== normalizedPhone) continue;
    if (applicantId && String(ids[i] || "") === String(applicantId)) return "same_submission";
    // server_received_at is the server's own clock; application_date
    // (the browser's) is only for old rows without it.
    var at = sheetTimeMs(received[i]);
    if (isNaN(at)) at = sheetTimeMs(applied[i]);
    if (at >= since) recent = true;
  }
  return recent;
}

// A date cell as epoch milliseconds, or NaN. Handles the serial number
// Sheets stores for "MM/DD/YYYY h:mm AM/PM" (formatEasternTimestamp),
// the same text if the cell was kept as text, and ISO 8601.
function sheetTimeMs(value) {
  if (typeof value === "number") return value > 0 ? easternWallToMs((value - 25569) * 86400000) : NaN;
  var text = String(value || "").trim();
  var m = /^(\d{1,2})\/(\d{1,2})\/(\d{4}),? (\d{1,2}):(\d{2})(?::\d{2})? ?([AP])M$/i.exec(text);
  if (m) return easternWallToMs(Date.UTC(+m[3], +m[1] - 1, +m[2], (+m[4] % 12) + (/p/i.test(m[6]) ? 12 : 0), +m[5]));
  return /^\d{4}-\d{2}-\d{2}T/.test(text) ? Date.parse(text) : NaN;
}

// Eastern wall-clock time (given as if it were UTC) to epoch ms.
function easternWallToMs(wall) {
  var p = {};
  new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York", hourCycle: "h23",
    year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric",
  }).formatToParts(new Date(wall)).forEach(function (x) { p[x.type] = +x.value; });
  var shown = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return wall + (Math.floor(wall / 1000) * 1000 - shown);
}

function flattenColumn(valueRange) {
  var rows = (valueRange && valueRange.values) || [];
  return rows.map(function (r) {
    return (r && r[0]) || "";
  });
}

// HOT LEAD (authoritative definition) = ALL of the following:
//   1. Age: age_18_confirmation is exactly "Yes". Verified HERE,
//      server-side, independently of client-side routing — a
//      manipulated/direct payload that satisfies every other
//      condition below but is under 18 (or omits/falsifies this
//      field) must never receive HOT LEAD. This is the
//      authoritative/source-of-truth check; the client-side age gate
//      in apply-app.js (which stops an underage applicant before they
//      can even reach the later questions) is a UX convenience only
//      and is never trusted on its own.
//   2. Recency: accident_timeframe is "Within the last 6 months" OR
//      "Within the last year" (a 12-month window — "Over a year ago"
//      never qualifies).
//   3. Case status: situation_status is exactly "Still ongoing" (only
//      "Settled" disqualifies). "Not sure" was removed as a case-
//      status answer as of this revision — SITUATION_OPTIONS in
//      apply-app.js now offers only "Settled"/"Still ongoing", so the
//      client can no longer send "Not sure" — but this check still
//      rejects it (or any other value) too, same defense-in-depth
//      posture as the liability check below, so a manipulated/replayed
//      payload with a stale "Not sure" value is never accepted.
//   4. Attorney representation: has_hired_attorney is "No".
//   5. Attorney intent: interested_in_attorney is "Yes".
//   6. Liability: primary_fault is exactly "Other person" — "Me"
//      disqualifies. The client's LIABILITY_OPTIONS no longer offers
//      "Not sure" as of an earlier revision, but this check still
//      rejects it (or any other value) too, same as it always has —
//      nothing here assumes the client only ever sends one of two
//      values.
// Medical answers (injuries / medical_treatment_timing /
// had_car_insurance) and the on-camera-comfort answer are pure data
// collection and never participate in this calculation, so a HOT LEAD
// stays a HOT LEAD regardless of what they answer there. Computed
// here, server-side, at submission time — a lead_status value is
// never read from the client payload, so there is nothing for a
// tampered/spoofed browser value to override. Every other applicant
// gets "" (never "Cold Lead", "Not Qualified", or any other label).
// RETIRED (mobile funnel revision): the application no longer asks
// "interested in an attorney?" and the answer labels changed, so this
// can no longer return "HOT LEAD" for new rows (lead_status stays
// blank, and the HOT-LEAD-only TrustedForm Retain call does not run).
// Kept unchanged so historical behavior is documented and the column
// stays in place. potential_legal_candidate replaces it.
function computeLeadStatus(applicant) {
  var isAdult = applicant.age_18_confirmation === "Yes";
  var recentEnough = applicant.accident_timeframe === "Within the last 6 months" || applicant.accident_timeframe === "Within the last year";
  var qualifyingStatus = applicant.situation_status === "Still ongoing";
  var noAttorney = applicant.has_hired_attorney === "No";
  var wantsAttorney = applicant.interested_in_attorney === "Yes";
  var otherPersonAtFault = applicant.primary_fault === "Other person";
  return isAdult && recentEnough && qualifyingStatus && noAttorney && wantsAttorney && otherPersonAtFault ? "HOT LEAD" : "";
}

// -----------------------------------------------------------------
// TrustedForm Retain (ActiveProspect) — server-side ONLY, HOT LEAD-only.
//
// Called from the handler above only when computeLeadStatus() (this
// exact function, never a client-supplied value) returns "HOT LEAD"
// AND a non-blank trustedform_cert_url was captured. Fully
// non-blocking by design: every failure path below only logs — it
// never throws out of this function, so it can never turn an
// otherwise-successful application submission into an error response,
// and it never affects what was already written to the Sheet.
//
// API surface used (ActiveProspect TrustedForm Certificate API v4.0 —
// "Run Certificate Operations"):
//   Endpoint: POST <trustedform_cert_url> (the full certificate URL
//     captured client-side, e.g. https://cert.trustedform.com/<cert_id>
//     — this API is invoked by POSTing directly to that URL, there is
//     no separate/different endpoint to construct).
//   Headers: Content-Type: application/json, Accept: application/json,
//     Api-Version: 4.0 (explicitly forced to the current v4.0 schema
//     regardless of the account's dashboard-configured default),
//     Authorization: HTTP Basic — username "API" (ignored by
//     ActiveProspect, any value works), password = TRUSTEDFORM_API_KEY.
//   Body: { retain: { reference, vendor }, match_lead: { email, phone } }
//     — match_lead is REQUIRED whenever retain is requested per
//     ActiveProspect's own docs ("The match_lead operation is required
//     when running the retain operation"), so this is always included,
//     never optional, whenever this function runs.
//   Success: HTTP 200 with a JSON body containing a top-level `outcome`
//     ("success"/"failure"/"error" — best-practice signal for whether
//     to treat the lead as valid; a "failure" on match_lead does NOT
//     un-retain the certificate, per ActiveProspect: "The result of the
//     match_lead operation does not impact the behavior of the retain
//     operation"), plus `retain.results` (expires_at, masked_cert_url,
//     previously_retained) and `match_lead.result` (email_match,
//     phone_match, success).
//   Errors: 400 (malformed cert id/body), 401 (bad API key), 402
//     (account inactive/out of funds), 403 (operation unavailable on
//     this plan — Retain requires Self-Service plan or higher), 404
//     (certificate expired or not found), 405 (sandboxed certificate —
//     cannot be claimed), 422 (certificate claimed too many times).
//   Source (fetched directly, current as of this integration):
//     https://developers.activeprospect.com/api-reference/claims_api-v4.yaml
//     https://developers.activeprospect.com/api-reference/certificate-url/run-certificate-operations
//     https://support.activeprospect.com/hc/en-us/articles/44098371450388-Retain-API-Operation
//     https://support.activeprospect.com/hc/en-us/articles/44098159891860-Certificate-API-Version-4-0
async function retainTrustedFormCertificate(certUrl, applicant, applicantIdForLogging) {
  var apiKey = process.env.TRUSTEDFORM_API_KEY;
  if (!apiKey) {
    console.error("[submit-story-application] TrustedForm Retain skipped: TRUSTEDFORM_API_KEY is not configured. applicant_id=" + applicantIdForLogging);
    return;
  }
  // match_lead requires email and/or phone. Both are always-required
  // fields earlier in the application flow, so in practice both should
  // always be present by the time this runs — this check is a
  // defensive guard, not an expected path.
  if (!applicant.email && !applicant.phone) {
    console.error("[submit-story-application] TrustedForm Retain skipped: match_lead requires email and/or phone, both missing. applicant_id=" + applicantIdForLogging);
    return;
  }

  var matchLead = {};
  if (applicant.email) matchLead.email = applicant.email;
  if (applicant.phone) matchLead.phone = applicant.phone;

  var requestBody = {
    retain: {
      reference: applicant.applicant_id || applicantIdForLogging,
      vendor: "Crash2Claim",
    },
    match_lead: matchLead,
  };

  try {
    var res = await fetch(certUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Accept": "application/json",
        "Api-Version": "4.0",
        "Authorization": "Basic " + Buffer.from("API:" + apiKey).toString("base64"),
      },
      body: JSON.stringify(requestBody),
      // Aborts the request if ActiveProspect hasn't responded within
      // RETAIN_REQUEST_TIMEOUT_MS. No retry — the catch block below
      // just logs and returns, exactly like any other Retain failure.
      signal: AbortSignal.timeout(RETAIN_REQUEST_TIMEOUT_MS),
    });

    var responseText = await res.text();
    var parsed = null;
    try {
      parsed = JSON.parse(responseText);
    } catch (parseErr) {
      parsed = null;
    }

    if (!res.ok) {
      console.error(
        "[submit-story-application] TrustedForm Retain failed. applicant_id=" + applicantIdForLogging +
        " http_status=" + res.status +
        " outcome=" + (parsed && parsed.outcome) +
        " reason=" + (parsed && parsed.reason) +
        " raw=" + responseText.slice(0, 300)
      );
      return;
    }

    var retainResults = parsed && parsed.retain && parsed.retain.results;
    var matchLeadResult = parsed && parsed.match_lead && parsed.match_lead.result;
    console.log(
      "[submit-story-application] TrustedForm Retain succeeded. applicant_id=" + applicantIdForLogging +
      " outcome=" + (parsed && parsed.outcome) +
      " previously_retained=" + (retainResults && retainResults.previously_retained) +
      " expires_at=" + (retainResults && retainResults.expires_at) +
      " match_lead_success=" + (matchLeadResult && matchLeadResult.success)
    );
  } catch (err) {
    // AbortSignal.timeout() rejects with a DOMException named
    // "TimeoutError" — distinguished here only so the log line clearly
    // says "timed out" rather than the generic message below. Both
    // branches behave identically otherwise: log only, return, never
    // throw, never retry, never touch the applicant's response.
    if (err && err.name === "TimeoutError") {
      console.error("[submit-story-application] TrustedForm Retain timed out after " + RETAIN_REQUEST_TIMEOUT_MS + "ms. applicant_id=" + applicantIdForLogging);
    } else {
      console.error("[submit-story-application] TrustedForm Retain request threw. applicant_id=" + applicantIdForLogging + " reason=" + (err && err.message));
    }
  }
}

// Formats a raw ISO 8601 UTC timestamp (e.g. "2026-08-23T11:25:36.069Z")
// as "MM/DD/YYYY h:mm AM/PM" in America/New_York local time, for the
// "server_received_at" Sheet column only. Uses Intl.DateTimeFormat's
// IANA timezone support so EST/EDT (daylight saving) is handled
// automatically — no hardcoded UTC offset. Seconds/milliseconds are
// dropped intentionally (not part of the requested display format).
// This only changes what's WRITTEN to the sheet; the raw ISO value
// (serverReceivedAt, generated in the handler) is left untouched and
// is still what's passed around internally.
function formatEasternTimestamp(isoString) {
  var date = new Date(isoString);
  var parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    month: "2-digit",
    day: "2-digit",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).formatToParts(date);
  var map = {};
  parts.forEach(function (p) {
    map[p.type] = p.value;
  });
  return map.month + "/" + map.day + "/" + map.year + " " + map.hour + ":" + map.minute + " " + map.dayPeriod;
}

// potential_legal_candidate (authoritative): 18+ from the DOB, accident
// within two years, claim still ongoing, explicitly injured, not
// currently represented. Unknown/blank/"Not sure" never qualifies.
// Rules live in questionnaire.js (shared with the Claim Calculator).
// A preliminary marketing indicator only: it does not mean the
// applicant wants legal help.
function legalAnswers(applicant) {
  return {
    dob: applicant.date_of_birth,
    state: applicant.state,
    accidentAge: applicant.accident_timeframe,
    claimStatus: applicant.situation_status,
    injured: applicant.injured,
    attorney: applicant.has_hired_attorney,
    fault: applicant.primary_fault,
    treatment: applicant.medical_treatment_timing,
  };
}
// Signed proof, for legal-route.js, that THIS saved application is a
// hot lead in a state that may be offered the call ("" otherwise;
// _legal/eligibility.js canOffer). Issued only
// after the row is written (or on a preview dry run, where nothing is
// written anywhere). Carries no personal data: source, state code,
// the applicant reference and an expiry.
function legalTokenFor(applicant) {
  if (!computeLegalCandidate(applicant) || !elig.canOffer(applicant.state)) return "";
  return elig.issueToken({ source: "c2c_story_referral", state: applicant.state, ref: applicant.applicant_id });
}

function computeLegalCandidate(applicant) {
  return Q.classify(legalAnswers(applicant)).qualified;
}

function buildRow(applicant, serverSubmissionId, serverReceivedAt) {
  return COLUMNS.map(function (key) {
    if (key === "test_submission_label") {
      return applicant.test_submission ? "TEST" : "LIVE";
    }
    if (key === "server_submission_id") return serverSubmissionId;
    if (key === "server_received_at") return formatEasternTimestamp(serverReceivedAt);
    if (key === "lead_status") return computeLeadStatus(applicant);
    if (key === "potential_legal_candidate") return computeLegalCandidate(applicant) ? "Yes" : "No";
    if (key === "qualification_version") return Q.VERSION;
    if (key === "attorney_status") return Q.representation(applicant.has_hired_attorney);
    if (key === "attorney_search_intent") return Q.searchIntent(applicant.has_hired_attorney);
    if (key === "commercial_eligibility") return elig.leadCategory(computeLegalCandidate(applicant), applicant.state);
    if (ATTR_EXTRA[key] || key === "session_id" || key === "landing_page") return cleanExtra(key, applicant[key]);
    var value = applicant[key];
    if (Array.isArray(value)) return value.join(", ");
    if (value === undefined || value === null) return "";
    return String(value);
  });
}

function base64url(input) {
  return Buffer.from(input).toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
}

// Same private-key normalization as submit-lead.js — handles the
// realistic variations a service-account key can arrive in via a
// Netlify environment variable. Safe no-op on an already-clean key.
function normalizePrivateKey(raw) {
  var key = String(raw || "").trim();

  if ((key.charAt(0) === '"' && key.charAt(key.length - 1) === '"') ||
      (key.charAt(0) === "'" && key.charAt(key.length - 1) === "'")) {
    key = key.slice(1, -1);
  }

  key = key.replace(/\\n/g, "\n");
  key = key.replace(/\r\n/g, "\n").replace(/\r/g, "\n");

  key = key.trim();
  if (key.charAt(key.length - 1) !== "\n") {
    key += "\n";
  }
  return key;
}

async function getGoogleAccessToken(clientEmail, privateKey) {
  var nowSeconds = Math.floor(Date.now() / 1000);
  var header = { alg: "RS256", typ: "JWT" };
  var claims = {
    iss: clientEmail,
    scope: SHEETS_SCOPE,
    aud: TOKEN_URL,
    iat: nowSeconds,
    exp: nowSeconds + 3600,
  };

  var unsigned = base64url(JSON.stringify(header)) + "." + base64url(JSON.stringify(claims));

  var signature;
  try {
    var signer = crypto.createSign("RSA-SHA256");
    signer.update(unsigned);
    signer.end();
    signature = signer
      .sign(privateKey)
      .toString("base64")
      .replace(/=+$/, "")
      .replace(/\+/g, "-")
      .replace(/\//g, "_");
  } catch (signErr) {
    throw new Error("jwt_signing_failed: " + (signErr && signErr.message));
  }

  var assertion = unsigned + "." + signature;

  var body = new URLSearchParams({
    grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
    assertion: assertion,
  });

  var res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });

  if (!res.ok) {
    var detail = "error=non_json_response";
    try {
      var rawBody = await res.text();
      try {
        var parsedBody = JSON.parse(rawBody);
        var googleErrorCode = (parsedBody && parsedBody.error) || "";
        var googleErrorDescription = (parsedBody && parsedBody.error_description) || "";
        if (googleErrorCode || googleErrorDescription) {
          detail = "error=" + (googleErrorCode || "unknown") + (googleErrorDescription ? " description=" + googleErrorDescription : "");
        }
      } catch (parseErr) {
        detail = "error=non_json_response";
      }
    } catch (readErr) {
      detail = "error=body_read_failed";
    }

    throw new Error("token_request_failed_" + res.status + " " + detail);
  }
  var data = await res.json();
  if (!data.access_token) {
    throw new Error("token_missing_in_response");
  }
  return data.access_token;
}

async function getFirstSheetTitle(sheetId, accessToken) {
  var url =
    "https://sheets.googleapis.com/v4/spreadsheets/" +
    sheetId +
    "?fields=" +
    encodeURIComponent("sheets.properties.title");

  var res = await fetch(url, {
    headers: { Authorization: "Bearer " + accessToken },
  });
  if (!res.ok) {
    throw new Error("sheet_metadata_failed_" + res.status);
  }
  var data = await res.json();
  var title = data && data.sheets && data.sheets[0] && data.sheets[0].properties && data.sheets[0].properties.title;
  if (!title) {
    throw new Error("sheet_tab_not_found");
  }
  return title;
}

// The row is written with USER_ENTERED (so dates stay real dates), which
// also makes Sheets turn a long run of digits into a number and keep
// only 15 of them: Meta's 16-20 digit campaign / ad set / ad IDs would be
// saved wrong. It would also run a value starting with = + - @ as a
// formula. A leading apostrophe stores those as the plain text they are
// (Sheets does not show it or return it).
function sheetText(value) {
  return /^(\d{12,}$|[=+\-@])/.test(value) ? "'" + value : value;
}

async function appendRow(sheetId, sheetTabName, accessToken, row) {
  var range = encodeURIComponent(sheetTabName + "!A1");
  var url =
    "https://sheets.googleapis.com/v4/spreadsheets/" +
    sheetId +
    "/values/" +
    range +
    ":append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS";

  var res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: "Bearer " + accessToken,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ values: [row.map(sheetText)] }),
  });

  if (!res.ok) {
    var text = await res.text();
    throw new Error("sheets_append_failed_" + res.status + ": " + text.slice(0, 300));
  }
}

function jsonResponse(statusCode, bodyObj) {
  return {
    statusCode: statusCode,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(bodyObj),
  };
}

// Test-only export surface (mirrors the pattern used in config-apply.js
// and apply-payload.js). Netlify only ever calls exports.handler at
// runtime — these extra exports just let the pure normalization /
// duplicate-matching logic be unit-tested directly.
if (typeof module !== "undefined" && module.exports) {
  module.exports.normalizePhone = normalizePhone;
  module.exports.columnIndexToLetter = columnIndexToLetter;
  module.exports.checkForDuplicate = checkForDuplicate;
  module.exports.sheetTimeMs = sheetTimeMs;
  module.exports.sheetText = sheetText;
  module.exports.runUsVerification = runUsVerification;
  module.exports.validateUsPhoneStructure = validateUsPhoneStructure;
  module.exports.computeLeadStatus = computeLeadStatus;
  module.exports.COLUMNS = COLUMNS;
  module.exports.formatEasternTimestamp = formatEasternTimestamp;
  module.exports.buildRow = buildRow;
  module.exports.computeLegalCandidate = computeLegalCandidate;
  module.exports.legalTokenFor = legalTokenFor;
  module.exports.isPreviewDryRun = isPreviewDryRun;
  module.exports.retainTrustedFormCertificate = retainTrustedFormCertificate;
  module.exports.getClientIp = getClientIp;
  module.exports.verifyUsIp = verifyUsIp;
  module.exports.verifyNoPrivacyDetection = verifyNoPrivacyDetection;
  module.exports.isPlaceholderUsPhoneNumber = isPlaceholderUsPhoneNumber;
  module.exports.validateUsPhoneStructure = validateUsPhoneStructure;
  module.exports.runUsVerification = runUsVerification;
}
