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
    // Time zone used to decide when a scheduled story's date arrives.
    timeZone: "America/New_York",
    // The Crash2Claim YouTube channel's ID (youtube.com/@crash2claim).
    // Its public feed gives each video's real publication time, used
    // as VideoObject uploadDate (tools/story-status.js).
    youtubeChannelId: "UCRQLdFCecoo-b_Uj_4CLCxA",

    // Only verified profile URLs. null = not shown anywhere.
    social: {
      facebook: "https://www.facebook.com/profile.php?id=61593494990487",
      instagram: "https://www.instagram.com/crash2claim/",
      tiktok: "https://www.tiktok.com/@crash2claim?lang=en",
      youtube: "https://www.youtube.com/@crash2claim",
    },

    newsletter: {
      // false = every signup form, link and the /newsletter pages are
      // hidden (the pages redirect to /). Set to true only after Brevo
      // is configured and an end-to-end signup has been tested.
      enabled: false,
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

    // Event tracking, consent and Google Tag Manager (analytics.js).
    // GTM is the only tracking container; GA4 (G-WN35YGRGPP) is set up
    // inside GTM, never with gtag.js here. See docs/analytics/README.md.
    analytics: {
      debugParam: "c2c_debug",
      enabled: true,
      gtmId: "GTM-KKBLNW5L",
      // GTM only loads on these hosts (not deploy previews or local
      // copies), unless the URL has ?gtm_debug= (GTM Preview) or ?c2c_gtm=1.
      hosts: ["crash2claim.com", "www.crash2claim.com"],
      // Change when the consent wording changes: everyone is asked again.
      // "2" (2026-12-19): separate optional marketing choice (Meta Pixel in
      // GTM). An earlier record keeps its analytics choice; marketing is asked.
      consentVersion: "2",
      // Sensitive intake pages: GTM never loads there while
      // gtmOnIntakePages is false. Their events only reach the page's
      // own dataLayer. /tools/claim-calculator is the Free Claim
      // Calculator (names, contact details, accident, treatment and
      // representation answers), developed separately.
      intakePaths: ["/apply", "/tools/claim-calculator", "/legal-options"],
      gtmOnIntakePages: false,
      // GTM tag types and variables that may never run on this site,
      // whatever the container holds: custom HTML/JavaScript, non-Google
      // tags (remove the nonGoogle* entries only after reviewing a
      // vetted tag such as Meta Pixel), JavaScript and DOM variables.
      // ogt_auto_events and ogt_1p_data_v2 are the Google tag's own
      // Enhanced Measurement and automatic user-provided data (email,
      // phone, address detection) features: blocked here as a backup to
      // the GA4 Admin settings, which must also stay off.
      // Only Google tag types and sandboxed GTM templates (declared
      // permissions, e.g. the Meta Pixel template) may run. Without
      // "sandboxedScripts" here, the blocklist below blocks every template.
      gtmAllowlist: ["google", "sandboxedScripts"],
      gtmBlocklist: ["customScripts", "customPixels", "nonGoogleScripts", "nonGooglePixels", "nonGoogleIframes", "j", "jsm", "d", "ogt_auto_events", "ogt_1p_data_v2"],
      // Claim Calculator events (claim_*) are never sent to analytics: they are
      // dropped before the dataLayer (analytics.js), and only an
      // allowlisted claim_* event with this set to true could be sent.
      // Review each platform's restrictions first (legal services and
      // health-related data); see docs/claim-calculator.md.
      forwardClaimEvents: false,
    },
  };

  if (typeof module !== "undefined" && module.exports) module.exports = SITE;
  else root.C2C_SITE = SITE;
})(this);
