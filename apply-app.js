/**
 * Crash2Claim — /apply Share Your Story application flow
 * -----------------------------------------------------------------
 * Fully independent from the case-evaluation funnel. Entered via the
 * STATIC "Start Your Application" button in apply.html's hero
 * (id="startApplyBtn").
 *
 * Order (SEQUENCE):
 *   Let's Begin (the same for every applicant, paid or organic; not
 *   counted as a question), then the SHARED core questions from
 *   questionnaire.js — accident type, name, date of birth, state,
 *   accident date, claim status, what happened, fault, injured,
 *   medical treatment, attorney — exactly as the Claim Calculator asks
 *   them, then the story-only screens: recorded-interview comfort,
 *   contact details and the Application Agreement (editorial consent)
 *   with submit. "Question n of 14".
 *
 * No dollar amounts appear anywhere in this flow. Applicants who came
 * from a reward campaign (paid ads) see generic reward-eligibility
 * wording and agree to the reward version of the agreement; nothing
 * else differs.
 *
 * After a successful submission the confirmation screen shows; only
 * potential legal candidates (questionnaire.js) with an active route
 * also see the optional "explore legal resources" card (legal-call.js),
 * and only where legal-funnel.config.js allows it. Choosing it opens
 * /legal-options; declining or not qualifying changes nothing about
 * the application, interview or reward eligibility.
 * -----------------------------------------------------------------
 */
