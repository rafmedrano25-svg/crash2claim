# Claim Calculator: MVA lead qualification funnel

Page: `/tools/claim-calculator` (`tools/claim-calculator.html`).
Status: **preview only. Live lead delivery is off** and can't switch on by
accident: see [Delivery gates](#delivery-gates).

Crash2Claim is not a law firm. The tool doesn't value claims or tell anyone
whether they have a case. It finds out whether a participating advertiser
(attorney) is available for an accident and, if so, lets the person ask that
named attorney to review it.

## Files

| File | Runs in | What it is |
|---|---|---|
| `tools/claim-calculator.html` | browser | Page, SEO metadata, static landing screen |
| `claim/claim.config.js` | both | Questions, answer values, states, TrustedForm switch. **No advertiser rules.** |
| `claim/app.js` | browser | Screens, navigation, contact form, analytics events |
| `claim/claim.css` | browser | Styles (`cc-` prefix, site tokens) |
| `netlify/functions/claim-match.js` | server | Is an advertiser available? (before contact details) |
| `netlify/functions/claim-submit.js` | server | Validates and records the lead, then delivers it (dry run today) |
| `netlify/functions/_claim/campaigns.js` | server | **Advertiser campaigns: the file to edit** |
| `netlify/functions/_claim/engine.js` | server | Qualification engine (pure functions) |
| `netlify/functions/_claim/consent.js` | server | Versioned consent wording |
| `netlify/functions/_claim/delivery.js` | server | Delivery gates, field mapping, HTTP POST / webhook adapters |
| `netlify/functions/_claim/store.js` | server | Idempotency, duplicates, caps, delivery log |
| `netlify/functions/_claim/records.js` | server | Lead records in Google Sheets (consent evidence) |
| `tests/claim-calculator.test.js` | CI | 25 tests (run by `.github/workflows/tests.yml`) |

`netlify.toml` already blocks `/netlify/*` from being served, so advertiser rules,
payouts and endpoints never reach the browser. This system is separate from the
Repair Calculator's click-out advertisers (`_offers/`) and shares nothing with them.

Site changes outside the funnel: "Claim Calculator" in the header (desktop and
menu) and footer, sitemap entry (`tools/build.js`), the header now switches to
the menu below 1024px (was 768px) because five links don't fit on tablets, and
`analytics.js` keeps `claim_*` events out of ad platforms (see Analytics).

## Consumer flow

1. **Landing**: "Every accident has a story. What's your next step?" with
   **Check My Claim**.
2. **Six questions**, one per screen. Single-choice answers advance on tap. The
   state is a searchable dropdown (50 states + DC) with **Continue**. The progress
   bar reads Step *n* of 7. The on-screen back arrow and the phone's Back button
   both step back, keeping earlier answers.
3. **Availability check** (`claim-match`), shown as "Checking for participating
   attorneys…".
4. **Available** → **Connect with an attorney**. The recipient is named before
   any field. First name, last name and phone are required. Email is optional.
   (An exact accident date appears only if the campaign asks for it.) An
   unchecked consent box contains the recipient's name, followed by Privacy
   Policy and Terms links. **Request My Case Review**.
   **Not available** → a neutral message. It never says the person has no case:
   "We can't currently connect you with a participating attorney… This isn't a
   judgment about your accident or whether you may have a claim." People who
   already have an attorney are told their attorney is the best person to ask.
5. **Confirmation**: "Your request has been received." No promises of
   representation, money or response time. Links to stories and legal resources.

## Qualification engine

`engine.js` runs only on the server, twice: in `claim-match` (before contact
details are asked for) and again in `claim-submit` (the advertiser must still be
available, so nobody can submit to a campaign they didn't qualify for).

A campaign is eligible when **all** of these hold. A missing or empty list
means "any".

| Rule | Field | Values |
|---|---|---|
| Active | `active: true` | |
| Demo | `demo: true` campaigns match only on deploy previews and localhost | |
| Recipient | `advertiser.name` set (it goes into the consent text) | |
| State | `rules.states`, `rules.excludeStates` | `FL`, `DC`, … |
| Accident age | `rules.accidentAges` | `under_30d 1_3m 3_6m 6_12m 1_2y over_2y` |
| Fault | `rules.fault` | `no yes partial unsure` |
| Treatment | `rules.treatment` | `hospital urgent_care doctor none_yet no_injury` |
| Represented | `rules.represented` | `no yes` |
| Accident type | `rules.accidentTypes` | `rear_end intersection head_on sideswipe rideshare truck motorcycle pedestrian other` |
| Caps | `caps.daily`, `caps.monthly` (accepted leads) | number or null |

Eligible campaigns are tried by `priority`, highest first (ties keep file
order). The page learns only `matchKey`, the recipient's name and privacy URL,
the consent text and version, and whether an exact date is needed. It never
learns why something didn't match.

`requireAccidentDate: true` adds an "Accident date" field on the contact
screen, checked server-side against the chosen range.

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
    accidentAges: ["under_30d", "1_3m", "3_6m", "6_12m"],
    fault: ["no", "partial"],
    treatment: ["hospital", "urgent_care", "doctor"],
    represented: ["no"],
    accidentTypes: [],                    // any
  },
  requireAccidentDate: false,
  caps: { daily: 25, monthly: 400 },
  duplicateWindowDays: 45,
  consentVersion: "claim-consent-v1-draft",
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
answers.accidentAge  answers.state  answers.fault  answers.treatment
answers.represented  answers.accidentType  answers.accidentDate
consent.text  consent.version  consent.timestamp  consent.receivedAt  consent.recipient
consent.pageUrl  consent.ip  consent.userAgent  consent.trustedformCertUrl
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

This is what `example-direct-post`'s field map produces. It was generated by
`delivery.mapFields` from the shipped config; the names and number are fake.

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
  "matchKey": "demo-preview-mva",
  "answers": { "accidentAge": "3_6m", "state": "FL", "fault": "no", "treatment": "hospital", "represented": "no", "accidentType": "rear_end" },
  "accidentDate": "",
  "contact": { "firstName": "Testy", "lastName": "Synthetic", "phone": "3055550123", "email": "synthetic@example.com" },
  "consent": { "agreed": true, "version": "claim-consent-v1-draft", "text": "<exact text from claim-match>", "checkedAt": "2026-12-16T15:03:58.112Z" },
  "pageUrl": "https://deploy-preview-14--crash2claim.netlify.app/tools/claim-calculator?utm_source=test",
  "referrer": "",
  "attribution": { "utm_source": "test" },
  "trustedformCertUrl": "",
  "test": false,
  "elapsedMs": 31250,
  "company": ""
}
```

Response: `{ "status": "accepted", "leadId": "C2C-MVA-…", "dryRun": true }`. Status
can also be `duplicate`, `rejected`, `unavailable` (409) or `error` (502).

## Consent configuration

`netlify/functions/_claim/consent.js` holds versioned wording. The server
renders it with the recipient's name, sends it to the page, and on submission
requires the page to send back **exactly** that text and version. The stored
record keeps that exact text.

* **Change wording**: add a new version (for example `claim-consent-v2`), point
  the campaigns at it and keep the old one. Never edit a version that was used.
* `approved: false` on every version today. No lead can be transmitted under an
  unapproved version.
* `covers` documents what the wording allows. v1-draft covers sharing with the
  named recipient and that recipient contacting the person about their own
  request. It does **not** cover autodialed or prerecorded calls, marketing texts
  or other regulated communications. Those need separately reviewed wording
  and a separate, optional checkbox before use.

Evidence recorded per lead (`records.js` columns): exact consent text, version,
checkbox time (browser) and receipt time (server), recipient, submission URL,
lead ID, IP, user agent, referrer, TrustedForm certificate (if enabled), and
attribution.

**TrustedForm** is already used on `/apply`. Here it's off
(`claim.config.js → trustedForm.enabled: false`). Turned on, the page loads the
Certify script on the contact screen and the server records the certificate URL.
No new paid service is added. Turn it on only if it's covered by the existing
account.

## Delivery gates

`delivery.liveGates()` must return an empty list before **any** byte is sent to an
advertiser. Otherwise the payload is built (so the mapping is exercised) and
logged as a dry run. All of these are required:

1. `CLAIM_LIVE_DELIVERY=enabled` in Netlify's environment (unset today)
2. The request came to `crash2claim.com` (never a deploy preview or localhost)
3. The campaign isn't `demo` and has `deliveryApproved: true`
4. The consent version has `approved: true`
5. A **persistent** store is plugged in (`store.js`; the built-in memory store
   isn't persistent, so this blocks today)
6. Lead records are configured (`CLAIM_LEADS_SHEET_ID`)
7. Not a test lead (`?test=1`)
8. A delivery method and an https URL

The shipped config has one active campaign, the preview-only demo with
`method: "none"`. Production therefore shows the neutral "can't connect you"
message to everyone until a real campaign is added.

## Security, abuse and privacy

* Server-side validation of every answer, name, phone (US, valid area code and
  exchange), email, date and consent field. Body size limits.
* Origin check (crash2claim.com, Netlify previews, localhost only).
* Rate limits per IP: 30 availability checks and 5 submissions per 10 minutes.
* Bots: hidden honeypot field, plus a minimum of 5 seconds from **Check My
  Claim** to submit. Bots get a fake success and nothing is stored.
* Idempotency: the page makes one `submissionId` per contact form. The lead ID
  is derived from it, so retries and double taps return the same lead and
  nothing is sent twice.
* Duplicates: the same phone to the same advertiser within `duplicateWindowDays`
  (default 30) isn't sent again. Only a SHA-256 fingerprint is kept, not the
  number.
* Logs (`[claim-submit] {...}`) hold lead ID, campaign, mode, status and gate
  reasons only, never names, phone numbers, emails or answers. This is enforced
  by a test.
* Nothing personal is stored on deploy previews unless `CLAIM_LEADS_SHEET_ID` is
  set there. Memory state expires: results after 24h, fingerprints after 180 days.
* Retention: each lead row gets `delete_after` (`CLAIM_RETENTION_DAYS`, default
  730, **pending legal sign-off**).
* No AI APIs, no new dependencies, no new paid services. Netlify Functions and
  the existing Google service account only.

**Caps, duplicates and idempotency are per function instance until a persistent
store is added.** That's fine for previews and is the reason for gate 5. The
recommended store is Netlify Blobs, included with Netlify (needs approval and
the `@netlify/blobs` package). Implement the interface at the top of `store.js`
and call `setStore()`.

## Analytics and attribution

Events (`window.C2C_TRACK` → `window.dataLayer`):

| Event | Properties |
|---|---|
| `claim_calculator_start` | – |
| `claim_step_completed` | `step` (1–6), `step_id` (question id, e.g. `fault`; never the answer) |
| `claim_questionnaire_completed` | `steps` |
| `claim_contact_form_view` | – |
| `claim_lead_submitted` | `campaign` (matchKey) |
| `claim_lead_accepted` | `campaign` |
| `claim_lead_rejected` | `reason`: `duplicate`, `unavailable`, `advertiser_rejected`, `validation`, `rate_limited`, `error` |

No names, phone numbers, emails, fault, treatment or other answers are ever
sent (checked in the browser walkthrough). `claim_*` events also stay in
`dataLayer` **only**. `analytics.js` doesn't forward them to GA4, Meta or
Plausible until `site.config.js → analytics.forwardClaimEvents` is `true`.
Review each platform's rules first (Meta restricts legal and health-related
custom events).

Attribution: `attribution.js` (UTMs, `subid`, `subid2`, `gclid`, `fbclid`,
`msclkid`, `ttclid`) plus `campaign_id`, `source_id` and `sub1`–`sub5` from the
landing URL, kept for the session and sent with the lead.

## Netlify environment variables

| Variable | Needed for | Today |
|---|---|---|
| `CLAIM_LIVE_DELIVERY` | `enabled` = allow live delivery (gate 1) | unset |
| `CLAIM_LEADS_SHEET_ID` | lead records sheet (new, separate sheet) | unset |
| `GOOGLE_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY` | already set for /apply | set |
| `CLAIM_RETENTION_DAYS` | retention period for `delete_after` | default 730 |
| per-advertiser `…_URL`, `…_TOKEN`, `…_SECRET` | delivery | none |

## Test results

`node tests/claim-calculator.test.js`: **25/25 passed** (engine rules, caps,
priority, demo gating, public match shape, date ranges, shipped-config safety,
match and submit endpoints, dry run with no network, idempotency, duplicates,
honeypot and timing, consent tampering, contact validation, unavailable and
production demo, rate limit, no personal data in logs, every delivery gate,
field mapping, adapter accept/reject/5xx/network, webhook HMAC). The existing
suites still pass: estimate-feedback 11, lead-capture 15, offers 14, pricing
33, video-structured-data 17.

Browser walkthrough (Playwright, iPhone 13 and 1280px desktop, local Netlify
stand-in): full qualified flow to confirmation, duplicate on a second run with
the same phone, the no-match path for an already-represented person, browser
Back keeps answers, app back to the landing screen, all seven events in order,
no personal data or answers in `dataLayer`, no console errors. The Repair
Calculator loads with no errors, and the nav doesn't overflow at 800, 1024 or
1100px.

## Outstanding legal and compliance requirements (before go-live)

1. **Consent wording**: legal review of `claim-consent-v1-draft`, then publish an
   approved version (`approved: true`). Confirm whether "contact me about my
   request" by phone covers each advertiser's intended contact methods (TCPA and
   state mini-TCPA rules, e.g. FL, OK, MD). Any autodialed or prerecorded calls
   or texts need separate, optional consent.
2. **Attorney advertising and referral rules**: review of the funnel copy, the
   "participating attorney" description and each advertiser arrangement under
   the advertising and referral rules of every state in `rules.states`
   (e.g. Florida Bar Rule 4-7, lawyer referral service rules, pay-per-lead vs.
   fee-sharing limits). Advertisers may need state-specific disclaimers.
3. **Privacy Policy and Terms**: add the Claim Calculator (data collected,
   sharing with the named attorney, retention, deletion requests,
   state-privacy-law rights). `/privacy` and `/terms` don't cover it yet.
4. **Health-adjacent data**: treatment answers may be consumer health data under
   laws like Washington's My Health My Data Act. Confirm the consent and
   disclosures cover them, or stop sending treatment to advertisers in those states.
5. **Retention**: confirm `CLAIM_RETENTION_DAYS` and a deletion procedure for
   rows past `delete_after` and for consumer deletion requests.
6. **Persistent store**: approve Netlify Blobs (or an alternative) for
   caps, duplicates and idempotency (gate 5).
7. **Lead records sheet**: create the sheet, share it with the service account
   only, set `CLAIM_LEADS_SHEET_ID` in production.
8. **Advertiser contracts**: written agreement for each advertiser (data use
   limits, no resale, security, deletion), then their real legal name in
   `advertiser.name` and `privacyUrl`.
9. **TrustedForm**: decide whether to enable it here under the existing account.
10. **Analytics**: review GA4 and Meta policies before setting `forwardClaimEvents`.
11. **Bot protection**: if spam appears, consider Cloudflare Turnstile (free, but
    a new service, so it needs approval).

Go-live order: 1–8 → add the campaign with `deliveryApproved: false` → test on
production with `?test=1` (dry run) → set `deliveryApproved: true`, mark the
consent version approved → set `CLAIM_LIVE_DELIVERY=enabled`.
