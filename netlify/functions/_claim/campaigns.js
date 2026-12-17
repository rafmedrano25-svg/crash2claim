/**
 * Claim Calculator: MVA advertiser campaigns (server-side only)
 * -----------------------------------------------------------------
 * THE file to edit to add, pause or change an attorney advertiser
 * for the Claim Calculator. Separate from the Repair Calculator's
 * click-out advertisers (_offers/advertisers.js); nothing here is
 * shared with them.
 *
 * Read only by netlify/functions/claim-submit.js. netlify.toml blocks
 * /netlify/* from being served, so these rules never reach the
 * browser, and the page never learns whether anything matched.
 *
 * Today a matching campaign is only NOTED on the first-party inquiry
 * record (eligible_campaign). Nothing is distributed: the consent the
 * page collects covers Crash2Claim only, not attorneys (see the
 * gates in delivery.js).
 *
 * NEVER put credentials here. Delivery URLs may be written here or
 * read from an environment variable; tokens and signing secrets are
 * ALWAYS environment variable NAMES (set in Netlify > Site settings >
 * Environment variables), e.g. tokenEnv: "C2C_ADV_ACME_TOKEN".
 *
 * Campaign fields
 *   id                 unique key, letters/digits/dashes
 *   active             true/false (false = never matched)
 *   demo               true = sample campaign, matched ONLY on deploy
 *                      previews and localhost, never on crash2claim.com,
 *                      and never delivered anywhere
 *   priority           higher is tried first
 *   advertiser         { id, name, privacyUrl }  (legal name)
 *   campaignId         advertiser / network campaign ID (e.g. Everflow offer)
 *   sourceId, subId    sent in the payload (field map) for attribution
 *   rules              accepted answers; a missing or empty list = any
 *     states           ["FL", "GA"]            accident state
 *     excludeStates    ["NY"]
 *     (answer codes from questionnaire.js, shared with Share Your Story)
 *     minAge           18
 *     accidentTypes    car truck motorcycle rideshare pedestrian_bicycle other
 *     accidentAges     under_30d 1_3m 3_6m 6_12m 1_2y over_2y unsure
 *     claimStatus      ongoing settled not_filed denied unsure
 *     circumstances    rear_end intersection head_on sideswipe hit_and_run
 *                      single_vehicle other
 *     fault            other_party me both undetermined unsure
 *     injured          yes no unsure
 *     treatment        yes_immediate yes_later planning no prefer_not
 *     attorney         looking not_searching switching represented settled
 *                      (unrepresented = looking, not_searching)
 *   caps               { daily, monthly } accepted leads (null = none)
 *   duplicateWindowDays  same phone to the same advertiser within this
 *                      many days is not sent again (default 30)
 *   deliveryApproved   must be true (after legal review of a separate
 *                      attorney-sharing consent, privacy disclosures,
 *                      attorney advertising rules and the referral
 *                      arrangement) before ANY lead is transmitted.
 *                      See delivery.js for every gate.
 *   delivery
 *     method           "none" | "http_post" | "webhook"
 *     url / urlEnv     endpoint (https only)
 *     auth             { type: "none" | "bearer" | "header" | "basic",
 *                        header: "X-Api-Key", tokenEnv: "ENV_NAME" }
 *     signingSecretEnv webhook only: HMAC-SHA256 of the body is sent in
 *                      X-C2C-Signature: sha256=<hex>
 *     timeoutMs        default 8000
 *     fieldMap         advertiser field -> source (see delivery.js):
 *                        "contact.firstName"          a path
 *                        { const: "abc" }             a fixed value
 *                        { path: "answers.fault", map: { no: "N" } }
 *                        { path: "contact.phone", format: "e164" }
 *                      Dots in the advertiser field name build nested JSON.
 *     response         how to read the advertiser's answer:
 *                        acceptPath: "status", acceptValues: ["accepted"],
 *                        leadIdPath: "id", reasonPath: "reason"
 *                      Without acceptPath, any 2xx is an acceptance.
 * -----------------------------------------------------------------
 */
