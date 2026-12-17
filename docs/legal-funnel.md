# Share Your Story funnel + optional legal click-to-call

## What runs where

| Piece | File |
| --- | --- |
| /apply question flow | `apply-app.js`, `apply-payload.js`, `styles-apply-flow.css` |
| Answer options + `potential_legal_candidate` rules | `legal-qualification.js` (browser + server) |
| Where the offer may appear | `legal-funnel.config.js` (`offerMode`) |
| Reusable click-to-call component | `legal-call.js`, `styles-legal.css` |
| Shared legal landing page | `legal-options.html` (`/legal-options`, noindex) |
| Claim Calculator embed | `claim/app.js` (`mountLegalCall`) |
| Campaigns (tracking number, GEO, hours, status, approvals) | `netlify/functions/_legal/campaigns.js` |
| Matching | `netlify/functions/_legal/engine.js`, `legal-route.js` |
| Internal events + consent records | `netlify/functions/funnel-event.js`, `_legal/records.js` |

## Switches (all off for crash2claim.com today)

1. `legal-funnel.config.js` `offerMode`: `"preview"` shows the post-submission offer and the
   consent-step notice on deploy previews/localhost only. `"live"` enables them on crash2claim.com.
2. `_legal/campaigns.js` `routingEnabled: true` **and** Netlify env `LEGAL_ROUTING_ENABLED=true`.
3. Per campaign: `active: true`, `status: "active"`, `approvals.advertiserApprovedTrafficModel`
   and `approvals.complianceReviewed` both `true`.

Demo campaigns (`demo: true`) match only on previews/localhost and never open the dialer.

## Recruitment Sheet: add these headers

After `full_us_verification_passed`, in this order:
`last_name, accident_type, accident_circumstance, accident_details, injured,
potential_legal_candidate, qualification_version, personalization_notice_version`

`first_name` now holds the first name only. `story_summary` is filled automatically
("Car accident — Rear-end collision[. details]"). `interested_in_attorney`, `injuries` and
`had_car_insurance` stay blank. `lead_status` no longer produces "HOT LEAD", so TrustedForm
Retain (HOT LEAD only) no longer runs.

## Funnel events Sheet (optional)

Set `FUNNEL_EVENTS_SHEET_ID` (share the Sheet with the existing service account). Without it,
events are only written to the function log. Events: story_application_started/completed,
legal_offer_displayed/selected/declined, legal_page_viewed, legal_consent_captured,
legal_call_initiated, legal_call_declined. `legal_payable_call_confirmed` is reserved for
advertiser (e.g. Retreaver) call reporting and is refused from the browser.

No personal data, injury, claim, DOB, attorney or qualification information is recorded in
events or sent to Google/Meta. /legal-options is an analytics intake page (GTM never loads).

## Tests

`node tests/legal-funnel.test.js`
