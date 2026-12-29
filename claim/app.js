/**
 * Claim Calculator: interface
 * -----------------------------------------------------------------
 * Landing (Let's Begin) -> the shared core questions (questionnaire.js:
 * the same questions, options, order and screens as Share Your Story;
 * single-choice answers advance automatically) -> phone, email and
 * consent -> results. Every completed questionnaire reaches the
 * contact screen; no advertiser rules live in this file. After a
 * submission the results card shows one of three tiers
 * (claim/results.js, from the answers). Tiers 1-2 get the embedded
 * "Connect with an Attorney" call (legal-call.js inline), disabled
 * until an approved campaign is live; tier 3 gets Explore Legal
 * Resources.
 *
 * Tracking (analytics.js; no personal data, no answers):
 *   claim_calculator_start, claim_step_completed {step, step_id},
 *   claim_questionnaire_completed, claim_contact_form_view,
 *   claim_lead_submitted, claim_lead_accepted,
 *   claim_lead_rejected {reason}
 * Names, contact details and answers (fault, treatment, ...) are
 * never sent to analytics. (analytics.js drops every claim_* event.)
 *
 * First-party funnel measurement (funnel-event only, never Google or
 * Meta; question IDs and step numbers, never answers, no tier):
 *   evaluator_page_viewed, evaluator_started,
 *   evaluator_step_completed {step, step_id}, evaluator_completed,
 *   evaluator_submit_result {result}
 * Each carries the visit's session_id and the ad click's utm_* /
 * sub1-sub5 values (legal-call.js sendEvent).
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
  var TOTAL = CORE.length; // the questions; the results page has no progress bar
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
      route: null, ack: false, // legal-route answer for the results page; advertiser acknowledgment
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
  // attribution.js (on every page) now captures every key, including
  // sub1-sub5, campaign_id and source_id, as one set per ad click. The
  // older evaluator-only store fills in a key only when attribution.js
  // has none (a visit that began before this change), so values from
  // two different clicks are never mixed.
  function attribution() {
    var a = {};
    try { if (typeof getAttribution === "function") a = getAttribution() || {}; } catch (e) {}
    if (!Object.keys(a).length) {
      try { var x = JSON.parse(sessionStorage.getItem(ATTR_KEY) || "{}"); Object.keys(x).forEach(function (k) { if (!a[k]) a[k] = x[k]; }); } catch (e) {}
    }
    return a;
  }
  function sessionId() { try { return typeof getSessionId === "function" ? getSessionId() : ""; } catch (e) { return ""; } }
  try { if (typeof captureAttribution === "function") captureAttribution(); else captureExtra(); } catch (e) {}
  var isTest = /[?&]test=1\b/.test(window.location.search);

  // ---------------------------------------------------------------
  // Navigation (browser Back button steps back through the funnel)
  // ---------------------------------------------------------------
  // "begin" is the Let's Begin card (not a question, not a step).
  var ORDER = ["landing", "begin"].concat(CORE.map(function (q) { return q.id; })).concat(["results"]);
  function stepOf(screen) { var i = qIndex(screen); return i >= 0 ? i + 1 : 0; }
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
    var upto = screen === "results" ? CORE.length : i;
    if (upto < 0) return false;
    for (var k = 0; k < upto; k++) if (!answeredCore(CORE[k])) return false;
    return true;
  }
  window.addEventListener("popstate", function (e) {
    var target = (e.state && e.state.cc) || "landing";
    if (S.result) { S = freshState(); go("landing", "back", { replace: true }); return; } // already submitted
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
      '<p class="q-lede">A few quick questions about you and your accident.</p>' +
      '<button type="button" class="q-btn" data-action="begin">Let&rsquo;s Begin</button>';
  }

  function coreScreen(i) {
    return QQ.header(i + 1, TOTAL) + QQ.render(CORE[i], S.answers);
  }

  // Results card (claim/results.js decides the tier from the answers;
  // only the matching tier is rendered). Everything is centered.
  var RICON = {
    check: '<svg viewBox="0 0 48 48" width="56" height="56" aria-hidden="true"><circle cx="24" cy="24" r="22" fill="currentColor"/><path d="M14 24.5l7 7L34.5 18" fill="none" stroke="#fff" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    scales: '<svg viewBox="0 0 48 48" width="56" height="56" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M24 6v34M14 42h20M10 12h28M24 9.5a2.5 2.5 0 1 0 0 .01"/><path d="M10 12L4 26h12z"/><path d="M4 26a6 6 0 0 0 12 0"/><path d="M38 12l-6 14h12z"/><path d="M32 26a6 6 0 0 0 12 0"/></svg>',
    search: '<svg viewBox="0 0 48 48" width="56" height="56" fill="none" stroke="currentColor" stroke-width="3.6" stroke-linecap="round" aria-hidden="true"><circle cx="20.5" cy="20.5" r="13"/><path d="M30.5 30.5L42 42"/></svg>',
    phone: '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 3.5h3.2l1.6 4.3-2.2 1.5a11.5 11.5 0 0 0 7.1 7.1l1.5-2.2 4.3 1.6V19a1.5 1.5 0 0 1-1.6 1.5A16.5 16.5 0 0 1 3.5 5.1 1.5 1.5 0 0 1 5 3.5z"/></svg>',
    book: '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 6.5C10.3 5.2 7.8 4.5 4 4.5v13c3.8 0 6.3.7 8 2 1.7-1.3 4.2-2 8-2v-13c-3.8 0-6.3.7-8 2z"/><path d="M12 6.5v13"/></svg>',
  };
  // Heading over the contact form: with a call campaign the visitor can
  // call Crash2Claim's own line (never "an attorney"); without one the
  // form only submits the request.
  function callLabel(cp) { return cp ? (cp.firstParty ? "Talk With Crash2Claim" : "Call About Legal Options") : "Submit Your Request"; }
  // Submitting never dials; the call button appears after submission.
  function submitLabel() { return '<span>Submit My Request</span>'; }
  var NOT_YET = "Our phone line isn\u2019t available right now. You can still submit your request and read our legal resources.";
  var NOT_YET_DONE = "Our phone line isn\u2019t available right now. You can read our <a href=\"/resources/legal\">legal resources</a> anytime.";
  var NO_AREA = "Our phone line isn\u2019t available for your area right now. You can still submit your request and read our legal resources.";
  // Notice at collection (above the consent checkbox).
  var NOTICE = 'We use your information to process your request. Injury and treatment answers are health information. ' +
    'We do not sell your information, share it with law firms or use it for marketing calls or texts. ' +
    '<span class="cr-links"><a href="/privacy" target="_blank" rel="noopener">Privacy Policy</a> | <a href="/consumer-health-data" target="_blank" rel="noopener">Consumer Health Data Policy</a></span>';
  function tierContent() { return window.C2C_CLAIM_RESULTS.content(S.answers, S.answers.firstName); }
  function callAllowed() {
    var LF = window.C2C_LEGAL_FUNNEL;
    return !!(LF && window.C2C_LEGAL_CALL && LF.offerAllowed(window.location.hostname));
  }
  // The campaign the server returned for this visitor (call type only).
  function campaign() {
    var r = S.route;
    return r && r.available && r.campaign && r.campaign.type === "call" ? r.campaign : null;
  }

  function resultCard(c) {
    return '<p class="cr-kicker">Preliminary Claim Check Results</p>' +
      '<section class="cr-card" aria-labelledby="qTitle">' +
      '<div class="cr-ic">' + RICON[c.icon] + "</div>" +
      '<h1 class="cr-h" id="qTitle" tabindex="-1">' + esc(c.headline) + "</h1>" +
      '<p class="cr-badge">' + esc(c.badge) + "</p>" +
      c.body.map(function (t, k) { return '<p class="cr-text' + (k ? " cr-text--sub" : "") + '">' + esc(t) + "</p>"; }).join("") +
      "</section>";
  }

  // Advertiser acknowledgment checkbox (only when a campaign requires
  // one), shown on this page above the button. For a campaign whose
  // acknowledgment is captured by the affirmative selection itself
  // (the "Connect with an Attorney" button) there is no checkbox: the
  // acknowledgment text is the disclaimer directly under the button
  // and is recorded on submit, see ackAtSelection().
  function ackAtSelection(cp) {
    return !!(window.C2C_LEGAL_CALL && window.C2C_LEGAL_CALL.ackAtSelection && window.C2C_LEGAL_CALL.ackAtSelection(cp));
  }
  function ackHtml(cp) {
    if (ackAtSelection(cp) || !cp || !cp.consent || !cp.consent.required) return "";
    return '<label class="ctc-consent"><input type="checkbox" name="ack"' + (S.ack ? " checked" : "") + "><span>" + esc(cp.consent.text) + "</span></label>";
  }
  // The click-to-call block is shared with Share Your Story's call page
  // (legal-call.js ctaHeading/ctaLabel/ctaDetails/ctaFoot). "TAP TO
  // CALL" and the call disclaimer show only while a call campaign is
  // available; otherwise the button only submits the request.
  var CTC = window.C2C_LEGAL_CALL;
  function headHtml(cp) { return cp ? CTC.ctaHeading() : ""; }
  var AFTER_SUBMIT = "After submitting, you can choose to call Crash2Claim for legal resources. Calls are answered by Crash2Claim staff, not attorneys. Nothing dials automatically.";
  function discHtml(cp, after) {
    if (!cp) {
      var note = !callAllowed() ? (after ? NOT_YET_DONE : NOT_YET)
        : !S.route ? "Checking availability&hellip;" : (after ? NOT_YET_DONE : NO_AREA);
      return '<p class="cr-avail">' + (/[&<]/.test(note) ? note : esc(note)) + "</p>";
    }
    return (after ? "" : '<p class="ctc-note">' + (cp.firstParty ? AFTER_SUBMIT : "Nothing dials automatically.") + "</p>") +
      // On our own line this is, word for word, the call acknowledgment
      // recorded on submit: don't shorten it here without a new consent version.
      CTC.ctaDetails(cp, "We don\u2019t send your Claim Check answers or contact details to the advertiser.") +
      (cp.demo ? '<p class="cc-preview cr-preview" id="crDemo">Preview only. No call will be placed.</p>' : "");
  }

  // Final page: results + (tiers 1-2) contact capture and the call.
  function resultsScreen() {
    var c = tierContent();
    var cp = campaign();
    var html = '<div class="cr cr--' + c.key + '" data-tier="' + c.tier + '">' + resultCard(c);
    if (c.cta !== "call") {
      // Tier 3: results and educational resources, no contact capture
      // and no commercial routing.
      return html + '<div class="cr-next"><span class="cr-next-ic">' + RICON[c.nextIcon] + "</span>" +
        '<h2 class="cr-next-h">Next Step</h2><p class="cr-next-p">' + esc(c.next) + "</p></div>" +
        '<div class="cr-cta-wrap"><a class="cr-res" href="/resources/legal">Explore Legal Resources</a></div>' +
        '<p class="cr-foot">' + esc(c.footnote) + "</p></div>";
    }
    if (S.result) {
      // Submitted: confirmation on the same page (no new page).
      var r = S.result;
      var previewNote = r.previewSample ? '<p class="cc-preview cr-preview">Preview sample (tier ' + c.tier + "): nothing was submitted.</p>"
        : r.dryRun ? '<p class="cc-preview cr-preview">Preview only: nothing was stored or sent.</p>' : "";
      var ref = r.leadId ? '<p class="cr-ref">Reference: <span class="cr-id">' + esc(r.leadId) + "</span></p>" : "";
      if (cp && cp.firstParty) {
        // Same call card as Share Your Story (legal-call.js callCard), on
        // the same navy page (body.cc-call). The confirmation sits above
        // it; the results card was on the screen just before this one.
        return '<div class="cc-sent" id="crDone" data-tier="' + c.tier + '">' +
          '<h1 class="cc-sent-h" id="qTitle" tabindex="-1">' + RICON.check + "<span>Your request has been received.</span></h1>" +
          ref + "</div>" +
          CTC.callCard(cp, { id: "crDial", h: "h2", declineHref: "/" }) +
          (cp.demo ? '<p class="lc-ptag" id="crDemo">Preview only. No call will be placed.</p>'
            : r.dryRun ? '<p class="lc-ptag">Preview only: nothing was stored or sent. This number really dials.</p>' : "");
      }
      return html + '<div class="cr-done" id="crDone">' +
        '<h2 class="cr-sub">Your request has been received.</h2>' +
        discHtml(cp, true) +
        headHtml(cp) +
        (cp ? '<a class="cr-cta ctc-btn" id="crDial" href="tel:' + esc(CTC.number(cp).tel) + '" aria-describedby="ctcDisc">' + CTC.ctaLabel(cp) + "</a>" : "") +
        CTC.ctaFoot(c.footnote) +
        ref + previewNote + "</div></div>";
    }
    return html +
      '<h2 class="cr-sub" id="crSubH">' + callLabel(cp) + "</h2>" +
      '<form class="cc-form cr-form" novalidate>' +
      field("phone", "Phone number", 'type="tel" inputmode="tel" autocomplete="tel-national" maxlength="14" placeholder="(555) 000-0000"') +
      field("email", "Email address", 'type="email" inputmode="email" autocomplete="email" maxlength="254" placeholder="Email address"') +
      '<p class="ctc-note cr-notice">' + NOTICE + "</p>" +
      '<label class="ctc-consent"><input type="checkbox" name="consent"' + (S.consent ? " checked" : "") + "><span>" + esc(CONSENT.text(CONSENT.current)) + "</span></label>" +
      '<div id="crAck">' + ackHtml(cp) + "</div>" +
      '<div class="cc-hp" aria-hidden="true"><label>Leave this empty <input type="text" name="c2c_check" tabindex="-1" autocomplete="off"></label></div>' +
      '<p class="cc-formerr ctc-err" role="alert">' + esc(S.formError) + "</p>" +
      // Who the call goes to is shown ABOVE the button.
      '<div class="cr-disc" id="crDisc">' + discHtml(cp, false) + "</div>" +
      '<button class="cr-cta lcs-btn" type="submit">' + (S.sending ? "<span>Sending&hellip;</span>" : submitLabel()) + "</button>" +
      "</form>" +
      CTC.ctaFoot(c.footnote) +
      (isProduction ? "" : '<p class="cc-preview cr-preview">Preview only: nothing you enter here is stored or sent.</p>') +
      "</div>";
  }

  function under18Screen() {
    return '<div class="q-done"><h1 class="q-title" id="qTitle" tabindex="-1">Thanks for your interest</h1>' +
      '<p class="q-done-text">Claim Check is only available to people 18 or older.</p></div>' +
      '<div class="cc-links"><a class="cc-dark-btn" href="/resources/legal">Read our legal resources</a></div>';
  }

  // Asks legal-route once per visit (tiers 1-2 only) which campaign may
  // take this visitor's call: the same server-side routing, approvals
  // and preview-only sample campaign as /legal-options. Only where
  // legal-funnel.config.js allows it (not crash2claim.com until
  // approved): otherwise no request is made and calling stays off.
  // Nothing is sent to analytics or to any advertiser.
  function loadRoute() {
    if (S.route || S.routing || !callAllowed() || tierContent().cta !== "call") return;
    var LF = window.C2C_LEGAL_FUNNEL;
    S.routing = true;
    // The server re-checks eligibility from the questionnaire answers
    // (no name or free-text note is sent).
    var qa = {};
    ["accidentType", "dob", "state", "accidentAge", "claimStatus", "circumstance", "fault", "injured", "treatment", "attorney"].forEach(function (k) { qa[k] = S.answers[k] || ""; });
    window.C2C_LEGAL_CALL.route({ source: LF.sources.claim, state: S.answers.state || "", candidate: true, answers: qa }).then(function (route) {
      S.routing = false;
      S.route = route || { available: false };
      var cp = campaign();
      if (cp) legalEvent("legal_offer_displayed", { campaign_id: cp.id, demo: !!cp.demo });
      if (S.screen !== "results") return;
      if (S.result && S.result.previewSample) { render(null, false); return; } // ?preview=results&submitted=1
      // Update only the parts that depend on the campaign (keeps typing).
      var ack = root.querySelector("#crAck"), disc = root.querySelector("#crDisc");
      if (ack) { ack.innerHTML = ackHtml(cp); bindAck(); }
      if (disc) disc.innerHTML = discHtml(cp, false) + (cp ? window.C2C_LEGAL_CALL.previewTag(S.route) : "");
      var btn = root.querySelector("form .cr-cta");
      if (btn && !S.sending) btn.innerHTML = submitLabel();
      var subH = root.querySelector("#crSubH");
      if (subH) subH.textContent = callLabel(cp);
    });
  }
  function legalOpts() {
    var LF = window.C2C_LEGAL_FUNNEL;
    return { source: LF.sources.claim, page: "claim-calculator", applicantId: (S.result || {}).leadId || "" };
  }
  function legalEvent(name, extra) {
    if (window.C2C_LEGAL_CALL && window.C2C_LEGAL_CALL.event) window.C2C_LEGAL_CALL.event(legalOpts(), name, extra);
  }
  // Funnel measurement (page view, start, steps, completion, submit
  // result): skipped when the visitor declined analytics or sends GPC.
  function stepEvent(name, extra) {
    if (typeof measurementAllowed === "function" && !measurementAllowed()) return;
    legalEvent(name, extra);
  }
  function bindAck() {
    var box = root.querySelector('input[name="ack"]');
    var cp = campaign();
    if (!box || !cp) return;
    box.addEventListener("change", function () {
      S.ack = box.checked;
      if (S.ack) setFormError("");
      if (S.ack && !S.ackLogged) {
        S.ackLogged = true;
        legalEvent("legal_consent_captured", { campaign_id: cp.id, demo: !!cp.demo, consent_version: cp.consent.version, consent_at: new Date().toISOString() });
      }
    });
  }
  // Opens the dialer (never for a preview sample campaign).
  function dial(cp) {
    legalEvent("legal_call_initiated", { campaign_id: cp.id, demo: !!cp.demo, click_id: window.C2C_LEGAL_CALL.uuid() });
    if (cp.demo) {
      var d = root.querySelector("#crDemo");
      if (d) d.textContent = "Preview only: no call placed. On the live site this opens the phone dialer.";
      return false;
    }
    window.location.href = "tel:" + window.C2C_LEGAL_CALL.number(cp).tel;
    return true;
  }
  function bindDone() {
    var a = root.querySelector("#crDial"), cp = campaign();
    if (a && cp) a.addEventListener("click", function (e) { e.preventDefault(); dial(cp); });
  }

  function render(dir, focus) {
    var s = S.screen, html;
    var i = qIndex(s);
    if (s === "landing") html = landingHtml;
    else if (s === "begin") html = beginScreen();
    else if (i >= 0) html = coreScreen(i);
    else if (s === "results") html = resultsScreen();
    else html = under18Screen();
    // The About text is for the landing page only: minimal copy in the funnel.
    document.body.classList.toggle("cc-in-funnel", s !== "landing");
    // The final call screen uses /legal-options' page styles (lc-page).
    var cp = campaign(), callScreen = s === "results" && !!S.result && !!cp && !!cp.firstParty && tierContent().cta === "call";
    document.body.classList.toggle("cc-call", callScreen);
    document.body.classList.toggle("lc-page", callScreen);
    if (s === "landing") { root.innerHTML = html; startTally(); }
    else root.innerHTML = '<div class="cc-screen q-screen' + (s === "begin" ? " q-begin" : "") + '" data-screen="' + s + '">' + html + "</div>";
    var screen = root.firstElementChild;
    if (!reduceMotion && dir && screen) screen.classList.add(dir === "back" ? "cc-in-back" : "cc-in-fwd");
    bind();
    if (s === "results") {
      loadRoute();
      var tag = root.querySelector("#crDisc");
      if (tag && campaign()) tag.insertAdjacentHTML("beforeend", window.C2C_LEGAL_CALL.previewTag(S.route));
    }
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
  // First-party funnel events: each step once per run (Back + forward
  // again doesn't count twice), so step counts give drop-off directly.
  var stepsSent = {};
  function completed(screen, stepId) {
    track("claim_step_completed", { step: stepOf(screen), step_id: stepId });
    if (!stepsSent[stepId]) { stepsSent[stepId] = true; stepEvent("evaluator_step_completed", { step: stepOf(screen), step_id: stepId }); }
  }

  function answered(i) {
    completed(CORE[i].id, CORE[i].id);
    if (i + 1 < CORE.length) { go(CORE[i + 1].id, "fwd", { push: true }); return; }
    track("claim_questionnaire_completed", { steps: CORE.length });
    stepEvent("evaluator_completed", {});
    if (!S.submissionId) S.submissionId = uuid();
    go("results", "fwd", { push: true });
    // The contact form is on the results page for tiers 1-2 only (no
    // tier is sent to analytics).
    if (tierContent().cta === "call") { track("claim_contact_form_view", {}); loadTrustedForm(); }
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
    var form = root.querySelector(".cr-form");
    if (!form) return;
    var ids = ["phone", "email"];
    function refreshBtn() {}
    wireFields(form, ids, refreshBtn);
    bindAck();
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
      var cp = campaign();
      if (cp && cp.consent && cp.consent.required && !ackAtSelection(cp) && !S.ack) { setFormError("Please check the acknowledgment for this call before continuing."); return; }
      // The disclosure under the button is the call acknowledgment for
      // campaigns that capture it at this selection: record it now.
      if (ackAtSelection(cp) && !S.ackLogged) {
        S.ackLogged = true;
        legalEvent("legal_consent_captured", { campaign_id: cp.id, demo: !!cp.demo, consent_version: cp.consent.version, consent_at: new Date().toISOString() });
      }
      // "Connect with an Attorney" with a call campaign shown is this
      // funnel's attorney connection selection (same event name as
      // Share Your Story's offer card), once per run.
      if (cp && !S.selectionLogged) { S.selectionLogged = true; legalEvent("legal_offer_selected", { campaign_id: cp.id, demo: !!cp.demo }); }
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
    var btn = form.querySelector(".cr-cta");
    btn.innerHTML = '<span class="cc-sending" aria-hidden="true"></span><span>Sending&hellip;</span>';
    btn.setAttribute("aria-busy", "true");
    track("claim_lead_submitted", {});
    var tf = document.querySelector('input[name="xxTrustedFormCertUrl"]');
    var version = CONSENT.current;
    var body = {
      submissionId: S.submissionId,
      sessionId: sessionId(),
      answers: S.answers,
      contact: { firstName: S.answers.firstName || "", lastName: S.answers.lastName || "", phone: phoneDigits(S.contact.phone), email: S.contact.email.trim() },
      consent: { agreed: true, version: version, text: CONSENT.text(version), checkedAt: S.consentAt },
      pageUrl: window.location.href.split("#")[0],
      referrer: document.referrer || "",
      attribution: attribution(),
      trustedformCertUrl: tf ? tf.value : "",
      test: isTest,
      elapsedMs: Date.now() - S.startedAt,
      // Hidden bot check. Its name and label must not look like an address
      // field: browser autofill used to put the visitor's employer in it
      // (it was "Company"), and the server then dropped a real lead.
      company: (form.querySelector('input[name="c2c_check"]') || {}).value || "",
    };
    fetch(CFG.submitEndpoint, {
      method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin", body: JSON.stringify(body),
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (data) { return { http: r.status, data: data || {} }; });
    }).then(function (res) {
      S.sending = false;
      var d = res.data;
      if (d.status === "accepted") {
        S.result = d;
        track("claim_lead_accepted", {});
        stepEvent("evaluator_submit_result", { result: d.status });
        // Same page: the form becomes the confirmation. The dialer
        // never opens by itself: with a live campaign the confirmation
        // shows the call button, and only a tap on it dials.
        render(null, true);
        return;
      }
      var reason = d.status === "collection_disabled" ? "collection_disabled" : res.http === 429 ? "rate_limited" : d.error ? "validation" : "error";
      track("claim_lead_rejected", { reason: reason });
      stepEvent("evaluator_submit_result", { result: d.error === "consent_required" ? "consent_required" : reason });
      render(null, false);
      setFormError(reason === "collection_disabled"
        ? "We can’t accept requests online just yet. Please check back soon."
        : reason === "rate_limited"
          ? "Too many attempts. Please wait a few minutes and try again."
          : d.error === "consent_required"
            ? "The consent wording has changed. Please refresh the page and try again."
            : d.error ? "Please check your details and try again." : "Something went wrong. Please try again.");
    }).catch(function () {
      stepEvent("evaluator_submit_result", { result: "network" });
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
        stepsSent = {};
        track("claim_calculator_start", {});
        stepEvent("evaluator_started", {});
        go("begin", "fwd", { push: true });
      });
    }
    var begin = root.querySelector('[data-action="begin"]');
    if (begin) begin.addEventListener("click", function () { go(CORE[0].id, "fwd", { push: true }); });
    var b = root.querySelector("[data-q-back]");
    if (b) b.addEventListener("click", back);
    if (i >= 0) bindCore(i);
    if (s === "results") { if (S.result) bindDone(); else bindContact(); }
  }

  bind();
  startTally();
  // Landing view of the evaluator (no GTM here, so this is the only
  // count of visitors who reached it). Not on preview sample links.
  if (!new URLSearchParams(window.location.search).get("preview")) stepEvent("evaluator_page_viewed", {});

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
    if (!el) return;
    // Reduced motion: a static label in place of any dollar figure.
    if (reduceMotion) { el.textContent = "Illustrative figures"; el.closest(".cc-tally").classList.add("cc-tally--static"); return; }
    if (!window.requestAnimationFrame) return;
    // Claim Check V6: an ascending run of illustrative figures with
    // random steps; every few seconds it resets to a new random start.
    // No fixed end value, and nothing depends on the visitor's answers.
    var RUN_MS = 6500, STEP_MS = 120;
    var fmt = function (n) { return "$" + (Math.round(n / 10) * 10).toLocaleString("en-US"); };
    var value = 0, runStart = 0, lastStep = 0, visible = true, raf = 0;
    function newRun(t) { value = 1500 + Math.random() * 3500; runStart = t; lastStep = t; el.textContent = fmt(value); }
    function frame(t) {
      if (!el.isConnected) return; // landing replaced by the questionnaire
      if (!visible || document.hidden) { runStart = 0; raf = 0; return; }
      if (!runStart || t - runStart >= RUN_MS) newRun(t);
      if (t - lastStep >= STEP_MS) { value += 120 + Math.random() * 760; lastStep = t; el.textContent = fmt(value); }
      if (bar) bar.style.transform = "scaleX(" + Math.min(1, (t - runStart) / RUN_MS).toFixed(3) + ")";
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
  //   ?preview=results  the results card for a sample visitor:
  //                     &tier=1 (default), 2 or 3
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
      var tier = new URLSearchParams(window.location.search).get("tier");
      if (tier === "2") { S.answers.fault = "undetermined"; }
      if (tier === "3") { S.answers.attorney = "represented"; }
      if (new URLSearchParams(window.location.search).get("submitted") === "1") S.result = { status: "accepted", leadId: "", dryRun: true, previewSample: true };
      go("results", null, { replace: true });
    }
  })();
})();
