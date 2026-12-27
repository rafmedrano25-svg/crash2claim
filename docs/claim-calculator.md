# Claim Calculator: MVA lead qualification funnel

Page: `/tools/claim-calculator` (`tools/claim-calculator.html`).
Status: **ready for production collection.** The current consent version
`claim-consent-v3` (attorney connection service, no calls or texts) is
approved (site owner, 2026-12-18; `claim-consent-v2` before it, 2026-12-16). Inquiries are stored
on crash2claim.com once the private sheet is set up and
`CLAIM_INQUIRY_COLLECTION=enabled` ([Production setup](#production-setup)).
Deploy previews never store anything. Third-party distribution stays **off**
([Distribution gates](#distribution-gates)).

Crash2Claim is not a law firm. The tool doesn't value claims or tell anyone
whether they have a case. It collects a **first-party inquiry**: the person's
name, accident answers, phone, email and consent to calls and texts **from
Crash2Claim** about their inquiry and available attorney connection options.

## Files

| File | Runs in | What it is |
|---|---|---|
| `tools/claim-calculator.html` | browser | Page, SEO metadata, static landing screen |
| `claim/claim.config.js` | both | Questions, answer values, states, TrustedForm switch. **No advertiser rules.** |
| `claim/consent.js` | both | Versioned consent wording (page shows it, server checks it word for word) |
| `claim/app.js` | browser | Screens, navigation, contact form, analytics events |
| `claim/claim.css` | browser | Styles (`cc-` prefix, site tokens) |
| `netlify/functions/claim-submit.js` | server | Validates the inquiry and stores it as one record (dry run today) |
| `netlify/functions/_claim/campaigns.js` | server | **Advertiser campaigns: the file to edit** |
| `netlify/functions/_claim/engine.js` | server | Qualification engine (pure functions) |
| `netlify/functions/_claim/delivery.js` | server | Delivery gates, field mapping, HTTP POST / webhook adapters |
| `netlify/functions/_claim/store.js` | server | Idempotency, duplicates, caps, delivery log |
| `netlify/functions/_claim/records.js` | server | First-party inquiry records in a private Google Sheet |
| `tests/claim-calculator.test.js` | CI | 23 tests (run by `.github/workflows/tests.yml`) |

`netlify.toml` already blocks `/netlify/*` from being served, so advertiser rules,
payouts and endpoints never reach the browser. This system is separate from the
Repair Calculator's click-out advertisers (`_offers/`) and shares nothing with them.

Site changes outside the funnel: "Claim Calculator" in the header (desktop and
menu) and footer, sitemap entry (`tools/build.js`), the header now switches to
the menu below 1024px (was 768px) because five links don't fit on tablets, and
`analytics.js` keeps `claim_*` events out of ad platforms (see Analytics).

## Consumer flow

Step *n* of 11 (the questions); the results page has no progress bar. The
on-screen back arrow and the phone's Back button both step back, keeping
earlier answers. Going Back after submitting starts a fresh calculator.

1. **Landing**: "Could You Be Entitled to Compensation?" ("Compensation?" in
   coral) with **Check My Claim** and the animated tally counter (example
   dollar figures, coral progress bar, and the visible caption "Illustrative
   figures only. Not an estimate, a past settlement or a guaranteed amount.").
2. **Questions 1–11**: the shared questionnaire (`questionnaire.js`), identical
   to Share Your Story: accident type, first + last name, date of birth (18+;
   under 18 ends the flow), state (searchable, 50 states, DC and Puerto Rico), accident date,
   claim status, what happened, fault, injured, medical treatment, attorney
   representation. Tapping an answer card moves to the next question.
3. **Results + conversion page** (one screen, straight after the last
   question; no other results page, no redirect). One of three tiers, chosen
   deterministically from the answers by `claim/results.js` (built on the
   existing `classify()` in `questionnaire.js`, which is unchanged). Only the
   visitor's own tier is shown. Headings, card, badge, copy, consent text,
   CTA and notes are centered (field labels stay left-aligned).

   | Tier | When | Card | Below the card |
   |---|---|---|---|
   | 1 Strong Match for Case Review | screening passed (18+, within 2 years, claim ongoing, injured, not represented) **and** other party at fault **and** treated | light green, green check, "Initial Criteria Matched" | contact form + Connect with an Attorney |
   | 2 Potential Claim | screening passed, but fault or treatment is anything else | light amber, gold scales, "Additional Review" | contact form + Connect with an Attorney |
   | 3 Further Review Recommended | screening not passed | light blue, blue magnifier, "Review Your Options" | Next Step + Explore Legal Resources only (no form, no routing) |

   Copy is personalized (first name, accident type, state). No scores, dollar
   amounts or guarantees; tier 3 says the answers "do not currently match our
   initial screening criteria" and that this "isn't a legal opinion".

   Tiers 1–2, in order: "Claim Calculator Results", the card (headline,
   badge, copy), "Connect with an Attorney", Phone number, Email address,
   the unchecked `claim-consent-v3` box, the advertiser's acknowledgment box
   (only when a campaign that requires one is returned), "TAP TO CALL" (only
   while a call campaign is available), the orange pill **Connect with an
   Attorney** button (no phone number shown; same block as `/legal-options`),
   then the call disclaimer, "Preliminary screening only.
   Consultation subject to availability." and Privacy Policy | Terms of Use.

   Tapping the button validates phone, email, consent (and the
   acknowledgment), submits to `claim-submit` (server-side validation, rate
   limit, honeypot, consent record), then replaces the form on the same page
   with "Your request has been received." (or the duplicate notice) and the
   reference ID. Only after the inquiry and consent are recorded, and only if
   `legal-route` returned an active, approved campaign, does it fire
   `legal_call_initiated` and open the dialer (`tel:`), leaving a Connect
   with an Attorney tel: button as a fallback. Preview sample campaigns never
   dial.

   On crash2claim.com today `legal-funnel.config.js` `offerMode` doesn't allow
   the offer: no request is made to `legal-route`, no number, advertiser or
   availability indicator is shown, and the page says "Attorney phone
   consultations aren't available through Crash2Claim yet. You can still
   submit your request." (after submitting: "…so no call will be connected
   right now."). Where routing is allowed but no campaign matches: "…aren't
   available for your area right now." The tier is never sent to analytics.

   Preview links: `/tools/claim-calculator?preview=results&tier=1|2|3`
   (add `&submitted=1` for the confirmation state; nothing is submitted).

## Qualification engine

`engine.js` runs only on the server, in `claim-submit`. It **never blocks the
form**. Today its only job is to write the best-matching campaign to the inquiry
record (`eligible_campaign`), so you can see which inquiries an advertiser
would take once distribution is approved.

A campaign is eligible when **all** of these hold. A missing or empty list
means "any".

| Rule | Field | Values |
|---|---|---|
| Active | `active: true` | |
| Demo | `demo: true` campaigns match only on deploy previews and localhost | |
| Recipient | `advertiser.name` set (legal name) | |
| State | `rules.states`, `rules.excludeStates` | `FL`, `DC`, … |
| Age | `rules.minAge` | `18` |
| Accident type | `rules.accidentTypes` | `car truck motorcycle rideshare pedestrian_bicycle other` |
| Accident age | `rules.accidentAges` | `under_30d 1_3m 3_6m 6_12m 1_2y over_2y unsure` |
| Claim status | `rules.claimStatus` | `ongoing settled not_filed denied unsure` |
| What happened | `rules.circumstances` | `rear_end intersection head_on sideswipe hit_and_run single_vehicle other` |
| Fault | `rules.fault` | `other_party me both undetermined unsure` |
| Injured | `rules.injured` | `yes no unsure` |
| Treatment | `rules.treatment` | `yes_immediate yes_later planning no prefer_not` |
| Attorney | `rules.attorney` | `looking not_searching switching represented settled` (unrepresented = `looking`, `not_searching`) |
| Caps | `caps.daily`, `caps.monthly` (accepted leads) | number or null |

Eligible campaigns are tried by `priority`, highest first (ties keep file
order). The page never learns whether or why anything matched.

The earlier "exact accident date" follow-up field was removed: the final screen
now has only phone and email. If an advertiser needs an exact date, it can be
added back as a question once one is signed.

## Example advertiser configuration

Add an object to `campaigns` in `netlify/functions/_claim/campaigns.js`. The
file ships with an inactive example (`example-direct-post`):

```js
{
  id: "acme-law-fl",
  active: true,
  demo: false,
  priority: 10,
  advertiser: { id: "acme-law", name: "Acme Law Firm, P.A.", privacyUrl: "https://acmelaw.example/privacy" },
  campaignId: "EF-OFFER-123",            // e.g. Everflow offer / campaign ID
  sourceId: "crash2claim",
  subId: "claim-calculator",
  rules: {
    states: ["FL"],
    minAge: 18,
    accidentAges: ["under_30d", "1_3m", "3_6m", "6_12m"],
    claimStatus: ["ongoing"],
    injured: ["yes"],
    attorney: ["looking", "not_searching"],
    fault: ["other_party", "both"],
    treatment: ["yes_immediate", "yes_later"],
    accidentTypes: [],                    // any
  },
  caps: { daily: 25, monthly: 400 },
  duplicateWindowDays: 45,
  deliveryApproved: false,                // true only after legal review
  delivery: {
    method: "http_post",                  // or "webhook" (adds X-C2C-Signature)
    urlEnv: "C2C_ADV_ACME_URL",           // Netlify environment variable
    auth: { type: "bearer", tokenEnv: "C2C_ADV_ACME_TOKEN" },
    timeoutMs: 8000,
    fieldMap: { /* advertiser field -> source, see below */ },
    response: { acceptPath: "status", acceptValues: ["accepted"], leadIdPath: "id", reasonPath: "reason" },
  },
}
```

Credentials are **never** written in the file, only the names of Netlify
environment variables (`tokenEnv`, `urlEnv`, `signingSecretEnv`). A test fails
if a credential-style field holds a value.

**Field map**: each advertiser field (dots build nested JSON) takes a source:
`"contact.firstName"` (a path), `{ const: "x" }`, `{ path: "answers.fault", map: { no: "N" } }`
or `{ path: "contact.phone", format: "e164" | "digits" | "upper" }`. Empty values
are left out. Available sources:

```
lead.id  lead.submittedAt  lead.test  lead.source
campaign.key  campaign.campaignId  campaign.sourceId  campaign.subId  campaign.advertiserId
contact.firstName  contact.lastName  contact.phone (10 digits)  contact.email
answers.accidentType  answers.dob  answers.state  answers.accidentAge
answers.claimStatus  answers.circumstance  answers.circumstanceDetails
answers.fault  answers.injured  answers.treatment  answers.attorney
consent.text  consent.version  consent.timestamp
consent.pageUrl  consent.trustedformCertUrl
attribution.utm_source … utm_term  subid  subid2  gclid  fbclid  msclkid  ttclid
attribution.campaign_id  source_id  sub1 … sub5
```

**Response**: without `acceptPath`, any 2xx counts as accepted. A 4xx (or a 2xx
with a non-accepted value) is a rejection, recorded with its reason. A 5xx, 429,
timeout or network error is a delivery error: nothing is cached, so the same
`submissionId` can be retried. Every request carries `Idempotency-Key: <lead id>`
so the advertiser can drop a repeat.

**Everflow / networks**: use `http_post` with the network's lead endpoint and its
parameter names in `fieldMap` (`sub1`–`sub5`, `offer_id`, …). No code changes.

## Example lead POST payload (synthetic data)

For **future** distribution only (blocked today). This is what
`example-direct-post`'s field map produces, generated by `delivery.mapFields`
from the shipped config with fake data. Its consent block shows the earlier
attorney-sharing draft. A real payload would carry an approved
attorney-sharing consent, which doesn't exist yet.

```json
{
  "lead": {
    "external_id": "C2C-MVA-3F9A1C2E-7B40D615",
    "campaign_id": "CMP-EXAMPLE-001",
    "source_id": "crash2claim",
    "sub_id": "claim-calculator",
    "sub1": "facebook",
    "sub2": "mva-q1"
  },
  "contact": {
    "first_name": "Testy",
    "last_name": "Synthetic",
    "phone": "+13055550123",
    "email": "synthetic@example.com"
  },
  "accident": {
    "state": "FL",
    "age_range": "3_6m",
    "type": "rear_end",
    "at_fault": "no",
    "treatment": "hospital",
    "represented": false
  },
  "consent": {
    "text": "I agree that Crash2Claim may share the information I submitted, including my answers about the accident, with Example Law Firm, P.A., a participating attorney, so they can review my accident and contact me about my request at the phone number or email address I provided. I understand Crash2Claim is not a law firm and that submitting this request does not create an attorney-client relationship.",
    "version": "claim-consent-v1-draft",
    "timestamp": "2026-12-16T15:03:58.112Z",
    "ip": "203.0.113.10",
    "page_url": "https://crash2claim.com/tools/claim-calculator?utm_source=facebook&utm_campaign=mva-q1"
  }
}
```

The browser sends `claim-submit` this (also synthetic):

```json
{
  "submissionId": "6f1c2a9e-4b7d-4e21-9a3f-0c8d5e7b1a24",
  "answers": { "accidentType": "car", "dob": "1990-04-12", "state": "FL", "accidentAge": "3_6m", "claimStatus": "ongoing", "circumstance": "rear_end", "fault": "other_party", "injured": "yes", "treatment": "yes_immediate", "attorney": "looking" },
  "contact": { "firstName": "John", "lastName": "Synthetic", "phone": "3055550123", "email": "synthetic@example.com" },
  "consent": { "agreed": true, "version": "claim-consent-v2", "text": "<exact text from claim/consent.js>", "checkedAt": "2026-12-16T15:03:58.112Z" },
  "pageUrl": "https://deploy-preview-14--crash2claim.netlify.app/tools/claim-calculator?utm_source=test",
  "referrer": "",
  "attribution": { "utm_source": "test" },
  "trustedformCertUrl": "",
  "test": false,
  "elapsedMs": 31250,
  "company": ""
}
```

Responses:
* `{ "status": "accepted", "leadId": "C2C-MVA-…", "dryRun": false }` when stored
  on crash2claim.com; `"dryRun": true` on deploy previews (nothing stored).
* `"duplicate"` when the same phone was received within 30 days (not stored
  again). Re-sending the same form (double click, retry) returns the first
  answer and stores nothing new.
* `503 { "status": "collection_disabled" }` on crash2claim.com while collection is
  off. The page says requests can't be accepted yet, so nobody is told a
  request was received when it wasn't.
* `502 "error"` if storage fails; the person can retry.

## Consent configuration

`claim/consent.js` is shared by the page and the server. The page shows the
`current` version's text beside an unchecked box. The server requires the same
version and **exactly** the same text, and the inquiry record stores that text.

| Version | Covers | Approved |
|---|---|---|
| `claim-consent-v3` (current) | "I agree to use Crash2Claim's attorney connection service to explore a case review with an independent legal professional. I understand that participation is voluntary and does not guarantee representation or compensation." **No** calls or texts (`covers.calls/texts: false`), no sharing. Record `consent_scope`: `attorney_connection_service`. | **yes**, site owner 2026-12-18; attorney review pending |
| `claim-consent-v2` | Calls and texts **from Crash2Claim** about the inquiry and attorney connection options. Not a condition of purchase, msg & data rates, frequency, STOP/HELP. Same words as the draft below. Record `consent_scope`: `first_party_calls_texts`. | **yes**, site owner 2026-12-16 (inquiries before 2026-12-18) |
| `claim-consent-v2-draft` | The reviewed draft of the wording above (kept for history) | no |
| `claim-consent-v2-automated-draft` | Same, plus calls/texts made with automated technology and prerecorded or artificial voice | no |

Neither version authorizes sharing with, or contact by, any attorney or other
third party (`covers.shareWithThirdParties: false`). Distribution is blocked
by that alone.

* **Change wording**: add a new version, point `current` at it, keep the old
  ones. Never edit a version that was shown to anyone.
* **Automated communications**: switch `current` to the automated version only
  if counsel approves its wording.
* **Approval**: only an approved `current` version lets inquiries be stored
  (a [collection gate](#collection-gates)). If counsel changes the wording,
  add `claim-consent-v3`, approve it and point `current` at it.
* **Not automated**: this consent does **not** cover autodialed calls,
  automated texts or prerecorded/artificial voice. Follow-up calls and texts
  must be placed manually until an automated-communications version is
  approved and live.

Evidence on each record: exact consent text, version, scope
(`first_party_calls_texts`), checkbox time, submission time, submission URL,
referrer, lead ID, TrustedForm certificate (if enabled) and attribution. IP
address and browser details are **not** stored: Privacy Policy section 4 says
the Site doesn't collect them. (Adding them as consent evidence needs a policy
update first.)

**TrustedForm** is already used on `/apply`. Here it's off
(`claim.config.js → trustedForm.enabled: false`). Turned on, the page loads the
Certify script on the final screen and the server records the certificate URL.
No new paid service is added.

## Collection gates

`claim-submit` stores a real inquiry only when **all** of these hold:

1. The request came to `crash2claim.com` or `www.crash2claim.com` (deploy
   previews always dry-run, even though they share the site's env vars)
2. `CLAIM_INQUIRY_COLLECTION=enabled` in Netlify's environment (the kill
   switch: remove it or set anything else to stop collection at once)
3. The current consent version has `approved: true` (it does)
4. The records sheet is configured (`CLAIM_LEADS_SHEET_ID` plus the existing
   service account)

Otherwise: on deploy previews the inquiry is validated, logged by lead ID only
and answered as a dry run. On crash2claim.com the person is told requests
can't be accepted yet, so nobody is told a request was received when it
wasn't. **Nothing personal is stored or sent anywhere.**

When collecting, each inquiry is **one row** in the private sheet: name, phone,
email, all six answers, consent evidence, attribution, `eligible_campaign`,
`distribution` (why it wasn't sent) and `delete_after`.

## Distribution gates

Third-party distribution is separate from collection and stays **off**.
`delivery.liveGates()` must return an empty list before any byte goes to an
advertiser. All of these are required:

1. `CLAIM_LIVE_DELIVERY=enabled` in Netlify's environment (unset today)
2. The request came to `crash2claim.com` (never a deploy preview or localhost)
3. The campaign isn't `demo` and has `deliveryApproved: true`
4. The person's consent is approved **and covers sharing with attorneys**. The
   current first-party consent never does, so this fails for every inquiry.
5. A **persistent** store is plugged in (`store.js`; the built-in memory store
   isn't persistent, so this blocks today)
6. Lead records are configured (`CLAIM_LEADS_SHEET_ID`)
7. Not a test lead (`?test=1`)
8. A delivery method and an https URL

Enabling distribution later needs a separate, legally approved
attorney-sharing consent that names the recipient before the person agrees.
That's a new screen element, to be designed when an advertiser is signed.

## Security, abuse and privacy

* Server-side validation of every answer, name, phone (US, valid area code and
  exchange), email and consent field. Body size limits.
* Origin check (crash2claim.com, Netlify previews, localhost only).
* Rate limit: 5 submissions per IP per 10 minutes.
* Bots: hidden honeypot field, plus a minimum of 5 seconds from **Check My
  Claim** to submit. Bots get a fake success and nothing is stored.
* Idempotency: the page makes one `submissionId` per questionnaire. The lead ID
  is derived from it, so retries and double taps return the same answer and
  write one record.
* Duplicates: before writing, the server reads the sheet's first columns. A
  submission whose lead ID is already there gets the same answer again, and
  the same phone within 30 days is **not stored again** (the person is told
  it was already received). This works across server instances. If the sheet
  can't be read, the in-memory check (a SHA-256 fingerprint, not the number)
  still applies.
* Logs (`[claim-submit] {...}`) hold lead ID, campaign, mode, status and gate
  reasons only, never names, phone numbers, emails or answers. This is enforced
  by a test.
* Nothing personal is stored until the collection gates pass. Memory state
  expires: results after 24h, fingerprints after 180 days.
* Retention: each lead row gets `delete_after` (`CLAIM_RETENTION_DAYS`, default
  730, **pending legal sign-off**).
* No AI APIs, no new dependencies, no new paid services. Netlify Functions and
  the existing Google service account only.

**Campaign caps and the in-memory checks are per function instance**; duplicate
prevention for stored inquiries also uses the sheet (above). Distribution gate 5
requires a persistent store. The
recommended store is Netlify Blobs, included with Netlify (needs approval and
the `@netlify/blobs` package). Implement the interface at the top of `store.js`
and call `setStore()`.

## Analytics and attribution

Events (`window.C2C_TRACK` → `window.dataLayer`):

| Event | Properties |
|---|---|
| `claim_calculator_start` | – |
| `claim_step_completed` | `step` (1–7), `step_id` (`name`, `accident_state`, `fault`, …; never the answer) |
| `claim_questionnaire_completed` | `steps` |
| `claim_contact_form_view` | – |
| `claim_lead_submitted` | – |
| `claim_lead_accepted` | – |
| `claim_lead_rejected` | `reason`: `duplicate`, `collection_disabled`, `validation`, `rate_limited`, `error` |

No names (the first name in the headline included), phone numbers, emails,
state, fault, treatment or other answers are ever sent (checked in the browser walkthrough).

With Google Tag Manager installed (see `docs/analytics/README.md`), this page
is an **intake page** (`analytics.intakePaths`): GTM never loads here, even
with analytics consent. The `claim_*` events above are not on the analytics
allowlist and are dropped before `window.dataLayer`; even if they are
allowlisted later, they stay out until
`site.config.js → analytics.forwardClaimEvents` is `true`. Review each
platform's rules first (Meta restricts legal and health-related custom
events).

Attribution: `attribution.js` (UTMs, `subid`, `subid2`, `gclid`, `fbclid`,
`msclkid`, `ttclid`) plus `campaign_id`, `source_id` and `sub1`–`sub5` from the
landing URL, kept for the session and sent with the lead.

## Production setup

One time, about five minutes. Nothing is stored until step 3.

1. **Create the sheet.** In the Google account that owns the site's other
   lead sheets, create a new, blank Google Sheet named e.g. "Crash2Claim –
   Claim Calculator Inquiries". Leave it empty: the first inquiry writes the
   header row.
2. **Share it with the service account only.** Share → add the address in
   Netlify's `GOOGLE_SERVICE_ACCOUNT_EMAIL` (ends in
   `iam.gserviceaccount.com`) as **Editor**, untick "Notify people". General
   access must stay **Restricted**.
3. **Set two Netlify environment variables** (Site configuration →
   Environment variables), scope Functions, all deploy contexts:
   * `CLAIM_LEADS_SHEET_ID` = the ID in the sheet's URL
     (`docs.google.com/spreadsheets/d/<ID>/edit`)
   * `CLAIM_INQUIRY_COLLECTION` = `enabled`
   Then trigger a deploy (or merge) so functions pick them up.
4. **Test** on production with `https://crash2claim.com/tools/claim-calculator?test=1`
   and synthetic details: the row is marked `TEST` in `test_lead`.

To stop collection at any time: delete `CLAIM_INQUIRY_COLLECTION` (or set it
to `disabled`) and redeploy. The page then says requests can't be accepted.

## Accessing and exporting leads

Leads live in one private Google Sheet (`CLAIM_LEADS_SHEET_ID`), one row per
inquiry, columns as in `_claim/records.js` (`COLUMNS`). Nothing else stores
them: not Netlify logs (lead ID only), analytics or the browser.

Each row: `received_at` (submission date/time, UTC), `lead_id`, `status`,
`test_lead` (`LIVE`/`TEST`), first and last name, phone, email, the
answers (`accident_state`, `accident_age`, `fault`, `treatment`,
`represented` = unrepresented / represented / settled, `accident_type`), `consent_version`, `consent_text` (exact
words shown), `consent_scope`, `consent_checked_at` (when the box was
ticked), `submission_url`, `referrer`, `trustedform_cert_url`,
`eligible_campaign`, `distribution`, `delete_after`, then UTM and campaign
attribution (`utm_source`, `utm_medium`, `utm_campaign`, `utm_content`,
`utm_term`, `subid`, `subid2`, `fbclid`, `gclid`, `msclkid`, `ttclid`,
`campaign_id`, `source_id`, `sub1`–`sub5`), then (appended for the shared
questionnaire) `date_of_birth`, `claim_status`, `accident_circumstance`,
`accident_details`, `injured`, `attorney_answer`, `attorney_search_intent`,
`potential_legal_candidate`, `qualification_version`.

* **Header row**: row 1 holds the column names. Data is written by column
  position, so never insert, delete or reorder columns; renaming headers
  changes nothing but stops the automatic header recovery below. Before each
  row is added, the function checks row 1: an empty row 1 gets the full
  header; when new columns were added to `COLUMNS` (always at the end) or a
  header cell is blank, it fills in only those blank cells, and only if every
  filled header cell matches the expected name in its column (case and
  spaces ignored). If any filled cell doesn't match (renamed, moved or extra
  column), it writes nothing to row 1 and logs `sheet_header` with
  `header_mismatch:<columns>`. It never overwrites a filled cell or touches
  lead rows, and a failed header check never stops a lead from being stored.
* **Access**: sign in to the Google account that owns the sheet. Only that
  account and the service account should have access. Turn on 2-Step
  Verification. Never share by link. Sheets keeps an edit history (File →
  Version history).
* **Export as CSV**: open the sheet → File → Download → Comma-separated values
  (.csv). Or, signed in, open
  `https://docs.google.com/spreadsheets/d/<ID>/export?format=csv` (downloads
  the first tab). Store downloaded CSVs encrypted or delete them after use:
  they contain personal and injury-related information.
* **Test rows**: `test_lead` is `TEST` for submissions made with `?test=1`;
  filter them out (Data → Create a filter) before exporting.
* **Deletion requests / retention**: find the row by phone or email and delete
  it; rows past `delete_after` should be deleted on a regular schedule.

## Netlify environment variables

| Variable | Needed for | Today |
|---|---|---|
| `CLAIM_INQUIRY_COLLECTION` | `enabled` = store real inquiries on crash2claim.com (collection gate 2; kill switch) | **set at launch** |
| `CLAIM_LEADS_SHEET_ID` | private inquiry sheet (new, separate sheet) | **set at launch** |
| `CLAIM_LIVE_DELIVERY` | `enabled` = allow third-party distribution (distribution gate 1) | unset |
| `GOOGLE_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY` | already set for /apply | set |
| `CLAIM_RETENTION_DAYS` | retention period for `delete_after` | default 730 |
| per-advertiser `…_URL`, `…_TOKEN`, `…_SECRET` | delivery | none |

## Test results

`node tests/claim-calculator.test.js`: **27/27 passed**. They cover:
* question order and titles; every consent version is first-party with the
  opt-out and rates disclosures, and only the live version is approved
* only crash2claim.com stores (previews dry-run even with the site's env
  vars); no IP address or browser data in records
* a new sheet gets its header row once; rows are written RAW, never as
  formulas
* shipped-config safety (no active real campaign, no approvals, no credential
  values) and engine rules
* dry run on previews, `collection_disabled` on production, and that the form
  isn't blocked when nothing matches
* collection gates, contact and consent validation, honeypot and timing, origin
  checks and rate limits
* with collection switched on in-test: one record holding answers, contact and
  consent evidence; nothing distributed; idempotency, duplicates (also
  across server instances via the sheet) and retry after a storage failure
* no personal data in logs, every distribution gate, field mapping, the
  adapters and webhook HMAC

The existing suites still pass: estimate-feedback 11, lead-capture 15, offers
14, pricing 33, video-structured-data 17.

Browser walkthrough (Playwright, iPhone 13 and 1280px desktop, local Netlify
stand-in):
* progress reads Step 1–8 of 8 (13% → 100%) and the headline is personalized
  ("Explore your settlement potential, John.")
* the final screen has only phone and email
* answers that match no campaign (represented, >2 years, no injuries) still
  reach the final screen
* Back keeps answers, and empty names are blocked with inline errors
* no personal data, answers or `claim_*` events in `dataLayer`, no request to
  Google on this page (GTM stays off on intake pages), and no console errors

## Production readiness and outstanding legal review

Ready:
* **Privacy Policy** (`/privacy`, effective 2026-08-12) already covers this
  questionnaire: accident details, injuries and treatment, name, phone,
  email, consent records (text, date and time), campaign attribution,
  sensitive information (section 9), rights requests at
  privacy@crash2claim.com, SMS consent records (section 15). The site loads no
  cookies or ad tags, and records don't store IP or browser data, matching
  sections 4–5.
* **Consent**: unchecked box, first-party only, opt-out (STOP/HELP), rates,
  frequency and "not a condition of purchase"; exact text, version and
  timestamp stored with every inquiry; links to Privacy Policy and Terms.
* **Storage and access**: one private Google Sheet, written server-side by
  the existing service account; nothing personal in logs, analytics or the
  browser; previews can't store; kill switch; RAW writes.
* **Distribution**: off. No campaign is live and the consent doesn't cover
  attorney sharing.

Still needs attorney review (not blocking collection by the owner's decision,
but should be done promptly):

0. **v3 means no outbound contact.** Inquiries recorded under
   `claim-consent-v3` did **not** agree to calls or texts from Crash2Claim.
   Don't call or text them (check `consent_version` per row); v2 rows keep
   their v2 consent. Privacy Policy section 15 was updated (2026-12-18) for
   the inbound-call model: no outbound calls or texts under this service.
1. **Consent wording** (`claim-consent-v2`, and `claim-consent-v3`): TCPA and state mini-TCPA rules
   (e.g. FL, OK, MD, WA), quiet hours, frequency, and STOP/HELP handling on
   whatever number sends texts. Until an automated version is approved, all
   follow-up calls and texts must be **manual** (no autodialer, automated
   texts or prerecorded voice).
2. **Privacy Policy section 8** says qualifying information may be sold or
   shared with attorneys and lead buyers. That is broader than today's
   first-party consent. Before any sale or sharing: an attorney-sharing
   consent naming the recipient, and a "Do Not Sell or Share" mechanism where
   state law requires it.
3. **Section 11 (retention)** is general; records carry `delete_after`
   (`CLAIM_RETENTION_DAYS`, default 730 days). Confirm the period and a
   monthly deletion routine for rows past `delete_after` and for consumer
   requests.
4. **Health-adjacent data**: treatment answers may be consumer health data
   (e.g. Washington's My Health My Data Act, which needs its own consumer
   health data privacy policy). Confirm.
5. **Headline copy**: "Explore your settlement potential" and "potential
   compensation" under attorney advertising and consumer protection rules.
6. **Terms of Use**: confirm they cover the Claim Calculator.
7. **Already represented**: people who already have an attorney now get tier
   3 (no form, nothing collected).
8. **Before any distribution** (separate approval): attorney-sharing consent,
   persistent store, advertiser contracts, attorney advertising and referral
   rules per state.
9. **TrustedForm** (off) and **analytics forwarding** (`forwardClaimEvents`,
   off): decide later.
