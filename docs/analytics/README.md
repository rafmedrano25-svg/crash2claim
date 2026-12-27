# Crash2Claim analytics: Google Tag Manager + GA4

| | |
|---|---|
| GTM container | `GTM-KKBLNW5L` (`site.config.js` → `analytics.gtmId`) |
| GA4 measurement ID | `G-WN35YGRGPP` (configured **inside GTM only**) |
| Site code | `analytics.js` (consent, allowlist, GTM loader, events) |
| Container file to import | `docs/analytics/gtm-container.json` (regenerate: `node tools/make-gtm-container.js`) |
| Tests | `tests/analytics.test.js` |

## How it works

1. Every page loads `site.config.js` and `analytics.js` once, from the shared template (`tools/build.js`); `/apply` loads them directly. There is no GTM snippet in any HTML file and no `gtag.js`.
2. Before anything else, `analytics.js` pushes to `dataLayer`:
   - **Page context.** `c2c_page_location` and `c2c_page_referrer` are cleaned URLs:
     - the query string keeps only `utm_*` and `gclid`;
     - search terms, `#fragments` and every other parameter are removed;
     - a referrer from another site is reduced to its origin.
     
     The context also includes `c2c_page_type` and `c2c_intake_page`.
   - **Consent Mode v2 defaults:** everything `denied` except `security_storage`.
   - **`gtm.blocklist`** (`analytics.gtmBlocklist`): custom HTML, custom JavaScript, non-Google tags and pixels, and JavaScript and DOM variables can never run, whatever is added to the container later. It also blocks the Google tag's own Enhanced Measurement (`ogt_auto_events`) and automatic user-provided data detection (`ogt_1p_data_v2`), as a backup to the GA4 Admin settings below, which must stay off.
3. **Consent is opt-in.** A banner offers **Accept** and **Decline** with equal weight. **Cookie settings** in the footer reopens it.
   - The choice is stored in `localStorage` (`c2c_consent`, versioned by `analytics.consentVersion`).
   - Accepting sends `consent update analytics_storage: granted` and only then loads GTM. Ad consent stays `denied`.
   - With no choice made, after Decline, or when the browser sends a Global Privacy Control signal (with no stored choice), **GTM is never loaded**: no request goes to Google at all.
   - Declining also deletes existing `_ga*` cookies.
4. **Intake pages** (`analytics.intakePaths`, currently `/apply` and `/tools/claim-calculator`): GTM never loads while `gtmOnIntakePages` is `false`. Their events (`application_start`, `application_submit_success`) stay in that page's own `dataLayer` until you decide to enable it (see "Enabling /apply" below).
5. **Hosts:** GTM loads only on `crash2claim.com` / `www.crash2claim.com`. Deploy previews and local copies send nothing, unless the URL has `?gtm_debug=` (added by GTM Preview) or `?c2c_gtm=1`.
6. **Duplicate guard:** GTM is injected at most once per page, and never if the same container is already present.
7. **Allowlist:** `C2C_TRACK` sends only events listed in `EVENTS`, and only parameters listed in `PARAMS`. Each value must be:
   - a short slug,
   - a path,
   - an integer from 0 to 10,000, or
   - a boolean.
   
   Anything that looks like an email or phone number is dropped. Every allowlisted parameter that an event doesn't use is reset to `undefined`, so GTM never carries a value over from an earlier event.

## Tracking audit

✅ = measured; ⏸ = implemented and firing in the dataLayer but not sent (see note); ❌ = not possible yet.

### General website
| Requirement | Event(s) | Parameters | Status |
|---|---|---|---|
| Page views | GA4 `page_view` from the Google tag | `page_location` (cleaned), `page_referrer` (cleaned), `page_type` | ✅ |
| Homepage hero clicks | `hero_cta_click` | `cta` (`watch_stories`, `share_story`; the Share Your Story button also sends `share_story_click`), `placement` | ✅ |
| Navigation clicks | `navigation_click` (**new**) | `nav_item` (e.g. `/tools/repair-estimator`), `placement` (`header`/`footer`) | ✅ |
| Story views | `story_page_view`, `story_card_click` | `story` (slug), `status`, `placement` | ✅ |
| Video engagement | `video_start`, `video_progress` (25/50/75), `video_complete` | `story`, `percent` | ✅ |
| Resource clicks | `resource_click`, `topic_click`, `legal_resource_view`, `insurance_resource_view` | `resource`, `topic`, `placement` | ✅ |
| Social outbound clicks | `social_click` (Follow Us **and now the footer icons**) | `network`, `placement` | ✅ |
| Share Your Story clicks | `share_story_click` | `placement` | ✅ |
| Story library filters | `category_filter_select` | `topic` | ✅ |

