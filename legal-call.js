/**
 * Crash2Claim — reusable legal click-to-call component
 * -----------------------------------------------------------------
 * One component for every place the optional legal call appears:
 *   - /legal-options (story referrals, organic visitors, direct links)
 *   - the Claim Calculator's result screen
 * and the offer card that leads to it (C2C_LEGAL_CALL.offer), shown
 * after a Share Your Story application or a Claim Calculator estimate.
 *
 *   C2C_LEGAL_CALL.mount(element, {
 *     source:      "c2c_story_referral" | "c2c_claim_direct" | "c2c_organic",
 *     state:       accident state (name or two-letter code), optional
 *     candidate:   true when /apply classified the applicant as a
 *                  potential legal candidate (story referrals only)
 *     token:       the eligibility pass the submit function returned
 *                  (required for live campaigns)
 *     applicantId: APP-... reference (story referrals), optional
 *     page:        short page name for internal tracking
 *     storyReferral: true adds the "calling is optional and does not
 *                  affect your interview..." statement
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
 * must be checked before the dialer opens. It covers this visitor-
 * initiated call only: not marketing calls, texts or data sharing.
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
  var STATES = ["Alabama", "Alaska", "Arizona", "Arkansas", "California", "Colorado", "Connecticut", "Delaware", "District of Columbia", "Florida", "Georgia", "Hawaii", "Idaho", "Illinois", "Indiana", "Iowa", "Kansas", "Kentucky", "Louisiana", "Maine", "Maryland", "Massachusetts", "Michigan", "Minnesota", "Mississippi", "Missouri", "Montana", "Nebraska", "Nevada", "New Hampshire", "New Jersey", "New Mexico", "New York", "North Carolina", "North Dakota", "Ohio", "Oklahoma", "Oregon", "Pennsylvania", "Rhode Island", "South Carolina", "South Dakota", "Tennessee", "Texas", "Utah", "Vermont", "Virginia", "Washington", "West Virginia", "Wisconsin", "Wyoming"];

  var PHONE_ICON = '<svg class="lc-phone-ic" viewBox="0 0 24 24" width="30" height="30" fill="currentColor" aria-hidden="true"><path d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2c.3-.3.7-.4 1-.2 1.1.4 2.3.6 3.6.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1A17 17 0 0 1 3 4c0-.6.4-1 1-1h3.5c.6 0 1 .4 1 1 0 1.3.2 2.5.6 3.6.1.3 0 .7-.2 1L6.6 10.8z"/></svg>';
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

  function sendEvent(opts, name, extra) {
    if (!LF || typeof fetch !== "function") return;
    var body = {
      event: name,
      test: /[?&]test=1\b/.test(window.location.search),
      page: opts.page || "",
      source: opts.source,
      applicant_id: opts.applicantId || "",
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
      // token: the server-issued eligibility pass. Live campaigns are
      // only returned with a valid pass; state/candidate below are used
      // only by preview (demo) campaigns.
      body: JSON.stringify({ source: opts.source, token: opts.token || "", state: opts.state || "", candidate: opts.candidate === true }),
    })
      .then(function (r) { return r.ok ? r.json() : { available: false, reason: "http_" + r.status }; })
      .catch(function () { return { available: false, reason: "network" }; })
      .then(function (result) {
        result = result || { available: false, reason: "empty" };
        if (result.available && result.campaign) { result.via = "server"; return result; }
        var serverReason = result.reason || "none";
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
    var t = result.via === "server" ? "Preview: sample campaign returned by the server (legal-route)."
      : result.via === "preview-simulation" ? "Preview: simulated campaign shown by the page (server reported \u201c" + esc(result.serverReason) + "\u201d)."
      : "";
    return t ? '<p class="lc-ptag">' + t + "</p>" : "";
  }

  // The advertiser's static tracking number (no call-tracking
  // software on our side; caps are enforced by the advertiser).
  function resolveNumber(campaign) {
    return { tel: campaign.phone.tel, display: campaign.phone.display };
  }

  function fallbackHtml(result) {
    if (result.fallback === "message") {
      return '<div class="lc lc--fallback"><p class="lc-copy">Phone consultations aren&rsquo;t available right now. Please check back later.</p></div>';
    }
    return '<div class="lc lc--fallback"><p class="lc-copy">Phone consultations aren&rsquo;t available right now. You can still read our free guide to your legal options after an accident.</p>' +
      '<a class="lc-secondary" href="/resources/legal">Read the legal resources guide</a></div>';
  }

  function stateHtml() {
    return '<div class="lc lc--state"><label class="lc-state-label" for="lcState">Which state did your accident happen in?</label>' +
      '<select id="lcState" class="lc-select"><option value="">Select your state</option>' +
      STATES.map(function (s) { return "<option>" + esc(s) + "</option>"; }).join("") +
      '</select><p class="lc-note">We use this only to check which legal professionals can take your call.</p></div>';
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

  function callHtml(c, opts) {
    var num = resolveNumber(c);
    var adv = c.advertiser || {};
    var consent = c.consent && c.consent.required
      ? '<label class="lc-consent"><input type="checkbox" id="lcConsent"><span>' + esc(c.consent.text) + "</span></label>" +
        '<p class="lc-err" id="lcConsentErr" role="alert"></p>'
      : "";
    return '<div class="lc" data-campaign="' + esc(c.id) + '">' +
      imageHtml(c) +
      '<h1 class="lc-h" tabindex="-1">Connect With an <span class="lc-hl">Attorney</span></h1>' +
      '<p class="lc-copy">Discuss your accident and explore your options with an independent legal professional.</p>' +
      '<p class="lc-tap">Tap to call</p>' +
      '<a class="lc-call" id="lcCall" href="tel:' + esc(num.tel) + '" aria-label="Call now: ' + esc(num.display) + '" aria-describedby="lcDisclosure">' + PHONE_ICON +
      '<span class="lc-call-txt"><span class="lc-call-now">Call Now</span><span class="lc-call-num">' + esc(num.display) + "</span></span></a>" +
      (c.availableNow ? '<p class="lc-avail"><span class="lc-dot" aria-hidden="true"></span>Available to take your call</p>' : "") +
      (c.hoursLabel ? '<p class="lc-hours">Hours: ' + esc(c.hoursLabel) + "</p>" : "") +
      consent +
      (c.benefits && c.benefits.length ? '<ul class="lc-benefits">' + c.benefits.map(function (b) { return "<li>" + CHECK + "<span>" + esc(b) + "</span></li>"; }).join("") + "</ul>" : "") +
      '<div class="lc-disclosure" id="lcDisclosure">' +
      "<p><strong>Paid attorney advertisement" + (adv.name ? " for " + esc(adv.name) + (adv.office ? ", " + esc(adv.office) : "") : "") + ".</strong>" +
      (adv.responsibleAttorney ? " Responsible attorney: " + esc(adv.responsibleAttorney) + "." : "") +
      " Your call will be answered by " + esc(adv.name) + (adv.description ? ", " + esc(adv.description) : "") +
      ". Crash2Claim may be paid a fixed advertising fee for calls from this page; it does not depend on whether you hire this firm or on the outcome of any case. Crash2Claim is not a law firm or lawyer referral service, does not provide legal advice and does not endorse or recommend any attorney. You don&rsquo;t have to hire this firm, and you may contact any attorney you choose. Calling does not create an attorney-client relationship.</p>" +
      "<p>Past results do not guarantee a similar outcome. The decision to hire a lawyer is important and should not be based solely on advertisements. The firm may record calls; ask it about its own practices.</p>" +
      (opts.storyReferral ? "<p><strong>Legal assistance is optional</strong> and unrelated to your Crash2Claim interview selection, publication or reward eligibility.</p>" : "") +
      "<p>We don&rsquo;t send your application or calculator answers to the advertiser, and calling does not sign you up for marketing calls or texts.</p>" +
      '<p><a href="/privacy">Privacy Policy</a> &middot; <a href="/terms">Terms of Use</a>' + (adv.privacyUrl ? ' &middot; <a href="' + esc(adv.privacyUrl) + '" rel="noopener" target="_blank">' + esc(adv.name) + " privacy policy</a>" : "") + "</p>" +
      "</div>" +
      (c.demo ? '<p class="lc-demo" id="lcDemo">Preview only: this is a sample campaign. No call will be placed.</p><!--ptag-->' : "") +
      (opts.declineHref || opts.onDecline ? '<a class="lc-decline" id="lcDecline" href="' + esc(opts.declineHref || "#") + '">No thanks, continue</a>' : "") +
      "</div>" +
      (opts.sticky ? '<div class="lc-sticky" id="lcSticky" hidden><a class="lc-call lc-call--sticky" href="tel:' + esc(num.tel) + '" aria-label="Call now: ' + esc(num.display) + '">' + PHONE_ICON + '<span class="lc-call-txt"><span class="lc-call-now">Call Now</span><span class="lc-call-num">' + esc(num.display) + "</span></span></a></div>" : "");
  }

  // The approved call-page design while no advertiser is active: the
  // photo, headline, copy and coral call button, disabled. No number,
  // no advertiser, no availability indicator; nothing dials or is sent.
  function unavailableHtml(opts) {
    return '<div class="lc lc--unavailable" data-campaign="">' +
      imageHtml({}) +
      '<h1 class="lc-h" tabindex="-1">Connect With an <span class="lc-hl">Attorney</span></h1>' +
      '<p class="lc-copy">Discuss your accident and explore your options with an independent legal professional.</p>' +
      '<button type="button" class="lc-call lc-call--off" id="lcCall" disabled aria-disabled="true" aria-describedby="lcUnavail">' + PHONE_ICON +
      '<span class="lc-call-txt"><span class="lc-call-now">Call Now</span></span></button>' +
      '<p class="lc-unavail" id="lcUnavail" role="status">' + esc(LF.unavailableText || "Phone consultations are currently unavailable.") + "</p>" +
      '<div class="lc-disclosure">' +
      "<p>Crash2Claim is not a law firm or lawyer referral service, does not provide legal advice and does not endorse or recommend any attorney. Nothing about you has been sent to any law firm or advertiser.</p>" +
      (opts.storyReferral ? "<p><strong>Legal assistance is optional</strong> and unrelated to your Crash2Claim interview selection, publication or reward eligibility.</p>" : "") +
      '<p><a href="/privacy">Privacy Policy</a> &middot; <a href="/terms">Terms of Use</a></p>' +
      "</div>" +
      (opts.declineHref || opts.onDecline ? '<a class="lc-decline" id="lcDecline" href="' + esc(opts.declineHref || "#") + '">No thanks, continue</a>' : "") +
      "</div>";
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
      sendEvent(opts, "legal_call_initiated", { campaign_id: c.id, demo: !!c.demo });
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
      } else if (opts.whenUnavailable === "placeholder") {
        el.innerHTML = unavailableHtml(opts);
        el.hidden = false;
        var dec = el.querySelector("#lcDecline");
        if (dec) dec.addEventListener("click", function (e) {
          sendEvent(opts, "legal_call_declined", {});
          if (opts.onDecline) { e.preventDefault(); opts.onDecline(); }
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
  // Offer card: "Would you like to explore legal resources?"
  //   C2C_LEGAL_CALL.offer(el, { funnel: "story" | "claim", onYes, onNo })
  // Renders into el and wires the buttons. The affirmative button is
  // the only way to the call screen; nothing happens automatically.
  // -----------------------------------------------------------------
  function offer(el, opts) {
    if (!el || !LF) return;
    var o = LF.offer, f = opts.funnel === "claim" ? "claim" : "story";
    el.innerHTML =
      '<section class="lo" aria-labelledby="loH">' +
      '<h2 class="lo-h" id="loH">' + esc(o.headline) + "</h2>" +
      '<p class="lo-body">' + esc(o.body) + "</p>" +
      '<button type="button" class="lo-yes" id="loYes">' + PHONE_ICON.replace("lc-phone-ic", "lo-phone-ic").replace(/width="30" height="30"/, 'width="22" height="22"') + "<span>" + esc(o.primary) + "</span></button>" +
      '<button type="button" class="lo-no" id="loNo">' + esc(o.secondary) + "</button>" +
      '<p class="lo-note">' + esc(o.disclosure[f]) + "</p>" +
      (opts.route ? previewTag(opts.route) : "") +
      "</section>";
    el.hidden = false;
    el.querySelector("#loYes").addEventListener("click", function () { if (opts.onYes) opts.onYes(); });
    el.querySelector("#loNo").addEventListener("click", function () {
      el.innerHTML = '<p class="lo-done" tabindex="-1">' + esc(o.declined[f]) + "</p>";
      var d = el.querySelector(".lo-done");
      try { d.focus({ preventScroll: true }); } catch (e) {}
      if (opts.onNo) opts.onNo();
    });
  }

  window.C2C_LEGAL_CALL = { mount: mount, offer: offer, route: route, previewTag: previewTag };
})();
