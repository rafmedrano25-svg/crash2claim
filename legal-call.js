/**
 * Crash2Claim — reusable legal click-to-call component
 * -----------------------------------------------------------------
 * One component for every place the optional legal call appears:
 *   - /legal-options (story referrals, organic visitors, direct links)
 *   - the Claim Calculator's results page (its own form and button,
 *     using C2C_LEGAL_CALL.route / event / number)
 * and the offer card that leads to it (C2C_LEGAL_CALL.offer), shown
 * after a Share Your Story application or a Claim Calculator estimate.
 *
 *   C2C_LEGAL_CALL.mount(element, {
 *     source:      "c2c_story_referral" | "c2c_claim_direct" | "c2c_organic",
 *     state:       accident state (name or two-letter code), optional
 *     candidate:   true when /apply classified the applicant as a
 *                  potential legal candidate (story referrals only)
 *     applicantId: APP-... reference (story referrals), optional
 *     page:        short page name for internal tracking
 *     storyReferral: true adds the "Legal assistance is optional and
 *                  unrelated to interview selection..." statement
 *     selectionMade: true when the visitor arrived through the
 *                  affirmative selection that captured the campaign's
 *                  acknowledgment (no second checkbox)
 *     whenUnavailable: "hide" (default) | "fallback" (show the
 *                  campaign's fallback note/link)
 *     askState:    true = ask for the state if a campaign needs it
 *     sticky:      true = sticky call bar on mobile once the main
 *                  button scrolls out of view
 *     declineHref / onDecline: shows "No thanks, continue" (a link,
 *                  or a callback that e.g. hides the component)
 *   })
 *
 * The campaign (advertiser, tracking number, hours, verified benefits,
 * acknowledgment text) comes from the server (legal-route). The call
 * button appears ONLY when a campaign is active for this visitor;
 * otherwise nothing commercial is shown. The green availability
 * indicator appears only when the advertiser has confirmed live
 * availability and the campaign is inside its hours. No timers, no
 * scarcity claims.
 *
 * Consent: when the campaign requires it, an UNCHECKED acknowledgment
 * must be checked before the dialer opens, unless the campaign
 * captures it at the preceding affirmative selection (consent.
 * captureAt "selection": shown with the offer card's "Yes" / the
 * evaluator's "Connect with an Attorney" and recorded there) and the
 * visitor arrived through that selection (opts.selectionMade). It
 * covers this visitor-initiated call only: not marketing calls, texts
 * or data sharing.
 * Nothing about the visitor is sent to the advertiser.
 *
 * Tracking: first-party funnel-event only (never Google or Meta):
 * legal_consent_captured and legal_call_initiated, with the source
 * and the original utm_* / click IDs.
 *
 * Demo (preview-only) campaigns never open the dialer.
 * -----------------------------------------------------------------
 */