"use strict";

module.exports = {
  campaigns: [
    {
      // Sample campaign for deploy previews, so eligible_campaign can be
      // seen on preview records. Not a real firm; never matched on
      // crash2claim.com and never delivered (demo + method "none").
      id: "demo-preview-mva",
      active: true,
      demo: true,
      priority: 1,
      advertiser: { id: "demo-attorney", name: "Sample Participating Law Firm (Preview)", privacyUrl: "" },
      campaignId: "DEMO-MVA-PREVIEW",
      sourceId: "crash2claim",
      subId: "claim-calculator",
      rules: {
        states: [],
        excludeStates: [],
        minAge: 18,
        accidentAges: ["under_30d", "1_3m", "3_6m", "6_12m", "1_2y"],
        claimStatus: ["ongoing"],
        injured: ["yes"],
        attorney: ["looking", "not_searching"],
        fault: [],
        treatment: [],
        accidentTypes: [],
      },
      caps: { daily: 100, monthly: 1000 },
      duplicateWindowDays: 30,
      deliveryApproved: false,
      delivery: { method: "none" },
    },

    // Example of a real direct-POST advertiser, kept INACTIVE. Copy it,
    // fill in the real values and leave deliveryApproved: false until
    // the legal review is done. See docs/claim-calculator.md.
    {
      id: "example-direct-post",
      active: false,
      demo: false,
      priority: 10,
      advertiser: { id: "example-advertiser", name: "", privacyUrl: "" },
      campaignId: "",
      sourceId: "crash2claim",
      subId: "claim-calculator",
      rules: {
        states: ["FL", "GA", "TX"],
        minAge: 18,
        accidentAges: ["under_30d", "1_3m", "3_6m", "6_12m"],
        claimStatus: ["ongoing"],
        injured: ["yes"],
        attorney: ["looking", "not_searching"],
        fault: ["other_party", "both"],
        treatment: ["yes_immediate", "yes_later"],
        accidentTypes: [],
      },
      caps: { daily: 25, monthly: 400 },
      duplicateWindowDays: 45,
      deliveryApproved: false,
      delivery: {
        method: "http_post",
        urlEnv: "C2C_ADV_EXAMPLE_URL",
        auth: { type: "bearer", tokenEnv: "C2C_ADV_EXAMPLE_TOKEN" },
        timeoutMs: 8000,
        fieldMap: {
          "lead.external_id": "lead.id",
          "lead.campaign_id": "campaign.campaignId",
          "lead.source_id": "campaign.sourceId",
          "lead.sub_id": "campaign.subId",
          "lead.sub1": "attribution.utm_source",
          "lead.sub2": "attribution.utm_campaign",
          "contact.first_name": "contact.firstName",
          "contact.last_name": "contact.lastName",
          "contact.phone": { path: "contact.phone", format: "e164" },
          "contact.email": "contact.email",
          "accident.state": "answers.state",
          "accident.age_range": "answers.accidentAge",
          "accident.type": "answers.accidentType",
          "accident.at_fault": { path: "answers.fault", map: { other_party: "no", me: "yes", both: "partial", undetermined: "unknown", unsure: "unknown" } },
          "accident.treatment": "answers.treatment",
          "accident.represented": { path: "answers.attorney", map: { looking: false, not_searching: false, switching: true, represented: true, settled: true } },
          // The consent recorded today is first-party only; an approved
          // attorney-sharing consent must exist before this is used.
          "consent.text": "consent.text",
          "consent.version": "consent.version",
          "consent.timestamp": "consent.timestamp",
          "consent.page_url": "consent.pageUrl",
          "consent.trustedform_cert_url": "consent.trustedformCertUrl",
        },
        response: { acceptPath: "status", acceptValues: ["accepted", "success"], leadIdPath: "id", reasonPath: "reason" },
      },
    },
  ],
};
