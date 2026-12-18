/**
 * Claim Calculator: interface
 * -----------------------------------------------------------------
 * Landing (Let's Begin) -> the shared core questions (questionnaire.js:
 * the same questions, options, order and screens as Share Your Story;
 * single-choice answers advance automatically) -> phone, email and
 * consent -> confirmation. Every completed questionnaire reaches the
 * contact screen; no advertiser rules live in this file. After a
 * submission, potential legal candidates see the shared optional
 * offer card (legal-call.js), which leads to the click-to-call page.
 *
 * Tracking (analytics.js; no personal data, no answers):
 *   claim_calculator_start, claim_step_completed {step, step_id},
 *   claim_questionnaire_completed, claim_contact_form_view,
 *   claim_lead_submitted, claim_lead_accepted,
 *   claim_lead_rejected {reason}
 * Names, contact details and answers (fault, treatment, ...) are
 * never sent to analytics.
 * -----------------------------------------------------------------
 */
(function () {
  "use strict";

  var CFG = window.C2C_CLAIM;
  var CONSENT = window.C2C_CLAIM_CONSENT;
  var root = document.getElementById("cc");
  if (!CFG || !CONSENT || !root) return;

  var QQ = window.C2C_Q;
  if (!QQ) return;
  var CORE = QQ.CORE; // name + accident questions, shared with Share Your Story
  var TOTAL = CORE.length + 1; // core questions + contact
  var reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var landingHtml = root.innerHTML;
  var isProduction = /^(www\.)?crash2claim\.com$/i.test(window.location.hostname);
  var track = function (e, p) { if (window.C2C_TRACK) window.C2C_TRACK(e, p || {}); };

  var S = freshState();
  function freshState() {
    return {
      screen: "landing", // landing | begin | <core question id> | contact | under18 | done
      answers: {}, startedAt: 0, submissionId: "",
      contact: { firstName: "", lastName: "", phone: "", email: "" },
      consent: false, consentAt: "", touched: {}, sending: false, result: null, formError: "",
    };
  }

  var ICON = {
    back: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5M11 18l-6-6 6-6"/></svg>',
    chev: '<svg class="cc-chev" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>',
    down: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>',
    checkCircle: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9.5"/><path d="M8 12.3l2.7 2.7L16 9.6"/></svg>',
    almost: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9.5"/><path d="M8 12.3l2.7 2.7L16 9.6"/></svg>',
    done: '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  };

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function qIndex(screen) { for (var i = 0; i < CORE.length; i++) if (CORE[i].id === screen) return i; return -1; }

  // ---------------------------------------------------------------
  // Attribution (attribution.js keys + a few extra campaign keys)
  // ---------------------------------------------------------------
  var ATTR_KEY = "c2c_claim_attr";
  function captureExtra() {
    var params = new URLSearchParams(window.location.search);
    var stored = {};
    try { stored = JSON.parse(sessionStorage.getItem(ATTR_KEY) || "{}"); } catch (e) {}
    CFG.extraAttributionKeys.forEach(function (k) { var v = params.get(k); if (v) stored[k] = v.slice(0, 200); });
    try { sessionStorage.setItem(ATTR_KEY, JSON.stringify(stored)); } catch (e) {}
  }
  function attribution() {
    var a = {};
    try { if (typeof getAttribution === "function") a = getAttribution() || {}; } catch (e) {}
    try { var x = JSON.parse(sessionStorage.getItem(ATTR_KEY) || "{}"); Object.keys(x).forEach(function (k) { a[k] = x[k]; }); } catch (e) {}
    return a;
  }
  try { if (typeof captureAttribution === "function") captureAttribution(); } catch (e) {}
  captureExtra();
  var isTest = /[?&]test=1\b/.test(window.location.search);

  // ---------------------------------------------------------------
  // Navigation (browser Back button steps back through the funnel)
  // ---------------------------------------------------------------
  // "begin" is the Let's Begin card (not a question, not a step).
  var ORDER = ["landing", "begin"].concat(CORE.map(function (q) { return q.id; })).concat(["contact"]);
  function stepOf(screen) { var i = qIndex(screen); return i >= 0 ? i + 1 : screen === "contact" ? TOTAL : 0; }
  function go(screen, dir, opts) {
    S.screen = screen;
    opts = opts || {};
    if (opts.push) history.pushState({ cc: screen }, "");
    else if (opts.replace) history.replaceState({ cc: screen }, "");
    render(dir || "fwd", opts.focus !== false);
  }
  // A screen can be shown only once everything before it is answered.
  function answeredCore(q) { return q.type === "name" ? !!(S.answers.firstName && S.answers.lastName) : !!S.answers[q.id]; }
  function reachable(screen) {
    var i = qIndex(screen);
    if (screen === "landing") return true;
    if (!S.startedAt) return false;
    if (screen === "begin") return true;
    var upto = screen === "contact" ? CORE.length : i;
    if (upto < 0) return false;
    for (var k = 0; k < upto; k++) if (!answeredCore(CORE[k])) return false;
    return true;
  }
  window.addEventListener("popstate", function (e) {
    var target = (e.state && e.state.cc) || "landing";
    if (S.screen === "done") { S = freshState(); go("landing", "back", { replace: true }); return; }
    if (S.sending) { history.pushState({ cc: S.screen }, ""); return; }
    if (ORDER.indexOf(target) === -1 || !reachable(target)) target = "landing";
    go(target, ORDER.indexOf(target) < ORDER.indexOf(S.screen) ? "back" : "fwd");
  });
  history.replaceState({ cc: "landing" }, "");

  function back() {
    if (history.state && history.state.cc && history.state.cc !== "landing") history.back();
    else go("landing", "back");
  }

  // ---------------------------------------------------------------
  // Validation
  // ---------------------------------------------------------------
  var NAME_RE = /^[A-Za-zÀ-ɏ][A-Za-zÀ-ɏ' .-]{0,49}$/;
  function phoneDigits(v) { return String(v || "").replace(/\D/g, "").replace(/^1(?=\d{10}$)/, ""); }
  function nameError(id) {
    var v = String(S.contact[id] || "").trim();
    var label = id === "firstName" ? "first" : "last";
    return NAME_RE.test(v) ? "" : v ? "Please enter a valid " + label + " name." : "Please enter your " + label + " name.";
  }
  function contactError(id) {
    var v = String(S.contact[id] || "").trim();
    if (id === "phone") { var d = phoneDigits(v); return /^[2-9]\d{2}[2-9]\d{6}$/.test(d) && !/^(\d)\1{9}$/.test(d) ? "" : v ? "Please enter a valid 10-digit US phone number." : "Please enter your phone number."; }
    if (id === "email") return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) ? "" : v ? "Please enter a valid email address." : "Please enter your email address.";
    return nameError(id);
  }
  function formatPhone(v) {
    var d = String(v).replace(/\D/g, "");
    if (d.length === 11 && d[0] === "1") d = d.slice(1);
    d = d.slice(0, 10);
    if (d.length < 4) return d;
    if (d.length < 7) return "(" + d.slice(0, 3) + ") " + d.slice(3);
    return "(" + d.slice(0, 3) + ") " + d.slice(3, 6) + "-" + d.slice(6);
  }

  // ---------------------------------------------------------------
  // Rendering
  // ---------------------------------------------------------------
  function field(id, label, attrs) {
    var err = S.touched[id] ? contactError(id) : "";
    return QQ.field("cc-" + id, label, S.contact[id], 'name="' + id + '" ' + attrs, err);
  }

  // Shared question screens (questionnaire.js + styles-questionnaire.css).
  // Let's Begin card, shared look with Share Your Story (q-begin).
  function beginScreen() {
    return '<h1 class="q-title" id="qTitle" tabindex="-1">Let&rsquo;s begin.</h1>' +
      '<p class="q-lede">A few quick questions about you and your accident. Most people finish in about two minutes.</p>' +
      '<button type="button" class="q-btn" data-action="begin">Let&rsquo;s Begin</button>';
  }

  function coreScreen(i) {
    return QQ.header(i + 1, TOTAL) + QQ.render(CORE[i], S.answers);
  }

  function contactReady() { return S.consent && !contactError("phone") && !contactError("email"); }

  function contactScreen() {
    return QQ.header(TOTAL, TOTAL) +
      '<p class="cc-almost">' + ICON.almost + " You&rsquo;re almost done!</p>" +
      '<h1 class="q-title cc-q--final" id="qTitle" tabindex="-1">Explore your settlement potential, ' + esc(S.answers.firstName || "") + ".</h1>" +
      '<p class="q-lede">An attorney can help you understand your legal options and potential compensation following an accident.</p>' +
      '<hr class="cc-rule">' +
      '<form class="cc-form" novalidate>' +
      field("phone", "Phone number", 'type="tel" inputmode="tel" autocomplete="tel-national" maxlength="14" placeholder="(555) 000-0000"') +
      field("email", "Email address", 'type="email" inputmode="email" autocomplete="email" maxlength="254" placeholder="Email address"') +
      '<label class="cc-consent"><input type="checkbox" name="consent"' + (S.consent ? " checked" : "") + "><span>" + esc(CONSENT.text(CONSENT.current)) + "</span></label>" +
      '<div class="cc-hp" aria-hidden="true"><label>Company <input type="text" name="company" tabindex="-1" autocomplete="off"></label></div>' +
      '<p class="cc-formerr" role="alert">' + esc(S.formError) + "</p>" +
      '<button class="q-btn cc-cta" type="submit"' + (contactReady() ? "" : ' aria-disabled="true"') + ">" +
      (S.sending ? '<span class="cc-sending" aria-hidden="true"></span> Sending&hellip;' : 'Connect Me With an Attorney <span aria-hidden="true">&rarr;</span>') + "</button>" +
      '<p class="cc-free">Free to submit &middot; No obligation</p>' +
      "</form>" +
      // Notice at collection (privacy laws): one line, no new consent.
      '<p class="cc-legal">We use your answers to respond to you and, if you choose, show you optional resources. We don&rsquo;t sell your information or send your answers to advertisers.</p>' +
      '<p class="cc-legal"><a href="/privacy" target="_blank" rel="noopener">Privacy Policy</a> | <a href="/consumer-health-data" target="_blank" rel="noopener">Consumer Health Data</a> | <a href="/terms" target="_blank" rel="noopener">Terms of Use</a></p>' +
      (isProduction ? "" : '<p class="cc-preview">Preview only: nothing you enter here is stored or sent.</p>');
  }

  function doneScreen() {
    var r = S.result || {};
    var dup = r.status === "duplicate";
    return '<div class="q-done"><div class="q-done-ic" aria-hidden="true">' + ICON.done + "</div>" +
      '<h1 class="q-title" id="qTitle" tabindex="-1">' + (dup ? "We already have your request." : "Your request has been received.") + "</h1>" +
      '<p class="q-done-text">' + (dup
        ? "We received a request with this phone number recently, so there&rsquo;s no need to send it again."
        : "Thanks, " + esc(S.answers.firstName || "") + ". We&rsquo;ve received your information. Crash2Claim may contact you by phone or text about your accident inquiry and the attorney connection options that may be available to you.") + "</p>" +
      (r.leadId ? '<p class="q-ref">Reference: ' + esc(r.leadId) + "</p>" : "") +
      (r.previewSample ? '<p class="cc-preview">Preview sample: nothing was submitted. Sample answers qualify for the optional legal resources card.</p>'
        : r.dryRun ? '<p class="cc-preview">Preview only: nothing was stored or sent.</p>' : "") +
      "</div>" +
      // Optional offer card (legal-call.js), only for potential legal
      // candidates with an active route; otherwise stays empty.
      '<div id="ccLegalOffer" hidden></div>' +
      '<div class="cc-links"><a class="q-btn" href="/stories">Watch real accident stories</a>' +
      '<a class="cc-dark-btn" href="/resources/legal">Read our legal resources</a></div>';
  }

  function under18Screen() {
    return '<div class="q-done"><h1 class="q-title" id="qTitle" tabindex="-1">Thanks for your interest</h1>' +
      '<p class="q-done-text">The Claim Calculator is only available to people 18 or older.</p></div>' +
      '<div class="cc-links"><a class="cc-dark-btn" href="/resources/legal">Read our legal resources</a></div>';
  }

  // The shared offer card (same as Share Your Story). Shown only where
  // legal-funnel.config.js allows it (not crash2claim.com until
  // approved), never for duplicates, only for potential legal
  // candidates (questionnaire.js) and only when the server reports an
  // active campaign for a Claim Calculator visitor in this state.
  // "Yes" opens the click-to-call page; nothing is dialed or sent to
  // an advertiser, and nothing goes to analytics.
  function mountOffer() {
    var el = root.querySelector("#ccLegalOffer");
    var LF = window.C2C_LEGAL_FUNNEL;
    var r = S.result || {};
    if (!el || !LF || !window.C2C_LEGAL_CALL || !LF.offerAllowed(window.location.hostname)) return;
    if (r.status === "duplicate" || !QQ.classify(S.answers).qualified) return;
    var state = S.answers.state || "";
    var ev = function (name, campaign) {
      try {
        fetch(LF.eventsEndpoint, {
          method: "POST", headers: { "Content-Type": "application/json" }, keepalive: true,
          body: JSON.stringify({ event: name, test: isTest, page: "claim-calculator", source: LF.sources.claim, applicant_id: r.leadId || "", attribution: attribution(), campaign_id: campaign.id, demo: !!campaign.demo }),
        }).catch(function () {});
      } catch (e) {}
    };
    var token = typeof r.routeToken === "string" ? r.routeToken : "";
    window.C2C_LEGAL_CALL.route({ source: LF.sources.claim, state: state, candidate: true, token: token }).then(function (route) {
      if (!route || !route.available || !route.campaign || S.screen !== "done") return;
      var c = route.campaign;
      ev("legal_offer_displayed", c);
      window.C2C_LEGAL_CALL.offer(el, {
        funnel: "claim",
        route: route,
        onYes: function () {
          ev("legal_offer_selected", c);
          // Context for the call page, kept in this tab only (never in
          // the URL): the server's eligibility pass and the state.
          try {
            sessionStorage.setItem(LF.contextKey, JSON.stringify({ source: LF.sources.claim, state: state, token: token, at: Date.now() }));
          } catch (e) {}
          window.location.href = LF.legalPagePath + "?from=claim";
        },
        onNo: function () { ev("legal_offer_declined", c); },
      });
    });
  }

  function render(dir, focus) {
    var s = S.screen, html;
    var i = qIndex(s);
    if (s === "landing") html = landingHtml;
    else if (s === "begin") html = beginScreen();
    else if (i >= 0) html = coreScreen(i);
    else if (s === "contact") html = contactScreen();
    else if (s === "under18") html = under18Screen();
    else html = doneScreen();
    // The About text is for the landing page only: minimal copy in the funnel.
    document.body.classList.toggle("cc-in-funnel", s !== "landing");
    if (s === "landing") { root.innerHTML = html; startTally(); }
    else root.innerHTML = '<div class="cc-screen q-screen' + (s === "begin" ? " q-begin" : "") + '" data-screen="' + s + '">' + html + "</div>";
    var screen = root.firstElementChild;
    if (!reduceMotion && dir && screen) screen.classList.add(dir === "back" ? "cc-in-back" : "cc-in-fwd");
    bind();
    if (s === "done") mountOffer();
    if (focus) {
      if (i >= 0) QQ.focus(root, CORE[i]);
      else { var h = root.querySelector("#qTitle"); if (h) h.focus({ preventScroll: true }); }
      var top = root.getBoundingClientRect().top;
      if (top < 0) window.scrollTo({ top: window.scrollY + top - 80, behavior: reduceMotion ? "auto" : "smooth" });
    }
  }

  // ---------------------------------------------------------------
  // Steps
  // ---------------------------------------------------------------
  function completed(screen, stepId) {
    track("claim_step_completed", { step: stepOf(screen), step_id: stepId });
  }

  function answered(i) {
    completed(CORE[i].id, CORE[i].id);
    if (i + 1 < CORE.length) { go(CORE[i + 1].id, "fwd", { push: true }); return; }
    track("claim_questionnaire_completed", { steps: TOTAL - 1 });
    if (!S.submissionId) S.submissionId = uuid();
    go("contact", "fwd", { push: true });
    track("claim_contact_form_view", {});
    loadTrustedForm();
  }

  function bindCore(i) {
    QQ.bind(root, CORE[i], S.answers, function (res) {
      if (res && res.stop === "under18") { go("under18", "fwd", { push: true }); return; }
      answered(i);
    });
  }

  // Shared input wiring: live error updates once a field was touched.
  function wireFields(form, ids, onChange) {
    ids.forEach(function (id) {
      var input = form.querySelector("#cc-" + id);
      function showErr() {
        var err = S.touched[id] ? contactError(id) : "";
        form.querySelector("#cc-" + id + "Err").textContent = err;
        if (err) input.setAttribute("aria-invalid", "true"); else input.removeAttribute("aria-invalid");
      }
      input.addEventListener("input", function (e) {
        if (id === "phone" && !/^delete/.test(e.inputType || "")) input.value = formatPhone(input.value);
        S.contact[id] = input.value;
        if (S.touched[id]) showErr();
        onChange();
      });
      input.addEventListener("blur", function () {
        if (id === "phone") { input.value = formatPhone(input.value); S.contact.phone = input.value; }
        if (input.value) S.touched[id] = true;
        showErr();
        onChange();
      });
      input._showErr = showErr;
    });
  }
  function touchAll(form, ids) {
    ids.forEach(function (id) { S.touched[id] = true; form.querySelector("#cc-" + id)._showErr(); });
    var bad = ids.filter(function (id) { return contactError(id); })[0];
    if (bad) form.querySelector("#cc-" + bad).focus();
    return !bad;
  }

  function bindContact() {
    var form = root.querySelector(".cc-form");
    var btn = form.querySelector(".cc-cta");
    var ids = ["phone", "email"];
    function refreshBtn() { if (contactReady()) btn.removeAttribute("aria-disabled"); else btn.setAttribute("aria-disabled", "true"); }
    wireFields(form, ids, refreshBtn);
    form.querySelector('input[name="consent"]').addEventListener("change", function (e) {
      S.consent = e.target.checked;
      S.consentAt = S.consent ? new Date().toISOString() : "";
      if (S.consent) setFormError("");
      refreshBtn();
    });
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      if (S.sending) return;
      if (!touchAll(form, ids)) return;
      if (!S.consent) { setFormError("Please check the box to agree before continuing."); return; }
      submit(form);
    });
  }

  function setFormError(msg) {
    S.formError = msg;
    var el = root.querySelector(".cc-formerr");
    if (el) el.textContent = msg;
  }

  function submit(form) {
    S.sending = true;
    setFormError("");
    var btn = form.querySelector(".cc-cta");
    btn.innerHTML = '<span class="cc-sending" aria-hidden="true"></span> Sending&hellip;';
    btn.setAttribute("aria-busy", "true");
    track("claim_lead_submitted", {});
    var tf = document.querySelector('input[name="xxTrustedFormCertUrl"]');
    var version = CONSENT.current;
    var body = {
      submissionId: S.submissionId,
      answers: S.answers,
      contact: { firstName: S.answers.firstName || "", lastName: S.answers.lastName || "", phone: phoneDigits(S.contact.phone), email: S.contact.email.trim() },
      consent: { agreed: true, version: version, text: CONSENT.text(version), checkedAt: S.consentAt },
      pageUrl: window.location.href.split("#")[0],
      referrer: document.referrer || "",
      attribution: attribution(),
      trustedformCertUrl: tf ? tf.value : "",
      test: isTest,
      elapsedMs: Date.now() - S.startedAt,
      company: (form.querySelector('input[name="company"]') || {}).value || "",
    };
    fetch(CFG.submitEndpoint, {
      method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin", body: JSON.stringify(body),
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (data) { return { http: r.status, data: data || {} }; });
    }).then(function (res) {
      S.sending = false;
      var d = res.data;
      if (d.status === "accepted" || d.status === "duplicate") {
        S.result = d;
        if (d.status === "accepted") track("claim_lead_accepted", {});
        else track("claim_lead_rejected", { reason: "duplicate" });
        go("done", "fwd", { replace: true });
        return;
      }
      var reason = d.status === "collection_disabled" ? "collection_disabled" : res.http === 429 ? "rate_limited" : d.error ? "validation" : "error";
      track("claim_lead_rejected", { reason: reason });
      render(null, false);
      setFormError(reason === "collection_disabled"
        ? "We can’t accept requests online just yet. Please check back soon."
        : reason === "rate_limited"
          ? "Too many attempts. Please wait a few minutes and try again."
          : d.error === "consent_required"
            ? "The consent wording has changed. Please refresh the page and try again."
            : d.error ? "Please check your details and try again." : "Something went wrong. Please try again.");
    }).catch(function () {
      S.sending = false;
      render(null, false);
      setFormError("We couldn’t send your request. Please check your connection and try again.");
    });
  }

  // TrustedForm (only if enabled in claim.config.js).
  var tfLoaded = false;
  function loadTrustedForm() {
    if (!CFG.trustedForm || !CFG.trustedForm.enabled || tfLoaded) return;
    tfLoaded = true;
    var s = document.createElement("script");
    s.async = true;
    s.src = "https://api.trustedform.com/trustedform.js?field=xxTrustedFormCertUrl&use_tagged_consent=true&l=" + Date.now() + Math.random();
    document.body.appendChild(s);
  }

  function uuid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    var b = new Uint8Array(16);
    crypto.getRandomValues(b);
    b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
    var h = Array.prototype.map.call(b, function (x) { return (x + 256).toString(16).slice(1); }).join("");
    return h.slice(0, 8) + "-" + h.slice(8, 12) + "-" + h.slice(12, 16) + "-" + h.slice(16, 20) + "-" + h.slice(20);
  }

  // ---------------------------------------------------------------
  // Events
  // ---------------------------------------------------------------
  function bind() {
    var s = S.screen, i = qIndex(s);
    var start = root.querySelector('[data-action="start"]');
    if (start) {
      start.disabled = false;
      start.addEventListener("click", function () {
        S = freshState();
        S.startedAt = Date.now();
        track("claim_calculator_start", {});
        go("begin", "fwd", { push: true });
      });
    }
    var begin = root.querySelector('[data-action="begin"]');
    if (begin) begin.addEventListener("click", function () { go(CORE[0].id, "fwd", { push: true }); });
    var b = root.querySelector("[data-q-back]");
    if (b) b.addEventListener("click", back);
    if (i >= 0) bindCore(i);
    if (s === "contact") bindContact();
  }

  bind();
  startTally();

  // ---------------------------------------------------------------
  // Landing: animated example counter. Counts up through a few EXAMPLE
  // figures (labeled on the page as illustrative, not an estimate, a
  // past settlement or a guaranteed amount). Display only: it never
  // reads answers and has nothing to do with the questionnaire or its
  // rules. Runs only while visible; static with reduced motion.
  // ---------------------------------------------------------------
  function startTally() {
    var el = root.querySelector("[data-tally]");
    var bar = root.querySelector("[data-tally-bar]");
    if (!el || reduceMotion || !window.requestAnimationFrame) return;
    var EXAMPLES = [8500, 27500, 64000];
    var COUNT_MS = 1400, HOLD_MS = 2600;
    var fmt = function (n) { return "$" + Math.round(n).toLocaleString("en-US"); };
    var idx = 0, phaseStart = 0, visible = true, raf = 0;
    function frame(t) {
      if (!el.isConnected) return; // landing replaced by the questionnaire
      if (!visible || document.hidden) { phaseStart = 0; raf = 0; return; }
      if (!phaseStart) phaseStart = t;
      var target = EXAMPLES[idx], dt = t - phaseStart;
      var p = Math.min(1, dt / COUNT_MS), eased = 1 - Math.pow(1 - p, 3);
      el.textContent = fmt(target * eased);
      if (bar) bar.style.transform = "scaleX(" + eased.toFixed(3) + ")";
      if (dt >= COUNT_MS + HOLD_MS) { idx = (idx + 1) % EXAMPLES.length; phaseStart = t; }
      raf = requestAnimationFrame(frame);
    }
    function resume() { if (!raf && visible && !document.hidden && el.isConnected) raf = requestAnimationFrame(frame); }
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(function (entries) { visible = entries[0].isIntersecting; resume(); }).observe(el);
    }
    document.addEventListener("visibilitychange", resume);
    resume();
  }

  // ---------------------------------------------------------------
  // Preview-only direct links (deploy previews and localhost; ignored
  // on crash2claim.com):
  //   ?preview=begin    the Let's Begin card
  //   ?preview=results  the completion screen for a qualified sample
  //                     visitor, with the optional legal resources card
  // Nothing is submitted, stored or tracked.
  // ---------------------------------------------------------------
  (function previewScreen() {
    var LF = window.C2C_LEGAL_FUNNEL;
    var which = new URLSearchParams(window.location.search).get("preview");
    if (!which || !LF || !LF.isPreviewHost(window.location.hostname)) return;
    S = freshState();
    S.startedAt = Date.now();
    if (which === "begin") { go("begin", null, { replace: true }); return; }
    if (which === "results") {
      S.answers = { accidentType: "car", firstName: "Sam", lastName: "Sample", dob: "1990-04-12", state: "FL", accidentAge: "1_3m", claimStatus: "ongoing", circumstance: "rear_end", fault: "other_party", injured: "yes", treatment: "yes_immediate", attorney: "looking" };
      S.result = { status: "accepted", leadId: "", dryRun: true, previewSample: true };
      go("done", null, { replace: true }); // render() mounts the offer
    }
  })();
})();
