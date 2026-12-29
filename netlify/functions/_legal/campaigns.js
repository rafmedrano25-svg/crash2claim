/**
 * Legal assistance routing: campaigns (server-side only)
 * -----------------------------------------------------------------
 * THE file to edit to add, pause or change an advertiser behind the
 * shared legal landing page (/legal-options). Read only by
 * netlify/functions/legal-route.js and funnel-event.js; netlify.toml
 * blocks /netlify/* from being served.
 *
 * ROUTING IS ON (2026-12-19) for the Crash2Claim inbound line only
 * (c2c-inbound-line). A campaign is served on crash2claim.com
 * only when ALL of these are true:
 *   - routingEnabled (below) is true, AND the Netlify environment
 *     variable LEGAL_ROUTING_ENABLED is "true"
 *   - the campaign is active: true and status: "active"
 *   - approvals.advertiserApprovedTrafficModel and
 *     approvals.complianceReviewed are both true
 *   - its type is supported (phase one: "call"; "clickout" is
 *     supported too; "lead" is NOT built: lead transmission needs a
 *     separate authorization, consent text and legal review first)
 *   - the visitor's source, state and the time of day match
 * Demo campaigns (demo: true) are matched ONLY on deploy previews and
 * localhost, never on crash2claim.com, and never place a real call:
 * the landing page blocks the call button in demo mode.
 *
 * Campaign fields
 *   id                 unique key
 *   name, campaignId   internal name and advertiser / network campaign ID
 *   type               "call" | "clickout" | "lead"
 *   active, status     true + "active" | "paused"
 *   demo               sample campaign (previews/localhost only)
 *   priority           higher is tried first
 *   advertiser         { id, name, description, privacyUrl }
 *                      name/description are shown on the page to
 *                      identify the advertiser (attorney advertising)
 *   phone              { provider: "static", tel: "+15555550100",
 *                      display: "(555) 555-0100" } the advertiser-
 *                      approved tracking number shown and dialed.
 *                      provider "retreaver" is reserved for a future
 *                      Retreaver number pool: set retreaver.campaignKey
 *                      and keep tel as the static fallback number
 *                      (the page dials tel until that is built).
 *   availabilityConfirmed  true only when the advertiser has confirmed
 *                      live agents answer during `hours`. Only then
 *                      (and only while open) does the page show the
 *                      green "Available to take your call" indicator.
 *   hoursLabel         the hours as shown, e.g. "Monday–Friday,
 *                      9 AM–6 PM Eastern". Must match `hours`.
 *   image              optional { src, alt } photo above the headline,
 *                      ONLY an image the advertiser supplied/approved
 *                      (never a stock photo implying who answers)
 *   benefits           short claims shown as a list, ONLY when
 *                      benefitsVerified is true (confirmed in writing
 *                      by the advertiser), e.g. "Free initial case review".
 *   clickoutUrl        https:// destination (clickout only)
 *   acceptedSources    any of c2c_story_referral, c2c_claim_direct,
 *                      c2c_organic (empty = none accepted)
 *   states, excludeStates  two-letter codes; empty states = any
 *   openToAllStates    true = this campaign skips the commercial state
 *                      allowlist (Netlify LEGAL_ALLOWED_STATES): hot
 *                      leads from every state, DC and Puerto Rico are
 *                      offered it. Its own states / excludeStates and
 *                      every other rule still apply. Use only for
 *                      Crash2Claim's own line, never for an advertiser.
 *                      false or absent = the allowlist applies again.
 *   requiresCandidate  true = only visitors the story application
 *                      classified as potential_legal_candidate
 *                      (story referrals); other sources are judged
 *                      by acceptedSources and states only
 *   candidateForAllSources  true = requiresCandidate applies to every
 *                      source: Free Case Evaluator visitors must come
 *                      from a qualified result (tiers 1-2), so a bare
 *                      /legal-options?from=claim link gets nothing
 *   hours              { timeZone: "America/New_York", days: [1..5]
 *                      (0 = Sunday), open: "09:00", close: "18:00" }
 *                      null = always open
 *   caps               { dailyCallClicks: null } enforced only when a
 *                      persistent store exists (see engine.js);
 *                      payable-call caps need advertiser reporting
 *   consent            { required, version, text, captureAt } the
 *                      visitor's acknowledgment of this call. Default:
 *                      an unchecked checkbox on the call screen that
 *                      must be checked before calling. captureAt
 *                      "selection": no checkbox on the call screen;
 *                      the text is shown with the preceding affirmative
 *                      legal assistance selection and recorded when it
 *                      is tapped (the call screen still asks for the
 *                      checkbox if reached without that selection).
 *                      Recorded with timestamp, version, source and
 *                      the authorized recipient (advertiser.id). It
 *                      does NOT authorize marketing calls, texts or
 *                      data sharing.
 *   fallback           what the page shows when nothing matches:
 *                      "message" (a short note) | "resources" (link
 *                      to the free legal resources page)
 *   approvals          { advertiserApprovedTrafficModel: false,
 *                      complianceReviewed: false }
 *   firstParty         true = the call goes to Crash2Claim's own line
 *                      (not an advertiser): the page names Crash2Claim
 *                      as who answers and makes no "paid advertiser"
 *                      statement
 *   previewTest        true = also matched on deploy previews and
 *                      localhost BEFORE approval, so the real number
 *                      can be tested there (it really dials). Never
 *                      affects crash2claim.com, which still needs
 *                      routingEnabled, LEGAL_ROUTING_ENABLED and both
 *                      approvals.
 * -----------------------------------------------------------------
 */
