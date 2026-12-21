# Paid-social attribution (first-party)

Meta ads link straight into the two existing funnels. There is no bridge page and no redirect:

| Campaign | Destination |
|---|---|
| 1: Share Your Story | `https://crash2claim.com/apply` |
| 2: Free Case Evaluator | `https://crash2claim.com/tools/claim-calculator` |

URL parameters, the same for both campaigns:

```
utm_source={{site_source_name}}&utm_medium=paid_social&utm_campaign={{campaign.id}}&utm_content={{ad.id}}&utm_term={{adset.id}}&sub1={{campaign.id}}&sub2={{adset.id}}&sub3={{ad.id}}&sub4={{placement}}&sub5={{site_source_name}}
```

Both funnels are analytics intake pages: GTM, GA4 and the Meta Pixel never load there. All
funnel measurement is first party (`/.netlify/functions/funnel-event` plus the lead Sheets).

## Capture and persistence (`attribution.js`)

- Loaded on every page: the build adds it to every generated page after `analytics.js`, and
  `apply.html` includes it directly.
- Keys: `utm_source, utm_medium, utm_campaign, utm_content, utm_term, sub1–sub5, fbclid, gclid,
  msclkid, ttclid, subid, subid2, campaign_id, source_id`.
- A URL with any of these keys is a new touch: it replaces the stored set (last touch) and
  records `landing_page` (the path only, no query). A URL without them leaves the set unchanged,
  so attribution survives internal navigation, refresh and Back.
- Values: control characters removed, capped at 200 characters, and any value containing `@`
  is dropped.
- Storage: `sessionStorage.c2c_attribution` (this tab and session only, never a cookie).
- Session ID: a random UUID v4 in `sessionStorage.c2c_session_id`. It is first party, is never
  sent to Google or Meta, and ends when the tab closes.

## Join keys

| Key | Where it is stored |
|---|---|
| `session_id` | every funnel event; the evaluator lead row (`session_id`, last column); the story row (`session_id`) |
| `lead_id` | evaluator `C2C-MVA-XXXXXXXX-XXXXXXXX` / story `APP-…`; lead rows and post-submit events |
| `click_id` | `legal_call_initiated` only: a random UUID per dialer click |
| `sub1` / `sub2` / `sub3` | campaign / ad set / ad ID on events and lead rows |
| `sub4` / `sub5` | placement / site source |
| `landing_page` | entry path of the touch |

To join Meta spend to outcomes, use `sub3` (ad ID) plus the date. Meta's export reports spend
by ad ID.

## First-party funnel events

Story (`/apply`): `story_page_viewed`, `story_application_started`, `story_step_completed`
(`step`, `step_id`), `story_application_completed`.

Evaluator: `evaluator_page_viewed`, `evaluator_started`, `evaluator_step_completed` (`step`,
`step_id`), `evaluator_completed` (results shown, any tier), `evaluator_submit_result` (`result`:
accepted, duplicate, validation, consent_required, rate_limited, collection_disabled, error,
network).

Both funnels: `legal_offer_displayed`, `legal_offer_selected` (story "Yes"; evaluator
contact-form submit while a call option is shown), `legal_consent_captured`,
`legal_call_initiated` (dialer opened, with `click_id`), `legal_call_declined`.

Each step is sent once per run. A refresh starts a new run, so count distinct
`session_id + step_id` for each step. No answer, tier, qualification status, injury,
treatment, attorney or contact data is ever recorded in an event. `step_id` is the name of the
question, never its answer.

**Privacy choices:** the measurement events (`*_page_viewed`, `evaluator_started`, `*_step_completed`,
`evaluator_completed`, `evaluator_submit_result`) are not sent when the visitor declined analytics
in the cookie banner, or sends Global Privacy Control without having allowed analytics. This
follows the Privacy Policy ("analytics stays off unless you allow it"). Lead submissions, consent
records, legal offer and call events, and the existing story started/completed events behave as
before. Attribution and the session ID are still kept with a lead, so a lead and its call can be
attributed. Counts from step events are therefore a floor: visitors with Decline or GPC are not
included, and their leads still appear in the lead Sheets.

**Where step events are stored:** in a Google Sheet only when the steps Sheet and its own service
account are both configured:

| Netlify variable | Value |
|---|---|
| `FUNNEL_STEPS_SHEET_ID` | ID of a new, empty Google Sheet |
| `FUNNEL_STEPS_SERVICE_ACCOUNT_EMAIL` | a service account used for nothing else, ideally in a separate Google Cloud project |
| `FUNNEL_STEPS_SERVICE_ACCOUNT_PRIVATE_KEY` | its private key |