### Repair Calculator (`/tools/repair-estimator`)
| Requirement | Event(s) | Parameters | Status |
|---|---|---|---|
| Starts | `estimator_view`, `estimator_start` | n/a | ✅ |
| Step completions | `estimator_vehicle_type`, `estimator_step_complete` (`step`: `vehicle`, `damage`) | `step`, `vehicle_type` | ✅ |
| Completed estimates | `estimate_completed`, `estimator_result_view` | `vehicle_type`, `damage_type`, `zone_count`, `damage_bucket` (a coarse range such as `1k_5k`, never an amount), `confidence`, `pricing_status`, `traffic_source` | ✅ |
| Sponsored offer impressions | `monetization_section_viewed`, `offer_category_impression`, `advertiser_impression` | `categories`, `category`, `advertiser_id`, `campaign_id`, `position`, `sample` | ✅ (offers appear only when advertisers are live) |
| Outbound advertiser clicks | `advertiser_click`, `advertiser_call_clicked`, `repair_shop_click`, `vehicle_buyout_click`, `auto_insurance_click` | same as impressions | ✅ |
| Advertiser placement performance | impressions vs clicks by `advertiser_id`, `campaign_id`, `category`, `position` | | ✅ (needs those custom dimensions in GA4) |

Make, model, year, ZIP code and dollar amounts are never sent.

