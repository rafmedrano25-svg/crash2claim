# Share Your Story + Claim Calculator: shared questionnaire and optional legal click-to-call

## What runs where

| Piece | File |
| --- | --- |
| Core questions, options, order, `potential_legal_candidate` rules, question screens | `questionnaire.js` (browser + both servers), `styles-questionnaire.css` |
| /apply flow (Let's Begin, core, on-camera, contact, agreement, confirmation) | `apply-app.js`, `apply-payload.js`, `config-apply.js` |
| Claim Calculator flow (landing, core, contact + consent, confirmation) | `claim/app.js`, `claim/claim.config.js` |
| Where the offer may appear, offer card copy, default call image | `legal-funnel.config.js` (`offerMode`, `offer`, `callImage`) |
| Offer card + click-to-call component (one for both funnels) | `legal-call.js` (`offer`, `mount`), `styles-legal.css` |
| Call page | `legal-options.html` (`/legal-options`, noindex) |
| Campaigns (tracking number, GEO, hours, status, approvals) | `netlify/functions/_legal/campaigns.js` |
| Matching | `netlify/functions/_legal/engine.js`, `legal-route.js` |
| Internal events + consent records | `netlify/functions/funnel-event.js`, `_legal/records.js` |

Core order (both funnels): accident type, first + last name, date of birth, state, accident
date, claim status, what happened, fault, injured, medical treatment, attorney. Share Your
Story adds the recorded-interview question, contact details and the Application Agreement
(editorial consent). The Claim Calculator adds contact details with its own consent.
Editorial and commercial consent are never combined.

`potential_legal_candidate` (default, all required): 18+, accident within 2 years, claim
ongoing, injured, not represented (attorney answer "Looking for an attorney" or "Not
actively searching"). Fault, treatment and GEO are configurable in `questionnaire.js`
`RULES` (bump `VERSION` on change). It is a marketing eligibility indicator only: interest in
legal help is recorded only when the person taps "Yes, I'd Like to Speak With an Attorney".

## After submitting

1. The confirmation shows first ("Application Submitted!" / Claim Calculator confirmation).
2. Only potential legal candidates, where `offerMode` allows it, with an active route, also see
   the card "Would you like to explore legal resources?". Nothing happens automatically.
3. "Yes, I'd Like to Speak With an Attorney" opens `/legal-options` ("Connect With an
   Attorney"). The visitor must check the acknowledgment and tap the call button to dial.
4. "No Thanks" shows a short note; the application, interview and reward eligibility are
   unaffected.

## Switches (all off for crash2claim.com today)

1. `legal-funnel.config.js` `offerMode`: `"preview"` shows the offer and the consent-step
   notice on deploy previews/localhost only. `"live"` enables them on crash2claim.com.
2. `_legal/campaigns.js` `routingEnabled: true` **and** Netlify env `LEGAL_ROUTING_ENABLED=true`.
3. Per campaign: `active: true`, `status: "active"`, `approvals.advertiserApprovedTrafficModel`
   and `approvals.complianceReviewed` both `true`.

Demo campaigns (`demo: true`) match only on previews/localhost and never open the dialer.

## Test submissions never reach the recruitment workflow

`submit-story-application` does not verify or write anything when the request host is a deploy
preview (`*--crash2claim.netlify.app`) or localhost: it answers `{ ok: true, dryRun: true }` and
the confirmation says "Preview only". So preview tests cannot trigger the emails or interview
scheduling that watch the Sheet. Set `STORY_PREVIEW_WRITES=enabled` on a preview only to test
real writes. crash2claim.com (and any other host) writes as before. The Claim Calculator already
dry-runs everywhere except crash2claim.com.

## Recruitment Sheet: add these headers

After `personalization_notice_version`, in this order: `attorney_status, attorney_search_intent`

(From the previous revision, after `full_us_verification_passed`: `last_name, accident_type,
accident_circumstance, accident_details, injured, potential_legal_candidate,
qualification_version, personalization_notice_version`.)

`has_hired_attorney` holds the attorney card label. `attorney_status` is unrepresented /
represented / settled; `attorney_search_intent` is looking / not_searching / switching / none.
`payment_intent` stays blank (the opening reward question was removed).
`consent_disclosure_version` is `v10-reward` for reward-campaign (paid) applicants: the general
agreement plus generic reward-eligibility wording, no dollar amount. Organic: `v9-general`.

## Claim Calculator records sheet

Existing columns keep their place. `accident_age`, `fault`, `treatment` now hold the shared
codes; `represented` holds unrepresented / represented / settled; `accident_type` holds the
accident type (car, truck, ...). Appended after the attribution columns: `date_of_birth,
claim_status, accident_circumstance, accident_details, injured, attorney_answer,
attorney_search_intent, potential_legal_candidate, qualification_version`.
`_claim/campaigns.js` rules use the same codes (`attorney`, `claimStatus`, `injured`, `minAge`).

## Funnel events Sheet (optional)

Set `FUNNEL_EVENTS_SHEET_ID` (share the Sheet with the existing service account). Without it,
events are only written to the function log. Events: story_application_started/completed,
legal_offer_displayed/selected/declined, legal_page_viewed, legal_consent_captured,
legal_call_initiated, legal_call_declined. `legal_payable_call_confirmed` is reserved for
advertiser (e.g. Retreaver) call reporting and is refused from the browser.

No personal data, injury, claim, DOB, attorney or qualification information is recorded in
events or sent to Google/Meta. /apply, /tools/claim-calculator and /legal-options are analytics
intake pages (GTM never loads).

## Call page image

`images/legal/intake-rep*.{jpg,webp}`: stock photo (Unsplash License, photo
1598257006458-087169a1f08d), captioned "Illustrative photo. Not an actual representative." A
campaign's own approved `image` replaces it.

## Tests

`node tests/legal-funnel.test.js` and `node tests/claim-calculator.test.js`
