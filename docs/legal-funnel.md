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
| Server-side eligibility pass (qualification + source verification) | `netlify/functions/_legal/eligibility.js` (issued by `claim-submit.js` and `submit-story-application.js`) |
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
3. Netlify env `LEGAL_ROUTE_SECRET` (a random value of 32+ characters). Without it production
   issues and accepts no eligibility passes, so no live campaign can be served.
4. `_legal/campaigns.js` `approvedStates`: the states counsel has approved, as two-letter
   codes (empty today). `heldStates` blocks TX, CA, CO, WA, NV, NJ, SC and LA until state review.
   Florida and New York are blocked in `engine.js` and can never be routed.
5. Per campaign: `active: true`, `status: "active"`, `approvals.advertiserApprovedTrafficModel`
   and `approvals.complianceReviewed` both `true`, `phone.provider: "static"` with the
   advertiser's tracking number, and `advertiser.responsibleAttorney` + `advertiser.office`
   filled in (shown in the sponsor disclosure).

Demo campaigns (`demo: true`) match only on previews/localhost and never open the dialer.

## Server-side verification

The tracking number is released only to a visitor the server has qualified. After an accepted,
non-duplicate submission, `claim-submit` / `submit-story-application` classify the answers with
`questionnaire.js` and, only if they qualify, return a signed pass (HMAC, 30 minutes) holding the
source, two-letter state, rules version and answer codes; no contact details. The page keeps it in
`sessionStorage` (never in the URL) and sends it to `legal-route`, which takes the source, state and
answers from the pass, not from the browser. Direct or organic visitors to `/legal-options` have no
pass and never see a live campaign.

## Campaign-specific qualification

`qualification` on a campaign narrows the shared rules, e.g.
`{ accidentAge: ["under_30d", "1_3m", "3_6m"], attorney: ["looking"] }`. Checked server-side
against the pass. Empty = the shared rules only.

## Daily call caps

Set daily and concurrency caps (and hours) on the tracking number in the advertiser's
call-tracking platform; over-cap calls go to its overflow message. `caps.dailyCalls` in
`campaigns.js` is a record of the agreed cap only. To stop traffic from our side, pause the
campaign or set `routingEnabled: false`. No call-tracking software is needed on our side.

## How a function knows it is on a preview

Netlify gives the deploy context (`CONTEXT`) to the build only, not to functions at run time,
and does not document the `Host` header a function receives. So `tools/build.js` writes the
build's `CONTEXT` into `netlify/functions/_shared/deploy-context.json` on every Netlify build,
and `_shared/deploy.js` decides:

| Context | Preview? |
| --- | --- |
| `production` | never (also through `<id>--crash2claim.netlify.app` permalinks) |
| `deploy-preview`, `branch-deploy` | always, whatever the `Host` header says |
| none (local runs, tests; the committed file is empty) | by host: localhost or `*--crash2claim.netlify.app` |

`crash2claim.com` is never a preview. Earlier versions decided from the `Host` header alone: if
Netlify passed anything other than the preview hostname, the server returned no sample campaign
(so no offer card) and the story submission was not treated as a preview.

On a preview address the pages also protect themselves:
- `/apply` sends `preview_dry_run: true`; the server then skips all writes unless the deploy is
  production (the flag can only skip a write).
- If the server returns no campaign, the page shows its own simulated campaign
  (`LF.previewCampaign`, demo, fictional 555-01xx number, never dials). A small preview-only
  label says which one is shown: "returned by the server (legal-route)" or "simulated campaign
  shown by the page (server reported ...)".

## Preview-only direct links

Ignored on crash2claim.com. Nothing is submitted or tracked.

| Link | Shows |
| --- | --- |
| `/apply?preview=begin` (`&incentive=1` for paid) | Share Your Story Let's Begin card |
| `/apply?preview=submitted` | Qualified story confirmation with the offer card |
| `/tools/claim-calculator?preview=begin` | Claim Calculator Let's Begin card |
| `/tools/claim-calculator?preview=results` | Qualified Claim Calculator completion with the offer card |
| `/legal-options?preview=story` | Click-to-call page as a story applicant reaches it |

## Answers that show the offer (normal journey)

Any accident type and name; date of birth 18 or older; any state except New York (story);
**When:** within the last 30 days, 1–3 months, 3–6 months, 6–12 months or 1–2 years ago;
**Claim status:** "My claim is still ongoing" (only this one); **Injured:** "Yes";
**Attorney:** "Looking for an attorney" or "Not actively searching for an attorney".
Circumstance, fault, treatment and the camera question do not matter. "I haven't filed a
claim", "Not sure", "More than 2 years ago", injured "No"/"Not sure", and the three represented
or settled attorney answers do not show the offer.

## Test submissions never reach the recruitment workflow

`submit-story-application` does not verify or write anything on a preview (see above): it answers
`{ ok: true, dryRun: true }` and the confirmation says "Preview only". So preview tests cannot
trigger the emails or interview scheduling that watch the Sheet. Set
`STORY_PREVIEW_WRITES=enabled` on a preview only to test real writes. The production deploy
writes as before. The Claim Calculator already dry-runs everywhere except crash2claim.com.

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
advertiser call reporting and is refused from the browser.

No personal data, injury, claim, DOB, attorney or qualification information is recorded in
events or sent to Google/Meta. /apply, /tools/claim-calculator and /legal-options are analytics
intake pages (GTM never loads).

## Call page image

`images/legal/intake-rep*.{jpg,webp}`: stock photo (Unsplash License, photo
1598257006458-087169a1f08d), captioned "Illustrative photo. Not an actual representative." A
campaign's own approved `image` replaces it.

## Tests

`node tests/legal-funnel.test.js` and `node tests/claim-calculator.test.js`
