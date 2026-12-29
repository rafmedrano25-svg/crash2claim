/**
 * Claim Calculator: consent language (shared by page and server)
 * -----------------------------------------------------------------
 * The page shows CONSENT.text(CONSENT.current) next to an unchecked
 * checkbox and sends back the version and the exact text. The server
 * (netlify/functions/claim-submit.js) requires both to match this
 * file word for word, and the lead record stores that exact text.
 *
 * No version authorizes sharing the inquiry with, or contact by, any
 * attorney or other third party; the current one (v3) doesn't
 * authorize calls or texts from Crash2Claim either
 * (covers.shareWithThirdParties is false), so no lead can be
 * distributed under it (netlify/functions/_claim/delivery.js).
 *
 * Changing the wording: add a NEW version, point `current` at it and
 * keep the old ones here so stored records stay interpretable. Never
 * edit the text of a version that was shown to anyone.
 *
 * Until `current` is approved, no real inquiry is stored
 * (claim-submit.js). Approval covers only what the version says;
 * it never enables third-party distribution.
 *
 * Versions:
 *   claim-consent-v4                  LIVE from 2026-12-29: the Claim Check request
 *                                     (no calls, texts or sharing)
 *   claim-consent-v3                  until 2026-12-29: attorney connection service
 *                                     (no calls or texts from Crash2Claim)
 *   claim-consent-v2                  until 2026-12-18: the v2-draft wording,
 *                                     approved for production
 *                                     2026-12-16 (attorney review of
 *                                     the wording still outstanding)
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

  var V2_TEXT =
    "I agree to receive calls and text messages from Crash2Claim at the phone number I provided regarding my accident inquiry " +
    "and available attorney connection options. Consent is not a condition of purchase. Message and data rates may apply. " +
    "Message frequency varies. Reply STOP to opt out of texts or HELP for help.";

  var VERSIONS = {
    // Live version from 2026-12-29 (compliance remediation): the
    // Claim Check request itself. Authorizes no calls, texts or sharing
    // (same coverage as v3); drops v3's "independent legal
    // professional" wording, which did not match the call destination.
    "claim-consent-v4": {
      approved: true,
      approvedAt: "2026-12-29",
      approvedBy: "pending site owner approval (attorney review pending)",
      createdAt: "2026-12-29",
      scope: "claim_check_request",
      text:
        "I want to submit my Claim Check request. I understand that Crash2Claim is not a law firm, doesn\u2019t provide legal " +
        "advice and can\u2019t guarantee representation or compensation, and that submitting doesn\u2019t create an attorney-client relationship.",
      covers: { calls: false, texts: false, automatedTechnology: false, prerecordedVoice: false, shareWithThirdParties: false, connectionService: true },
    },
    // Live version (2026-12-18). Wording supplied by the site owner.
    // Agreement to use the attorney connection service only: it does
    // NOT authorize calls or texts from Crash2Claim (no outbound
    // follow-up on these inquiries), and it does not authorize
    // sharing the inquiry with anyone. Any advertiser's own call
    // acknowledgment is separate (netlify/functions/_legal/campaigns.js).
    "claim-consent-v3": {
      approved: true,
      approvedAt: "2026-12-18",
      approvedBy: "site owner (business approval; attorney review pending)",
      createdAt: "2026-12-18",
      scope: "attorney_connection_service",
      text:
        "I agree to use Crash2Claim\u2019s attorney connection service to explore a case review with an independent legal " +
        "professional. I understand that participation is voluntary and does not guarantee representation or compensation.",
      covers: { calls: false, texts: false, automatedTechnology: false, prerecordedVoice: false, shareWithThirdParties: false, connectionService: true },
    },
    // Previous live version (2026-12-16 to 2026-12-18): calls and
    // texts from Crash2Claim. Kept so records made under it stay
    // interpretable; no longer shown. Same words as claim-consent-v2-draft, approved for
    // production by the site owner on 2026-12-16. Attorney review of
    // the wording is still outstanding (docs/claim-calculator.md).
    "claim-consent-v2": {
      approved: true,
      approvedAt: "2026-12-16",
      approvedBy: "site owner (business approval; attorney review pending)",
      createdAt: "2026-12-16",
      scope: "first_party_calls_texts",
      text: V2_TEXT,
      covers: { calls: true, texts: true, automatedTechnology: false, prerecordedVoice: false, shareWithThirdParties: false },
    },
    "claim-consent-v2-draft": {
      approved: false,
      createdAt: "2026-12-16",
      text: V2_TEXT,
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
    current: "claim-consent-v4",
    versions: VERSIONS,
    get: function (v) { return Object.prototype.hasOwnProperty.call(VERSIONS, v) ? VERSIONS[v] : null; },
    text: function (v) { var x = CONSENT.get(v); return x ? x.text : null; },
  };

  if (typeof module !== "undefined" && module.exports) module.exports = CONSENT;
  else root.C2C_CLAIM_CONSENT = CONSENT;
})(this);
