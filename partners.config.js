/**
 * Commercial partner destinations (resource pages)
 * -----------------------------------------------------------------
 * Every commercial call-to-action on the site comes from here and is
 * rendered by tools/build.js. A CTA is shown ONLY when all of these
 * are true:
 *   enabled: true
 *   url: an https:// destination provided by the approved partner
 *   partnerName and disclosure: set (shown next to the button)
 *   legalReviewApproved: true  (after counsel reviewed the partner
 *     arrangement and the disclosure wording)
 * Otherwise nothing commercial appears on the page.
 *
 * type:
 *   "affiliate"            click-out to a partner site (no data sent)
 *   "attorney-advertising" click-out to an attorney/law-firm ad
 *                          destination (state attorney-advertising
 *                          rules apply; needs legal review)
 *   "inquiry"              an on-site form that sends a visitor's
 *                          details to a partner. NOT SUPPORTED YET:
 *                          it needs its own consent language, form,
 *                          privacy-policy section and legal review
 *                          before it can be built. The build refuses
 *                          to render it.
 *
 * Tracking: the click-out URL gets `params` plus `subIdParam`=<page id>
 * (e.g. "resources-legal"). Never personal data. Clicks fire the
 * commercial_cta_click event (analytics.js).
 * -----------------------------------------------------------------
 */
(function (root) {
  "use strict";

  var PARTNERS = {
    legal: {
      enabled: false,
      type: null, // "affiliate" | "attorney-advertising"
      partnerName: null,
      url: null,
      ctaLabel: "Explore Your Legal Options",
      ctaText: "Some people choose to speak with an attorney about their accident. If you'd like to, you can explore options from an independent provider.",
      disclosure: null, // e.g. "Advertisement. Crash2Claim may be paid when you visit this partner. ..."
      params: { utm_source: "crash2claim", utm_medium: "referral", utm_campaign: "legal-resources" },
      subIdParam: null, // the partner's sub-ID parameter name, if any
      legalReviewApproved: false,
    },
    "auto-insurance": {
      enabled: false,
      type: null, // "affiliate"
      partnerName: null,
      url: null,
      ctaLabel: "Compare Auto Insurance Rates",
      ctaText: "If you're reviewing your coverage after an accident, you can compare auto insurance options from an independent provider.",
      disclosure: null, // e.g. "Advertisement. Crash2Claim may be paid when you visit this partner. ..."
      params: { utm_source: "crash2claim", utm_medium: "referral", utm_campaign: "auto-insurance-resources" },
      subIdParam: null,
      legalReviewApproved: false,
    },
  };

  if (typeof module !== "undefined" && module.exports) module.exports = PARTNERS;
  else root.C2C_PARTNERS = PARTNERS;
})(this);
