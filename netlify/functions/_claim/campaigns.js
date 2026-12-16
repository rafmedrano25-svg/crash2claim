/**
 * Claim Calculator: MVA advertiser campaigns (server-side only)
 * -----------------------------------------------------------------
 * THE file to edit to add, pause or change an attorney advertiser
 * for the Claim Calculator. Separate from the Repair Calculator's
 * click-out advertisers (_offers/advertisers.js); nothing here is
 * shared with them.
 *
 * Read only by netlify/functions/claim-match.js and claim-submit.js.
 * netlify.toml blocks /netlify/* from being served, so these rules
 * never reach the browser. The page only ever learns the matched
 * campaign's id, the recipient's name and the consent text.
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
 *   advertiser         { id, name, privacyUrl }
 *                      name = the recipient shown to the consumer and
 *                      written into the consent text (legal name)
 *   campaignId         advertiser / network campaign ID (e.g. Everflow offer)
 *   sourceId, subId    sent in the payload (field map) for attribution
 *   rules              accepted answers; a missing or empty list = any
 *     states           ["FL", "GA"]            accident state
 *     excludeStates    ["NY"]
 *     accidentAges     under_30d 1_3m 3_6m 6_12m 1_2y over_2y
 *     fault            no yes partial unsure
 *     treatment        hospital urgent_care doctor none_yet no_injury
 *     represented      no yes
 *     accidentTypes    rear_end intersection head_on sideswipe rideshare
 *                      truck motorcycle pedestrian other
 *   requireAccidentDate  true = the contact screen also asks for the
 *                      exact accident date (checked against the range)
 *   caps               { daily, monthly } accepted leads (null = none)
 *   duplicateWindowDays  same phone to the same advertiser within this
 *                      many days is not sent again (default 30)
 *   consentVersion     a version in _claim/consent.js
 *   deliveryApproved   must be true (after legal review of consent,
 *                      privacy disclosures, attorney advertising rules
 *                      and the referral arrangement) before ANY lead is
 *                      transmitted. See delivery.js for every gate.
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
      // Sample campaign for deploy previews: lets the full journey be
      // reviewed end to end. Not a real firm; never matched on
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
        accidentAges: ["under_30d", "1_3m", "3_6m", "6_12m", "1_2y"],
        fault: ["no", "partial", "unsure"],
        treatment: ["hospital", "urgent_care", "doctor", "none_yet"],
        represented: ["no"],
        accidentTypes: [],
      },
      requireAccidentDate: false,
      caps: { daily: 100, monthly: 1000 },
      duplicateWindowDays: 30,
      consentVersion: "claim-consent-v1-draft",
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
        accidentAges: ["under_30d", "1_3m", "3_6m", "6_12m"],
        fault: ["no", "partial"],
        treatment: ["hospital", "urgent_care", "doctor"],
        represented: ["no"],
        accidentTypes: [],
      },
      requireAccidentDate: false,
      caps: { daily: 25, monthly: 400 },
      duplicateWindowDays: 45,
      consentVersion: "claim-consent-v1-draft",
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
          "accident.at_fault": { path: "answers.fault", map: { no: "no", yes: "yes", partial: "partial", unsure: "unknown" } },
          "accident.treatment": "answers.treatment",
          "accident.represented": { path: "answers.represented", map: { no: false, yes: true } },
          "consent.text": "consent.text",
          "consent.version": "consent.version",
          "consent.timestamp": "consent.timestamp",
          "consent.ip": "consent.ip",
          "consent.page_url": "consent.pageUrl",
          "consent.trustedform_cert_url": "consent.trustedformCertUrl",
        },
        response: { acceptPath: "status", acceptValues: ["accepted", "success"], leadIdPath: "id", reasonPath: "reason" },
      },
    },
  ],
};