Share the Sheet with that account (Editor). Otherwise step events go only to the Netlify function
log, which is kept for a short time. Why a separate account: Google Sheets allows 60 read and 60
write requests per minute per account (300 per project). The shared account
(`GOOGLE_SERVICE_ACCOUNT_*`) also stores story applications, evaluator leads and consent records.
Step traffic must never use up its quota and make a lead submission fail. A Sheet holds 10M
cells, about 270,000 rows at 37 columns, so archive it monthly once paid traffic grows. Each
warm function instance caches the tab name and the header check for 10 minutes, so a typical
event write costs one Sheets request.

## Metric definitions

| Metric | Definition |
|---|---|
| Paid landing page visits | `*_page_viewed` events with `utm_medium=paid_social` (excludes Decline/GPC visitors; compare with Meta's link clicks) |
| Unique sessions | distinct `session_id` on those events |
| Questionnaire starts | `story_application_started` / `evaluator_started` (distinct sessions) |
| Abandonment | starts without `story_application_completed` / `evaluator_completed`; the last `step_id` reached shows where |
| Completed submissions | story rows; evaluator `evaluator_submit_result = accepted` or rows in the leads Sheet |
| Qualified leads | from the lead Sheets only (`potential_legal_candidate`, `commercial_eligibility`), never from events |
| Attorney connection selections | `legal_offer_selected` |
| Click-to-call initiations | `legal_call_initiated` |
| Calls (future) | Retreaver call records, joined as described below |

## Retreaver readiness (not integrated)

`C2C_LEGAL_CALL.callTags(opts, clickId)` builds the tag set a future Retreaver number pool
would receive: `session_id, lead_id, click_id, funnel, utm_*, sub1–sub5`. These are IDs only.
`resolveNumber()` still returns the current static Google Voice number, so routing is unchanged.
When Retreaver is approved, pass these tags to its JS number insertion, and join
call records back on `click_id`, falling back to `session_id`, then `sub3` and time.

## Intro-screen Meta PageView: evaluation (NOT implemented)

**Question:** can the first screen of `/apply` ("Let's Begin") or `/tools/claim-calculator`
(the `landing` screen) send a privacy-compliant Meta PageView?

**What would technically be safe:** the URL on the intro screen carries only Meta's own IDs,
placement and source, and no answers have been given yet. A PageView sent at that moment would
contain nothing a person entered.

**Why it is not safe to do now:**
1. **No consent mechanism on these pages.** Intake pages show no banner and never load GTM. The
   Pixel fires only after marketing consent is granted. Adding it here would require a consent
   prompt on the funnel (a design and consent change), or firing without consent. Firing without
   consent is not acceptable.
2. **Same document as the questionnaire.** Both funnels are single-page flows. Once
   `fbevents.js` loads, it stays in the page while the person answers injury, treatment and
   attorney questions, and the evaluator changes history state between screens. Every
   safeguard, including pushState tracking off and no automatic events, would then have to hold
   on the sensitive pages themselves. Today they are protected structurally, because the Pixel
   is never loaded there.
3. **The page itself is health related.** The page title and path ("Free Case Evaluator: Could
   You Be Entitled to Compensation?", `/tools/claim-calculator`, `/apply`) describe an injury
   claim. Meta may classify the site or its events under health and wellness restrictions, which
   can limit or block the event anyway, and the Business Tools Terms forbid sending data that
   implies a health condition.
4. **The Pixel would set `_fbp`** on the first visit to a sensitive funnel, linking the person
   to an injury-claim journey in Meta's systems.

**Conclusion:** not recommended. It could be done only with a consent prompt on the intake
pages, the Pixel removed or unloaded before step 1, and counsel sign-off. That requires a design
and consent change, which needs separate approval.

**Recommended optimization strategy instead:**
- Run Traffic campaigns optimized for **link clicks**. Landing page view optimization needs the
  Pixel on the landing page, so it is not available. Use broad audiences, with no custom
  conversions and no Pixel events tied to the funnels.
- Optimize **offline, first party**: export Meta spend by ad ID each day, then join it to funnel
  events and lead Sheets on `sub3`. Compare cost per start, cost per completed submission,
  cost per qualified lead (from the Sheets) and cost per `legal_call_initiated`, later
  per Retreaver call. Move budget and pause ads by hand on those numbers.
- Optional, low risk: keep the existing consent-gated Pixel PageView on the clean
  non-funnel pages (stories, resources) for retargeting audiences built from page visits only.
  This already works with numeric Meta IDs.
- Do not send any conversion event (Lead, Contact, CompleteRegistration) or Conversions API
  data for these funnels.
