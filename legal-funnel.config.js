/**
 * Crash2Claim — optional legal assistance funnel (browser settings)
 * -----------------------------------------------------------------
 * offerMode decides where the post-submission offer card and the
 * personalization notice on the /apply consent step may appear:
 *   "off"      nowhere
 *   "preview"  deploy previews and localhost only (NOT crash2claim.com)
 *   "live"     everywhere, including crash2claim.com
 * Keep "preview" until the privacy disclosures and the legal review
 * are approved. Even in "live", the offer only appears when the
 * applicant is a potential legal candidate (questionnaire.js)
 * AND an active, approved campaign accepts them (server-side,
 * netlify/functions/_legal/campaigns.js).
 *
 * Nothing in this funnel is sent to Google Analytics, GTM or Meta:
 * tracking goes only to the first-party funnel-event function.
 * -----------------------------------------------------------------
 */
(function (root) {
  "use strict";

  var CFG = {
    offerMode: "preview",
    legalPagePath: "/legal-options",
    routeEndpoint: "/.netlify/functions/legal-route",
    eventsEndpoint: "/.netlify/functions/funnel-event",
    contextKey: "c2c_legal_ctx",

    // Internal acquisition source values (the original utm_* / click
    // IDs are kept alongside them, never replaced).
    sources: { story: "c2c_story_referral", claim: "c2c_claim_direct", organic: "c2c_organic" },

    // Post-submission offer card (legal-call.js C2C_LEGAL_CALL.offer),
    // shared by Share Your Story and the Claim Calculator. Shown only
    // to potential legal candidates with an active route, AFTER the
    // application / estimate is complete. The disclosure varies by
    // funnel; everything else is identical.
    offer: {
      headline: "Would you like to explore legal resources?",
      body: "If you\u2019re interested in speaking with an attorney about your accident, you can explore your legal options through an independent legal professional.",
      primary: "Yes, I\u2019d Like to Speak With an Attorney",
      secondary: "No Thanks",
      disclosure: {
        story: "This is completely optional and does not affect your interview, publication selection or reward eligibility.",
        claim: "This is completely optional and does not change your estimate.",
      },
      declined: {
        story: "No problem. Your application is complete, and there\u2019s nothing else you need to do.",
        claim: "No problem. Your estimate is above whenever you need it.",
      },
    },

    // Default image on the call screen (a campaign's own approved
    // image replaces it). Stock photo (Unsplash License), labeled as
    // illustrative so it never implies who will answer the call.
    callImage: {
      src: "/images/legal/intake-rep.jpg",
      srcset: "/images/legal/intake-rep-640.webp 640w, /images/legal/intake-rep-1200.webp 1200w",
      alt: "Illustrative photo of a professional on a phone call at a laptop",
      caption: "Illustrative photo. Not an actual representative.",
    },

    // Shown on the /apply consent step (as a notice, not a consent
    // checkbox) wherever the offer may appear. Stored with the
    // application as personalization_notice_version when shown.
    notice: {
      version: "pn-v1",
      text: "After you apply, we may use your answers to show you optional resources, such as information about legal assistance. They are separate from your application and never required.",
    },
  };

  CFG.isProductionHost = function (host) {
    return /^(www\.)?crash2claim\.com$/i.test(String(host || ""));
  };
  CFG.offerAllowed = function (host) {
    if (CFG.offerMode === "live") return true;
    if (CFG.offerMode === "preview") return !CFG.isProductionHost(host);
    return false;
  };

  if (typeof module !== "undefined" && module.exports) module.exports = CFG;
  else root.C2C_LEGAL_FUNNEL = CFG;
})(this);
