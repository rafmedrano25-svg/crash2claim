/**
 * Lightweight, privacy-safe event tracking
 * -----------------------------------------------------------------
 * C2C_TRACK(event, props) pushes { event, ...props } to
 * window.dataLayer and forwards it to gtag / fbq / plausible ONLY if
 * one of those is already installed on the page. Nothing is sent
 * anywhere by this file alone, and no analytics service is added.
 *
 * Never sends personally identifiable information: properties whose
 * name or value looks like an email, phone number or name are dropped.
 *
 * Events
 *   story_card_click       {story}            (any [data-track] link)
 *   story_page_view        {story}            (body[data-page="story"])
 *   video_start / video_progress / video_complete {story, percent}
 *   newsletter_signup_attempt / newsletter_signup_success {form}
 *   legal_resource_view / insurance_resource_view
 *   commercial_cta_click   {partner, placement}
 *   share_story_click      {placement}        (any link to /apply)
 *   hero_cta_click {cta} / topic_click {topic} / resource_click {resource}
 *   social_click {network}                    (links with data-track-value)
 *   category_filter_select {topic}            (story library chips)
 *   claim_* (Claim Calculator, claim/app.js)  see below
 *
 * Claim Calculator events go to window.dataLayer ONLY: they are not
 * forwarded to gtag / fbq / plausible until
 * C2C_SITE.analytics.forwardClaimEvents is set to true, after a review
 * of each advertising platform's rules on legal / health-related
 * data. They never carry answers, names or contact details.
 *
 * Add ?c2c_debug=1 to any URL to log events to the console.
 * -----------------------------------------------------------------
 */
(function () {
  "use strict";

  var DEBUG = /[?&]c2c_debug=1\b/.test(window.location.search);
  var PII_KEY = /mail|phone|tel|name|address|first|last|zip|dob|birth/i;
  var PII_VALUE = /@|\+?\d[\d\s().-]{7,}\d/;

  function clean(props) {
    var out = {};
    Object.keys(props || {}).forEach(function (k) {
      var v = props[k];
      if (v == null || PII_KEY.test(k)) return;
      if (typeof v === "string" && PII_VALUE.test(v)) return;
      out[k] = typeof v === "string" ? v.slice(0, 100) : v;
    });
    return out;
  }

  function track(event, props) {
    var data = clean(props);
    data.page_path = window.location.pathname;
    try {
      window.dataLayer = window.dataLayer || [];
      window.dataLayer.push(Object.assign({ event: event }, data));
      var site = window.C2C_SITE || {};
      var forward = !/^claim_/.test(event) || !!(site.analytics && site.analytics.forwardClaimEvents === true);
      if (forward && typeof window.gtag === "function") window.gtag("event", event, data);
      if (forward && typeof window.fbq === "function") window.fbq("trackCustom", event, data);
      if (forward && typeof window.plausible === "function") window.plausible(event, { props: data });
    } catch (e) { /* tracking must never break the page */ }
    if (DEBUG && window.console) console.log("[c2c track]", event, data);
  }
  window.C2C_TRACK = track;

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
    social_click: "network",        // Follow Us icons
  };

  // Clicks: story cards, commercial CTAs, Share Your Story links.
  document.addEventListener("click", function (e) {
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
    if (/^\/apply(\b|$|\?|#)/.test(href)) track("share_story_click", { placement: placementOf(a) });
  }, true);

  document.addEventListener("DOMContentLoaded", function () {
    var b = document.body;
    var page = b.getAttribute("data-page");
    if (page === "story") track("story_page_view", { story: b.getAttribute("data-story"), status: b.getAttribute("data-story-status") });
    if (page === "resource-legal") track("legal_resource_view", {});
    if (page === "resource-auto-insurance") track("insurance_resource_view", {});
    initVideoTracking();
  });

  // Video engagement via the YouTube IFrame API (only on story pages
  // with a live embed). Loads YouTube's API script only there.
  function initVideoTracking() {
    var iframe = document.querySelector("iframe[data-video-track]");
    if (!iframe) return;
    var story = iframe.getAttribute("data-video-track");
    var marks = [25, 50, 75];
    var sent = {};
    var timer = null;

    function onReady(player) {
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
      var p = new window.YT.Player(iframe, { events: { onReady: function () { onReady(p); } } });
      window.C2C_PLAYER = p;
    };
    var s = document.createElement("script");
    s.src = "https://www.youtube.com/iframe_api";
    s.async = true;
    document.head.appendChild(s);
  }
})();
