/**
 * Event tracking, consent and Google Tag Manager
 * -----------------------------------------------------------------
 * C2C_TRACK(event, props) pushes { event, ...props } to
 * window.dataLayer. Google Tag Manager (site.config.js
 * analytics.gtmId) is the only thing that reads it: GA4 is set up
 * inside GTM, never with gtag.js on the page.
 *
 * Privacy (docs/analytics/README.md):
 *   - Explicit allowlist: only events in EVENTS and parameters in
 *     PARAMS reach the dataLayer, and every value must match its rule
 *     (short slug, small number or true/false). Everything else is
 *     dropped: names, emails, phone numbers, addresses, form answers,
 *     injuries, accident descriptions, claim values, free text.
 *   - Two separate opt-in choices (the banner below): analytics
 *     (analytics_storage) and marketing (ad_storage, ad_user_data,
 *     ad_personalization). Nothing is granted by default. GTM loads only
 *     after at least one is accepted; Google tags only load when
 *     analytics is accepted. Global Privacy Control = marketing off.
 *   - Marketing (Meta Pixel, configured inside GTM): after the visitor
 *     accepts marketing, the page pushes { event: "c2c_marketing_ready" }
 *     once per page, after the consent update. That is the Pixel's only
 *     trigger. Withdrawing sends the ad consent types back to denied and
 *     deletes the Meta cookies (_fbp, _fbc).
 *   - GTM never loads on intake pages (analytics.intakePaths, e.g.
 *     /apply) while analytics.gtmOnIntakePages is false.
 *   - c2c_page_location / c2c_page_referrer are cleaned URLs (no
 *     search terms, #fragment or unknown query parameters) for the
 *     GA4 page_location / page_referrer settings in GTM.
 *   - gtm.blocklist (analytics.gtmBlocklist) stops custom HTML, custom
 *     JavaScript, non-Google tags and DOM-reading variables, whatever
 *     the GTM container holds, plus the Google tag's own Enhanced
 *     Measurement (ogt_auto_events) and automatic user-provided data
 *     detection (ogt_1p_data_v2).
 *
 * Events
 *   story_card_click {story, placement}  story_page_view {story, status}
 *   video_start / video_progress / video_complete {story, percent}
 *   hero_cta_click {cta}  topic_click {topic}  resource_click {resource}
 *   social_click {network}  navigation_click {nav_item}  (+ placement)
 *   share_story_click {placement}  category_filter_select {topic}
 *   commercial_cta_click {partner, placement}
 *   legal_resource_view / insurance_resource_view
 *   newsletter_signup_attempt / newsletter_signup_success {form}
 *   estimator_*, estimate_completed, advertiser_*, offer events
 *     (estimator/app.js)
 *   lead_form_open / lead_submit_attempt / lead_submit_success
 *     (leads/lead-form.js)
 *   application_start / application_submit_success (apply-app.js)
 * Every event also carries page_path and page_type.
 *
 * Add ?c2c_debug=1 to any URL to log events to the console.
 * -----------------------------------------------------------------
 */
