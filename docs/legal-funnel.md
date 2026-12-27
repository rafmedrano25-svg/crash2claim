# Share Your Story + Claim Calculator: shared questionnaire and optional legal click-to-call

## What runs where

| Piece | File |
| --- | --- |
| Core questions, options, order, `potential_legal_candidate` rules, question screens | `questionnaire.js` (browser + both servers), `styles-questionnaire.css` |
| /apply flow (Let's Begin, core, on-camera, contact, agreement, confirmation) | `apply-app.js`, `apply-payload.js`, `config-apply.js` |
| Claim Calculator flow (landing, core, results tiers + contact/consent) | `claim/app.js`, `claim/claim.config.js`, `claim/results.js` |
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

**Claim Calculator:** the results page is also the contact page: tiers 1-2 show phone,
email, consent and the advertiser acknowledgment above Connect with an Attorney, submit
the inquiry first and only then open the dialer (`C2C_LEGAL_CALL.route`/`event`/`number`;
no call until a campaign is live). Tier 3 gets Explore Legal Resources with no routing. It does not use the offer card or `/legal-options`. See
`docs/claim-calculator.md` → Consumer flow.

**Share Your Story:**

1. The confirmation shows first ("Application Submitted!").
2. Only potential legal candidates, where `offerMode` allows it, with an active route, also see
   the card "Would you like to explore legal resources?". Nothing happens automatically.
3. The card shows the call acknowledgment ("Calls connect you to our attorney connection
   line. ...") with the buttons. "Yes, I'd Like to Speak With an Attorney" records it
   (`legal_consent_captured`, `lc-call-c2c-v2`) and opens `/legal-options` ("Connect With an
   Attorney"), where the visitor taps Connect with an Attorney (under "TAP TO CALL") to dial: no
   second checkbox. The call page repeats the acknowledgment under the button and shows "Legal assistance
   is optional and unrelated to interview selection or reward eligibility." for story visitors under the intro.
   The call block (heading, button, disclaimer, screening note, links) is shared with the
   evaluator: `legal-call.js` `ctaHeading`/`ctaLabel`/`ctaDetails`/`ctaFoot`, `styles-legal.css` `ctc-`.
   The phone number is only in the `tel:` link, never shown.
4. "No Thanks" shows a short note; the application, interview and reward eligibility are
   unaffected.

## Switches (on for crash2claim.com since 2026-12-19, inbound line only)

1. `legal-funnel.config.js` `offerMode`: `"preview"` shows the offer and the consent-step
   notice on deploy previews/localhost only. `"live"` enables them on crash2claim.com.
2. `_legal/campaigns.js` `routingEnabled: true` **and** Netlify env `LEGAL_ROUTING_ENABLED=true`.
3. Per campaign: `active: true`, `status: "active"`, `approvals.advertiserApprovedTrafficModel`
   and `approvals.complianceReviewed` both `true`.
4. Netlify env `LEGAL_ALLOWED_STATES`: the commercial state allowlist, two-letter codes,
   comma separated (initially `AK,AZ,CO,CT,MA,ND,NV,RI,UT,WA`). One setting for both funnels,
   read only on the server (`netlify/functions/_legal/eligibility.js`). Missing, empty or any
   invalid entry = no live call anywhere; both funnels keep accepting submissions from all
   50 states, DC and Puerto Rico. Change it in Netlify and redeploy; no code change.
5. **Temporary, since 2026-12-27:** `_legal/campaigns.js` → `c2c-inbound-line` →
   `openToAllStates: true` offers our own line to hot leads from every state, DC and Puerto
   Rico, to measure call volume. It skips setting 4 for that campaign only; advertiser
   campaigns still follow it. **To restore the state restrictions, set it to `false` and
   deploy.** While it is on, changing `LEGAL_ALLOWED_STATES` does not stop calls: use
   `LEGAL_ROUTING_ENABLED`.

### Commercial call eligibility (server-side)

Hot lead (unchanged rules, `questionnaire.js` `classify().qualified`) **and** accident state in
`LEGAL_ALLOWED_STATES` (any state while `openToAllStates` is on). `legal-route` decides; the browser's own values are ignored:
- **Share Your Story:** after the row is saved, `submit-story-application` returns a signed
  `legal_token` (6 hours, source + state + reference, no personal data) only for a hot lead in
  an approved state. No token = no offer and no call, so a bare or edited `/legal-options` link,
  or a forged tab context, gets the "not available" message. The key is `LEGAL_TOKEN_SECRET`
  if set (16+ characters), else derived from the existing Google service account key.
- **Free Case Evaluator:** the results page sends the questionnaire answers (no name, contact
  details or note); `legal-route` validates and classifies them again.

### Reporting

| What | Where |
|---|---|
| Hot lead in an approved state / outside approved states / non-hot lead | `commercial_eligibility` column in both sheets: `hot_lead_approved_state`, `hot_lead_outside_approved_states`, `not_hot_lead` (`hot_lead_state_config_unavailable` while the setting is missing or invalid). Always judged by `LEGAL_ALLOWED_STATES`, also while `openToAllStates` is on |
| Legal offer presented | funnel event `legal_offer_displayed` (story offer card; evaluator call option shown) |
| Legal offer accepted | `legal_offer_selected` (story "Yes"); evaluator: `legal_consent_captured` with the submitted request |
| Legal offer declined | `legal_offer_declined` (story "No thanks") |
| Click-to-call initiated | `legal_call_initiated`: the dialer was opened. It is **not** a connected or billable call; those can only come from call reporting, never the browser |

Demo campaigns (`demo: true`) match only on previews/localhost and never open the dialer.

## Crash2Claim inbound call line

The Free Case Evaluator (tiers 1–2) and qualified Share Your Story applicants
call **(754) 233-0080** (`tel:+17542330080`), Crash2Claim's Google Voice line.

* **Change the number in one place:** `INBOUND_LINE` at the top of
  `netlify/functions/_legal/campaigns.js`. To use an affiliate tracking number
  later, replace `tel`/`display` there, or add the affiliate as its own campaign
  (with its advertiser disclosures) and pause `c2c-inbound-line`. The number
  isn't stored anywhere else; pages get it from `legal-route`.
* **Who sees it:** campaign `c2c-inbound-line` accepts `c2c_claim_direct` and
  `c2c_story_referral`, with `requiresCandidate` and `candidateForAllSources`:
  only qualified evaluator results and story applicants classified as potential
  legal candidates. Not organic visitors, not a bare `/legal-options?from=claim`,
  and not the Repair Calculator (unchanged).
* **Consent:** since 2026-12-20 the acknowledgment (`lc-call-c2c-v2`,
  `captureAt: "selection"`) is captured at the affirmative selection: the story
  offer card's "Yes" or the evaluator's "Connect with an Attorney" (with
  `claim-consent-v3` checked), with the text shown there (directly under the evaluator
  button since 2026-12-22) and under the call button, and recorded as `legal_consent_captured` when tapped. No checkbox on
  the call screen. A visitor who reaches the call screen without that selection
  still gets the checkbox. `lc-call-c2c-v1` (its own checkbox) is retired.
* **Disclosure:** `firstParty: true` makes the page say the call is answered
  by Crash2Claim's attorney connection line, with no "Advertisement" or
  "paid by this advertiser" wording. No hours and no "available" indicator
  are shown until staffing hours are confirmed.
* **Previews:** `previewTest: true` serves the line on deploy previews and
  localhost before approval, and **it really dials** (preview tag: "test campaign
  … This number really dials."). Organic preview visitors still get the
  fictional sample campaign.
* **crash2claim.com:** live since 2026-12-19 (site owner approval after the
  compliance review and Google Voice commercial-use check): both `approvals`
  are `true`, `routingEnabled: true`, Netlify `LEGAL_ROUTING_ENABLED=true` and
  `offerMode: "live"`. To pause calling instantly, set
  `LEGAL_ROUTING_ENABLED` to anything else in Netlify and redeploy, or set
  `routingEnabled: false`. The /legal-options "Explore your legal options" text
  says calls are answered by Crash2Claim (not an attorney or advertising
  partner); revise it if an affiliate tracking number replaces the line.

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
| `/tools/claim-calculator?preview=results&tier=1` (or `2`, `3`) | Claim Calculator results page for that tier (tiers 1-2 with the form and sample call; `&submitted=1` for the confirmation) |
| `/legal-options?preview=story` | Click-to-call page as a story applicant reaches it |

## Answers that show the offer (normal journey)

Any accident type and name; date of birth 18 or older; any of the 50 states or DC (story; the editorial application has no state restriction — legal routing states are set per campaign);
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

## Recruitment Sheet headers

Filled in automatically: before each new row, `submit-story-application` reads row 1 and fills
ONLY blank header cells with their expected names, when every existing header matches its
column (case and spaces ignored). It never overwrites, renames or moves a header and never
touches data rows; on a mismatch it changes nothing and logs `Sheet header: header_mismatch:<letters>`
(Netlify function log). Data is always written by position: A `applicant_id` … BO
`personalization_notice_version`, BP `attorney_status`, BQ `attorney_search_intent`,
BR `commercial_eligibility`, then `sub1–sub5, landing_page, session_id` (full order: `COLUMNS` in `submit-story-application.js`).

After `personalization_notice_version`, in this order: `attorney_status, attorney_search_intent`

(From the previous revision, after `full_us_verification_passed`: `last_name, accident_type,
accident_circumstance, accident_details, injured, potential_legal_candidate,
qualification_version, personalization_notice_version`.)

`has_hired_attorney` holds the attorney card label. `attorney_status` is unrepresented /
represented / settled; `attorney_search_intent` is looking / not_searching / switching / none.
`payment_intent` stays blank (the opening reward question was removed).
`consent_disclosure_version` is `v11-terms` for every applicant since 2026-12-20: one unchecked
checkbox, "I confirm that I am 18 or older, the information I provided is accurate, and I have
read and agree to the Terms of Use and acknowledge the Privacy Policy." (Terms and Privacy are
links). Earlier rows: `v10-reward` (reward-campaign applicants) and `v9-general` (organic).
`personalization_notice_version` is `pn-v2` ("After submitting, you may be shown optional
resources based on your answers. These are separate from your application and never
required."); earlier rows `pn-v1`.

## Claim Calculator records sheet

Existing columns keep their place. `accident_age`, `fault`, `treatment` now hold the shared
codes; `represented` holds unrepresented / represented / settled; `accident_type` holds the
accident type (car, truck, ...). Appended after the attribution columns: `date_of_birth,
claim_status, accident_circumstance, accident_details, injured, attorney_answer,
attorney_search_intent, potential_legal_candidate, qualification_version, commercial_eligibility,
session_id, landing_page` (the header cell is filled in automatically on the next stored request).
`_claim/campaigns.js` rules use the same codes (`attorney`, `claimStatus`, `injured`, `minAge`).

## Funnel events Sheet (optional)

Set `FUNNEL_EVENTS_SHEET_ID` (share the Sheet with the existing service account). Without it,
events are only written to the function log. Events: story_application_started/completed,
legal_offer_displayed/selected/declined, legal_page_viewed, legal_consent_captured,
legal_call_initiated, legal_call_declined, plus the step events (story_page_viewed,
story_step_completed, evaluator_page_viewed/started/step_completed/completed/submit_result).
Step events are written only to `FUNNEL_STEPS_SHEET_ID` with their own service account (`FUNNEL_STEPS_SERVICE_ACCOUNT_EMAIL` / `_PRIVATE_KEY`), never the shared one, and are skipped under Decline or GPC. Columns appended: `sub1–sub5, landing_page,
session_id, click_id, step, step_id, result`. See [attribution.md](attribution.md) for join keys
and metric definitions. `legal_payable_call_confirmed` is reserved for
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
