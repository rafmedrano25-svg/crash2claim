/**
 * Claim Calculator: questions and public settings
 * -----------------------------------------------------------------
 * Shared by the page (claim/app.js) and the server functions
 * (netlify/functions/claim-match.js, claim-submit.js), which accept
 * only the answer values listed here.
 *
 * Public file: no advertiser rules, credentials or payouts. Which
 * answers an advertiser accepts lives server-side in
 * netlify/functions/_claim/campaigns.js.
 * -----------------------------------------------------------------
 */
(function (root) {
  "use strict";

  var STATES = [
    ["AL", "Alabama"], ["AK", "Alaska"], ["AZ", "Arizona"], ["AR", "Arkansas"], ["CA", "California"],
    ["CO", "Colorado"], ["CT", "Connecticut"], ["DE", "Delaware"], ["DC", "District of Columbia"], ["FL", "Florida"],
    ["GA", "Georgia"], ["HI", "Hawaii"], ["ID", "Idaho"], ["IL", "Illinois"], ["IN", "Indiana"],
    ["IA", "Iowa"], ["KS", "Kansas"], ["KY", "Kentucky"], ["LA", "Louisiana"], ["ME", "Maine"],
    ["MD", "Maryland"], ["MA", "Massachusetts"], ["MI", "Michigan"], ["MN", "Minnesota"], ["MS", "Mississippi"],
    ["MO", "Missouri"], ["MT", "Montana"], ["NE", "Nebraska"], ["NV", "Nevada"], ["NH", "New Hampshire"],
    ["NJ", "New Jersey"], ["NM", "New Mexico"], ["NY", "New York"], ["NC", "North Carolina"], ["ND", "North Dakota"],
    ["OH", "Ohio"], ["OK", "Oklahoma"], ["OR", "Oregon"], ["PA", "Pennsylvania"], ["RI", "Rhode Island"],
    ["SC", "South Carolina"], ["SD", "South Dakota"], ["TN", "Tennessee"], ["TX", "Texas"], ["UT", "Utah"],
    ["VT", "Vermont"], ["VA", "Virginia"], ["WA", "Washington"], ["WV", "West Virginia"], ["WI", "Wisconsin"],
    ["WY", "Wyoming"],
  ];

  var CLAIM = {
    matchEndpoint: "/.netlify/functions/claim-match",
    submitEndpoint: "/.netlify/functions/claim-submit",

    // One question per screen, in this order. The contact screen is the
    // final step (steps = questions + 1).
    questions: [
      {
        id: "accidentAge", name: "accident_date", type: "choice",
        title: "When did the accident happen?",
        options: [
          ["under_30d", "Within the last 30 days"],
          ["1_3m", "1–3 months ago"],
          ["3_6m", "3–6 months ago"],
          ["6_12m", "6–12 months ago"],
          ["1_2y", "1–2 years ago"],
          ["over_2y", "More than 2 years ago"],
        ],
      },
      { id: "state", name: "accident_state", type: "state", title: "Where did the accident happen?" },
      {
        id: "fault", name: "fault", type: "choice",
        title: "Were you at fault for the accident?",
        options: [["no", "No"], ["yes", "Yes"], ["partial", "Partially"], ["unsure", "Not sure"]],
      },
      {
        id: "treatment", name: "medical_treatment", type: "choice",
        title: "Did you receive medical treatment?",
        options: [
          ["hospital", "Emergency room / Hospital"],
          ["urgent_care", "Urgent care"],
          ["doctor", "Doctor / Chiropractor"],
          ["none_yet", "No treatment yet"],
          ["no_injury", "No injuries"],
        ],
      },
      {
        id: "represented", name: "representation", type: "choice",
        title: "Are you currently represented by an attorney for this accident?",
        options: [["no", "No"], ["yes", "Yes"]],
      },
      {
        id: "accidentType", name: "accident_type", type: "choice",
        title: "What type of accident were you involved in?",
        hint: "Select the option that best describes the accident.",
        options: [
          ["rear_end", "Rear-end collision"],
          ["intersection", "Intersection collision"],
          ["head_on", "Head-on collision"],
          ["sideswipe", "Sideswipe"],
          ["rideshare", "Rideshare accident"],
          ["truck", "Truck accident"],
          ["motorcycle", "Motorcycle accident"],
          ["pedestrian", "Pedestrian accident"],
          ["other", "Other"],
        ],
      },
    ],

    states: STATES,

    // Accident age ranges in days [min, max), used to check an exact
    // accident date when a campaign asks for one.
    ageDays: {
      under_30d: [0, 30], "1_3m": [30, 92], "3_6m": [92, 183],
      "6_12m": [183, 366], "1_2y": [366, 731], over_2y: [731, 36500],
    },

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
  CLAIM.optionValues = function (id) {
    var q = CLAIM.question(id);
    if (!q) return [];
    if (q.type === "state") return STATES.map(function (s) { return s[0]; });
    return q.options.map(function (o) { return o[0]; });
  };
  CLAIM.label = function (id, value) {
    var q = CLAIM.question(id);
    var list = q && q.type === "state" ? STATES : (q && q.options) || [];
    for (var i = 0; i < list.length; i++) if (list[i][0] === value) return list[i][1];
    return "";
  };

  if (typeof module !== "undefined" && module.exports) module.exports = CLAIM;
  else root.C2C_CLAIM = CLAIM;
})(this);