(function () {
  "use strict";

  var LF = window.C2C_LEGAL_FUNNEL;
  var STATES = ["Alabama", "Alaska", "Arizona", "Arkansas", "California", "Colorado", "Connecticut", "Delaware", "District of Columbia", "Florida", "Georgia", "Hawaii", "Idaho", "Illinois", "Indiana", "Iowa", "Kansas", "Kentucky", "Louisiana", "Maine", "Maryland", "Massachusetts", "Michigan", "Minnesota", "Mississippi", "Missouri", "Montana", "Nebraska", "Nevada", "New Hampshire", "New Jersey", "New Mexico", "New York", "North Carolina", "North Dakota", "Ohio", "Oklahoma", "Oregon", "Pennsylvania", "Puerto Rico", "Rhode Island", "South Carolina", "South Dakota", "Tennessee", "Texas", "Utah", "Vermont", "Virginia", "Washington", "West Virginia", "Wisconsin", "Wyoming"];

  var PHONE_ICON = '<svg class="lc-phone-ic" viewBox="0 0 24 24" width="30" height="30" fill="currentColor" aria-hidden="true"><path d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2c.3-.3.7-.4 1-.2 1.1.4 2.3.6 3.6.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1A17 17 0 0 1 3 4c0-.6.4-1 1-1h3.5c.6 0 1 .4 1 1 0 1.3.2 2.5.6 3.6.1.3 0 .7-.2 1L6.6 10.8z"/></svg>';
  // White outline phone on the opt-in card's button.
  var PHONE_LINE = '<svg class="lcs-ic" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z"/></svg>';
  var CHECK = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function attribution() {
    var a = {};
    try { a = (typeof getAttribution === "function") ? getAttribution() : JSON.parse(sessionStorage.getItem("c2c_attribution") || "{}"); } catch (e) {}
    return a || {};
  }
  function sessionId() {
    try { return typeof getSessionId === "function" ? getSessionId() : ""; } catch (e) { return ""; }
  }
  function uuid() {
    try { if (window.crypto && crypto.randomUUID) return crypto.randomUUID(); } catch (e) {}
    var b = new Uint8Array(16);
    crypto.getRandomValues(b);
    b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
    var h = Array.prototype.map.call(b, function (x) { return (x + 256).toString(16).slice(1); }).join("");
    return h.slice(0, 8) + "-" + h.slice(8, 12) + "-" + h.slice(12, 16) + "-" + h.slice(16, 20) + "-" + h.slice(20);
  }

  // The identifiers a call-tracking platform (Retreaver, not connected
  // yet) should receive with a call, so its call record can be joined
  // to the visit, the lead and the ad: IDs and campaign values only,
  // never questionnaire answers, names or contact details.
  //   session_id  this visit (attribution.js)
  //   lead_id     APP-... / C2C-MVA-... when the lead is saved
  //   click_id    this call-button tap (also on legal_call_initiated)
  //   funnel      "story" | "claim" | "organic"
  //   utm_* and sub1-sub5 as captured from the ad click
  var CALL_TAG_KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "sub1", "sub2", "sub3", "sub4", "sub5"];
  function callTags(opts, clickId) {
    var a = attribution(), t = {
      session_id: sessionId(),
      lead_id: (opts && opts.applicantId) || "",
      click_id: clickId || "",
      funnel: !LF ? "" : opts && opts.source === LF.sources.story ? "story" : opts && opts.source === LF.sources.claim ? "claim" : "organic",
    };
    CALL_TAG_KEYS.forEach(function (k) { t[k] = a[k] || ""; });
    return t;
  }

  function sendEvent(opts, name, extra) {
    if (!LF || typeof fetch !== "function") return;
    var body = {
      event: name,
      test: /[?&]test=1\b/.test(window.location.search),
      page: opts.page || "",
      source: opts.source,
      applicant_id: opts.applicantId || "",
      session_id: sessionId(),
      attribution: attribution(),
    };
    Object.keys(extra || {}).forEach(function (k) { body[k] = extra[k]; });
    try {
      fetch(LF.eventsEndpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), keepalive: true }).catch(function () {});
    } catch (e) {}
  }

  // Asks the server which campaign may be shown. On a preview address
  // only, when the server returns no campaign (routing is disabled, or
  // the function could not tell it is running on a preview), the
  // page's own simulated campaign (legal-funnel.config.js) is used so
  // the full experience can be reviewed. result.via says which:
  // "server", "preview-simulation" or "none". crash2claim.com never
  // uses the simulation.
  function route(opts) {
    var preview = LF.isPreviewHost(window.location.hostname);
    return fetch(LF.routeEndpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      // The server decides eligibility from the story token or the
      // evaluator answers; state/candidate are only used for the
      // preview-only simulation below.
      body: JSON.stringify({ source: opts.source, state: opts.state || "", candidate: opts.candidate === true, token: opts.token || "", answers: opts.answers || null }),
    })
      .then(function (r) { return r.ok ? r.json() : { available: false, reason: "http_" + r.status }; })
      .catch(function () { return { available: false, reason: "network" }; })
      .then(function (result) {
        result = result || { available: false, reason: "empty" };
        // A sample advertiser is never shown, also on previews: the page's
        // own preview campaign (Crash2Claim's line, never dials) is used.
        var sample = !!(preview && result.campaign && result.campaign.demo);
        if (result.available && result.campaign && !sample) { result.via = "server"; return result; }
        var serverReason = sample ? "sample" : result.reason || "none";
        var candidateOk = opts.candidate === true || opts.source !== LF.sources.story;
        if (preview && candidateOk && LF.previewCampaign) {
          return { available: true, campaign: LF.previewCampaign, fallback: "resources", via: "preview-simulation", serverReason: serverReason };
        }
        result.via = "none";
        return result;
      });
  }

  // Small label on previews only: which path produced the campaign.
  function previewTag(result) {
    if (!LF.isPreviewHost(window.location.hostname) || !result || !result.via) return "";
    var t = result.via === "server" && result.campaign && !result.campaign.demo ? "Preview: test campaign returned by the server (legal-route). This number really dials."
      : result.via === "server" ? "Preview: sample campaign returned by the server (legal-route)."
      : result.via === "preview-simulation" ? "Preview: simulated campaign shown by the page (server reported \u201c" + esc(result.serverReason) + "\u201d)."
      : "";
    return t ? '<p class="lc-ptag">' + t + "</p>" : "";
  }

  // Future Retreaver number pools plug in here (phone.provider
  // "retreaver"): the pool number for this call would be requested with
  // callTags(opts, clickId) attached. Until then the campaign's static
  // number is always used (tags are accepted and ignored).
  function resolveNumber(campaign, tags) { // eslint-disable-line no-unused-vars
    return { tel: campaign.phone.tel, display: campaign.phone.display };
  }

  function fallbackHtml(result) {
    if (result.fallback === "message") {
      return '<div class="lc lc--fallback"><p class="lc-copy">Our phone line isn&rsquo;t available right now. Please check back later.</p></div>';
    }
    return '<div class="lc lc--fallback"><p class="lc-copy">Our phone line isn&rsquo;t available right now. You can still read our free guide to your legal options after an accident.</p>' +
      '<a class="lc-secondary" href="/resources/legal">Read the legal resources guide</a></div>';
  }

  function stateHtml() {
    return '<div class="lc lc--state"><label class="lc-state-label" for="lcState">Which state did your accident happen in?</label>' +
      '<select id="lcState" class="lc-select"><option value="">Select your state</option>' +
      STATES.map(function (s) { return "<option>" + esc(s) + "</option>"; }).join("") +
      '</select><p class="lc-note">We use this only to check whether our phone line is available for your state.</p></div>';
  }

  // The campaign's own approved image, else the default illustrative
  // photo (legal-funnel.config.js callImage).
  function imageHtml(c) {
    var img = (c.image && c.image.src) ? c.image : (LF && LF.callImage);
    if (!img || !img.src) return "";
    return '<figure class="lc-fig">' +
      (img.srcset ? '<picture><source type="image/webp" srcset="' + esc(img.srcset) + '" sizes="(min-width: 600px) 560px, 100vw">' : "") +
      '<img class="lc-img" src="' + esc(img.src) + '" alt="' + esc(img.alt || "") + '" width="1200" height="675" fetchpriority="high" decoding="async">' +
      (img.srcset ? "</picture>" : "") +
      (img.caption ? '<figcaption class="lc-cap">' + esc(img.caption) + "</figcaption>" : "") + "</figure>";
  }

  // Campaigns with firstParty: true go to Crash2Claim's own line, not
  // an advertiser. Shared with the Free Case Evaluator results page.
  // Word for word the same as the c2c-inbound-line acknowledgment
  // (netlify/functions/_legal/campaigns.js, lc-call-c2c-v3).
  var FIRST_PARTY_DISCLOSURE = "You\u2019ll be calling Crash2Claim\u2019s own phone line, answered by Crash2Claim staff. They are not attorneys and can\u2019t give legal advice. Crash2Claim is not a law firm and can\u2019t guarantee representation or compensation. Calling doesn\u2019t create an attorney-client relationship or sign you up for calls or texts.";
  var STORY_OPTIONAL = "Legal assistance is optional and unrelated to interview selection or reward eligibility.";
  // Under the button on both final call screens (callCard). The first
  // sentence is true only while calls go to Crash2Claim's own line.
  var OWN_LINE = "Calls initially connect to Crash2Claim staff, not an attorney. Crash2Claim is not a law firm and does not provide legal advice. Calling does not establish an attorney-client relationship. Calling does not opt you into marketing calls or texts.";
  var OWN_LINE_FOOT = "Preliminary screening only. Consultation subject to availability.";
  function firstPartyDisclosure() {
    return "<p>" + esc(FIRST_PARTY_DISCLOSURE) + "</p>";
  }

  // ---------------------------------------------------------------
  // The click-to-call block, shared by /legal-options (Share Your
  // Story) and the Free Case Evaluator results page so both look the
  // same (styles-legal.css "ctc-"). Order on both pages: consent (the
  // page's own, class "ctc-consent"), ctaHeading, the button (class "ctc-btn" around
  // ctaLabel), ctaDetails, ctaFoot. The phone number is never shown:
  // it is only in the button's tel: link.
  // ---------------------------------------------------------------
  // First-party line: "Call Crash2Claim" (never implies an attorney
  // answers). An advertiser campaign: "Call Now" (the disclosure names
  // the advertiser).
  function ctaText(c) { return c && c.firstParty ? "Call Crash2Claim" : "Call Now"; }
  var CTA_FOOTNOTE = "Not legal advice. No attorney-client relationship is created.";
  function ctaHeading() {
    return '<h2 class="ctc-h"><span aria-hidden="true">\uD83D\uDC47</span> TAP TO CALL <span aria-hidden="true">\uD83D\uDC47</span></h2>';
  }
  function ctaLabel(c, text) {
    return PHONE_ICON.replace("lc-phone-ic", "ctc-ic") + '<span class="ctc-div" aria-hidden="true"></span><span class="ctc-txt">' + (text || ctaText(c)) + "</span>";
  }
  // Disclaimer directly under the button (id "ctcDisc"), then the
  // campaign's confirmed availability and hours, if it has any.
  // advertiserNote: the page's own data statement, advertiser
  // campaigns only.
  function ctaDetails(c, advertiserNote) {
    var adv = c.advertiser || {};
    return '<div class="ctc-disc" id="ctcDisc">' +
      (c.firstParty ? firstPartyDisclosure()
        : "<p><strong>Advertisement.</strong> Your call will be answered by " + esc(adv.name) + (adv.description ? ", " + esc(adv.description) : "") +
          ". Crash2Claim may be paid by this advertiser for calls from this page. Crash2Claim is not a law firm, does not provide legal advice and does not endorse or recommend any attorney. Calling does not create an attorney-client relationship.</p>" +
          "<p>" + esc(advertiserNote) + "</p>") +
      (adv.privacyUrl ? '<p><a href="' + esc(adv.privacyUrl) + '" rel="noopener" target="_blank">' + esc(adv.name) + " privacy policy</a></p>" : "") +
      "</div>" + availabilityHtml(c);
  }
  function ctaFoot(footnote) {
    return '<p class="ctc-foot">' + esc(footnote || CTA_FOOTNOTE) + "</p>" +
      '<p class="ctc-links"><a href="/privacy" target="_blank" rel="noopener">Privacy Policy</a> | <a href="/terms" target="_blank" rel="noopener">Terms of Use</a></p>';
  }

  // True when the campaign's acknowledgment is captured at the
  // preceding affirmative selection (the story offer card's "Yes" or
  // the evaluator's "Connect with an Attorney"), not by a checkbox on
  // the call screen.
  function ackAtSelection(c) {
    return !!(c && c.consent && c.consent.required && c.consent.captureAt === "selection");
  }

  // The campaign's confirmed availability and hours, if it has any.
  function availabilityHtml(c) {
    return (c.availableNow ? '<p class="ctc-note ctc-live"><span class="lc-dot" aria-hidden="true"></span>Available to take your call</p>' : "") +
      (c.hoursLabel ? '<p class="ctc-note">Hours: ' + esc(c.hoursLabel) + "</p>" : "");
  }

  // The final call screen on Crash2Claim's own line, the same card on
  // both funnels (design supplied by the site owner, 2026-12-29): photo,
  // headline, one line of copy, TAP TO CALL, the button, then who
  // answers the call. Only for firstParty campaigns (OWN_LINE is not
  // true of an advertiser's line).
  //   o.id           the button's id
  //   o.h            "h1" | "h2"
  //   o.optional     line under the copy (Share Your Story only)
  //   o.before       markup above TAP TO CALL (the consent checkbox)
  //   o.declineHref  "No thanks, continue"
  function callButton(c, attrs) {
    return "<a " + attrs + ' href="tel:' + esc(resolveNumber(c).tel) + '" aria-describedby="ctcDisc">' + ctaLabel(c, "Connect with an Attorney") + "</a>";
  }
  function callCard(c, o) {
    var h = o.h || "h1";
    return '<div class="lc lc--call lc--own" data-campaign="' + esc(c.id) + '">' +
      imageHtml(c) +
      "<" + h + ' class="lc-h" tabindex="-1">Connect With an <span class="lc-hl">Attorney</span></' + h + ">" +
      '<p class="lc-copy">Discuss your accident and explore your options with an independent legal professional.</p>' +
      (o.optional ? '<p class="lc-optional">' + esc(o.optional) + "</p>" : "") +
      (o.before || "") +
      ctaHeading() +
      callButton(c, 'class="lc-call ctc-btn" id="' + o.id + '"') +
      '<div class="ctc-disc" id="ctcDisc"><p>' + esc(OWN_LINE) + "</p></div>" + availabilityHtml(c) +
      ctaFoot(OWN_LINE_FOOT) +
      '<a class="lc-decline" id="lcDecline" href="' + esc(o.declineHref || "/") + '">No thanks, continue</a>' +
      "</div>";
  }

  // Share Your Story's call page. The full acknowledgment was shown and
  // recorded at the opt-in card; when it wasn't, "consent" is its
  // checkbox and shows it here. Preview notes sit below the card.
  function storyHtml(c, opts, consent) {
    return callCard(c, { id: "lcCall", optional: STORY_OPTIONAL, before: consent, declineHref: opts.declineHref }) +
      (c.demo ? '<p class="lc-ptag" id="lcDemo">Preview only. No call will be placed.</p>' : "<!--ptag-->") +
      (opts.sticky ? '<div class="lc-sticky" id="lcSticky" hidden>' + callButton(c, 'class="lc-call ctc-btn"') + "</div>" : "");
  }

  function callHtml(c, opts) {
    var num = resolveNumber(c);
    // No second checkbox when the acknowledgment was already captured
    // at the selection that led here (opts.selectionMade); otherwise
    // the campaign's checkbox is still required before dialing.
    var consent = c.consent && c.consent.required && !(ackAtSelection(c) && opts.selectionMade && (!opts.ackVersion || opts.ackVersion === c.consent.version))
      ? '<label class="ctc-consent"><input type="checkbox" id="lcConsent"><span>' + esc(c.consent.text) + "</span></label>" +
        '<p class="ctc-err" id="lcConsentErr" role="alert"></p>'
      : "";
    var tel = 'href="tel:' + esc(num.tel) + '" aria-describedby="ctcDisc"';
    if (opts.storyReferral && c.firstParty) return storyHtml(c, opts, consent);
    return '<div class="lc lc--call" data-campaign="' + esc(c.id) + '">' +
      imageHtml(c) +
      (c.firstParty
        ? '<h1 class="lc-h" tabindex="-1">Talk With <span class="lc-hl">Crash2Claim</span></h1>' +
          '<p class="lc-copy">Call our phone line to ask about legal resources after your accident. Our staff aren&rsquo;t attorneys and can&rsquo;t give legal advice.</p>'
        : '<h1 class="lc-h" tabindex="-1">Call <span class="lc-hl">' + esc((c.advertiser || {}).name || "Now") + '</span></h1>' +
          '<p class="lc-copy">Discuss your accident with a paid attorney advertiser.</p>') +
      (opts.storyReferral ? '<p class="lc-optional">' + esc(STORY_OPTIONAL) + "</p>" : "") +
      (c.benefits && c.benefits.length ? '<ul class="lc-benefits">' + c.benefits.map(function (b) { return "<li>" + CHECK + "<span>" + esc(b) + "</span></li>"; }).join("") + "</ul>" : "") +
      consent +
      ctaDetails(c, "We don\u2019t send your application or Claim Check answers to the advertiser, and calling does not sign you up for marketing calls or texts.") +
      ctaHeading() +
      '<a class="lc-call ctc-btn" id="lcCall" ' + tel + ">" + ctaLabel(c) + "</a>" +
      ctaFoot() +
      (c.demo ? '<p class="lc-demo" id="lcDemo">Preview only. No call will be placed.</p><!--ptag-->' : "") +
      (opts.declineHref || opts.onDecline ? '<a class="lc-decline" id="lcDecline" href="' + esc(opts.declineHref || "#") + '">No thanks, continue</a>' : "") +
      "</div>" +
      (opts.sticky ? '<div class="lc-sticky" id="lcSticky" hidden><a class="lc-call ctc-btn" ' + tel + ">" + ctaLabel(c) + "</a></div>" : "");
  }

  function bindCall(el, c, opts) {
    var consentBox = el.querySelector("#lcConsent");
    var consentLogged = false;
    if (consentBox) {
      consentBox.addEventListener("change", function () {
        el.querySelector("#lcConsentErr").textContent = "";
        if (consentBox.checked && !consentLogged) {
          consentLogged = true;
          sendEvent(opts, "legal_consent_captured", { campaign_id: c.id, demo: !!c.demo, consent_version: c.consent.version, consent_at: new Date().toISOString() });
        }
      });
    }
    function onCall(e) {
      if (consentBox && !consentBox.checked) {
        e.preventDefault();
        el.querySelector("#lcConsentErr").textContent = "Please check the box above to continue to your call.";
        consentBox.scrollIntoView({ block: "center" });
        consentBox.focus();
        return;
      }
      sendEvent(opts, "legal_call_initiated", { campaign_id: c.id, demo: !!c.demo, click_id: uuid() });
      if (c.demo) {
        // Never dial from a preview.
        e.preventDefault();
        var d = el.querySelector("#lcDemo");
        if (d) d.textContent = "Preview only: no call placed. On the live site this opens the phone dialer.";
      }
    }
    Array.prototype.forEach.call(el.querySelectorAll(".lc-call"), function (a) { a.addEventListener("click", onCall); });

    var decline = el.querySelector("#lcDecline");
    if (decline) decline.addEventListener("click", function (e) {
      sendEvent(opts, "legal_call_declined", { campaign_id: c.id, demo: !!c.demo });
      if (opts.onDecline) { e.preventDefault(); opts.onDecline(); }
    });

    var sticky = el.querySelector("#lcSticky");
    var main = el.querySelector("#lcCall");
    if (sticky && main && "IntersectionObserver" in window) {
      new IntersectionObserver(function (entries) {
        sticky.hidden = entries[0].isIntersecting || entries[0].boundingClientRect.top > 0;
      }).observe(main);
    }
  }

  function mount(el, opts) {
    if (!el || !LF) return Promise.resolve({ available: false });
    opts = opts || {};
    el.setAttribute("aria-busy", "true");
    return route(opts).then(function (result) {
      el.removeAttribute("aria-busy");
      if (result.available && result.campaign && result.campaign.type === "call") {
        el.innerHTML = callHtml(result.campaign, opts).replace("<!--ptag-->", previewTag(result));
        el.hidden = false;
        bindCall(el, result.campaign, opts);
      } else if (result.reason === "state_needed" && opts.askState && !opts.state) {
        el.innerHTML = stateHtml();
        el.hidden = false;
        el.querySelector("#lcState").addEventListener("change", function (e) {
          if (e.target.value) mount(el, Object.assign({}, opts, { state: e.target.value }));
        });
      } else if (opts.whenUnavailable === "fallback") {
        el.innerHTML = fallbackHtml(result);
        el.hidden = false;
      } else {
        el.innerHTML = "";
        el.hidden = true; // no eligible campaign: no call CTA at all
      }
      return result;
    });
  }

  // -----------------------------------------------------------------
  // Offer card: "Would you like to speak with an attorney?"
  //   C2C_LEGAL_CALL.offer(el, { funnel: "story" | "claim", onYes, onNo })
  // Renders into el and wires the buttons. The affirmative button is
  // the only way to the call screen; nothing happens automatically.
  // -----------------------------------------------------------------
  function offer(el, opts) {
    if (!el || !LF) return;
    var o = LF.offer, f = opts.funnel === "claim" ? "claim" : "story";
    // The campaign's acknowledgment, when it is captured here (the
    // affirmative selection) instead of on the call screen.
    var camp = opts.route && opts.route.campaign;
    var ack = ackAtSelection(camp) ? camp.consent : null;
    el.innerHTML =
      '<section class="lo" aria-labelledby="loH">' +
      '<h2 class="lo-h" id="loH">' + esc(o.headline) + "</h2>" +
      '<button type="button" class="lo-yes" id="loYes">' + PHONE_LINE + "<span>" + esc(o.primary) + "</span></button>" +
      '<button type="button" class="lo-no" id="loNo">' + esc(o.secondary) + "</button>" +
      '<p class="lo-note">' + esc(o.disclosure[f]) + "</p>" +
      // Word for word the text legal_consent_captured records for "Yes".
      (ack ? '<p class="lo-note lo-ack" id="loAck">' + esc(ack.text) + "</p>" : "") +
      (opts.route ? previewTag(opts.route) : "") +
      "</section>";
    el.hidden = false;
    // onYes records the acknowledgment (legal_consent_captured) when
    // C2C_LEGAL_CALL.ackAtSelection(campaign) is true.
    el.querySelector("#loYes").addEventListener("click", function () { if (opts.onYes) opts.onYes(); });
    el.querySelector("#loNo").addEventListener("click", function () {
      el.innerHTML = '<p class="lo-done" tabindex="-1">' + esc(o.declined[f]) + "</p>";
      var d = el.querySelector(".lo-done");
      try { d.focus({ preventScroll: true }); } catch (e) {}
      if (opts.onNo) opts.onNo();
    });
  }

  // event / number: used by the Claim Calculator results page, which
  // renders its own form and call button but keeps the same routing,
  // first-party events and tracking-number logic.
  window.C2C_LEGAL_CALL = { mount: mount, offer: offer, route: route, previewTag: previewTag, event: sendEvent, number: resolveNumber, callCard: callCard, callTags: callTags, uuid: uuid, ctaHeading: ctaHeading, ctaLabel: ctaLabel, ctaDetails: ctaDetails, ctaFoot: ctaFoot, ackAtSelection: ackAtSelection };
})();
