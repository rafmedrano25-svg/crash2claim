/**
 * Brand / site configuration
 * -----------------------------------------------------------------
 * Everything brand-specific that the shared components use lives
 * here, so the same architecture can be copied for another
 * storytelling brand by editing this file, story-library.js,
 * partners.config.js and the brand tokens at the top of
 * styles-site.css.
 *
 * Read by the browser (window.C2C_SITE) and by tools/build.js.
 * Never put secrets here: this file is public.
 * -----------------------------------------------------------------
 */
(function (root) {
  "use strict";

  var SITE = {
    name: "Crash2Claim",
    // Wordmark rendered as  first<span>accent</span>last
    wordmark: ["Crash", "2", "Claim"],
    url: "https://crash2claim.com",
    tagline: "Real accident and claim stories, told by the people who lived them.",
    disclaimer: "Crash2Claim is an independent media platform. It is not a law firm, insurance company or insurance agency, and does not provide legal, insurance or financial advice.",
    contactEmail: "social@crash2claim.com",
    privacyEmail: "privacy@crash2claim.com",
    ogImage: "/og-image.png",
    // Business mailing address. Mail only: not an office open to visitors.
    mailingAddress: {
      label: "Business mailing address",
      note: "Mailing address only, not a physical office.",
      lines: ["83 Advio LLC", "1314 E Las Olas Blvd", "Unit #2601", "Fort Lauderdale, FL 33301"],
    },
    // Time zone used to decide when a scheduled story's date arrives.
    timeZone: "America/New_York",

    // Only verified profile URLs. null = not shown anywhere.
    social: {
      youtube: "https://www.youtube.com/@crash2claim",
      instagram: null,
      tiktok: null,
      facebook: null,
    },

    newsletter: {
      name: "Beyond the Crash",
      headline: "Beyond the Crash.",
      copy: "Real accident stories, practical tips and lessons from people who've been through it.",
      cta: "Subscribe for Free",
      endpoint: "/.netlify/functions/newsletter-subscribe",
      // Change the version whenever the consent wording changes. The
      // server only accepts versions listed in
      // netlify/functions/newsletter-subscribe.js.
      consentVersion: "nl-consent-v2-2026-12-13",
      consentText: "Yes, send me the Beyond the Crash newsletter. Unsubscribe anytime. We never share your email with partners.",
    },

    // Event tracking (analytics.js). Events go to window.dataLayer and
    // to gtag / fbq / plausible only if one of those is installed.
    analytics: {
      debugParam: "c2c_debug",
    },
  };

  if (typeof module !== "undefined" && module.exports) module.exports = SITE;
  else root.C2C_SITE = SITE;
})(this);
