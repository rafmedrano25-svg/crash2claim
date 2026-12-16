/**
 * Claim Calculator: consent language (shared by page and server)
 * -----------------------------------------------------------------
 * The page shows CONSENT.text(CONSENT.current) next to an unchecked
 * checkbox and sends back the version and the exact text. The server
 * (netlify/functions/claim-submit.js) requires both to match this
 * file word for word, and the lead record stores that exact text.
 *
 * This consent is FIRST-PARTY ONLY: calls and texts from Crash2Claim
 * about the person's own inquiry. It does not authorize sharing the
 * inquiry with, or contact by, any attorney or other third party
 * (covers.shareWithThirdParties is false), so no lead can be
 * distributed under it (netlify/functions/_claim/delivery.js).
 *
 * Changing the wording: add a NEW version, point `current` at it and
 * keep the old ones here so stored records stay interpretable. Never
 * edit the text of a version that was shown to anyone.
 *
 * `approved` becomes true only after legal review. Until `current`
 * is approved, no real inquiry is stored (claim-submit.js).
 *
 * Two drafts:
 *   claim-consent-v2-draft            calls and texts, no automated
 *                                     technology (default)
 *   claim-consent-v2-automated-draft  adds autodialed / prerecorded /
 *                                     artificial-voice calls and
 *                                     automated texts, for use only if
 *                                     counsel approves it
 * -----------------------------------------------------------------
 */
(function (root) {
  "use strict";

  var VERSIONS = {
    "claim-consent-v2-draft": {
      approved: false,
      createdAt: "2026-12-16",
      text:
        "I agree to receive calls and text messages from Crash2Claim at the phone number I provided regarding my accident inquiry " +
        "and available attorney connection options. Consent is not a condition of purchase. Message and data rates may apply. " +
        "Message frequency varies. Reply STOP to opt out of texts or HELP for help.",
      covers: { calls: true, texts: true, automatedTechnology: false, prerecordedVoice: false, shareWithThirdParties: false },
    },
    "claim-consent-v2-automated-draft": {
      approved: false,
      createdAt: "2026-12-16",
      text:
        "I agree to receive calls and text messages from Crash2Claim at the phone number I provided, including calls and texts " +
        "made with automated technology and prerecorded or artificial voice messages, regarding my accident inquiry and available " +
        "attorney connection options. Consent is not a condition of purchase. Message and data rates may apply. " +
        "Message frequency varies. Reply STOP to opt out of texts or HELP for help.",
      covers: { calls: true, texts: true, automatedTechnology: true, prerecordedVoice: true, shareWithThirdParties: false },
    },
  };

  var CONSENT = {
    current: "claim-consent-v2-draft",
    versions: VERSIONS,
    get: function (v) { return Object.prototype.hasOwnProperty.call(VERSIONS, v) ? VERSIONS[v] : null; },
    text: function (v) { var x = CONSENT.get(v); return x ? x.text : null; },
  };

  if (typeof module !== "undefined" && module.exports) module.exports = CONSENT;
  else root.C2C_CLAIM_CONSENT = CONSENT;
})(this);