"use strict";

// Crash2Claim inbound call line (Google Voice, forwards to the team).
// THE one place to change the number the Free Case Evaluator and
// Share Your Story call buttons dial: to switch to an affiliate
// tracking number later, replace tel and display here (or add the
// affiliate as its own campaign below and pause this one).
const INBOUND_LINE = { tel: "+17542330080", display: "(754) 233-0080" };

module.exports = {
  inboundLine: INBOUND_LINE,

  // LEGAL REVIEW HOLD (2026-12-29, compliance remediation). While hold
  // is true, no live (non-demo) call campaign is offered on
  // crash2claim.com unless the accident state is listed in
  // approvedStates below. The list starts EMPTY: no state is treated as
  // legally approved yet, and the Netlify allowlist LEGAL_ALLOWED_STATES
  // is NOT legal approval (it still has to include the state too).
  // openToAllStates does not bypass the hold.
  // To reopen after counsel review: add the approved two-letter codes
  // here (e.g. ["CO", "UT"]) and deploy. To lift the hold entirely set
  // hold: false (the previous rules then apply again). Claim Check
  // results, Share Your Story and the legal resources pages stay
  // available either way; only the call option is withheld.
  // Deploy previews and localhost (previewTest / demo campaigns) are
  // not affected, so the full journey can still be reviewed there.
  legalReview: { hold: true, approvedStates: [] },

  routingEnabled: true, // approved 2026-12-19 (site owner); needs LEGAL_ROUTING_ENABLED=true in Netlify too
  defaultFallback: "resources",

  campaigns: [
    {
      // Crash2Claim's own inbound line for qualified Free Case
      // Evaluator results (tiers 1-2) and Share Your Story applicants
      // classified as potential legal candidates. Approved for public
      // use 2026-12-19 by the site owner (compliance review and Google
      // Voice commercial use confirmed); live on crash2claim.com with
      // routingEnabled, LEGAL_ROUTING_ENABLED and offerMode "live".
      // previewTest: dials for real on previews/localhost for testing.
      id: "c2c-inbound-line",
      name: "Crash2Claim inbound call line",
      campaignId: "C2C-INBOUND-LINE",
      type: "call",
      active: true,
      status: "active",
      demo: false,
      firstParty: true,
      previewTest: true,
      priority: 5,
      advertiser: { id: "crash2claim", name: "Crash2Claim", description: "", privacyUrl: "" },
      phone: { provider: "static", tel: INBOUND_LINE.tel, display: INBOUND_LINE.display, retreaver: { campaignKey: "" } },
      clickoutUrl: "",
      acceptedSources: ["c2c_story_referral", "c2c_claim_direct"],
      states: [],
      excludeStates: [],
      openToAllStates: false, // was true (2026-12-27 call-volume test); the legal review hold above applies regardless
      requiresCandidate: true,
      candidateForAllSources: true,
      hours: null, // no hours shown and no "available" indicator until staffing hours are confirmed
      hoursLabel: "",
      availabilityConfirmed: false,
      benefits: [],
      benefitsVerified: false,
      caps: { dailyCallClicks: null },
      // Acknowledgment captured at the affirmative legal assistance
      // selection (captureAt "selection"): shown with the Share Your
      // Story "Yes, I'd Like to Speak With an Attorney" button and the
      // Free Case Evaluator's "Connect with an Attorney" button, and
      // recorded (legal_consent_captured) when it is tapped. The call
      // screen shows the same words under CALL NOW with no second
      // checkbox. Must stay word for word the same as
      // legal-call.js FIRST_PARTY_DISCLOSURE.
      // lc-call-c2c-v1 (until 2026-12-20, its own checkbox on the call
      // screen): "I understand that this call connects me with
      // Crash2Claim's attorney connection line. Crash2Claim is not a
      // law firm and does not provide legal advice, and calling does not
      // create an attorney-client relationship. I am not agreeing to
      // receive marketing calls or texts."
      // lc-call-c2c-v2 (until 2026-12-29): "Calls connect you to our
      // attorney connection line. Crash2Claim is not a law firm and does
      // not provide legal advice. Calling does not establish an
      // attorney-client relationship. Calling does not opt you into
      // marketing calls or texts."
      consent: {
        required: true,
        captureAt: "selection",
        version: "lc-call-c2c-v3",
        text: "You\u2019ll be calling Crash2Claim\u2019s own phone line, answered by Crash2Claim staff. They are not attorneys and can\u2019t give legal advice. Crash2Claim is not a law firm and can\u2019t guarantee representation or compensation. Calling doesn\u2019t create an attorney-client relationship or sign you up for calls or texts.",
      },
      fallback: "resources",
      approvals: { advertiserApprovedTrafficModel: true, complianceReviewed: true },
    },

    {
      // Sample call campaign for deploy previews only. Not a real
      // firm; the number is a reserved fictional 555-01xx number and
      // the page never dials it (demo).
      id: "demo-call-preview",
      name: "Preview sample call campaign",
      campaignId: "DEMO-CALL-PREVIEW",
      type: "call",
      active: true,
      status: "active",
      demo: true,
      priority: 1,
      advertiser: {
        id: "demo-advertiser",
        name: "Sample Participating Law Firm (Preview)",
        description: "a sample attorney advertiser used only on preview builds",
        privacyUrl: "",
      },
      phone: { provider: "static", tel: "+15555550100", display: "(555) 555-0100", retreaver: { campaignKey: "" } },
      clickoutUrl: "",
      acceptedSources: ["c2c_story_referral", "c2c_claim_direct", "c2c_organic"],
      states: [],
      excludeStates: [],
      requiresCandidate: true,
      // Sample hours so the preview shows the availability indicator.
      hours: { timeZone: "America/New_York", days: [0, 1, 2, 3, 4, 5, 6], open: "00:00", close: "24:00" },
      hoursLabel: "Every day, 24 hours (sample preview hours)",
      availabilityConfirmed: true,
      benefits: ["Free initial case review", "No obligation", "Speak directly with a legal professional"],
      benefitsVerified: true,
      caps: { dailyCallClicks: null },
      consent: {
        required: true,
        version: "lc-call-v1",
        text: "I understand that this call connects me with {advertiser}, an independent advertiser that is not Crash2Claim, and that Crash2Claim may be paid for this call. Calling does not create an attorney-client relationship, and I am not agreeing to receive marketing calls or texts.",
      },
      fallback: "resources",
      approvals: { advertiserApprovedTrafficModel: true, complianceReviewed: true },
    },

    // Template for the first real advertiser. Paused and unapproved:
    // copy it, fill in the real details, and flip the approvals only
    // after the advertiser has approved the traffic model and the
    // compliance review (attorney advertising rules, disclosures,
    // privacy policy) is complete.
    {
      id: "example-call-campaign",
      name: "",
      campaignId: "",
      type: "call",
      active: false,
      status: "paused",
      demo: false,
      priority: 10,
      advertiser: { id: "", name: "", description: "", privacyUrl: "" },
      phone: { provider: "static", tel: "", display: "", retreaver: { campaignKey: "" } },
      clickoutUrl: "",
      acceptedSources: ["c2c_story_referral"],
      states: [],
      excludeStates: [],
      requiresCandidate: true,
      hours: { timeZone: "America/New_York", days: [1, 2, 3, 4, 5], open: "09:00", close: "18:00" },
      hoursLabel: "Monday–Friday, 9 AM–6 PM Eastern",
      availabilityConfirmed: false,
      benefits: ["Free initial case review", "No obligation", "Speak directly with a legal professional"],
      benefitsVerified: false,
      caps: { dailyCallClicks: null },
      consent: {
        required: true,
        version: "lc-call-v1",
        text: "I understand that this call connects me with {advertiser}, an independent advertiser that is not Crash2Claim, and that Crash2Claim may be paid for this call. Calling does not create an attorney-client relationship, and I am not agreeing to receive marketing calls or texts.",
      },
      fallback: "resources",
      approvals: { advertiserApprovedTrafficModel: false, complianceReviewed: false },
    },
  ],
};
