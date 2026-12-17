/**
 * Crash2Claim — /apply Recruitment Application Flow
 * -----------------------------------------------------------------
 * Fully independent from js/app.js (the case-evaluation funnel's
 * flow controller). Different STATE shape, different questions,
 * different submission target, different Sheet.
 *
 * Entered via the STATIC "Start Your Application" button in
 * apply.html's hero (id="startApplyBtn"). Mobile-first: one question
 * per screen (name and contact details are grouped), large stacked
 * answer cards that advance on tap, a coral progress bar and a Back
 * button that keeps every answer.
 *
 * Question order (currentSequence()):
 *   begin (Let's Begin, or the paid-campaign opening question)
 *   accident type, name, date of birth, state, when, claim status,
 *   what happened, fault, injured, medical treatment, attorney
 *   (the last accident question), on-camera comfort, contact,
 *   consent + submit.
 *
 * Answer options and the internal potential_legal_candidate rules
 * live in legal-qualification.js (shared with the server). The
 * optional legal-assistance offer appears only AFTER a successful
 * submission, never changes the application, and is controlled by
 * legal-funnel.config.js (off on crash2claim.com until approved).
 * -----------------------------------------------------------------
 */
(function () {
  "use strict";

  var applyRoot = document.getElementById("applyRoot");
  var QUAL = window.C2C_LEGAL_QUAL;
  var LF = window.C2C_LEGAL_FUNNEL;

  // Paid-incentive campaign applicants (display only). Incentive terms
  // stay visible to applicants who arrived from a paid campaign; the
  // general public sees the same flow without promotional $50 copy.
  // A visit counts as campaign traffic when the entry URL carries
  // ?incentive=1, a paid-ad click ID (fbclid, gclid, ttclid, msclkid),
  // a paid-social utm_source, or a paid utm_medium. Remembered for the
  // browser session. Does not change any answer, field or payload.
  // What this applicant was shown at the opening step (defaults to the
  // campaign version if, unexpectedly, it was never set).
  function incentiveShown() { return STATE.answers.incentive_terms_shown !== false; }
  function isIncentiveApplicant() {
    var KEY = "c2c_incentive";
    try { if (sessionStorage.getItem(KEY) === "1") return true; } catch (e) {}
    var a = {};
    try { a = JSON.parse(sessionStorage.getItem("c2c_attribution") || "{}") || {}; } catch (e) {}
    var q = new URLSearchParams(window.location.search);
    function v(k) { return String(q.get(k) || a[k] || "").toLowerCase(); }
    var yes = q.get("incentive") === "1" ||
      !!(v("fbclid") || v("gclid") || v("ttclid") || v("msclkid")) ||
      /^(facebook|fb|instagram|ig|meta|tiktok)$/.test(v("utm_source")) ||
      /(paid|cpc|ppc)/.test(v("utm_medium"));
    if (yes) { try { sessionStorage.setItem(KEY, "1"); } catch (e) {} }
    return yes;
  }

  var params = new URLSearchParams(window.location.search);
  var isTestMode = params.get("test") === "1";

  var NEW_YORK = "New York";

  // Opening question for paid-campaign applicants (unchanged).
  var PAYMENT_INTENT_OPTIONS = [
    { label: "Take my family to lunch", icon: "meal" },
    { label: "Pay a bill", icon: "bill" },
    { label: "Go shopping", icon: "shopping" },
    { label: "Save it", icon: "piggy" },
  ];

  var ICONS = {
    meal: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" width="28" height="28" aria-hidden="true"><path d="M6 3v4M8 3v4M10 3v4M8 7v12"/><path d="M16 3c1.5 0 2.5 1.8 2.5 4S17.5 11 16 11v8"/></svg>',
    bill: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" width="28" height="28" aria-hidden="true"><path d="M6 2h12v18l-2-1.5-2 1.5-2-1.5-2 1.5-2-1.5-2 1.5V2z"/><path d="M9 7h6M9 10.5h6M9 14h4"/></svg>',
    shopping: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" width="28" height="28" aria-hidden="true"><path d="M6 8h12l-1 12H7L6 8z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/></svg>',
    piggy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" width="28" height="28" aria-hidden="true"><path d="M4 12a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1a2 2 0 0 1-2 2h-1v3h-3v-2H9v2H6v-3a6 6 0 0 1-2-3z"/><circle cx="9" cy="9" r="0.6" fill="currentColor" stroke="none"/><path d="M11 6V4"/></svg>',
    back: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5M11 18l-6-6 6-6"/></svg>',
    chev: '<svg class="apply-opt-chev" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>',
    check: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9.5"/><path d="M8 12.3l2.7 2.7L16 9.6"/></svg>',
    down: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>',
  };

  // Single-choice questions. `field` is the answer/Sheet field; the
  // options come from legal-qualification.js (on_camera_comfort keeps
  // its existing Yes/No). `sensitive` masks the answer in TrustedForm
  // session replay.
  var CHOICES = {
    accidentType: { field: "accident_type", q: "What type of accident were you involved in?" },
    timeframe: { field: "accident_timeframe", q: "When did the accident happen?" },
    claimStatus: { field: "situation_status", q: "What's the status of your claim?" },
    circumstance: { field: "accident_circumstance", q: "Which best describes what happened?" },
    fault: { field: "primary_fault", q: "Who was at fault for the accident?" },
    injured: { field: "injured", q: "Were you injured in the accident?", sensitive: true },
    treatment: { field: "medical_treatment_timing", q: "Did you receive medical treatment?", sensitive: true },
    attorney: { field: "has_hired_attorney", q: "Do you currently have an attorney for this accident?" },
    camera: { field: "on_camera_comfort", q: "Are you comfortable being on camera for a short recorded interview?", options: [["yes", "Yes"], ["no", "No"]] },
  };
  function choiceOptions(key) {
    var c = CHOICES[key];
    return c.options || (QUAL && QUAL.OPTIONS[c.field]) || [];
  }

  var STATE = {
    // 0 = nothing rendered (static hero button starts flow)
    // -1 = age-gate stop (under 18)
    // -2 = New York stop
    // 1..N = steps of currentSequence()
    // N+1 = thank-you / duplicate screen
    step: 0,
    isSubmitting: false,
    hasSubmitted: false,
    isDuplicate: false,
    usVerificationFailed: false,
    applicantId: null,
    webhookWarning: false,
    offer: null, // campaign returned by legal-route when the optional offer is shown
    offerState: "", // "" | "shown" | "declined"
    answers: {
      incentive_terms_shown: null,
      payment_intent: "",
      accident_type: "",
      first_name: "",
      last_name: "",
      is_18: null,
      date_of_birth: "", // "YYYY-MM-DD"
      state: "",
      accident_timeframe: "",
      situation_status: "",
      accident_circumstance: "",
      accident_details: "", // optional, only offered for "Other"
      primary_fault: "",
      injured: "",
      medical_treatment_timing: "",
      has_hired_attorney: "",
      on_camera_comfort: "",
      phone: "",
      email: "",
      address: "",
      consent: false,
      consent_timestamp: "",
      attorney_contact_consent: null,
      personalization_notice_version: "",
      trustedform_cert_url: "",
    },
  };

  // -----------------------------------------------------------------
  // TrustedForm (ActiveProspect) — Round 7 architecture.
  //
  // Loads ONCE, for EVERY applicant, but NOT at page load. Per this
  // round's requirement, Session Replay must never capture the
  // recruitment landing page or the preliminary "How do you want to
  // spend your $50?" (payment-intent) question — only the actual
  // application questions starting at the accident-type question. So
  // initTrustedForm() is called exactly once, from inside
  // bindBegin()'s click handler below, at the moment the
  // applicant advances PAST the payment-intent question — before
  // STATE.step is advanced and before render() draws the first
  // accident question. It is NOT called on DOMContentLoaded, NOT called when
  // the static "Start Your Application" hero button is clicked, and
  // NOT called merely because the payment-intent question is on
  // screen — only when the applicant answers it and moves on.
  //
  // Not gated by HOT LEAD status either way. Auto-Retain is disabled
  // for this account, so loading the SDK broadly here has no
  // per-record billing effect — billing only happens via the
  // explicit, HOT-LEAD-gated server-side Retain API call in
  // netlify/functions/submit-story-application.js. The HOT LEAD path
  // no longer matches the current questions, so Retain does not run.
  // Every applicant's certificate URL is still captured and sent to
  // the Sheet (blank if unavailable).
  //
  // The TrustedForm Certify Web SDK requires a <form> element to exist
  // in the DOM BEFORE the SDK script loads — a documented hard
  // prerequisite ("If the form is injected into the page code after
  // the TrustedForm Certify Web SDK starts, the hidden field will not
  // be appended to the form." —
  // https://developers.activeprospect.com/pages/trustedform/implementing-trustedform-certify).
  // #applyRoot's contents are replaced wholesale on every step
  // transition (see render()'s innerHTML assignment), so this form —
  // and the SDK's auto-created hidden xxTrustedFormCertUrl field —
  // must live OUTSIDE #applyRoot, appended directly to document.body,
  // so it survives for the entire session regardless of step.
  // -----------------------------------------------------------------
  var tfHiddenForm = null;
  // True only once the SDK <script> has actually been inserted into
  // the page. Used at submission time to decide whether it's even
  // worth polling for the hidden field — if insertion failed for some
  // reason (see the try/catch in initTrustedForm() below), there is
  // nothing to wait for, so submission stays fully synchronous exactly
  // as it was before this integration.
  var tfScriptLoadAttempted = false;

  // Bounded fallback for the readiness gate below. initTrustedForm()
  // only INSERTS the SDK <script> synchronously — the SDK itself is
  // fetched and executed asynchronously by the browser — so the exact
  // moment "recording has begun" cannot be observed directly with a
  // public API. The best available proxy is the script element's own
  // load/error event (i.e. the browser finished fetching and running
  // it). This fallback exists so an ad blocker, network failure, or
  // ActiveProspect outage — cases where neither event may ever fire —
  // can never permanently trap the applicant on the payment-intent
  // question: after this many ms with no load/error, initialization
  // is treated as "as ready as it's going to get" and the flow
  // continues anyway (matching this integration's existing philosophy
  // elsewhere — see waitForTrustedFormCertUrl()'s own bounded poll —
  // of never letting TrustedForm block submission).
  var TF_INIT_FALLBACK_MS = 1500;

  // onReady is called EXACTLY ONCE: as soon as the SDK script reports
  // load or error, or after TF_INIT_FALLBACK_MS if neither ever fires.
  // Callers must not render/enable anything that should be part of
  // the TrustedForm-recorded session until onReady runs.
  function initTrustedForm(onReady) {
    var ready = typeof onReady === "function" ? onReady : function () {};

    // One-time guard. The call site (bindBegin(), below) is
    // itself guarded against re-firing while a call is in flight, but
    // this still matters for real: the applicant can navigate Back to
    // the payment-intent question and answer it again, which re-runs
    // bindBegin() and calls initTrustedForm() a second time.
    // That must never create a second hidden form/second SDK <script>
    // insertion (which would risk a second certificate) — and since
    // the SDK is already loaded (or already given up via fallback)
    // from the first pass, there is nothing left to wait for, so
    // readiness is reported immediately.
    if (tfHiddenForm) {
      ready();
      return;
    }

    tfHiddenForm = document.createElement("form");
    tfHiddenForm.id = "tfHiddenForm";
    tfHiddenForm.setAttribute("aria-hidden", "true");
    tfHiddenForm.style.display = "none";
    document.body.appendChild(tfHiddenForm);

    // "offer" is the highest-level consent-tagging role — it should be
    // the element that completely captures the area where consent (and
    // its requirements) is given. #applyRoot is the one element in this
    // flow that persists across every step (only its children are
    // replaced — see render()), so it's the correct, re-render-proof
    // place for this tag, per ActiveProspect's consent-tagging guidance:
    // https://developers.activeprospect.com/pages/trustedform/consent-tagging
    if (applyRoot) {
      applyRoot.setAttribute("data-tf-element-role", "offer");
    }

    // The SDK must load AFTER tfHiddenForm exists (see prerequisite
    // note above). Configuration is the exact production values
    // already confirmed for this account — hardcoded here directly
    // rather than read from config-apply.js (which stays fully
    // untouched by this integration):
    //   field                = xxTrustedFormCertUrl
    //   use_tagged_consent   = true
    //   sandbox              = OFF (the parameter is simply omitted —
    //                          per ActiveProspect's docs, sandbox mode
    //                          is only enabled by explicitly adding
    //                          "&sandbox=" + sandbox to the URL)
    // The "&l=" cache-busting parameter (current timestamp + random)
    // preserves ActiveProspect's standard cache-busting behavior, so
    // the script is always fetched fresh rather than served from a
    // stale browser cache.
    var tfField = "xxTrustedFormCertUrl";
    var tfScriptSrc =
      (document.location.protocol === "https:" ? "https" : "http") +
      "://api.trustedform.com/trustedform.js" +
      "?field=" + encodeURIComponent(tfField) +
      "&use_tagged_consent=true" +
      "&l=" + new Date().getTime() + Math.random();

    try {
      var tf = document.createElement("script");
      tf.type = "text/javascript";
      tf.async = true;
      tf.src = tfScriptSrc;

      // Fire `ready` exactly once, however initialization resolves:
      // the script loaded, the script errored (blocked by an ad
      // blocker, 404, network failure — ActiveProspect being down
      // must never trap the applicant), or the bounded fallback timer
      // above elapses because neither event ever fired at all (some
      // blockers silently drop the request without ever erroring).
      var settled = false;
      var fallbackTimer = null;
      var settle = function () {
        if (settled) return;
        settled = true;
        if (fallbackTimer) clearTimeout(fallbackTimer);
        ready();
      };
      tf.onload = settle;
      tf.onerror = settle;
      fallbackTimer = setTimeout(settle, TF_INIT_FALLBACK_MS);

      var firstScript = document.getElementsByTagName("script")[0];
      if (firstScript && firstScript.parentNode) {
        firstScript.parentNode.insertBefore(tf, firstScript);
      } else {
        document.head.appendChild(tf);
      }
      tfScriptLoadAttempted = true;
    } catch (e) {
      console.warn("[apply] TrustedForm: failed to insert SDK script:", e);
      // Insertion itself failed synchronously — there is nothing to
      // wait for, so report ready immediately rather than stalling
      // the applicant for the full fallback window.
      ready();
    }
  }

  // Reads the SDK-populated hidden field. The SDK assigns its OWN
  // auto-suffixed id (e.g. "xxTrustedFormCertUrl_0") but always keeps
  // the fixed `name` "xxTrustedFormCertUrl" (matching the Web SDK's
  // `field` config param), so this reads by NAME, never by id.
  function readTrustedFormCertUrl() {
    try {
      var els = document.getElementsByName("xxTrustedFormCertUrl");
      if (els && els.length > 0 && els[0].value) {
        return els[0].value;
      }
    } catch (e) {
      // no-op — TrustedForm capture is always non-blocking
    }
    return "";
  }

  // Bounded poll used only at final submission, in case the SDK
  // hasn't finished creating/populating the field yet (slow network,
  // ad blocker delay, etc). Resolves with "" — never rejects — once
  // maxAttempts is reached, so a TrustedForm delay or failure can
  // never prevent an applicant from submitting their application.
  function waitForTrustedFormCertUrl(maxAttempts, intervalMs) {
    return new Promise(function (resolve) {
      var attempts = 0;
      (function poll() {
        var val = readTrustedFormCertUrl();
        if (val || attempts >= maxAttempts) {
          resolve(val || "");
          return;
        }
        attempts++;
        setTimeout(poll, intervalMs);
      })();
    });
  }

  // -----------------------------------------------------------------
  // Sequence
  // -----------------------------------------------------------------
  var SEQUENCE = [
    "begin", "accidentType", "name", "dob", "state", "timeframe", "claimStatus",
    "circumstance", "fault", "injured", "treatment", "attorney",
    "camera", "contact", "consent",
  ];
  function currentSequence() { return SEQUENCE; }
  function getTotalSteps() { return SEQUENCE.length; }
  function keyAt(step) { return SEQUENCE[step - 1]; }

  // The organic "Let's Begin" screen is not a question, so it is not
  // counted; the paid-campaign opening question is.
  function questionCount() { return incentiveShown() ? SEQUENCE.length : SEQUENCE.length - 1; }
  function questionNumber(step) { return incentiveShown() ? step : step - 1; }

  // -----------------------------------------------------------------
  // First-party funnel events (never sent to Google or Meta)
  // -----------------------------------------------------------------
  function sendEvent(name, extra) {
    if (!LF || typeof fetch !== "function") return;
    var body = {
      event: name,
      test: isTestMode,
      page: "apply",
      source: LF.sources.story,
      applicant_id: STATE.applicantId || "",
      attribution: (typeof getAttribution === "function") ? getAttribution() : {},
      referrer_host: (function () { try { return document.referrer ? new URL(document.referrer).host : ""; } catch (e) { return ""; } })(),
    };
    Object.keys(extra || {}).forEach(function (k) { body[k] = extra[k]; });
    try {
      fetch(LF.eventsEndpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), keepalive: true }).catch(function () {});
    } catch (e) {}
  }

  document.addEventListener("DOMContentLoaded", function () {
    if (typeof captureAttribution === "function") {
      captureAttribution();
    }
    if (isTestMode) {
      var banner = document.getElementById("applyTestBanner");
      if (banner) banner.style.display = "block";
    }
    // TrustedForm starts only when the applicant leaves the opening
    // step (see bindBegin()), never on page load.
    bindStaticHeroButton();
    render();
  });

  var applicationStartTracked = false;
  function bindStaticHeroButton() {
    var btn = document.getElementById("startApplyBtn");
    if (!btn) return;
    btn.addEventListener("click", function () {
      document.body.classList.add("app-mode");
      // Analytics (analytics.js allowlist): no answers, ever.
      if (!applicationStartTracked) {
        applicationStartTracked = true;
        if (typeof window.C2C_TRACK === "function") window.C2C_TRACK("application_start", {});
        sendEvent("story_application_started");
      }
      STATE.step = 1;
      render();
      scrollToTop();
    });
  }

  function progressHeaderHtml(step) {
    var key = keyAt(step);
    if (key === "begin" && !incentiveShown()) return "";
    var n = questionNumber(step), total = questionCount();
    var pct = Math.round((n / total) * 100);
    var back = step > 1
      ? '<button type="button" class="apply-top-back" id="stepBack" aria-label="Back">' + ICONS.back + "</button>"
      : '<span class="apply-top-back" aria-hidden="true"></span>';
    return (
      '<div class="apply-app-header">' +
      '<div class="apply-top">' + back +
      '<p class="apply-stepinfo">Question ' + n + " of " + total + "<b>" + pct + "%</b></p></div>" +
      '<div class="apply-bar" role="progressbar" aria-label="Application progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + pct + '"><span style="width:' + pct + '%"></span></div>' +
      "</div>"
    );
  }

  function render() {
    if (!applyRoot) return;
    if (STATE.step === 0) { applyRoot.innerHTML = ""; return; }
    if (STATE.step === -1) { applyRoot.innerHTML = ageGateStopTemplate(); scrollToTopIfAppMode(); return; }
    if (STATE.step === -2) { applyRoot.innerHTML = newYorkStopTemplate(); scrollToTopIfAppMode(); return; }
    if (STATE.step >= 1 && STATE.step <= getTotalSteps()) {
      applyRoot.innerHTML = progressHeaderHtml(STATE.step) + stepTemplate(STATE.step);
      bindStepEvents(STATE.step);
      bindBack();
      scrollToTopIfAppMode();
      focusFirstField(STATE.step);
      return;
    }
    if (STATE.step === getTotalSteps() + 1) {
      applyRoot.innerHTML = thankYouTemplate();
      bindOffer();
      scrollToTopIfAppMode();
    }
  }

  function scrollToTopIfAppMode() {
    if (document.body.classList.contains("app-mode")) scrollToTop();
  }

  // Instant (no smooth scrolling): no unnecessary motion between steps.
  function scrollToTop() {
    if (typeof window === "undefined" || typeof window.scrollTo !== "function") return;
    try { window.scrollTo(0, 0); } catch (e) {}
  }

  // Focuses typing fields only; on card questions the heading gets
  // focus so screen readers announce the new question.
  function focusFirstField(step) {
    var ids = { name: "qFirstName", dob: "q2Input", state: "qStateInput", contact: "q8Phone" };
    var el = document.getElementById(ids[keyAt(step)] || "applyQ");
    if (el && typeof el.focus === "function") {
      try { el.focus({ preventScroll: true }); } catch (e) {}
    }
  }

  function goNext() { STATE.step = STATE.step + 1; render(); }

  // Back returns to the previous step; answers are kept in STATE.
  function bindBack() {
    var back = document.getElementById("stepBack");
    if (back) back.addEventListener("click", function () { STATE.step = STATE.step - 1; render(); });
  }

  function questionHeading(text, sub) {
    return '<h1 class="apply-question" id="applyQ" tabindex="-1">' + text + "</h1>" +
      (sub ? '<p class="apply-subtext">' + sub + "</p>" : "");
  }

  // -----------------------------------------------------------------
  // Stop screens
  // -----------------------------------------------------------------
  function ageGateStopTemplate() {
    return (
      '<div class="apply-card">' +
      '<h2 class="apply-thankyou-title">Thanks for your interest</h2>' +
      '<p class="apply-thankyou-body">This project is only open to participants who are 18 or older. We appreciate you taking the time to consider it.</p>' +
      "</div>"
    );
  }
  function newYorkStopTemplate() {
    return (
      '<div class="apply-card">' +
      '<h2 class="apply-thankyou-title">Thanks for your interest</h2>' +
      '<p class="apply-thankyou-body">This project isn\'t currently open to residents of New York. We appreciate you taking the time to consider it.</p>' +
      "</div>"
    );
  }

  // -----------------------------------------------------------------
  // Steps
  // -----------------------------------------------------------------
  function stepTemplate(step) {
    var key = keyAt(step);
    var body = "";
    if (CHOICES[key]) body = choiceTemplate(key);
    else if (key === "begin") body = qBeginTemplate();
    else if (key === "name") body = qNameTemplate();
    else if (key === "dob") body = qDobTemplate();
    else if (key === "state") body = qStateTemplate();
    else if (key === "contact") body = q8Template();
    else if (key === "consent") body = qConsentTemplate();
    return '<div class="apply-card">' + body + "</div>";
  }

  function bindStepEvents(step) {
    var key = keyAt(step);
    if (CHOICES[key]) bindChoice(key);
    else if (key === "begin") bindBegin();
    else if (key === "name") bindName();
    else if (key === "dob") bindDob();
    else if (key === "state") bindState();
    else if (key === "contact") bindQ8();
    else if (key === "consent") bindQConsent();
  }

  // Opening step: organic visitors get the neutral "Let's Begin"
  // screen; paid-campaign applicants keep the $50 opening question.
  function qBeginTemplate() {
    STATE.answers.incentive_terms_shown = isIncentiveApplicant();
    if (!STATE.answers.incentive_terms_shown) {
      return (
        questionHeading("Let's begin.", "A few quick questions about you and your accident. Most people finish in about two minutes.") +
        '<div class="apply-step-actions">' +
        '<button type="button" class="apply-btn apply-btn-primary" id="qBeginBtn">Let\'s Begin</button>' +
        "</div>" +
        '<p class="apply-subtext apply-campaign-link">Responding to one of our recruitment ads? <button type="button" id="qCampaignLink">Continue here</button></p>'
      );
    }
    var optionsHtml = PAYMENT_INTENT_OPTIONS.map(function (opt, i) {
      var on = STATE.answers.payment_intent === opt.label;
      return (
        '<button type="button" class="apply-icon-answer-btn' + (on ? " selected" : "") + '" id="qPaymentIntentOpt' + i + '">' +
        (ICONS[opt.icon] || "") + "<span>" + escapeHtml(opt.label) + "</span></button>"
      );
    }).join("");
    return questionHeading("If your interview is published, what would you do with the $50?") +
      '<div class="apply-icon-grid">' + optionsHtml + "</div>";
  }
  function bindBegin() {
    // Guards a double tap while TrustedForm initializes; a fresh flag
    // is created every time this step renders (e.g. after Back).
    var advancing = false;
    function start(intent) {
      if (advancing) return;
      advancing = true;
      STATE.answers.payment_intent = intent;
      // TrustedForm begins here: the landing page and this opening
      // step are never part of the session replay. initTrustedForm()
      // is idempotent and calls back once it is ready (or after its
      // bounded fallback).
      initTrustedForm(goNext);
    }
    var beginBtn = document.getElementById("qBeginBtn");
    if (beginBtn) {
      beginBtn.addEventListener("click", function () { start(""); });
      document.getElementById("qCampaignLink").addEventListener("click", function () {
        try { sessionStorage.setItem("c2c_incentive", "1"); } catch (e) {}
        render();
      });
      return;
    }
    PAYMENT_INTENT_OPTIONS.forEach(function (opt, i) {
      document.getElementById("qPaymentIntentOpt" + i).addEventListener("click", function () { start(opt.label); });
    });
  }

  // Large stacked answer cards (Claim Calculator style). One tap
  // records the answer and advances; the chosen card stays marked if
  // the applicant comes Back.
  function choiceTemplate(key) {
    var c = CHOICES[key];
    var current = STATE.answers[c.field];
    var opts = choiceOptions(key).map(function (o, i) {
      var on = o[1] === current;
      return '<button type="button" class="apply-opt" role="radio" aria-checked="' + on + '" id="opt_' + key + "_" + i + '" data-label="' + escapeAttr(o[1]) + '">' +
        '<span class="apply-opt-dot">' + (on ? ICONS.check : "") + '</span><span class="apply-opt-label">' + escapeHtml(o[1]) + "</span>" + ICONS.chev + "</button>";
    }).join("");
    var extra = "";
    if (key === "circumstance") {
      var showDetails = current === "Other";
      extra =
        '<div class="apply-details" id="qDetailsWrap"' + (showDetails ? "" : " hidden") + ">" +
        '<label class="apply-field-label" for="qDetails">Anything you\'d like to add? <small>(optional)</small></label>' +
        '<textarea id="qDetails" maxlength="300" rows="3" placeholder="A few words is plenty" data-tf-sensitive="true">' + escapeHtml(STATE.answers.accident_details) + "</textarea>" +
        '<div class="apply-step-actions"><button type="button" class="apply-btn apply-btn-primary" id="qDetailsContinue">Continue</button></div>' +
        "</div>";
    }
    return questionHeading(c.q) +
      '<div class="apply-opts" role="radiogroup" aria-labelledby="applyQ"' + (c.sensitive ? ' data-tf-sensitive="true"' : "") + ">" + opts + "</div>" + extra;
  }
  function bindChoice(key) {
    var c = CHOICES[key];
    var group = applyRoot.querySelector(".apply-opts");
    var advancing = false;
    Array.prototype.forEach.call(group.querySelectorAll(".apply-opt"), function (btn) {
      btn.addEventListener("click", function () {
        if (advancing) return;
        var label = btn.getAttribute("data-label");
        STATE.answers[c.field] = label;
        Array.prototype.forEach.call(group.querySelectorAll(".apply-opt"), function (b) {
          var on = b === btn;
          b.setAttribute("aria-checked", on ? "true" : "false");
          b.querySelector(".apply-opt-dot").innerHTML = on ? ICONS.check : "";
        });
        if (key === "circumstance") {
          var wrap = document.getElementById("qDetailsWrap");
          if (label === "Other") {
            // Optional short note instead of auto-advancing.
            wrap.hidden = false;
            document.getElementById("qDetails").focus();
            return;
          }
          wrap.hidden = true;
          STATE.answers.accident_details = "";
        }
        // Short pause so the tap visibly registers, then advance.
        advancing = true;
        setTimeout(goNext, 140);
      });
    });
    group.addEventListener("keydown", function (e) {
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      var btns = Array.prototype.slice.call(group.querySelectorAll(".apply-opt"));
      var at = btns.indexOf(document.activeElement);
      var next = btns[(at + (e.key === "ArrowDown" ? 1 : -1) + btns.length) % btns.length];
      if (next) { e.preventDefault(); next.focus(); }
    });
    if (key === "circumstance") {
      document.getElementById("qDetailsContinue").addEventListener("click", function () {
        STATE.answers.accident_details = (document.getElementById("qDetails").value || "").trim().slice(0, 300);
        goNext();
      });
    }
  }

  // Name — first and last on one screen.
  function qNameTemplate() {
    return questionHeading("What's your name?") +
      '<div class="apply-name-row">' +
      '<div class="apply-field-group"><label class="apply-field-label" for="qFirstName">First name</label>' +
      '<input type="text" id="qFirstName" maxlength="50" autocomplete="given-name" autocapitalize="words" placeholder="First name" value="' + escapeAttr(STATE.answers.first_name) + '"></div>' +
      '<div class="apply-field-group"><label class="apply-field-label" for="qLastName">Last name</label>' +
      '<input type="text" id="qLastName" maxlength="50" autocomplete="family-name" autocapitalize="words" placeholder="Last name" value="' + escapeAttr(STATE.answers.last_name) + '"></div>' +
      "</div>" +
      '<p class="apply-error-text" id="qNameError" role="alert"></p>' +
      '<div class="apply-step-actions"><button type="button" class="apply-btn apply-btn-primary" id="qNameContinue">Continue</button></div>';
  }
  function bindName() {
    var first = document.getElementById("qFirstName");
    var last = document.getElementById("qLastName");
    function submit() {
      var f = (first.value || "").trim(), l = (last.value || "").trim();
      var err = document.getElementById("qNameError");
      if (!f || !l) {
        err.textContent = !f && !l ? "Please enter your first and last name." : !f ? "Please enter your first name." : "Please enter your last name.";
        (!f ? first : last).focus();
        return;
      }
      STATE.answers.first_name = f;
      STATE.answers.last_name = l;
      goNext();
    }
    document.getElementById("qNameContinue").addEventListener("click", submit);
    [first, last].forEach(function (el) {
      el.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); if (el === first && !last.value) last.focus(); else submit(); } });
    });
  }

  // Date of birth — numeric keypad, auto-formatted MM/DD/YYYY,
  // validated as a real past date; under 18 ends the application.
  function qDobTemplate() {
    var displayValue = isoToMmddyyyy(STATE.answers.date_of_birth || "");
    return questionHeading("What is your date of birth?", "You must be 18 or older to participate.") +
      '<div class="apply-field-group">' +
      '<label class="ui-sr" for="q2Input">Date of birth (MM/DD/YYYY)</label>' +
      '<input type="text" id="q2Input" class="apply-dob-input" inputmode="numeric" autocomplete="bday" placeholder="MM/DD/YYYY" maxlength="10" value="' + escapeAttr(displayValue) + '" data-tf-sensitive="true">' +
      '<p class="apply-error-text" id="q2Error" role="alert"></p>' +
      "</div>" +
      '<div class="apply-step-actions"><button type="button" class="apply-btn apply-btn-primary" id="q2Continue">Continue</button></div>';
  }
  function bindDob() {
    var input = document.getElementById("q2Input");
    input.addEventListener("input", function () {
      input.value = formatDobDigits((input.value || "").replace(/\D/g, "").slice(0, 8));
    });
    function submit() {
      var errorEl = document.getElementById("q2Error");
      errorEl.textContent = "";
      var raw = (input.value || "").trim();
      if (!raw) { errorEl.textContent = "Please enter your date of birth."; return; }
      var iso = mmddyyyyToIso(raw);
      var dob = iso ? parseDob(iso) : null;
      if (!dob) { errorEl.textContent = "Please enter a valid date of birth (MM/DD/YYYY)."; return; }
      var now = new Date();
      var todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      if (dob.getTime() > todayMidnight.getTime()) { errorEl.textContent = "Date of birth can't be in the future."; return; }
      if (dob.getFullYear() < now.getFullYear() - 110) { errorEl.textContent = "Please check the year you entered."; return; }
      STATE.answers.date_of_birth = iso;
      if (calculateAge(dob, todayMidnight) < 18) {
        STATE.answers.is_18 = false;
        STATE.step = -1;
        render();
        return;
      }
      STATE.answers.is_18 = true;
      goNext();
    }
    document.getElementById("q2Continue").addEventListener("click", submit);
    input.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); submit(); } });
  }

  // State — searchable list of the 50 states + DC (type to filter,
  // or open the full list). New York ends the application.
  function qStateTemplate() {
    return questionHeading("What state did the accident happen in?") +
      '<div class="apply-combo">' +
      '<label class="ui-sr" for="qStateInput">State</label>' +
      '<input id="qStateInput" type="text" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="qStateList" autocomplete="off" autocapitalize="words" spellcheck="false" placeholder="Select or type your state" value="' + escapeAttr(STATE.answers.state) + '">' +
      '<button class="apply-combo-toggle" type="button" tabindex="-1" aria-label="Show all states" id="qStateToggle">' + ICONS.down + "</button>" +
      '<ul id="qStateList" role="listbox" aria-label="States" hidden></ul></div>' +
      '<p class="apply-error-text" id="q3Error" role="alert"></p>' +
      '<div class="apply-step-actions"><button type="button" class="apply-btn apply-btn-primary" id="q3Continue"' + (STATE.answers.state ? "" : " disabled") + ">Continue</button></div>";
  }
  function bindState() {
    var STATES = (typeof APPLY_CONFIG !== "undefined" && APPLY_CONFIG.STATES) || [];
    var input = document.getElementById("qStateInput");
    var list = document.getElementById("qStateList");
    var cont = document.getElementById("q3Continue");
    var chosen = STATE.answers.state;
    var items = [], active = -1;
    function norm(s) { return String(s).toLowerCase().replace(/[^a-z]/g, ""); }
    function filter(text) {
      var t = norm(text);
      var sorted = STATES.slice().sort();
      if (!t) return sorted;
      var starts = [], contains = [];
      sorted.forEach(function (s) {
        var n = norm(s);
        if (n.indexOf(t) === 0) starts.push(s); else if (n.indexOf(t) > 0) contains.push(s);
      });
      return starts.concat(contains);
    }
    function setActive(k) {
      active = k;
      var lis = list.querySelectorAll("li[data-i]");
      Array.prototype.forEach.call(lis, function (li, n) { li.setAttribute("aria-selected", n === k ? "true" : "false"); });
      if (lis[k]) { input.setAttribute("aria-activedescendant", lis[k].id); lis[k].scrollIntoView({ block: "nearest" }); }
    }
    function open(text) {
      items = filter(text);
      list.innerHTML = items.length
        ? items.map(function (s, k) { return '<li role="option" id="qst' + k + '" data-i="' + k + '" aria-selected="false">' + escapeHtml(s) + "</li>"; }).join("")
        : '<li class="apply-combo-empty" aria-disabled="true">No matching state</li>';
      list.hidden = false;
      input.setAttribute("aria-expanded", "true");
      setActive(items.length ? 0 : -1);
    }
    function close() { list.hidden = true; input.setAttribute("aria-expanded", "false"); input.removeAttribute("aria-activedescendant"); }
    function choose(s) {
      chosen = s;
      input.value = s;
      cont.disabled = false;
      document.getElementById("q3Error").textContent = "";
      close();
    }
    function submit() {
      if (!chosen) { document.getElementById("q3Error").textContent = "Please select your state."; return; }
      STATE.answers.state = chosen;
      if (chosen === NEW_YORK) { STATE.step = -2; render(); return; }
      goNext();
    }
    input.addEventListener("focus", function () { if (!chosen) open(input.value); });
    input.addEventListener("click", function () { open(chosen ? "" : input.value); });
    input.addEventListener("input", function () { chosen = ""; cont.disabled = true; open(input.value); });
    input.addEventListener("keydown", function (e) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        if (list.hidden) { open(chosen ? "" : input.value); return; }
        if (items.length) setActive((active + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length);
      } else if (e.key === "Enter") {
        e.preventDefault();
        if (!list.hidden && items[active]) choose(items[active]); else submit();
      } else if (e.key === "Escape") close();
    });
    input.addEventListener("blur", function () {
      setTimeout(function () {
        if (!chosen) {
          var exact = STATES.filter(function (s) { return norm(s) === norm(input.value); })[0];
          if (exact) choose(exact);
        }
        close();
      }, 150);
    });
    list.addEventListener("mousedown", function (e) { e.preventDefault(); });
    list.addEventListener("click", function (e) {
      var li = e.target.closest("li[data-i]");
      if (li) choose(items[+li.getAttribute("data-i")]);
    });
    document.getElementById("qStateToggle").addEventListener("click", function () {
      if (list.hidden) { input.focus(); open(""); } else close();
    });
    cont.addEventListener("click", submit);
  }

  // Contact details — phone, email and address on one screen (+ the
  // paid-campaign incentive requirements box). Validates only; the
  // consent step submits.
  function q8Template() {
    var steps = (typeof APPLY_CONFIG !== "undefined" && APPLY_CONFIG.PAYMENT_DISCLOSURE_STEPS) || [];
    var stepsHtml = steps.map(function (s) { return "<li>" + s + "</li>"; }).join("");
    return (
      questionHeading("How can we reach you?") +
      '<div class="apply-field-group">' +
      '<label class="apply-field-label" for="q8Phone">Phone</label>' +
      '<input type="tel" id="q8Phone" inputmode="tel" autocomplete="tel-national" placeholder="(555) 555-5555" value="' + escapeAttr(STATE.answers.phone) + '">' +
      '<p class="apply-error-text" id="q8PhoneError"></p>' +
      "</div>" +
      '<div class="apply-field-group">' +
      '<label class="apply-field-label" for="q8Email">Email</label>' +
      '<input type="email" id="q8Email" inputmode="email" autocomplete="email" autocapitalize="off" spellcheck="false" placeholder="you@example.com" value="' + escapeAttr(STATE.answers.email) + '">' +
      "</div>" +
      '<div class="apply-field-group">' +
      '<label class="apply-field-label" for="q8Address">Address</label>' +
      '<input type="text" id="q8Address" autocomplete="street-address" placeholder="Street address, city, state" value="' + escapeAttr(STATE.answers.address) + '">' +
      "</div>" +
      '<p class="apply-error-text" id="q8Error"></p>' +
      (!incentiveShown() ? "" : (
        '<div class="apply-info-card" style="padding:16px 16px 14px;margin-bottom:0;">' +
        '<h2 style="font-size:14px;">To receive the $50:</h2>' +
        '<ol style="margin:0;">' + stepsHtml + "</ol>" +
        "</div>"
      )) +
      '<div class="apply-step-actions">' +
      '<button type="button" class="apply-btn apply-btn-primary" id="q8Continue">Review &amp; Continue</button>' +
      "</div>"
    );
  }
  function bindQ8() {
    var phone = document.getElementById("q8Phone");
    var email = document.getElementById("q8Email");
    var address = document.getElementById("q8Address");
    document.getElementById("q8Continue").addEventListener("click", function () {
      validateAndContinue(phone.value, email.value, address.value);
    });
  }

  function validateAndContinue(phoneVal, emailVal, addressVal) {
    var normalizedPhone = normalizePhone(phoneVal);
    var email = (emailVal || "").trim();
    var address = (addressVal || "").trim();
    var phoneErrorEl = document.getElementById("q8PhoneError");
    var errorEl = document.getElementById("q8Error");
    if (phoneErrorEl) phoneErrorEl.textContent = "";
    if (errorEl) errorEl.textContent = "";
    // 10 digits after normalization; the server re-validates.
    if (normalizedPhone.length !== 10) {
      if (phoneErrorEl) phoneErrorEl.textContent = "Please enter a valid 10-digit phone number.";
      return;
    }
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      if (errorEl) errorEl.textContent = "Please enter a valid email address.";
      return;
    }
    if (!address) {
      if (errorEl) errorEl.textContent = "Please enter your address.";
      return;
    }
    STATE.answers.phone = normalizedPhone;
    STATE.answers.email = email;
    STATE.answers.address = address;
    goNext();
  }

  // Consent step — the only place consent is gathered and the only
  // place that submits. One required, never pre-checked checkbox for
  // the application agreement (v8 for paid-campaign applicants,
  // v9-general otherwise). No attorney or third-party sharing consent
  // is asked here: the optional legal assistance is offered only
  // after submission, with its own disclosures. Where that offer may
  // appear (legal-funnel.config.js), a plain notice explains it.
  function personalizationNoticeShown() {
    return !!(LF && LF.offerAllowed(window.location.hostname));
  }
  function qConsentTemplate() {
    var notice = personalizationNoticeShown()
      ? '<p class="apply-notice">' + escapeHtml(LF.notice.text) + "</p>"
      : "";
    return (
      questionHeading("Almost done &mdash; one final step", "Review the agreement below, then submit your application.") +
      '<p class="apply-consent-text" data-tf-element-role="consent-language" style="margin:0 0 10px;">' + escapeHtml(incentiveShown() ? APPLY_CONFIG.RECRUITMENT_CONSENT : APPLY_CONFIG.RECRUITMENT_CONSENT_GENERAL) + "</p>" +
      '<div class="apply-field-group">' +
      '<div class="apply-consent-row">' +
      '<input type="checkbox" id="qConsentAgreement" data-tf-element-role="consent-opt-in"' + (STATE.answers.consent === true ? " checked" : "") + ">" +
      '<label class="apply-consent-text" for="qConsentAgreement">I agree and consent to the above.</label>' +
      "</div>" +
      '<p class="apply-error-text" id="qConsentError" role="alert"></p>' +
      "</div>" +
      notice +
      '<div class="apply-step-actions">' +
      '<button type="button" class="apply-btn apply-btn-primary" id="qConsentSubmit" data-tf-element-role="submit">Submit My Application</button>' +
      "</div>"
    );
  }
  function bindQConsent() {
    var agreementCheckbox = document.getElementById("qConsentAgreement");
    document.getElementById("qConsentSubmit").addEventListener("click", function () {
      validateAndSubmitFromConsent(agreementCheckbox.checked);
    });
  }

  function validateAndSubmitFromConsent(agreementChecked) {
    var errorEl = document.getElementById("qConsentError");
    if (errorEl) errorEl.textContent = "";
    if (!agreementChecked) {
      if (errorEl) errorEl.textContent = "Please agree and consent to the above to submit your application.";
      return;
    }
    if (STATE.isSubmitting || STATE.hasSubmitted) return;

    STATE.answers.consent = true;
    STATE.answers.consent_timestamp = new Date().toISOString();
    // No attorney-contact consent is collected in the application.
    STATE.answers.attorney_contact_consent = false;
    STATE.answers.personalization_notice_version = personalizationNoticeShown() ? LF.notice.version : "";
    var btn = document.getElementById("qConsentSubmit");
    if (btn) { btn.disabled = true; btn.textContent = "Submitting…"; }

    if (!tfScriptLoadAttempted) {
      STATE.answers.trustedform_cert_url = "";
      handleSubmit();
      return;
    }
    STATE.isSubmitting = true;
    // Best-effort TrustedForm certificate capture, bounded to 1.5s.
    waitForTrustedFormCertUrl(15, 100).then(function (certUrl) {
      STATE.answers.trustedform_cert_url = certUrl;
      handleSubmit();
    });
  }

  // Any synchronous error while preparing the submission resets the
  // submitting flag and shows a retryable message (never a dead
  // button).
  function handleSubmit() {
    STATE.isSubmitting = true;
    var sendPromise;
    try {
      STATE.applicantId = generateApplicantId();
      var payload = buildApplicationPayload(STATE.answers, STATE.applicantId, isTestMode);
      sendPromise = sendApplicationPayload(payload);
    } catch (prepErr) {
      STATE.isSubmitting = false;
      console.error("[apply] Failed to prepare/send submission:", prepErr);
      submitFailed("Something went wrong preparing your application. Please try again.");
      return;
    }

    sendPromise
      .then(function (result) {
        STATE.isSubmitting = false;
        STATE.hasSubmitted = true;
        STATE.webhookWarning = !result.ok;
        STATE.isDuplicate = !!result.duplicate;
        STATE.usVerificationFailed = !!result.usVerificationFailed;
        var accepted = result.ok && !STATE.isDuplicate && !STATE.usVerificationFailed;

        // Analytics: only a real, accepted, new application counts.
        // No answers, IDs or contact details are sent (analytics.js).
        if (result.ok && !STATE.isDuplicate && !STATE.usVerificationFailed && !isTestMode && typeof window.C2C_TRACK === "function") {
          window.C2C_TRACK("application_submit_success", {});
        }
        if (accepted) sendEvent("story_application_completed");

        try {
          if (typeof window.trustedFormStopRecording === "function") window.trustedFormStopRecording();
        } catch (tfErr) {
          console.warn("[apply] TrustedForm: trustedFormStopRecording() failed:", tfErr);
        }

        STATE.step = getTotalSteps() + 1;
        render();
        // The standard completion screen is already on screen; the
        // optional offer can only be added below it.
        if (accepted) maybeShowOffer();
      })
      .catch(function (sendErr) {
        STATE.isSubmitting = false;
        console.error("[apply] Unexpected error sending submission:", sendErr);
        submitFailed("Something went wrong submitting your application. Please try again.");
      });
  }
  function submitFailed(msg) {
    var errorEl = document.getElementById("qConsentError");
    if (errorEl) errorEl.textContent = msg;
    var btn = document.getElementById("qConsentSubmit");
    if (btn) { btn.disabled = false; btn.textContent = "Submit My Application"; }
  }

  // -----------------------------------------------------------------
  // Optional legal assistance offer (after a successful submission)
  // -----------------------------------------------------------------
  // Shown only when ALL are true: the offer is allowed on this host
  // (legal-funnel.config.js), the applicant is a potential legal
  // candidate (legal-qualification.js) and the server reports an
  // active campaign for a story referral in their state. Otherwise
  // the standard completion screen is all they see. Nothing about it
  // is sent to analytics.
  function maybeShowOffer() {
    if (!LF || !QUAL || !LF.offerAllowed(window.location.hostname)) return;
    if (!QUAL.classify(STATE.answers).qualified) return;
    fetch(LF.routeEndpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ source: LF.sources.story, state: STATE.answers.state, candidate: true }),
    })
      .then(function (res) { return res.ok ? res.json() : { available: false }; })
      .catch(function () { return { available: false }; })
      .then(function (route) {
        if (!route || !route.available || !route.campaign) return;
        STATE.offer = route.campaign;
        STATE.offerState = "shown";
        render();
        sendEvent("legal_offer_displayed", { campaign_id: route.campaign.id, demo: !!route.campaign.demo });
      });
  }

  function offerTemplate() {
    if (!STATE.offer) return "";
    var o = LF.offer;
    if (STATE.offerState === "declined") {
      return '<div class="apply-card apply-offer apply-offer--done" id="legalOffer"><p class="apply-thankyou-body" style="margin:0;">No problem. Your application is complete, and there\'s nothing else you need to do.</p></div>';
    }
    return (
      '<section class="apply-card apply-offer" id="legalOffer" aria-labelledby="legalOfferH">' +
      '<h2 class="apply-offer-title" id="legalOfferH">' + escapeHtml(o.headline) + "</h2>" +
      '<p class="apply-offer-body">' + escapeHtml(o.body) + "</p>" +
      '<p class="apply-offer-note">' + escapeHtml(o.disclosure) + "</p>" +
      '<div class="apply-offer-actions">' +
      '<button type="button" class="apply-btn apply-btn-primary" id="legalOfferYes">' + escapeHtml(o.primary) + "</button>" +
      '<button type="button" class="apply-btn apply-btn-secondary" id="legalOfferNo">' + escapeHtml(o.secondary) + "</button>" +
      "</div></section>"
    );
  }

  function bindOffer() {
    var yes = document.getElementById("legalOfferYes");
    var no = document.getElementById("legalOfferNo");
    if (yes) yes.addEventListener("click", function () {
      sendEvent("legal_offer_selected", { campaign_id: STATE.offer.id, demo: !!STATE.offer.demo });
      // Context for the shared legal page, kept in this tab only (never
      // in the URL): source, the application reference and the state
      // used for routing. Nothing here is sent to any advertiser.
      try {
        sessionStorage.setItem(LF.contextKey, JSON.stringify({
          source: LF.sources.story, applicant_id: STATE.applicantId, state: STATE.answers.state, candidate: true, incentive: incentiveShown(), at: Date.now(),
        }));
      } catch (e) {}
      window.location.href = LF.legalPagePath + "?from=story";
    });
    if (no) no.addEventListener("click", function () {
      sendEvent("legal_offer_declined", { campaign_id: STATE.offer.id, demo: !!STATE.offer.demo });
      STATE.offerState = "declined";
      render();
    });
  }

  // -----------------------------------------------------------------
  // Thank-you (final) screen
  // -----------------------------------------------------------------
  function thankYouTemplate() {
    if (STATE.usVerificationFailed) {
      return (
        '<div class="apply-card">' +
        '<h2 class="apply-thankyou-title">We\'re sorry.</h2>' +
        '<p class="apply-thankyou-body">We\'re sorry, but Crash2Claim applications are currently available only to U.S.-based participants with a valid U.S. phone number.</p>' +
        "</div>"
      );
    }
    if (STATE.isDuplicate) {
      return (
        '<div class="apply-card">' +
        '<h2 class="apply-thankyou-title">You\'re all set.</h2>' +
        '<p class="apply-thankyou-body">It looks like you\'ve already submitted an application. If we need anything else, we\'ll be in touch.</p>' +
        "</div>"
      );
    }
    return (
      '<div class="apply-card">' +
      '<h2 class="apply-thankyou-title">Application received.</h2>' +
      '<p class="apply-thankyou-body">Thanks for applying to share your story. We review applications on a rolling basis. If we\'re interested in moving forward, we\'ll reach out by phone or email to schedule a short pre-screen conversation.</p>' +
      '<p class="apply-thankyou-body">' + (incentiveShown() ? "Applying doesn\'t guarantee selection or payment, and not everyone who applies will be contacted." : "Applying doesn\'t guarantee selection, and not everyone who applies will be contacted.") + "</p>" +
      '<p class="apply-thankyou-note">Reference ID: ' + escapeHtml(STATE.applicantId || "") + "</p>" +
      "</div>" +
      offerTemplate()
    );
  }

  // -----------------------------------------------------------------
  // Helpers
  // -----------------------------------------------------------------
  // Strips formatting (parentheses, spaces, hyphens, etc.) down to
  // digits only, then drops a leading US country-code "1" when exactly
  // 11 digits remain — so "5615551234", "(561) 555-1234", and
  // "+1 (561) 555-1234" all normalize to the identical 10-digit value
  // "5615551234". Deliberately mirrors normalizePhone() in
  // netlify/functions/submit-story-application.js byte-for-byte; the
  // server independently re-normalizes and re-validates rather than
  // ever trusting this client-side result.
  function normalizePhone(phone) {
    var digits = String(phone || "").replace(/\D/g, "");
    if (digits.length === 11 && digits.charAt(0) === "1") {
      digits = digits.slice(1);
    }
    return digits;
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }
  function escapeAttr(str) {
    return escapeHtml(str).replace(/"/g, "&quot;");
  }

  // Progressively inserts "/" separators into a raw digit string as
  // the applicant types into the custom DOB field (id "q2Input"), e.g.
  // "0210" -> "02/10", "02101992" -> "02/10/1992". Purely a display
  // formatter — does no calendar validation itself; expects `digits`
  // to already be stripped of non-digit characters and capped at 8.
  function formatDobDigits(digits) {
    if (digits.length <= 2) return digits;
    if (digits.length <= 4) return digits.slice(0, 2) + "/" + digits.slice(2);
    return digits.slice(0, 2) + "/" + digits.slice(2, 4) + "/" + digits.slice(4, 8);
  }

  // Converts the applicant-facing "MM/DD/YYYY" (or "MM / DD / YYYY",
  // in case a stray space slips in) display string into the internal
  // "YYYY-MM-DD" storage/payload format, WITHOUT validating that it's
  // a real calendar date — that's still parseDob()'s job below.
  // Returns null if the string isn't even shaped like a complete
  // MM/DD/YYYY value (e.g. still mid-typing).
  function mmddyyyyToIso(value) {
    var m = /^(\d{2})\s*\/\s*(\d{2})\s*\/\s*(\d{4})$/.exec(String(value || "").trim());
    if (!m) return null;
    return m[3] + "-" + m[1] + "-" + m[2];
  }

  // Inverse of mmddyyyyToIso() — used to populate the DOB field's
  // display value from STATE.answers.date_of_birth (still stored as
  // "YYYY-MM-DD") when re-rendering, e.g. after using Back and
  // returning to this question. Returns "" for anything that isn't a
  // well-formed "YYYY-MM-DD" string, same as an unanswered question.
  function isoToMmddyyyy(value) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || "").trim());
    if (!m) return "";
    return m[2] + "/" + m[3] + "/" + m[1];
  }

  // Parses a "YYYY-MM-DD" string (the native <input type="date">
  // value format) into a local-time Date at midnight, or returns null
  // for anything that isn't a real calendar date. Explicitly rejects
  // impossible dates (e.g. "2024-02-30", "2024-04-31") by checking
  // that the constructed Date's own year/month/day round-trip back to
  // exactly what was typed — JS's Date constructor silently rolls
  // impossible dates over into the next valid date instead of
  // erroring (new Date(2024, 1, 30) becomes March 1), so that
  // round-trip check is the only reliable way to catch them. Also
  // rejects blank input and anything not matching the expected shape
  // (the regex simply won't match).
  function parseDob(value) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || "").trim());
    if (!m) return null;
    var year = parseInt(m[1], 10);
    var month = parseInt(m[2], 10);
    var day = parseInt(m[3], 10);
    var d = new Date(year, month - 1, day);
    if (d.getFullYear() !== year || d.getMonth() !== month - 1 || d.getDate() !== day) {
      return null;
    }
    return d;
  }

  // Full-DOB age calculation — NOT a simple year subtraction. Accounts
  // for whether the birthday has actually occurred yet relative to
  // "today": an applicant whose 18th birthday is tomorrow is still 17
  // today; an applicant whose 18th birthday is today already qualifies.
  function calculateAge(birthDate, today) {
    var age = today.getFullYear() - birthDate.getFullYear();
    var monthDiff = today.getMonth() - birthDate.getMonth();
    if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birthDate.getDate())) {
      age--;
    }
    return age;
  }
})();
