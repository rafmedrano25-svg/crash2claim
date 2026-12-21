/**
 * Crash2Claim — /apply Payload Assembly
 * -----------------------------------------------------------------
 * Builds the JSON body sent to submit-story-application.js. Fully
 * independent from js/payload.js (the case-evaluation funnel's
 * payload builder) — different field names, different id scheme,
 * different destination. Reads attribution from the SAME
 * attribution.js module (unmodified, shared utility only) so
 * normal UTM/click-ID capture still works on this page.
 * -----------------------------------------------------------------
 */

/**
 * Non-PII applicant identifier. Same generation strategy as the
 * case-evaluation funnel's generateLeadId() (crypto.randomUUID with
 * safe fallbacks), but namespaced with an "APP-" prefix so a value
 * from this system can never be mistaken for a lead_id.
 * @returns {string}
 */
function generateApplicantId() {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return "APP-" + crypto.randomUUID();
    }
  } catch (e) {
    // fall through to fallback
  }
  try {
    if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
      var bytes = new Uint8Array(16);
      crypto.getRandomValues(bytes);
      var hex = Array.prototype.map
        .call(bytes, function (b) {
          return b.toString(16).padStart(2, "0");
        })
        .join("");
      return "APP-" + hex.slice(0, 8) + "-" + hex.slice(8, 12) + "-" + hex.slice(12, 16) + "-" + hex.slice(16, 20) + "-" + hex.slice(20, 32);
    }
  } catch (e2) {
    // fall through to fallback
  }
  return "APP-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 12);
}

/**
 * @param {Object} answers - STATE.answers from apply-app.js: the shared
 *   questionnaire answers keyed by question id (codes, see
 *   questionnaire.js) plus the story-only fields.
 * @param {string} applicantId
 * @param {boolean} isTest
 * @returns {Object}
 */
function buildApplicationPayload(answers, applicantId, isTest) {
  var attribution = (typeof getAttribution === "function") ? getAttribution() : {};
  var Q = (typeof C2C_Q !== "undefined") ? C2C_Q : (typeof require === "function" ? require("./questionnaire.js") : null);
  // The recruitment Sheet stores the answer LABELS the applicant chose
  // (and the state's full name), as it always has.
  function label(id) { return Q.labelFor(id, answers[id]) || ""; }

  return {
    applicant_id: applicantId,
    application_date: new Date().toISOString(),
    test_submission: !!isTest,

    source: attribution.utm_source || "direct",
    campaign: APPLY_CONFIG.CAMPAIGN_NAME,

    // Retired opening question; column kept, always blank.
    payment_intent: "",

    first_name: answers.firstName || "",
    last_name: answers.lastName || "",
    // Derived from the date of birth (under 18 never reaches submit).
    age_18_confirmation: answers.dob ? (Q.ageOn(answers.dob) >= 18 ? "Yes" : "No") : "",
    date_of_birth: answers.dob || "",
    state: label("state"),
    accident_timeframe: label("accidentAge"),
    // "<type> — <what happened>[. <details>]" keeps the story_summary
    // column filled for the team and the interview workflow.
    story_summary: storySummary({ type: label("accidentType"), circumstance: label("circumstance"), details: answers.circumstanceDetails }),
    situation_status: label("claimStatus"),
    // The attorney answer label; the server derives attorney_status and
    // attorney_search_intent from it.
    has_hired_attorney: label("attorney"),
    // Retired question (legal resources are offered only after
    // submission, separately). Column kept, always blank.
    interested_in_attorney: "",
    primary_fault: label("fault"),
    // Retired multi-select injury list; "injured" below replaces it.
    injuries: [],
    medical_treatment_timing: label("treatment"),
    had_car_insurance: "",
    accident_type: label("accidentType"),
    accident_circumstance: label("circumstance"),
    accident_details: String(answers.circumstanceDetails || "").trim().slice(0, 300),
    injured: label("injured"),
    on_camera_comfort: label("camera"),
    phone: answers.phone || "",
    email: answers.email || "",
    address: answers.address || "",

    // Initial status values — every new applicant starts here.
    applicant_status: "New",
    verification_status: "Not Requested",
    verification_type: "",
    verification_date: "",
    interview_status: "Not Scheduled",
    release_status: "Not Sent",
    payment_status: "Not Eligible Yet",
    content_status: "Not Started",
    episode_number: "",

    // Application Agreement (editorial consent): the one required
    // checkbox on the consent step, stored with the exact text and
    // version shown (the same agreement for every applicant).
    consent_given: !!answers.consent,
    consent_timestamp: answers.consent_timestamp || "",
    consent_disclosure_shown: APPLY_CONFIG.RECRUITMENT_CONSENT,
    consent_disclosure_version: APPLY_CONFIG.RECRUITMENT_CONSENT_VERSION,
    // No attorney-contact consent is ever collected in the application.
    attorney_contact_consent: "No",

    landing_page_url: (typeof window !== "undefined" && window.location) ? window.location.href : "",
    referrer: (typeof document !== "undefined" && document.referrer) ? document.referrer : "",

    utm_source: attribution.utm_source || "",
    utm_medium: attribution.utm_medium || "",
    utm_campaign: attribution.utm_campaign || "",
    utm_content: attribution.utm_content || "",
    utm_term: attribution.utm_term || "",
    subid: attribution.subid || "",
    subid2: attribution.subid2 || "",
    gclid: attribution.gclid || "",
    fbclid: attribution.fbclid || "",
    msclkid: attribution.msclkid || "",
    ttclid: attribution.ttclid || "",
    // Meta sub IDs (campaign, ad set, ad, placement, site source), the
    // ad click's entry page and the visit's first-party session ID
    // (attribution.js): appended Sheet columns, the join keys for
    // funnel events and future call-tracking records.
    sub1: attribution.sub1 || "",
    sub2: attribution.sub2 || "",
    sub3: attribution.sub3 || "",
    sub4: attribution.sub4 || "",
    sub5: attribution.sub5 || "",
    landing_page: attribution.landing_page || "",
    session_id: (typeof getSessionId === "function") ? getSessionId() : "",

    // TrustedForm certificate URL (best-effort, never blocking).
    trustedform_cert_url: answers.trustedform_cert_url || "",

    // Version of the "optional resources" notice shown on the consent
    // step ("" when it was not shown). potential_legal_candidate,
    // qualification_version, attorney_status and attorney_search_intent
    // are computed server-side, never sent.
    personalization_notice_version: answers.personalization_notice_version || "",
  };
}

