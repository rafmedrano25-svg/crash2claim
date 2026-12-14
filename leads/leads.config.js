/**
 * Lead collection — partners, categories and consent
 * -----------------------------------------------------------------
 * Shared by the browser form (leads/lead-form.js) and the server
 * function (netlify/functions/lead-capture.js), so the consent text a
 * person sees is exactly the text the server records.
 *
 * A partner is offered ONLY when all of these are true:
 *   enabled: true, legalReviewApproved: true, a real name, a
 *   disclosure and a privacyUrl (https).
 * There are no partners yet, so no lead form is shown publicly.
 * Never add a placeholder or example business here.
 *
 * Consent wording needs legal review (TCPA / state telemarketing
 * rules) before any partner is enabled. Change `consent.version`
 * whenever the wording changes; older versions stay in
 * `consent.previous` so stored records remain interpretable.
 * -----------------------------------------------------------------
 */
(function (root) {
  "use strict";

  var LEADS = {
    endpoint: "/.netlify/functions/lead-capture",

    categories: {
      body_shop: { label: "Local body shops", purpose: "repair quotes for my vehicle" },
      auto_insurance: { label: "Auto insurance", purpose: "auto insurance quotes" },
      trade_in: { label: "Trade-in offers", purpose: "an offer for my vehicle" },
      legal: { label: "Legal help", purpose: "a review of my accident" },
    },

    // { id, name, category, enabled, legalReviewApproved, disclosure, privacyUrl }
    partners: [],

    consent: {
      version: "lead-consent-v1-draft",
      // {partners} = the names the person selected, {purpose} = the
      // category purpose. Legal review required before use.
      template:
        "By tapping Submit, I agree that Crash2Claim may share my name, email, phone number, ZIP code and estimate details with {partners}, and that {they} may contact me about {purpose} by email, phone call or text message, including by automated means, at the number I entered. Consent is not a condition of any purchase. Message and data rates may apply. I can opt out at any time.",
      previous: {},
    },
  };

  function isLive(p) {
    return !!(p && p.enabled && p.legalReviewApproved && p.name && p.disclosure && /^https:\/\//.test(p.privacyUrl || ""));
  }

  function partnersFor(category) {
    return LEADS.partners.filter(function (p) { return p.category === category && isLive(p); });
  }

  function joinNames(names) {
    if (names.length <= 1) return names.join("");
    return names.slice(0, -1).join(", ") + (names.length > 2 ? "," : "") + " and " + names[names.length - 1];
  }

  function consentText(category, partnerNames) {
    var cat = LEADS.categories[category];
    return LEADS.consent.template
      .replace("{partners}", joinNames(partnerNames))
      .replace("{they}", partnerNames.length > 1 ? "they" : "it")
      .replace("{purpose}", cat ? cat.purpose : "my request");
  }

  LEADS.isLive = isLive;
  LEADS.partnersFor = partnersFor;
  LEADS.consentText = consentText;

  if (typeof module !== "undefined" && module.exports) module.exports = LEADS;
  else root.C2C_LEADS_CONFIG = LEADS;
})(this);
