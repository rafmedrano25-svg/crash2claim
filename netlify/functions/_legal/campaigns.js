/**
 * Legal assistance routing: campaigns (server-side only)
 * -----------------------------------------------------------------
 * THE file to edit to add, pause or change an advertiser behind the
 * shared legal landing page (/legal-options). Read only by
 * netlify/functions/legal-route.js and funnel-event.js; netlify.toml
 * blocks /netlify/* from being served.
 *
 * COMMERCIAL ROUTING IS OFF. A campaign is served on crash2claim.com
 * only when ALL of these are true:
 *   - routingEnabled (below) is true, AND the Netlify environment
 *     variable LEGAL_ROUTING_ENABLED is "true"
 *   - the campaign is active: true and status: "active"
 *   - approvals.advertiserApprovedTrafficModel and
 *     approvals.complianceReviewed are both true
 *   - the visitor holds a server-issued eligibility pass for that
 *     source (_legal/eligibility.js): the server qualified the
 *     submission itself. Needs LEGAL_ROUTE_SECRET in Netlify.
 *   - the accident state (from the pass) is in approvedStates, is
 *     not in heldStates and is never Florida or New York
 *     (hard-coded in engine.js)
 *   - the campaign's own qualification requirements pass
 *   - phone.provider is "static" and advertiser.responsibleAttorney
 *     and advertiser.office are filled in (sponsor disclosure)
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
 *   advertiser         { id, name, description, privacyUrl,
 *                      responsibleAttorney, office }
 *                      name/description identify the advertiser on
 *                      the page (attorney advertising).
 *                      responsibleAttorney ("Jane Doe, Esq.") and
 *                      office ("Atlanta, GA") are REQUIRED for live
 *                      campaigns: shown as "Paid attorney advertisement
 *                      for <name>, <office>. Responsible attorney:
 *                      <responsibleAttorney>."
 *   phone              { provider: "static", tel: "+15555550100",
 *                      display: "(555) 555-0100" } the advertiser's
 *                      static tracking number, shown and dialed. Only
 *                      "static" is supported; no call-tracking
 *                      software is needed on our side.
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
 *   states, excludeStates  two-letter codes, narrowing the global
 *                      approvedStates further; empty states = every
 *                      approved state
 *   requiresCandidate  true = only visitors the story application
 *                      classified as potential_legal_candidate
 *                      (always true for a verified pass)
 *   qualification      optional campaign-specific requirements on top
 *                      of the shared rules (questionnaire.js), checked
 *                      server-side against the eligibility pass. Each
 *                      key lists the answer values the campaign
 *                      accepts; it can only narrow, never widen:
 *                        accidentAge  under_30d 1_3m 3_6m 6_12m 1_2y
 *                        claimStatus  ongoing
 *                        injured      yes
 *                        attorney     looking not_searching
 *                        treatment, fault  (questionnaire.js values)
 *                      e.g. { accidentAge: ["under_30d","1_3m","3_6m"] }
 *   hours              { timeZone: "America/New_York", days: [1..5]
 *                      (0 = Sunday), open: "09:00", close: "18:00" }
 *                      null = always open
 *   caps               { dailyCalls: null } RECORD ONLY. Daily and
 *                      concurrent call caps are enforced by the
 *                      advertiser's call-tracking platform on the
 *                      tracking number (over-cap calls go to its
 *                      overflow message). To pause traffic from our
 *                      side, set the campaign to status "paused" or
 *                      routingEnabled to false.
 *   consent            { required, version, text } an unchecked
 *                      acknowledgment the visitor must check before
 *                      calling. Recorded with timestamp, version,
 *                      source and the authorized recipient
 *                      (advertiser.id). It does NOT authorize
 *                      marketing calls, texts or data sharing.
 *   fallback           what the page shows when nothing matches:
 *                      "message" (a short note) | "resources" (link
 *                      to the free legal resources page)
 *   approvals          { advertiserApprovedTrafficModel: false,
 *                      complianceReviewed: false }
 * -----------------------------------------------------------------
 */
"use strict";

module.exports = {
  routingEnabled: false,
  defaultFallback: "resources",

  // Commercial state policy (live campaigns only; editorial
  // storytelling is unaffected). Florida and New York are blocked in
  // engine.js and can never be routed. A state is routed only once
  // it is listed here, after the advertiser's counsel has approved it
  // in writing (see docs/compliance-audit.md, section 6).
  approvedStates: [],
  // Held pending state-specific legal review. Listing a state here
  // blocks it even if it is also in approvedStates.
  heldStates: ["TX", "CA", "CO", "WA", "NV", "NJ", "SC", "LA"],

  campaigns: [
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
        responsibleAttorney: "Sample Attorney (Preview)",
        office: "Sample City, ST",
      },
      phone: { provider: "static", tel: "+15555550100", display: "(555) 555-0100" },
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
      caps: { dailyCalls: null },
      consent: {
        required: true,
        version: "lc-call-v2",
        text: "I understand that this call connects me with {advertiser}, an independent law firm that advertises with Crash2Claim and is not Crash2Claim. Crash2Claim may be paid a fixed advertising fee for this call, which does not depend on whether I hire this firm or on the outcome of any case. Calling does not create an attorney-client relationship, and I am not agreeing to receive marketing calls or texts.",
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
      advertiser: { id: "", name: "", description: "", privacyUrl: "", responsibleAttorney: "", office: "" },
      phone: { provider: "static", tel: "", display: "" },
      clickoutUrl: "",
      acceptedSources: ["c2c_story_referral", "c2c_claim_direct"],
      states: [],
      excludeStates: ["FL", "NY"],
      qualification: {},
      requiresCandidate: true,
      hours: { timeZone: "America/New_York", days: [1, 2, 3, 4, 5], open: "09:00", close: "18:00" },
      hoursLabel: "Monday–Friday, 9 AM–6 PM Eastern",
      availabilityConfirmed: false,
      benefits: ["Free initial case review", "No obligation", "Speak directly with a legal professional"],
      benefitsVerified: false,
      caps: { dailyCalls: null },
      consent: {
        required: true,
        version: "lc-call-v2",
        text: "I understand that this call connects me with {advertiser}, an independent law firm that advertises with Crash2Claim and is not Crash2Claim. Crash2Claim may be paid a fixed advertising fee for this call, which does not depend on whether I hire this firm or on the outcome of any case. Calling does not create an attorney-client relationship, and I am not agreeing to receive marketing calls or texts.",
      },
      fallback: "resources",
      approvals: { advertiserApprovedTrafficModel: false, complianceReviewed: false },
    },
  ],
};