function storySummary(p) {
  var parts = [p.type, p.circumstance].filter(Boolean).join(" — ");
  var details = String(p.details || "").trim();
  return details ? (parts ? parts + ". " : "") + details : parts;
}

/**
 * Sends the application payload to the recruitment Netlify Function.
 * Mirrors the case-evaluation funnel's resilient-submit pattern:
 * network/server failure never blocks the applicant from seeing the
 * final screen, it only sets a soft warning flag. Also surfaces the
 * server's duplicate-applicant flag (see submit-story-application.js)
 * so the UI can show the friendly "already submitted" message instead
 * of the normal thank-you copy, without writing a second Sheet row.
 * NEW — also surfaces usVerificationFailed: true (see
 * submit-story-application.js's runUsVerification()/exports.handler)
 * when the server's U.S. IP + U.S. phone verification gate rejected
 * the application before it ever reached Sheets/HOT LEAD/TrustedForm
 * Retain. Same shape as `duplicate`: a plain boolean flag read off an
 * otherwise-normal 200 response, nothing else is exposed.
 * @param {Object} payload
 * @returns {Promise<{ok: boolean, duplicate?: boolean, usVerificationFailed?: boolean}>}
 */
// Resolves to ok:true ONLY when the server answered 2xx with ok:true in
// its body (a saved, duplicate, dry-run or rejected-but-handled
// application). A network error, a timeout, a 5xx or an unreadable
// answer is ok:false, so the page never shows a confirmation for an
// application that wasn't stored.
function sendApplicationPayload(payload) {
  var ctrl = typeof AbortController === "function" ? new AbortController() : null;
  var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 30000) : null;
  return fetch(APPLY_CONFIG.WEBHOOK_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal: ctrl ? ctrl.signal : undefined,
  })
    .then(function (res) {
      return res
        .json()
        .catch(function () {
          return {};
        })
        .then(function (body) {
          if (timer) clearTimeout(timer);
          return {
            ok: res.ok && !!(body && body.ok === true),
            dryRun: !!(body && body.dryRun),
            duplicate: !!(body && body.duplicate),
            usVerificationFailed: !!(body && body.usVerificationFailed),
            error: (body && body.error) || "",
            legalToken: (body && typeof body.legal_token === "string" && body.legal_token) || "",
          };
        });
    })
    .catch(function () {
      if (timer) clearTimeout(timer);
      return { ok: false, duplicate: false, usVerificationFailed: false, error: "network" };
    });
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    generateApplicantId: generateApplicantId,
    buildApplicationPayload: buildApplicationPayload,
    storySummary: storySummary,
    sendApplicationPayload: sendApplicationPayload,
  };
}
