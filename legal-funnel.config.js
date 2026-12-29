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
    offerMode: "live", // 2026-12-19: approved by the site owner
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
      body: "If you\u2019d like information about legal resources for your accident, you can call Crash2Claim\u2019s phone line. Our staff aren\u2019t attorneys and don\u2019t give legal advice.",
      primary: "Yes, Show Me How to Call",
      secondary: "No Thanks",
      disclosure: {
        story: "This is completely optional and separate from your application. Your interview, publication and any reward don\u2019t depend on whether you call, talk with or hire an attorney.",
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
      // pn-v2 (2026-12-20) replaces pn-v1 ("After you apply, we may use
      // your answers to show you optional resources, such as
      // information about legal assistance. They are separate from your
      // application and never required.").
      version: "pn-v2",
      text: "After submitting, you may be shown optional resources based on your answers. These are separate from your application and never required.",
    },
  };

  CFG.isProductionHost = function (host) {
    return /^(www\.)?crash2claim\.com$/i.test(String(host || ""));
  };
  // Deploy previews (deploy-preview-N--crash2claim.netlify.app) and
  // local servers. The site's own crash2claim.netlify.app address is
  // production, so it is not a preview.
  CFG.isPreviewHost = function (host) {
    host = String(host || "");
    return !CFG.isProductionHost(host) && /--crash2claim\.netlify\.app$|^localhost$|^127\.0\.0\.1$/i.test(host);
  };

  // Preview-only simulated campaign. Used ONLY on a preview address,
  // when the server does not return its own sample campaign, so the
  // whole consumer experience can be reviewed. It is marked demo: the
  // call button never dials, no lead or event goes to any advertiser,
  // and nothing about it exists on crash2claim.com. The fictional
  // 555-01xx number cannot connect to anyone.
  CFG.previewCampaign = {
    id: "preview-simulated-campaign",
    type: "call",
    demo: true,
    simulated: true,
    advertiser: { id: "preview-simulated", name: "Sample Participating Law Firm (Preview)", description: "a sample attorney advertiser used only on preview builds", privacyUrl: "" },
    phone: { provider: "static", tel: "+15555550100", display: "(555) 555-0100", retreaverKey: "" },
    hoursLabel: "Every day, 24 hours (sample preview hours)",
    image: null,
    availableNow: true,
    benefits: ["Free initial case review", "No obligation", "Speak directly with a legal professional"],
    clickoutUrl: "",
    consent: {
      required: true,
      version: "lc-call-v1",
      text: "I understand that this call connects me with Sample Participating Law Firm (Preview), an independent advertiser that is not Crash2Claim, and that Crash2Claim may be paid for this call. Calling does not create an attorney-client relationship, and I am not agreeing to receive marketing calls or texts.",
    },
  };

  CFG.offerAllowed = function (host) {
    if (CFG.offerMode === "live") return true;
    if (CFG.offerMode === "preview") return !CFG.isProductionHost(host);
    return false;
  };

  if (typeof module !== "undefined" && module.exports) module.exports = CFG;
  else root.C2C_LEGAL_FUNNEL = CFG;
})(this);
