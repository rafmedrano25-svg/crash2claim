/**
 * Crash2Claim — /apply Recruitment Page Configuration
 * -----------------------------------------------------------------
 * Fully independent from js/config.js (the case-evaluation funnel's
 * config). Nothing here is read by, or feeds into, the case-eval
 * survey, its qualification logic, its lead scoring, or its Sheet.
 * -----------------------------------------------------------------
 */

var APPLY_CONFIG = {
  BRAND_NAME: "Crash2Claim",

  // Netlify Function endpoint for THIS system only.
  WEBHOOK_URL: "/.netlify/functions/submit-story-application",

  CAMPAIGN_NAME: "story_project_v1",

  // Reward eligibility steps, shown in the application flow's
  // "Reward eligibility" box (apply-app.js) for applicants who arrived
  // from a reward campaign; the landing page's "Publication &
  // Participation" card lists the same steps. No dollar amounts appear anywhere in
  // the application flow: the actual reward terms are unchanged and
  // are communicated privately to selected participants. Paid ads
  // promising a specific reward must match the program's real terms.
  PAYMENT_DISCLOSURE_STEPS: [
    "Meet Crash2Claim's participant criteria",
    "Be selected to participate",
    "Sign the participant release",
    "Complete the recorded interview",
    "Have the completed recorded interview accepted by Crash2Claim for publication",
  ],

  // "Who we're looking for" card.
  ELIGIBILITY_CRITERIA: [
    "You're 18 or older",
    "You were personally involved in a real car, truck, or motorcycle accident",
    "You're comfortable sharing your experience in a short recorded interview",
  ],

  // Application Agreement (editorial consent): the label of the one
  // required, unchecked checkbox on the consent step, stored verbatim
  // (as plain text) in consent_disclosure_shown with its version. The
  // same agreement for every applicant, organic or reward campaign: it
  // makes no payment, publication or interview statement (reward
  // applicants still see the generic reward-eligibility box on the
  // contact step). "Terms of Use" and "Privacy Policy" are rendered as
  // links to /terms and /privacy (apply-app.js). It is separate from
  // any legal assistance acknowledgment, which is only ever asked
  // after the application is submitted.
  //
  // v11-terms replaces v10-reward and v9-general for new applications
  // only; it does not change any existing reward commitment, private
  // fulfillment or agreed compensation.
  RECRUITMENT_CONSENT:
    "I confirm that I am 18 or older, the information I provided is accurate, and I have read and agree to the Terms of Use and acknowledge the Privacy Policy.",

  RECRUITMENT_CONSENT_VERSION: "v11-terms",

  // Four-step "how it works" strip: the editorial process, from
  // application to published story. Rewards are not part of the strip
  // (see the "Publication & Participation" card on /apply for the
  // terms). Display copy only.
  HOW_IT_WORKS: [
    { num: "1", label: "Apply" },
    { num: "2", label: "Get Selected" },
    { num: "3", label: "Interview" },
    { num: "4", label: "Publish" },
  ],

  // "Real Stories" / participant testimonial section — INTENTIONALLY
  // EMPTY as of this revision. The section markup and its population
  // script were removed from apply.html entirely (per explicit user
  // request to pull the single placeholder testimonial while the
  // desktop layout is being refined); this array is left in place,
  // empty, so the data shape and these notes survive for whenever a
  // proper multi-participant Real Stories section is built later.
  //
  // When restoring: `paid` must ONLY ever be set to true when
  // factually confirmed — it renders the "Paid Participant" badge.
  // `videoUrl` is optional — leave "" until a real published video URL
  // exists; the "Watch Story" link/button only renders when it's set.
  // Nothing here should ever be fabricated beyond generic,
  // non-specific descriptive copy (no quotes attributed to the
  // participant, no injury/settlement/outcome details, no statistics).
  REAL_STORIES: [],

};

if (typeof module !== "undefined" && module.exports) {
  module.exports = APPLY_CONFIG;
}
