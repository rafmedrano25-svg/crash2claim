/**
 * Claim Calculator: questions and public settings
 * -----------------------------------------------------------------
 * Shared by the page (claim/app.js) and the server function
 * (netlify/functions/claim-submit.js), which accepts only the answer
 * values listed here.
 *
 * Flow: landing (Let's Begin) -> the shared core questions from
 * questionnaire.js (the same questions, options and order as Share
 * Your Story) -> phone, email and consent -> confirmation. The name
 * question is asked in the flow and sent with the contact details,
 * so it is not an "answer" here.
 *
 * Public file: no advertiser rules, credentials or payouts. Which
 * answers an advertiser accepts lives server-side in
 * netlify/functions/_claim/campaigns.js.
 * -----------------------------------------------------------------
 */
(function (root) {
  "use strict";

  var Q = (typeof module !== "undefined" && module.exports) ? require("../questionnaire.js") : root.C2C_Q;
  var STATES = Q.STATES;

  var CLAIM = {
    submitEndpoint: "/.netlify/functions/claim-submit",

    // Core accident answers (codes), in flow order: everything in
    // questionnaire.js CORE except the name.
    questions: Q.CORE.filter(function (q) { return q.type !== "name"; }),

    states: STATES,

    // TrustedForm (ActiveProspect) is already used on /apply. Off here
    // until approved for this funnel; when true, the page loads the
    // Certify script on the contact screen and sends the certificate
    // URL with the lead. No new paid service is added by this file.
    trustedForm: { enabled: false },

    // Extra attribution keys read from the landing URL, in addition to
    // attribution.js (UTMs, subid, subid2, click IDs).
    extraAttributionKeys: ["campaign_id", "source_id", "sub1", "sub2", "sub3", "sub4", "sub5"],
  };

  CLAIM.question = function (id) {
    for (var i = 0; i < CLAIM.questions.length; i++) if (CLAIM.questions[i].id === id) return CLAIM.questions[i];
    return null;
  };
  CLAIM.optionValues = function (id) { return Q.optionsFor(id).map(function (o) { return o[0]; }); };
  CLAIM.label = function (id, value) { return Q.labelFor(id, value); };

  if (typeof module !== "undefined" && module.exports) module.exports = CLAIM;
  else root.C2C_CLAIM = CLAIM;
})(this);