(function () {
  "use strict";

  var SITE = window.C2C_SITE || {};
  var CFG = SITE.analytics || {};
  var DEBUG = /[?&]c2c_debug=1\b/.test(window.location.search);
  var dl = (window.dataLayer = window.dataLayer || []);
  // Consent Mode commands for GTM. Local on purpose: no global gtag.
  function gtag() { dl.push(arguments); }

  // ---------------------------------------------------------------
  // Allowlist
  // ---------------------------------------------------------------
  var EVENTS = [
    "story_card_click", "story_page_view", "video_start", "video_progress", "video_complete",
    "hero_cta_click", "topic_click", "resource_click", "social_click", "navigation_click",
    "share_story_click", "category_filter_select", "commercial_cta_click",
    "legal_resource_view", "insurance_resource_view",
    "newsletter_signup_attempt", "newsletter_signup_success",
    "estimator_view", "estimator_start", "estimator_vehicle_type", "estimator_vehicle_type_corrected",
    "estimator_step_complete", "estimator_result_view", "estimate_completed", "estimator_edit",
    "estimator_restart", "estimator_share", "estimator_breakdown_expanded", "estimator_feedback_open",
    "estimator_feedback_submit", "estimator_offers_zip",
    "monetization_section_viewed", "offer_category_impression", "advertiser_impression",
    "advertiser_click", "advertiser_call_clicked", "repair_shop_click", "vehicle_buyout_click", "auto_insurance_click",
    "lead_form_open", "lead_submit_attempt", "lead_submit_success",
    "application_start", "application_submit_success",
  ];
  var SLUG = /^[a-z0-9][a-z0-9_.:-]{0,59}$/i;
  var LIST = /^[a-z0-9_-]{1,40}(,[a-z0-9_-]{1,40}){0,19}$/i;
  var PATH = /^\/[a-z0-9_.\/#-]{0,79}$/i;
  // Parameter -> rule. No other parameter is ever sent.
  var PARAMS = {
    story: "slug", status: "slug", placement: "slug", cta: "slug", topic: "slug", resource: "slug",
    network: "slug", partner: "slug", form: "slug", nav_item: "path", percent: "int",
    // Repair Calculator: no make, model, ZIP or amounts (coarse buckets only)
    step: "slug", vehicle_type: "slug", from: "slug", to: "slug", damage: "slug", damage_type: "slug",
    zone_count: "int", unpriced_count: "int", damage_bucket: "slug", confidence: "slug",
    pricing_status: "slug", tier: "slug", shared: "bool", major: "bool", method: "slug", local: "bool",
    result: "slug", quote_source: "slug", has_split: "bool", traffic_source: "slug",
    // Sponsored offers
    categories: "list", category: "slug", advertiser_id: "slug", campaign_id: "slug", position: "int", sample: "bool",
    // Lead form (business categories and counts only)
    source: "slug", partner_count: "int", preview: "bool",
    page_type: "slug", page_path: "path",
  };
  var PII_VALUE = /@|\+?\d[\d\s().-]{7,}\d/;

  function safeValue(rule, v) {
    if (rule === "bool") return typeof v === "boolean" ? v : undefined;
    if (rule === "int") return typeof v === "number" && isFinite(v) && v >= 0 && v <= 10000 ? Math.round(v) : undefined;
    if (typeof v !== "string" || PII_VALUE.test(v)) return undefined;
    var re = rule === "list" ? LIST : rule === "path" ? PATH : SLUG;
    return re.test(v) ? v : undefined;
  }

  function clean(props) {
    var out = {};
    Object.keys(props || {}).forEach(function (k) {
      if (!Object.prototype.hasOwnProperty.call(PARAMS, k)) return;
      var v = safeValue(PARAMS[k], props[k]);
      if (v !== undefined) out[k] = v;
    });
    return out;
  }

  // Free Claim Calculator events (claim_*) are deliberately NOT in
  // EVENTS: that page collects names, contact details and accident,
  // treatment and representation answers, and it is an intake page
  // (GTM never loads there). If claim_* events are ever allowlisted
  // after a privacy review, they still stay out of the dataLayer until
  // analytics.forwardClaimEvents is true (the Claim Calculator's own
  // switch), and only with the allowlisted parameters below.
  var CLAIM_EVENT = /^claim_/;

  function track(event, props) {
    if (CLAIM_EVENT.test(event) && CFG.forwardClaimEvents !== true) {
      if (DEBUG && window.console) console.info("[c2c track] claim event kept local", event);
      return;
    }
    if (EVENTS.indexOf(event) === -1) {
      if (DEBUG && window.console) console.warn("[c2c track] dropped unknown event", event);
      return;
    }
    var data = clean(Object.assign({}, props, {
      page_path: window.location.pathname,
      page_type: (document.body && document.body.getAttribute("data-page")) || undefined,
    }));
    // Every allowlisted parameter not in this event is reset to
    // undefined, so GTM never reuses a value from an earlier event.
    var msg = { event: event };
    Object.keys(PARAMS).forEach(function (k) { msg[k] = undefined; });
    try { setPage(); } catch (e) {}
    try { dl.push(Object.assign(msg, data)); } catch (e) { /* tracking must never break the page */ }
    if (DEBUG && window.console) console.log("[c2c track]", event, data);
  }
  window.C2C_TRACK = track;

  // ---------------------------------------------------------------
  // Clean page URL / referrer for GA4 (pushed before GTM loads)
  // ---------------------------------------------------------------
  var KEEP_QUERY = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "gclid"];
  var QUERY_VALUE = /^[a-z0-9 _.+|-]{1,100}$/i;
  // Meta's {{campaign.id}}, {{adset.id}} and {{ad.id}} are 16-20 digit
  // numbers. PII_VALUE (above) rejects long digit runs as possible
  // phone numbers; a phone number never has more than 15 digits
  // (E.164), so an all-digit value of 16-20 digits is accepted, and
  // only in the parameters that carry these IDs. Everything shorter
  // (any phone number) is still rejected.
  var META_ID = /^\d{16,20}$/;
  var META_ID_KEYS = ["utm_campaign", "utm_content", "utm_term", "sub1", "sub2", "sub3"];
  function queryValueOk(k, v) {
    if (META_ID_KEYS.indexOf(k) !== -1 && META_ID.test(v)) return true;
    return QUERY_VALUE.test(v) && !PII_VALUE.test(v);
  }
  function cleanLocation(href) {
    try {
      var u = new URL(href);
      var q = [];
      KEEP_QUERY.forEach(function (k) {
        var v = u.searchParams.get(k);
        if (v && queryValueOk(k, v)) q.push(k + "=" + encodeURIComponent(v));
      });
      return u.origin + u.pathname + (q.length ? "?" + q.join("&") : "");
    } catch (e) { return window.location.origin + window.location.pathname; }
  }
  function cleanReferrer(ref) {
    if (!ref) return "";
    try {
      var u = new URL(ref);
      if (!/^https?:$/.test(u.protocol)) return "";
      return u.origin === window.location.origin ? u.origin + u.pathname : u.origin + "/";
    } catch (e) { return ""; }
  }

  // ---------------------------------------------------------------
  // Where GTM may load
  // ---------------------------------------------------------------
  var GTM_ID = /^GTM-[A-Z0-9]{4,12}$/.test(CFG.gtmId || "") ? CFG.gtmId : "";
  var path = window.location.pathname.replace(/\.html$/, "");
  var intake = (CFG.intakePaths || []).some(function (p) { return path === p || path.indexOf(p + "/") === 0; });
  // Production hosts only, so deploy previews and local copies send
  // nothing, unless GTM Preview (?gtm_debug=) or ?c2c_gtm=1 is used.
  var previewFlag = /[?&](gtm_debug|c2c_gtm)=/.test(window.location.search);
  try {
    if (previewFlag) sessionStorage.setItem("c2c_gtm_preview", "1");
    previewFlag = previewFlag || sessionStorage.getItem("c2c_gtm_preview") === "1";
  } catch (e) {}
  var configured = !!(CFG.enabled && GTM_ID);
  var hostOk = (CFG.hosts || []).indexOf(window.location.hostname) !== -1 || previewFlag;
  var enabled = configured && hostOk && (!intake || CFG.gtmOnIntakePages === true);

  // Page context, tag restrictions and default consent: always before gtm.js.
  dl.push({
    c2c_page_location: cleanLocation(window.location.href),
    c2c_page_referrer: cleanReferrer(document.referrer),
    c2c_page_type: (document.body && document.body.getAttribute("data-page")) || (intake ? "intake" : "page"),
    c2c_intake_page: intake,
    "gtm.blocklist": (CFG.gtmBlocklist || []).slice(),
    // Only Google's own tag types and sandboxed templates (with declared
    // permissions, e.g. the Meta Pixel template) may run. Custom HTML,
    // custom image tags and JavaScript/DOM variables stay blocked.
    "gtm.allowlist": (CFG.gtmAllowlist || []).slice(),
  });
  // The GTM Google tag does not apply its own page_location /
  // page_referrer settings (checked 2026-12-21: hits carried the raw
  // address, including ?q= search text and fbclid). A "set" command
  // here is applied by the Google tag to every GA4 hit on the page, so
  // GA4 only ever receives the cleaned address. Refreshed before each
  // event in track() if the address changed (e.g. a search updates it).
  var setLocation = "";
  function setPage() {
    var loc = cleanLocation(window.location.href);
    if (loc === setLocation) return;
    setLocation = loc;
    gtag("set", { page_location: loc, page_referrer: cleanReferrer(document.referrer) });
  }
  gtag("consent", "default", {
    analytics_storage: "denied", ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied",
    functionality_storage: "denied", personalization_storage: "denied", security_storage: "granted",
  });
  setPage();

  var gtmLoaded = false;
  function loadGtm() {
    if (gtmLoaded || !enabled) return;
    gtmLoaded = true;
    // Never a second copy of the container.
    if ((window.google_tag_manager && window.google_tag_manager[GTM_ID]) ||
        document.querySelector('script[src*="googletagmanager.com/gtm.js?id=' + GTM_ID + '"]')) return;
    // Analytics not accepted (marketing only): Google tag types cannot
    // run at all on this page, whatever the container holds.
    if (analyticsChoice() !== "granted") dl.push({ "gtm.blocklist": (CFG.gtmBlocklist || []).concat(["googtag", "gaawc", "gaawe"]) });
    dl.push({ "gtm.start": new Date().getTime(), event: "gtm.js" });
    var s = document.createElement("script");
    s.async = true;
    s.src = "https://www.googletagmanager.com/gtm.js?id=" + GTM_ID;
    (document.head || document.documentElement).appendChild(s);
    if (DEBUG && window.console) console.log("[c2c track] GTM loading", GTM_ID);
  }

  // ---------------------------------------------------------------
  // Consent (opt-in). Kept in localStorage on this device only:
  // { analytics, marketing, version, ts }. A record from an earlier
  // version keeps its analytics choice (same wording), but marketing is
  // asked for again.
  // ---------------------------------------------------------------
  var KEY = "c2c_consent";
  var VERSION = String(CFG.consentVersion || "1");
  var OK = function (v) { return v === "granted" || v === "denied"; };
  function stored() {
    try {
      var c = JSON.parse(localStorage.getItem(KEY) || "null");
      if (!c || !OK(c.analytics)) return null;
      return { analytics: c.analytics, marketing: c.version === VERSION && OK(c.marketing) ? c.marketing : null };
    } catch (e) { return null; }
  }
  function gpc() { return navigator.globalPrivacyControl === true; }
  function analyticsChoice() { var c = stored(); return (c && c.analytics) || (gpc() ? "denied" : null); }
  function marketingChoice() { if (gpc()) return "denied"; var c = stored(); return (c && c.marketing) || null; }
  function decided() { return !!analyticsChoice() && !!marketingChoice(); }
  var AD = function (v) { return { ad_storage: v, ad_user_data: v, ad_personalization: v }; };
  // A returning visitor: grant consent now, before any page-load event
  // (story_page_view, estimator_view) is pushed, so GTM doesn't block
  // those events as "denied". GTM still loads in onReady().
  var earlyA = analyticsChoice(), earlyM = marketingChoice();
  if (enabled && (earlyA === "granted" || earlyM === "granted")) {
    var first = {};
    if (earlyA === "granted") first.analytics_storage = "granted";
    if (earlyM === "granted") Object.assign(first, AD("granted"));
    gtag("consent", "update", first);
  }

  function removeCookies(re) {
    var parts = window.location.hostname.split(".");
    var domains = ["", window.location.hostname];
    for (var i = 0; i < parts.length - 1; i++) domains.push("." + parts.slice(i).join("."));
    document.cookie.split(";").forEach(function (c) {
      var name = c.split("=")[0].trim();
      if (!re.test(name)) return;
      domains.forEach(function (d) {
        document.cookie = name + "=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/" + (d ? "; domain=" + d : "");
      });
    });
  }

  // The Meta Pixel sends the full page URL and referrer by itself, and
  // the template can't clean them. So the Pixel's trigger is only pushed
  // when both are clean: no #fragment (e.g. Repair Calculator state),
  // only campaign / filter parameters in the query (never ?q= search
  // text), and a same-site referrer that is not an intake page and is
  // just as clean. Otherwise that page view is simply not sent to Meta.
  // sub1-sub5: Meta's IDs, placement and site source (the Meta ad URL
  // template). Same value rules as the utm_* parameters.
  var PIXEL_QUERY = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "sub1", "sub2", "sub3", "sub4", "sub5", "fbclid", "topic", "sort"];
  function cleanForPixel(href, own) {
    try {
      var u = new URL(href);
      if (u.origin !== window.location.origin) return !own;
      var p = u.pathname.replace(/\.html$/, "");
      if ((CFG.intakePaths || []).some(function (x) { return p === x || p.indexOf(x + "/") === 0; })) return false;
      if (u.hash && u.hash !== "#") return false;
      var ok = true;
      u.searchParams.forEach(function (v, k) {
        if (k === "fbclid") { if (!/^[A-Za-z0-9_-]{1,500}$/.test(v)) ok = false; return; }
        // GTM Preview / Tag Assistant adds ?gtm_debug=<timestamp>: not
        // sensitive, and without it the Pixel can't be tested in Preview.
        if (k === "gtm_debug") { if (!/^[0-9x]{1,20}$/.test(v)) ok = false; return; }
        if (PIXEL_QUERY.indexOf(k) === -1 || !queryValueOk(k, v)) ok = false;
      });
      return ok;
    } catch (e) { return false; }
  }
  function pixelSafe() {
    return cleanForPixel(window.location.href, true) && (!document.referrer || cleanForPixel(document.referrer, false));
  }

  // The Meta Pixel's only trigger: once per page, after GTM has been
  // asked to load and marketing consent was granted.
  var marketingReady = false;
  function marketingEvent() {
    if (marketingReady || !gtmLoaded || marketingChoice() !== "granted") return;
    if (!pixelSafe()) { if (DEBUG && window.console) console.info("[c2c track] Pixel skipped: URL or referrer not clean"); return; }
    marketingReady = true;
    dl.push({ event: "c2c_marketing_ready" });
  }

  // What GTM currently holds (the default is denied for all types).
  var applied = { a: earlyA === "granted" && enabled ? "granted" : "denied", m: earlyM === "granted" && enabled ? "granted" : "denied" };
  function apply() {
    var a = analyticsChoice() || "denied", m = marketingChoice() || "denied";
    var upd = {};
    if (applied.a !== a) upd.analytics_storage = a;
    if (applied.m !== m) Object.assign(upd, AD(m));
    if (Object.keys(upd).length) gtag("consent", "update", upd);
    applied = { a: a, m: m };
    if (a !== "granted") removeCookies(/^(_ga|_gid|_gat)/);
    if (m !== "granted") removeCookies(/^(_fbp|_fbc)$/);
    if (a === "granted" || m === "granted") loadGtm();
    marketingEvent();
  }

  var banner = null;
  function closeBanner() { if (banner) { banner.parentNode.removeChild(banner); banner = null; } }
  function save(a, m) {
    if (gpc()) m = "denied";
    try { localStorage.setItem(KEY, JSON.stringify({ analytics: a, marketing: m, version: VERSION, ts: new Date().toISOString() })); } catch (e) {}
    closeBanner();
    apply();
  }
  function openBanner(focus) {
    if (!configured || banner) return;
    var c = stored() || {};
    var g = gpc();
    banner = document.createElement("section");
    banner.className = "c2c-consent";
    banner.setAttribute("aria-labelledby", "c2cConsentTitle");
    // Visible labels: "Analytics" and "Ad measurement". The second one is
    // the marketing choice (data-consent-type="marketing", stored as
    // `marketing`); only the label changed. Vendor details live in the
    // Privacy Policy, not here.
    banner.innerHTML =
      '<div class="c2c-consent-inner">' +
      '<p class="c2c-consent-title" id="c2cConsentTitle">Cookie preferences</p>' +
      '<p class="c2c-consent-text">We use optional cookies to understand site usage and measure ad performance. <a href="/privacy#cookies">Privacy Policy</a>.</p>' +
      '<div class="c2c-consent-opts">' +
      '<label class="c2c-consent-opt"><input type="checkbox" data-consent-type="analytics"' + (c.analytics === "granted" ? " checked" : "") + '> <span>Analytics</span></label>' +
      '<label class="c2c-consent-opt"><input type="checkbox" data-consent-type="marketing"' + (!g && c.marketing === "granted" ? " checked" : "") + (g ? " disabled" : "") + '> <span>Ad measurement</span></label>' +
      "</div>" +
      (g ? '<p class="c2c-consent-note">Ad measurement is off because your browser sends a Global Privacy Control signal.</p>' : "") +
      '<div class="c2c-consent-actions">' +
      '<button type="button" class="c2c-consent-btn" data-consent="denied">Decline all</button>' +
      '<button type="button" class="c2c-consent-btn c2c-consent-btn--alt" data-consent="save">Save choices</button>' +
      '<button type="button" class="c2c-consent-btn" data-consent="granted">Accept all</button>' +
      "</div></div>";
    banner.addEventListener("click", function (e) {
      var b = e.target.closest && e.target.closest("[data-consent]");
      if (!b) return;
      var v = b.getAttribute("data-consent");
      if (v === "granted" || v === "denied") return save(v, v);
      var box = function (t) { var el = banner.querySelector('[data-consent-type="' + t + '"]'); return el && el.checked ? "granted" : "denied"; };
      save(box("analytics"), box("marketing"));
    });
    document.body.appendChild(banner);
    if (focus) { var f = banner.querySelector("input, button"); if (f) f.focus(); }
  }

  window.C2C_ANALYTICS = {
    clean: clean, cleanLocation: cleanLocation, cleanReferrer: cleanReferrer,
    events: EVENTS.slice(), params: Object.keys(PARAMS),
    consent: function () { return analyticsChoice(); }, marketingConsent: function () { return marketingChoice(); },
    openConsent: function () { openBanner(true); },
  };

  // ---------------------------------------------------------------
  // Clicks
  // ---------------------------------------------------------------
  function placementOf(el) {
    var s = el.closest("[data-placement]");
    if (s) return s.getAttribute("data-placement");
    if (el.closest("header")) return "header";
    if (el.closest("footer")) return "footer";
    return "page";
  }

  // Link events that carry one value from data-track-value.
  var TRACK_VALUE = {
    hero_cta_click: "cta",          // homepage hero buttons
    topic_click: "topic",           // Explore by Topic links
    resource_click: "resource",     // Helpful Resources cards
    social_click: "network",        // Follow Us and footer social icons
  };

  document.addEventListener("click", function (e) {
    var open = e.target.closest && e.target.closest("[data-consent-open]");
    if (open) { e.preventDefault(); openBanner(true); return; }
    var a = e.target.closest && e.target.closest("a");
    if (!a) return;
    var t = a.getAttribute("data-track");
    if (t === "story_card_click") track(t, { story: a.getAttribute("data-story"), placement: placementOf(a) });
    else if (t === "commercial_cta_click") track(t, { partner: a.getAttribute("data-partner"), placement: placementOf(a) });
    else if (TRACK_VALUE[t]) {
      var props = { placement: placementOf(a) };
      props[TRACK_VALUE[t]] = a.getAttribute("data-track-value");
      track(t, props);
    }
    var href = a.getAttribute("href") || "";
    // Site navigation: header, mobile menu and footer links to own pages.
    if (!t && a.closest(".ui-nav, .ui-menu, .ui-footer-links") && /^\/(?!\/)/.test(href)) {
      track("navigation_click", { nav_item: href.split("?")[0], placement: a.closest(".ui-footer-links") ? "footer" : "header" });
    }
    if (/^\/apply(\b|$|\?|#)/.test(href)) track("share_story_click", { placement: placementOf(a) });
  }, true);

  function onReady() {
    var b = document.body;
    var page = b.getAttribute("data-page");
    if (page === "story") track("story_page_view", { story: b.getAttribute("data-story"), status: b.getAttribute("data-story-status") });
    if (page === "resource-legal") track("legal_resource_view", {});
    if (page === "resource-auto-insurance") track("insurance_resource_view", {});
    initVideoTracking();
    if (analyticsChoice() || marketingChoice()) apply();
    if (!decided() && enabled) openBanner(false);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", onReady);
  else onReady();

  // Video engagement via the YouTube IFrame API (only on story pages
  // with a live embed). Loads YouTube's API script only there.
  function initVideoTracking() {
    var iframe = document.querySelector("iframe[data-video-track]");
    if (!iframe) return;
    var story = iframe.getAttribute("data-video-track");
    var marks = [25, 50, 75];
    var sent = {};
    var timer = null;

    function onPlayerReady(player) {
      function poll() {
        try {
          var d = player.getDuration(), t = player.getCurrentTime();
          if (!d) return;
          var pct = (t / d) * 100;
          marks.forEach(function (m) {
            if (pct >= m && !sent[m]) { sent[m] = true; track("video_progress", { story: story, percent: m }); }
          });
        } catch (e) {}
      }
      player.addEventListener("onStateChange", function (ev) {
        if (ev.data === 1) {
          if (!sent.start) { sent.start = true; track("video_start", { story: story }); }
          if (!timer) timer = setInterval(poll, 2000);
        } else if (ev.data === 0) {
          if (!sent.complete) { sent.complete = true; track("video_complete", { story: story, percent: 100 }); }
          clearInterval(timer); timer = null;
        } else if (ev.data === 2) {
          clearInterval(timer); timer = null;
        }
      });
    }

    var prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = function () {
      if (typeof prev === "function") prev();
      var p = new window.YT.Player(iframe, { events: { onReady: function () { onPlayerReady(p); } } });
      window.C2C_PLAYER = p;
    };
    var s = document.createElement("script");
    s.src = "https://www.youtube.com/iframe_api";
    s.async = true;
    document.head.appendChild(s);
  }
})();