### Free Claim Calculator
⏸ **Not on the live website yet; built separately (PR #14, `/tools/claim-calculator`).** It collects names, phone, email, and accident, treatment and attorney-representation answers, so it is handled as an intake page:
- `/tools/claim-calculator` is in `analytics.intakePaths`: GTM never loads there, with or without consent, and both GTM triggers exclude that path too.
- Its `claim_*` events (`claim_calculator_start`, `claim_step_completed`, `claim_questionnaire_completed`, `claim_contact_form_view`, `claim_lead_submitted`, `claim_lead_accepted`, `claim_lead_rejected`) are **not allowlisted** and are dropped before the `dataLayer`. If they are ever allowlisted, they still stay out of the `dataLayer` until `analytics.forwardClaimEvents` (PR #14's own switch) is `true`.
- Lead details never reach GA4 by any route: no event carries a name, contact detail, answer, `step_id` or rejection reason (tested).
- Links to the calculator from other pages are counted as `navigation_click` (`nav_item: /tools/claim-calculator`), which carries no lead information.
- **Merging PR #14 after this one:** keep this version of `analytics.js` (PR #14's edit only changed the old gtag/fbq forwarding, which no longer exists). Keep both `analytics` keys in `site.config.js` (PR #14's `forwardClaimEvents: false` is compatible). Rebuild with `node tools/build.js` and run all tests.

Older, unused code:
- The old case-evaluation funnel code (`app.js`, `config.js`, `qualification.js`, `payload.js`) is in the repository, but no page loads it.
- The lead form (`leads/lead-form.js`, events `lead_form_open`, `lead_submit_attempt`, `lead_submit_success`) is also not on any page.
- These older lead-form events are allowlisted but carry only business categories and counts. Attach analytics to any page that uses them only after the same intake-page review as `/apply`.
- **Attorney connection CTA clicks:** these use `commercial_cta_click` (`partner: legal`, `placement`). The legal partner CTA is currently disabled (`partners.config.js`), so nothing shows until it is turned on.

### Story applications (`/apply`)
| Requirement | Event | Status |
|---|---|---|
| Application starts | `application_start` (first click on **Start Your Application**) | ⏸ dataLayer only (GTM is off on `/apply`) |
| Successful submissions | `application_submit_success`: only when the server accepted a **new** application. Not counted for a duplicate, a failed U.S. verification, test mode (`?test=1`), or a failed send | ⏸ dataLayer only |
| Interest from other pages | `share_story_click` (every link to `/apply`, with `placement`) | ✅ |

No answer, name, contact detail, reference ID or step content is ever attached to these events.

### Sensitive-data review
| Risk | Safeguard |
|---|---|
| Names, email, phone, address, form answers, injury or accident details, attorney status, claim values | Event and parameter allowlist in `analytics.js`; the GTM event tag maps only allowlisted parameters; GTM never loads on `/apply` |
| Search terms in URLs (`/stories?q=…`) | Removed from `page_location` and `page_referrer` |
| Repair Calculator state in the URL `#fragment` (vehicle, areas, ZIP) | Fragment removed from `page_location` |
| Ad click IDs other than `gclid` (`fbclid`, `ttclid`, `msclkid`, `subid`), `?test=1` | Removed |
| `utm_*` values containing emails or phone numbers | Removed |
| Search-engine referrer queries | The referrer is reduced to its origin, e.g. `https://www.google.com/` |
| Page titles | Static per page. Story titles contain only the participant's first name and state, which are already public on the page |
| Future GTM tags reading the page (custom HTML/JS, DOM variables) | `gtm.blocklist` on every page |
| Google signals / ad personalization | Turned off in the Google tag settings (and set off in GA4 Admin too: see below) |
| Enhanced Measurement (form interactions, site search, outbound clicks) | Keep it **off** in GA4. Every event comes from the allowlisted dataLayer instead |

## GTM setup

### Option A: import (recommended)
1. In GTM, open **GTM-KKBLNW5L** and create a new **Workspace** (for example "Crash2Claim analytics v1").
2. Go to **Admin → Import Container** and choose `docs/analytics/gtm-container.json`.
3. Choose that new workspace, then **Merge → Rename conflicting tags, triggers, and variables**. Do **not** choose Overwrite. Merging leaves everything already in the container in place. When it was checked on Dec 16, the published container had no tags.
4. Review the preview of what will be added. You should see:
   - 2 tags;
   - 2 triggers;
   - 45 Data Layer Variables, all named `C2C DLV - …`;
   - the built-in **Event** and **Page Path** variables.
5. Test with **Preview** (see Testing), then **Submit → Publish**.

The import file was generated, not exported from GTM. The first version was imported and tested on Dec 16 and needed one fix (see below). If GTM rejects a version, use Option B, which creates the same setup by hand.

### Updating a workspace that already has an import
The Dec 16 evening version adds `/tools/claim-calculator` to both triggers' intake exclusion. Re-import it the same way (steps 1–5 below): the preview should show the **2 triggers modified** and 0 new items.

The first version of the container file (before Dec 16, 12:00) set each variable's **Data Layer Version** as text, so every `C2C DLV` variable failed in Tag Assistant with "Variable returned false due to unknown error during execution". To fix that workspace without creating duplicates:
1. Open the **same workspace** you imported into. Don't create a new one.
2. Go to **Admin → Import Container** and choose the new `gtm-container.json`.
3. Choose **Existing** workspace (that one), then **Merge → Overwrite conflicting tags, triggers, and variables**. Every item keeps its name (`C2C - …`, `C2C DLV - …`), so each one replaces its earlier copy and nothing is duplicated. Items outside these names are left alone.
4. The import preview should show **modified** items (the 45 variables and 2 triggers) and the **Page Path** built-in variable, with **0 new tags**. If it shows new items named `C2C … _1` or similar, cancel the import.
5. Test in **Preview**: Tag Assistant's Console tab should show no variable errors. The Variables tab should show real values, such as `C2C DLV - c2c_page_location` = the page address and `C2C DLV - story` = the story slug on a story card click.

### Option B: manual configuration
**Built-in variables:** enable **Event** and **Page Path**.

**Data Layer Variables** (type *Data Layer Variable*, **Data Layer Version: Version 2**, name exactly as listed):
- `c2c_page_location`
- `c2c_page_referrer`
- `c2c_page_type`
- `c2c_intake_page`
- every event parameter: `story`, `status`, `placement`, `cta`, `topic`, `resource`, `network`, `partner`, `form`, `nav_item`, `percent`, `step`, `vehicle_type`, `from`, `to`, `damage`, `damage_type`, `zone_count`, `unpriced_count`, `damage_bucket`, `confidence`, `pricing_status`, `tier`, `shared`, `major`, `method`, `local`, `result`, `quote_source`, `has_split`, `traffic_source`, `categories`, `category`, `advertiser_id`, `campaign_id`, `position`, `sample`, `source`, `partner_count`, `preview`, `page_type`

Name each one `C2C DLV - <name>`.

**Triggers**
Both triggers use the same three conditions. All three must be true, so a variable that can't be read blocks the tag rather than letting it fire:
- `{{C2C DLV - c2c_intake_page}}` *equals* `false`
- `{{C2C DLV - c2c_page_location}}` *matches RegEx* `^https?://`
- `{{Page Path}}` *does not match RegEx* `^(/apply|/tools/claim-calculator)(\.html)?(/|$)`

1. `C2C - Initialization (not intake pages)`: type **Initialization**, fires on *Some Initialization Events* with the three conditions.
2. `C2C - Allowlisted site events (not intake pages)`: type **Custom Event**.
   - Event name (check *Use regex matching*): copy the pattern from `docs/analytics/gtm-container.json` (`triggerId` 2). It is `^(story_card_click|story_page_view|…)$` and lists every allowlisted event.
   - Conditions: the three above.

**Tags**
1. `C2C - Google tag (GA4)`: type **Google tag**.
   - Tag ID: `G-WN35YGRGPP`.
   - Configuration settings: `send_page_view` = `true`; `page_location` = `{{C2C DLV - c2c_page_location}}`; `page_referrer` = `{{C2C DLV - c2c_page_referrer}}`; `allow_google_signals` = `false`; `allow_ad_personalization_signals` = `false`.
   - Shared event settings: `page_type` = `{{C2C DLV - c2c_page_type}}`.
   - Trigger: trigger 1.
   - Consent settings: **Require additional consent for tag to fire → `analytics_storage`**.
2. `C2C - GA4 event (allowlisted dataLayer events)`: type **Google Analytics: GA4 Event**.
   - Measurement ID: `G-WN35YGRGPP`.
   - Event name: `{{Event}}`.
   - Event parameters: `page_location` and `page_referrer` (as above), plus one row per event parameter listed under the variables, each set to its `{{C2C DLV - …}}`.
   - Trigger: trigger 2.
   - Consent settings: `analytics_storage`.

**Existing container:** if the container already had a GA4 Google tag of its own, pause it or remove it. Otherwise page views are counted twice and get the raw URL.

## GA4 Admin setup (property G-WN35YGRGPP)
1. **Data streams → Web → Enhanced measurement:** leave it **off**. Also leave page changes based on browser history off.
2. **Data collection:** **Google signals off**. Also turn off **Granular location and device data collection** if you don't need city-level data.
3. **Data retention:** 2 months (the default) or 14 months, as your policy requires.
4. **Custom dimensions (event-scoped):** the parameter names must match exactly.
   - Recommended first: `story`, `placement`, `cta`, `topic`, `resource`, `network`, `nav_item`, `partner`, `percent`, `step`, `vehicle_type`, `damage_type`, `damage_bucket`, `confidence`, `category`, `advertiser_id`, `campaign_id`, `position`, `traffic_source`, `page_type`.
   - Add others only as needed (the standard limit is 50).
5. **Key events** (conversions): mark `estimate_completed`, `advertiser_click`, `commercial_cta_click` and `share_story_click` once they first appear. Add `application_submit_success` later, if you enable `/apply`.
6. **Data filters:** add an internal-traffic filter for your own IP, if you like.
7. **Never** enable User-ID or user-provided data collection. Keep all three off: **Data collection → User-provided data collection**, and in **Data streams → Web → Configure tag settings**, **Allow user-provided data capabilities** (with any automatic detection).
8. **Data redaction (Data streams → Web → Redact data):** turn on email redaction and query-parameter redaction for `q, fbclid, sub1, sub2, sub3, sub4, sub5, test, preview, tier, submitted, state, from`. `analytics.js` already strips these from `page_location` (it sets `page_location` / `page_referrer` with `gtag('set', …)`, because the GTM Google tag ignores its own `page_location` field). Redaction is the second line of defense.
9. **Check that Google has applied these settings.** Google serves the Google tag's settings in `https://www.googletagmanager.com/gtag/js?id=G-WN35YGRGPP`. After changing them, that file should show `"vtp_enableScroll":false` (and the other `vtp_enable…` flags false) under `__ogt_auto_events`, and `"vtp_isAutoEnabled":false` / `"vtp_autoEmailEnabled":false` under `__ogt_1p_data_v2`, or those entries should be gone. The site's `gtm.blocklist` blocks both features as a backup, but the Admin settings are the main control.

## Testing
1. **GTM Preview:** open `https://crash2claim.com/?gtm_debug=x` (Tag Assistant adds this for you). Then:
   - accept the banner;
   - confirm the Google tag fires on Initialization;
   - click around and confirm `C2C - GA4 event` fires once per allowlisted event.
   
   On deploy previews, use the same `?gtm_debug=x` or `?c2c_gtm=1`.
2. **GA4 DebugView:** in GTM Preview mode, events show up in GA4 **Admin → DebugView** within seconds. This is the only way to confirm that **GA4 actually received** them. The browser tests only prove that events reach the dataLayer.
3. **Decline path:** open the site in a private window, click **Decline**, and browse. DevTools → Network should show no requests to `googletagmanager.com` or `google-analytics.com`.
4. Run `?c2c_debug=1` on any page to log each event and its parameters to the browser console.

## Enabling `/apply` later
Before setting `gtmOnIntakePages: true`:
- Confirm the container still has only the two `C2C` tags. The `gtm.blocklist` already prevents custom HTML/JS, DOM variables and non-Google tags.
- Decide whether `application_submit_success` should be a key event.
- Update section 5 of the Privacy Policy, which currently says analytics is not used on the application page.
- Have counsel confirm: `/apply` collects injury and treatment information, and TrustedForm runs there.

## Meta Pixel (in GTM only, marketing consent)

See [meta-pixel-gtm.md](meta-pixel-gtm.md) for the GTM setup. Site side (`analytics.js`):
- The banner has two separate opt-in choices, Analytics and Marketing, both off by default (`c2c_consent` = `{ analytics, marketing, version: "2" }`). Global Privacy Control keeps marketing off.
- Marketing accepted: `consent update` grants `ad_storage`, `ad_user_data` and `ad_personalization`, then `{ event: "c2c_marketing_ready" }` is pushed once per page. That event is the Pixel's only trigger. It is pushed only on clean URLs: not on intake pages, not with a `#fragment` or a query other than `utm_*`, `fbclid`, `topic` or `sort`, and not when the same-site referrer is an intake page or unclean (e.g. `/stories?q=`).
- Meta's numeric IDs (16–20 digits) are allowed in `utm_campaign`, `utm_content`, `utm_term` and `sub1–sub3`. Phone numbers have at most 15 digits, so the PII check still blocks them. `sub1–sub5` are allowed query keys, so ads using the standard URL template still get a PageView on clean pages.
- Paid ads link directly into `/apply` and `/tools/claim-calculator`, where the Pixel never loads. See [../attribution.md](../attribution.md) for first-party measurement and the intro-screen PageView evaluation.
- Withdrawal (Cookie settings): the ad types go back to `denied` and `_fbp` / `_fbc` are deleted.
- GTM loads when either choice is accepted. With marketing only, `googtag`, `gaawc` and `gaawe` are added to `gtm.blocklist`, so GA4 cannot run.
- `gtm.allowlist` = `["google", "sandboxedScripts"]`: only Google tag types and sandboxed templates (such as the Meta Pixel template) can run. Without `sandboxedScripts`, GTM blocks every template whenever the blocklist contains `customScripts` or `nonGoogle*`. Custom HTML, custom images and JavaScript/DOM variables stay blocked.
