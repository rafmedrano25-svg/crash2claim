/**
 * Crash2Claim — optional legal assistance funnel (browser settings)
 * -----------------------------------------------------------------
 * offerMode decides where the post-submission offer card and the
 * personalization notice on the /apply consent step may appear:
 *   "off"      nowhere
 *   "preview"  deploy previews and localhost only (NOT crash2claim.com)
 *   "live"     everywhere, including crash2claim.com
 *
 * DISPLAY IS SEPARATE FROM COMMERCIAL ROUTING. Where offerMode allows
 * it, the offer card appears after an accepted submission for every
 * potential legal candidate (questionnaire.js) whose accident state is
 * not in displayExcludeStates, whether or not an advertiser is active.
 * "Yes" opens /legal-options. The advertiser, its tracking number and
 * the call button come ONLY from the server (legal-route), which stays
 * disabled until advertiser and compliance approval
 * (netlify/functions/_legal/campaigns.js). Until then the call page
 * shows the design with a disabled call button and
 * "Phone consultations are currently unavailable." No number, no
 * advertiser, no availability indicator, nothing sent, no call.
 *
 * Nothing in this funnel is sent to Google Analytics, GTM or Meta:
 * tracking goes only to the first-party funnel-event function.
 * -----------------------------------------------------------------
 */
(function (root) {
  "use strict";

  var CFG = {
    offerMode: "live",
    // Never shown the offer (same as the commercial hard block in
    // netlify/functions/_legal/engine.js).
    displayExcludeStates: ["FL", "NY"],
    unavailableText: "Phone consultations are currently unavailable.",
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
      // Shown directly under the buttons (approved audit language A).
      disclosure: {
        story: "Advertisement. If you choose to call, you\u2019ll speak with an independent law firm that pays Crash2Claim to advertise. Crash2Claim is not a law firm or lawyer referral service and doesn\u2019t recommend any attorney. This is completely optional and does not affect your interview, publication selection or reward eligibility.",
        claim: "Advertisement. If you choose to call, you\u2019ll speak with an independent law firm that pays Crash2Claim to advertise. Crash2Claim is not a law firm or lawyer referral service and doesn\u2019t recommend any attorney. This is completely optional and does not change your results.",
      },
      declined: {
        story: "No problem. Your application is complete, and there\u2019s nothing else you need to do.",
        claim: "No problem. Your request is complete, and there\u2019s nothing else you need to do.",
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
    advertiser: { id: "preview-simulated", name: "Sample Participating Law Firm (Preview)", description: "a sample attorney advertiser used only on preview builds", privacyUrl: "", responsibleAttorney: "Sample Attorney (Preview)", office: "Sample City, ST" },
    phone: { provider: "static", tel: "+15555550100", display: "(555) 555-0100" },
    hoursLabel: "Every day, 24 hours (sample preview hours)",
    image: null,
    availableNow: true,
    benefits: ["Free initial case review", "No obligation", "Speak directly with a legal professional"],
    clickoutUrl: "",
    consent: {
      required: true,
      version: "lc-call-v2",
      text: "I understand that this call connects me with Sample Participating Law Firm (Preview), an independent law firm that advertises with Crash2Claim and is not Crash2Claim. Crash2Claim may be paid a fixed advertising fee for this call, which does not depend on whether I hire this firm or on the outcome of any case. Calling does not create an attorney-client relationship, and I am not agreeing to receive marketing calls or texts.",
    },
  };

  // Whether a completed questionnaire may see the offer card: the
  // shared qualification rules (questionnaire.js) plus the excluded
  // states. Display only; it never releases a phone number.
  CFG.offerEligible = function (Q, answers) {
    if (!Q || !answers || !Q.classify(answers).qualified) return false;
    var st = Q.codeFor ? Q.codeFor("state", answers.state) : String(answers.state || "");
    return !!st && CFG.displayExcludeStates.indexOf(String(st).toUpperCase()) === -1;
  };

  CFG.offerAllowed = function (host) {
    if (CFG.offerMode === "live") return true;
    if (CFG.offerMode === "preview") return !CFG.isProductionHost(host);
    return false;
  };

  if (typeof module !== "undefined" && module.exports) module.exports = CFG;
  else root.C2C_LEGAL_FUNNEL = CFG;
})(this);