(function () {
  "use strict";

  var applyRoot = document.getElementById("applyRoot");
  var Q = window.C2C_Q;
  var LF = window.C2C_LEGAL_FUNNEL;

  // Reward-campaign applicants (paid ads). Decides only which version
  // of the agreement and the reward-eligibility box they see; it does
  // not change any question, answer or field. A visit counts as
  // campaign traffic when the entry URL carries ?incentive=1, a paid-ad
  // click ID (fbclid, gclid, ttclid, msclkid), a paid-social
  // utm_source, or a paid utm_medium. Remembered for the browser
  // session.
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
  function rewardApplicant() { return STATE.answers.incentive_terms_shown === true; }

  var params = new URLSearchParams(window.location.search);
  var isTestMode = params.get("test") === "1";

  var STATE = {
    // 0 = nothing rendered (static hero button starts the flow)
    // -1 = under-18 stop, -2 = New York stop
    // 1..N = steps of SEQUENCE, N+1 = confirmation
    step: 0,
    isSubmitting: false,
    hasSubmitted: false,
    isDuplicate: false,
    usVerificationFailed: false,
    dryRun: false,
    applicantId: null,
    // Shared questionnaire answers by question id (codes; name ->
    // firstName/lastName, date of birth -> dob "YYYY-MM-DD"), plus the
    // story-only fields below.
    answers: {
      incentive_terms_shown: null,
      phone: "",
      email: "",
      address: "",
      consent: false,
      consent_timestamp: "",
      personalization_notice_version: "",
      trustedform_cert_url: "",
    },
  };

  // -----------------------------------------------------------------
  // TrustedForm (session replay) was removed from the storytelling
  // application (compliance audit, December 2026): the editorial
  // application has no commercial use for it. trustedform_cert_url
  // stays in the payload (always "") so the Recruitment Sheet columns
  // and the n8n workflow that reads them are unchanged.
  // -----------------------------------------------------------------

  // -----------------------------------------------------------------
  // Sequence
  // -----------------------------------------------------------------
  var SEQUENCE = ["begin"]
    .concat(Q.CORE.map(function (q) { return q.id; }))
    .concat(["camera", "contact", "consent"]);
  function getTotalSteps() { return SEQUENCE.length; }
  function keyAt(step) { return SEQUENCE[step - 1]; }
  // Let's Begin is not a question.
  function questionCount() { return SEQUENCE.length - 1; }
  function questionNumber(step) { return step - 1; }
  function questionFor(key) { return Q.question(key); } // core + camera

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
    bindStaticHeroButton();
    render();
    openPreviewScreen();
  });

  // -----------------------------------------------------------------
  // Preview-only direct links (deploy previews and localhost; ignored
  // on crash2claim.com):
  //   /apply?preview=begin       the Let's Begin screen
  //   /apply?preview=submitted   the confirmation for a qualified
  //                              sample applicant, with the optional
  //                              legal resources card
  // Add &incentive=1 for the paid (reward) variant. Nothing is
  // submitted, tracked or recorded.
  // -----------------------------------------------------------------
  var PREVIEW_SAMPLE = {
    accidentType: "car", firstName: "Sam", lastName: "Sample", dob: "1990-04-12", state: "FL",
    accidentAge: "1_3m", claimStatus: "ongoing", circumstance: "rear_end", fault: "other_party",
    injured: "yes", treatment: "yes_immediate", attorney: "looking", camera: "yes",
  };
  function openPreviewScreen() {
    var which = params.get("preview");
    if (!which || !LF || !LF.isPreviewHost(window.location.hostname)) return;
    document.body.classList.add("app-mode");
    if (which === "begin") { STATE.step = 1; render(); scrollToTop(); return; }
    if (which === "submitted") {
      STATE.answers.incentive_terms_shown = isIncentiveApplicant();
      Object.keys(PREVIEW_SAMPLE).forEach(function (k) { STATE.answers[k] = PREVIEW_SAMPLE[k]; });
      STATE.applicantId = "PREVIEW-SAMPLE";
      STATE.dryRun = true;
      STATE.previewSample = true;
      STATE.hasSubmitted = true;
      STATE.step = getTotalSteps() + 1;
      render();
      scrollToTop();
      maybeShowOffer();
    }
  }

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

  function card(inner, extra) { return '<div class="apply-card q-screen' + (extra ? " " + extra : "") + '">' + inner + "</div>"; }

  function render() {
    if (!applyRoot) return;
    if (STATE.step === 0) { applyRoot.innerHTML = ""; return; }
    if (STATE.step === -1) { applyRoot.innerHTML = stopTemplate("This project is only open to participants who are 18 or older. We appreciate you taking the time to consider it."); bindStopBack(); scrollToTopIfAppMode(); return; }
    if (STATE.step === -2) { applyRoot.innerHTML = stopTemplate("This project isn\u2019t currently open to accidents in New York. We appreciate you taking the time to consider it."); bindStopBack(); scrollToTopIfAppMode(); return; }
    if (STATE.step >= 1 && STATE.step <= getTotalSteps()) {
      var key = keyAt(STATE.step);
      var header = key === "begin" ? "" : Q.header(questionNumber(STATE.step), questionCount());
      applyRoot.innerHTML = card(header + stepTemplate(key), key === "begin" ? "q-begin" : "");
      bindStepEvents(key);
      var back = applyRoot.querySelector("[data-q-back]");
      if (back) back.addEventListener("click", function () { STATE.step = STATE.step - 1; render(); });
      scrollToTopIfAppMode();
      var q = questionFor(key);
      if (q) Q.focus(applyRoot, q);
      else { var t = applyRoot.querySelector(key === "contact" ? "#qPhone" : "#qTitle"); if (t) { try { t.focus({ preventScroll: true }); } catch (e) {} } }
      return;
    }
    if (STATE.step === getTotalSteps() + 1) {
      applyRoot.innerHTML = thankYouTemplate();
      scrollToTopIfAppMode();
      var h = applyRoot.querySelector("#qTitle");
      if (h) { try { h.focus({ preventScroll: true }); } catch (e) {} }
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

  function goNext() { STATE.step = STATE.step + 1; render(); }

  function heading(text, sub) {
    return '<h1 class="q-title" id="qTitle" tabindex="-1">' + text + "</h1>" + (sub ? '<p class="q-lede">' + sub + "</p>" : "");
  }

  // -----------------------------------------------------------------
  // Stop screens (Back returns to the question)
  // -----------------------------------------------------------------
  var stopReturnStep = 0;
  function stopTemplate(text) {
    return card('<div class="q-done"><h1 class="q-title" id="qTitle" tabindex="-1">Thanks for your interest</h1><p class="q-done-text">' + text + "</p>" +
      '<button type="button" class="q-link" id="qStopBack">Go back</button></div>');
  }
  function bindStopBack() {
    var b = document.getElementById("qStopBack");
    if (b) b.addEventListener("click", function () { STATE.step = stopReturnStep; render(); });
  }

  // -----------------------------------------------------------------
  // Steps
  // -----------------------------------------------------------------
  function stepTemplate(key) {
    if (key === "begin") return beginTemplate();
    if (key === "contact") return contactTemplate();
    if (key === "consent") return consentTemplate();
    return Q.render(questionFor(key), STATE.answers);
  }

  function bindStepEvents(key) {
    if (key === "begin") return bindBegin();
    if (key === "contact") return bindContact();
    if (key === "consent") return bindConsent();
    var q = questionFor(key);
    Q.bind(applyRoot, q, STATE.answers, function (res) {
      if (res && res.stop === "under18") { stopReturnStep = STATE.step; STATE.step = -1; render(); return; }
      // Story-only rule: the project isn't open to New York accidents.
      if (q.id === "state" && STATE.answers.state === "NY") { stopReturnStep = STATE.step; STATE.step = -2; render(); return; }
      goNext();
    });
  }

  // Let's Begin — identical for every applicant.
  function beginTemplate() {
    STATE.answers.incentive_terms_shown = isIncentiveApplicant();
    return heading("Let&rsquo;s begin.", "A few quick questions about you and your accident. Most people finish in about two minutes.") +
      '<button type="button" class="q-btn" id="qBeginBtn">Let&rsquo;s Begin</button>';
  }
  function bindBegin() {
    // Guards a double tap; a fresh flag is created every time this
    // step renders (e.g. after Back).
    var advancing = false;
    document.getElementById("qBeginBtn").addEventListener("click", function () {
      if (advancing) return;
      advancing = true;
      goNext();
    });
  }

  // Contact details — phone, email and address on one screen, plus
  // the generic reward-eligibility box for reward-campaign applicants.
  function contactTemplate() {
    var a = STATE.answers;
    var steps = (typeof APPLY_CONFIG !== "undefined" && APPLY_CONFIG.PAYMENT_DISCLOSURE_STEPS) || [];
    return heading("How can we reach you?") +
      Q.field("qPhone", "Phone", a.phone, 'type="tel" inputmode="tel" autocomplete="tel-national" placeholder="(555) 555-5555"') +
      Q.field("qEmail", "Email", a.email, 'type="email" inputmode="email" autocomplete="email" autocapitalize="off" spellcheck="false" placeholder="you@example.com"') +
      Q.field("qAddress", "Address", a.address, 'type="text" autocomplete="street-address" placeholder="Street address, city, state"') +
      (rewardApplicant() && steps.length
        ? '<div class="q-box"><h2>Reward eligibility</h2><p class="q-hint" style="margin:0 0 6px;">Applying doesn&rsquo;t guarantee selection or a reward. To qualify for a reward:</p><ol>' +
          steps.map(function (s) { return "<li>" + Q.esc(s) + "</li>"; }).join("") + "</ol></div>"
        : "") +
      '<button type="button" class="q-btn" id="qContactContinue">Review &amp; Continue</button>';
  }
  function bindContact() {
    var phone = document.getElementById("qPhone"), email = document.getElementById("qEmail"), address = document.getElementById("qAddress");
    function setErr(el, msg) { document.getElementById(el.id + "Err").textContent = msg; el.toggleAttribute("aria-invalid", !!msg); }
    function submit() {
      var p = normalizePhone(phone.value), e = (email.value || "").trim(), ad = (address.value || "").trim();
      // 10 digits after normalization; the server re-validates.
      setErr(phone, p.length === 10 ? "" : "Please enter a valid 10-digit phone number.");
      setErr(email, /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? "" : "Please enter a valid email address.");
      setErr(address, ad ? "" : "Please enter your address.");
      var bad = [phone, email, address].filter(function (el) { return el.hasAttribute("aria-invalid"); })[0];
      if (bad) { bad.focus(); return; }
      STATE.answers.phone = p;
      STATE.answers.email = e;
      STATE.answers.address = ad;
      goNext();
    }
    document.getElementById("qContactContinue").addEventListener("click", submit);
    [phone, email, address].forEach(function (el) {
      el.addEventListener("keydown", function (ev) { if (ev.key === "Enter") { ev.preventDefault(); submit(); } });
    });
  }

  // Application Agreement (editorial consent) — the only consent in
  // the application and the only place that submits. One required,
  // never pre-checked checkbox. No attorney or third-party consent is
  // asked here: the optional legal resources are offered only after
  // submission, with their own separate disclosures and consent.
  // Where that offer may appear (legal-funnel.config.js), a plain
  // notice explains it.
  function personalizationNoticeShown() {
    return !!(LF && LF.offerAllowed(window.location.hostname));
  }
  function consentTemplate() {
    var text = rewardApplicant() ? APPLY_CONFIG.RECRUITMENT_CONSENT : APPLY_CONFIG.RECRUITMENT_CONSENT_GENERAL;
    return heading("Almost done &mdash; one final step", "Review the agreement below, then submit your application.") +
      '<p class="apply-consent-text" style="margin:14px 0 0;">' + Q.esc(text) + "</p>" +
      '<div class="apply-consent-row">' +
      '<input type="checkbox" id="qConsentAgreement"' + (STATE.answers.consent === true ? " checked" : "") + ">" +
      '<label class="apply-consent-text" for="qConsentAgreement">I agree and consent to the above.</label>' +
      "</div>" +
      '<p class="q-err" id="qConsentError" role="alert"></p>' +
      (personalizationNoticeShown() ? '<p class="q-notice">' + Q.esc(LF.notice.text) + "</p>" : "") +
      // Notice at collection (privacy laws): one line, no new consent.
      '<p class="q-hint" style="margin:12px 0 0;">We don&rsquo;t sell your information. See our <a href="/privacy" target="_blank" rel="noopener">Privacy Policy</a> and <a href="/consumer-health-data" target="_blank" rel="noopener">Consumer Health Data Privacy Policy</a>.</p>' +
      '<button type="button" class="q-btn" id="qConsentSubmit">Submit My Application</button>';
  }
  function bindConsent() {
    var box = document.getElementById("qConsentAgreement");
    box.addEventListener("change", function () { STATE.answers.consent = box.checked; });
    document.getElementById("qConsentSubmit").addEventListener("click", function () {
      validateAndSubmitFromConsent(box.checked);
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
    STATE.answers.personalization_notice_version = personalizationNoticeShown() ? LF.notice.version : "";
    var btn = document.getElementById("qConsentSubmit");
    if (btn) { btn.disabled = true; btn.textContent = "Submitting\u2026"; }

    STATE.answers.trustedform_cert_url = "";
    handleSubmit();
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
      // On a preview address the page also asks the server not to save
      // anything (the server decides; it never applies on production).
      if (LF && LF.isPreviewHost(window.location.hostname)) payload.preview_dry_run = true;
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
        STATE.isDuplicate = !!result.duplicate;
        STATE.usVerificationFailed = !!result.usVerificationFailed;
        STATE.dryRun = !!result.dryRun;
        // Server-issued eligibility pass (only for qualified, accepted
        // applications); required by legal-route for live campaigns.
        STATE.routeToken = typeof result.routeToken === "string" ? result.routeToken : "";
        var accepted = result.ok && !STATE.isDuplicate && !STATE.usVerificationFailed;

        // Analytics: only a real, accepted, new application counts.
        // No answers, IDs or contact details are sent (analytics.js).
        if (result.ok && !STATE.isDuplicate && !STATE.usVerificationFailed && !isTestMode && typeof window.C2C_TRACK === "function") {
          window.C2C_TRACK("application_submit_success", {});
        }
        if (accepted) sendEvent("story_application_completed");


        STATE.step = getTotalSteps() + 1;
        render();
        // The confirmation is already on screen; the optional card can
        // only be added below it.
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
  // Optional legal resources card (after a successful submission)
  // -----------------------------------------------------------------
  // Shown only when ALL are true: the offer is allowed on this host
  // (legal-funnel.config.js), the applicant is a potential legal
  // candidate (questionnaire.js) and the server reports an active
  // route for a story referral in their state. Otherwise the
  // confirmation is all they see. Nothing about it goes to analytics.
  function maybeShowOffer() {
    if (!LF || !window.C2C_LEGAL_CALL || !LF.offerAllowed(window.location.hostname)) return;
    if (!Q.classify(STATE.answers).qualified) return;
    window.C2C_LEGAL_CALL.route({ source: LF.sources.story, state: STATE.answers.state, candidate: true, token: STATE.routeToken || "" })
      .then(function (route) {
        var el = document.getElementById("legalOffer");
        if (!el || !route || !route.available || !route.campaign) return;
        var c = route.campaign;
        sendEvent("legal_offer_displayed", { campaign_id: c.id, demo: !!c.demo });
        window.C2C_LEGAL_CALL.offer(el, {
          funnel: "story",
          route: route,
          onYes: function () {
            sendEvent("legal_offer_selected", { campaign_id: c.id, demo: !!c.demo });
            // Context for the call page, kept in this tab only (never in
            // the URL): source, the application reference and the state
            // used for routing. Nothing here goes to any advertiser.
            try {
              sessionStorage.setItem(LF.contextKey, JSON.stringify({
                source: LF.sources.story, applicant_id: STATE.applicantId, state: STATE.answers.state, candidate: true, token: STATE.routeToken || "", at: Date.now(),
              }));
            } catch (e) {}
            window.location.href = LF.legalPagePath + "?from=story";
          },
          onNo: function () { sendEvent("legal_offer_declined", { campaign_id: c.id, demo: !!c.demo }); },
        });
      });
  }

  // -----------------------------------------------------------------
  // Confirmation
  // -----------------------------------------------------------------
  var CHECK = '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  function thankYouTemplate() {
    if (STATE.usVerificationFailed) {
      return card('<div class="q-done"><h1 class="q-title" id="qTitle" tabindex="-1">We&rsquo;re sorry.</h1>' +
        '<p class="q-done-text">We&rsquo;re sorry, but Crash2Claim applications are currently available only to U.S.-based participants with a valid U.S. phone number.</p></div>');
    }
    if (STATE.isDuplicate) {
      return card('<div class="q-done"><h1 class="q-title" id="qTitle" tabindex="-1">You&rsquo;re all set.</h1>' +
        '<p class="q-done-text">It looks like you&rsquo;ve already submitted an application. If we need anything else, we&rsquo;ll be in touch.</p></div>');
    }
    return card(
      '<div class="q-done"><div class="q-done-ic" aria-hidden="true">' + CHECK + "</div>" +
      '<h1 class="q-title" id="qTitle" tabindex="-1">Application Submitted!</h1>' +
      '<p class="q-done-text">Thank you for sharing your story with Crash2Claim. We&rsquo;ll be in touch with the next steps.</p>' +
      '<p class="q-ref">Reference ID: ' + Q.esc(STATE.applicantId || "") + "</p>" +
      (STATE.previewSample ? '<p class="q-notice">Preview sample: no application was submitted. Sample answers qualify for the optional legal resources card.</p>'
        : STATE.dryRun ? '<p class="q-notice">Preview only: this application was not saved, and no email or interview was started.</p>' : "") +
      "</div>" +
      '<div id="legalOffer" hidden></div>'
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

})();
