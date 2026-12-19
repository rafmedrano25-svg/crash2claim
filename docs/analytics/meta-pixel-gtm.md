# Meta Pixel in GTM (GTM-KKBLNW5L): final setup

The site never loads the Pixel itself. GTM loads only after consent and never on
`/apply`, `/tools/claim-calculator` or `/legal-options`. The Pixel fires only on
`c2c_marketing_ready`, which the site pushes after the visitor accepts **Marketing** cookies.

## 1. Variables
Keep the existing `C2C DLV - c2c_intake_page` (Data Layer Variable `c2c_intake_page`) and the
built-in `Page Path`. Nothing new is needed.

## 2. Trigger: `C2C - Marketing ready`
- Type: **Custom Event**
- Event name: `c2c_marketing_ready` (not a regex)
- This trigger fires on: **Some Custom Events**
  - `{{C2C DLV - c2c_intake_page}}` **equals** `false`
  - `{{Page Path}}` **does not match RegEx** `^/(apply|tools/claim-calculator|legal-options)(\.html|/.*)?$`

## 3. Tag: your existing Meta Pixel tag (Meta template)
- Pixel ID: `1516189637105650`
- Event: standard event **PageView**. No object properties and no custom parameters.
- Advanced Matching: **off**
- Disable automatic configuration: **on**
- Disable History / pushState tracking: **on**
- Enhanced Ecommerce / dataLayer ecommerce: **off**
- Consent granted (GDPR) field, if your version of the template has one: **true**. The tag only runs after consent.
- Conversions API / server events: **off**
- Advanced Settings → Tag firing options: **Once per page**
- Advanced Settings → Consent Settings: **Require additional consent for tag to fire** → `ad_storage`, `ad_user_data`
- Triggering: **only** `C2C - Marketing ready`. Remove All Pages, Initialization, Consent Initialization,
  history-change and any other triggers from this tag.
- Do not add any other Meta tags or events (no Lead, SubmitApplication, Contact, ViewContent and so on).

## 4. Leave unchanged
- `C2C - Google tag` and `C2C - GA4 event`, with their `analytics_storage` consent requirement and intake exclusions.
- Do not add Custom HTML tags. The site's `gtm.allowlist` / `gtm.blocklist` block them anyway.
- Do not add a CMP or consent-mode template. The site sends the consent default and updates itself.

## 5. Test in Preview (Tag Assistant), then publish
1. Open `https://crash2claim.com/stories` in Preview mode. The banner shows. Choose **Accept all**.
   - Consent tab: `ad_storage`, `ad_user_data`, `ad_personalization` and `analytics_storage` are **Granted**.
   - Event `c2c_marketing_ready`: **Meta Pixel — Fired** once. Not "Blocked".
   - Meta Pixel Helper or Events Manager Test Events: a single PageView with no advanced matching.
2. **Cookie settings** → untick Marketing → **Save choices**. The ad types are **Denied**, and reloading shows no
   `c2c_marketing_ready` and no Pixel.
3. Choose analytics only: GA4 fires and the Pixel doesn't. Choose marketing only: the Pixel fires and GA4 doesn't (blocked).
4. `/apply`, `/tools/claim-calculator`, `/legal-options`: GTM does not load at all.
5. `/stories?q=test` and `/tools/repair-estimator` after an estimate (URL has `#...`): no `c2c_marketing_ready`.
6. Publish the container.
