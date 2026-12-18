# Crash2Claim — Pre-Launch Compliance & Consent Audit

**Status:** Approved on 2026-12-18 with these changes: the Claim Calculator name, hero and counter stay as they are, flagged for advertiser and attorney approval; caps are handled in the advertiser's call-tracking platform; a static tracking number only. See **Implementation status** at the end. Commercial routing stays disabled.
**Prepared:** 2026-12-18. The audit covers production as merged in 701dffe (PR 18).
**Reference site:** AutoAccidentTeam.com (AAT). It was used to compare disclosure placement, consent structure and policy structure. None of its wording was copied. Its practices are treated as industry benchmarks, not as proof of what the law requires.

**This is not legal advice.** Items marked **[LAW]** are tied to a statute, regulation or bar rule, with a cited source. Items marked **[BP]** are industry best practice or risk reduction. Items marked **[VERIFY]** depend on secondary sources that an attorney should confirm against the primary text.

---

## 0. Production verification requested

| Item | Result |
|---|---|
| `CLAIM_INQUIRY_COLLECTION` in Netlify production | **Not verified.** I have no Netlify access because the token request was declined. I did not create a real submission to test it, since that would create a record. |
| Claim Calculator records Sheet | **Not verified**, for the same reason. |
| Commercial routing | **Disabled.** It is blocked by four independent gates: `offerMode: "preview"`, `routingEnabled: false`, the `LEGAL_ROUTING_ENABLED` env var, and the campaign template being paused with approvals false. Production `legal-route` returns `available:false` for all sources. |

**Self-check (about 2 minutes, no credentials shared).** Go to Netlify → Site configuration → Environment variables. Filter to the **Production** context and confirm:

1. `CLAIM_INQUIRY_COLLECTION` = `enabled`. The value must be exactly that word; anything else means collection is off.
2. `CLAIM_LEADS_SHEET_ID`, `GOOGLE_SERVICE_ACCOUNT_EMAIL` and `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY` are all present.
3. The Google Sheet with that ID is shared with the service-account email as **Editor**.
4. Optional: `CLAIM_RETENTION_DAYS` is set. This fills the `delete_after` column. If it is missing, no deletion date is recorded.
5. Optional but recommended: `FUNNEL_EVENTS_SHEET_ID` is set. If it is missing, consent and funnel records exist **only in function logs**, which Netlify does not keep long. See gap G9.

**Behavioral test.** If any gate fails, a Claim Calculator submission on crash2claim.com shows *"We can't accept requests online just yet."* If you test by submitting, use your own details and delete the row afterwards.

---

## 1–3. Gaps, risk levels and recommended corrections

Risk levels: **High** means fix before any commercial launch. **Medium** means fix before launch or at launch. **Low** means it can follow launch.

| # | Gap | Risk | Basis | Recommended correction |
|---|---|---|---|---|
| G1 | **The Privacy Policy and Terms describe the wrong business.** They call Crash2Claim a "commercial lead-generation business" that may *sell or transfer* data to attorneys and lead buyers. That contradicts the inbound-call model and the call page's promise that "we don't send your application or calculator answers to the advertiser." They also list questionnaire fields that are no longer collected, and they omit the editorial program entirely. | High | [LAW] FTC Act §5: a privacy statement that doesn't match actual practice is deceptive in either direction. Representations must be accurate. | Rewrite both documents around the real model (see §5). They should say we **do not sell** form data to advertisers, and that consumers who choose to call reach the advertiser directly. |
| G2 | **No consumer-health-data policy.** Injury status and treatment status are collected. Washington's My Health My Data Act defines health status broadly, requires a **separate** Consumer Health Data Privacy Policy linked from the homepage, and allows a private right of action through the WA Consumer Protection Act. | High (any WA traffic) | [LAW] [RCW 19.373](https://app.leg.wa.gov/RCW/default.aspx?cite=19.373); [WA AG guidance](https://atg.wa.gov/protecting-washingtonians-personal-health-data-and-privacy). Nevada SB 370 is similar [VERIFY]. | Publish a short, separate Consumer Health Data Policy and link it in the footer. Add consent for collecting injury data in the intake flows. Alternatively, exclude WA and NV visitors from injury questions. Simplest option: keep both states off the commercial allowlist and add the policy anyway, because the storytelling form also collects injury narratives. |
| G3 | **TrustedForm session replay runs on the editorial application** and is not disclosed anywhere. It records keystrokes and page interaction through a third party (ActiveProspect). The editorial form has no commercial purpose for it, and its Retain step is tied to a "HOT LEAD" value that the current questions no longer produce. | High | [LAW] Session-replay wiretap claims under California CIPA §631 and the Florida Security of Communications Act are an active litigation area [VERIFY current case law]. FTC Act §5 also applies to undisclosed collection. | **Remove TrustedForm from /apply.** Keep it off the Claim Calculator. Do not add it to any intake form unless that form collects outbound-contact consent that will be shown to a third party, and then disclose it in the form and the Privacy Policy. |
| G4 | **Published stories do not disclose the material connection.** Paid participants receive rewards after publication, but story pages carry no disclosure. | High | [LAW] [16 CFR 255.5](https://www.ecfr.gov/current/title-16/chapter-I/subchapter-B/part-255). Compensation is a material connection, and the disclosure must sit with the endorsement itself ([FTC FAQ](https://www.ftc.gov/business-guidance/resources/ftcs-endorsement-guides-what-people-are-asking)). | Add a byline-level note to every compensated story, for example: *"[First name] received a thank-you payment from Crash2Claim for sharing this story. The payment did not depend on what they said."* Add the same note to any video. Only first names; no amounts. This **does not** change any payment commitment. |
| G5 | **The Claim Calculator name and framing.** The page is called "Claim Calculator" and the headline is "Could You Be Entitled to Compensation?". It shows an animated dollar counter, yet the fine print says the tool "does not calculate what a claim is worth." The counter is labeled "Illustrative," but a big animated dollar figure next to "Calculator" invites people to read it as an estimate. | Medium-High | [LAW] FTC Act §5 (net impression controls; a disclaimer cannot cure a contrary headline claim). If the page is an attorney advertisement, state rules on results and illustrations apply, e.g. ABA Model Rule 7.1 comment and many state variants. [BP] AAT avoids dollar figures and uses outcome disclaimers. | Pick one: **(a)** rename the page "Free Claim Check", keep the URL, and remove the dollar counter or replace it with non-monetary steps; or **(b)** keep the counter but remove "Calculator" from visible copy and add "not an estimate" in the same visual block. **Recommended: (a).** It also simplifies advertiser approval. Have the advertiser approve the headline in writing. |
| G6 | **No joint-advertising or sponsor disclosure.** When an attorney pays for calls, the page is that attorney's advertisement. Many states require the responsible lawyer's name and office location, and some require the ad to be filed. | High (before activation) | [LAW] ABA Model Rule 7.2(d) requires the name and contact information of at least one responsible lawyer. Filing is required in, among others, [Texas](https://www.texasbar.com/Content/NavigationMenu/ForLawyers/MembershipInformation/AdvertisingReview2/TypesOfAds.htm), [Florida](https://www.floridabar.org/the-florida-bar-news/here-are-the-new-advertising-regulations-in-a-nutshell/) and [Nevada](https://www.courtrules.net/nevada/nevada-professional-conduct/rule-7-2a). [BP] AAT names a responsible attorney and keeps a Sponsors page. | Add a campaign field for the responsible attorney (name, firm, city and state), shown on the offer and the call page. Add a `/sponsors` page that lists active advertisers. Make the advertiser responsible, in the contract, for state filing and approval of the page copy. |
| G7 | **Story applicants: contact consent.** Neither editorial agreement covers calls or texts. If the n8n automation or staff text applicants, that relies on implied or transactional consent only. | Medium | [LAW] TCPA (47 U.S.C. §227). Informational texts to someone who gave their number for that purpose are generally permissible. Marketing texts need prior express written consent. | First confirm whether applicants are texted and whether that is automated. If they are, add a separate **editorial-only** contact line (see §4.C), with no marketing and no third parties. |
| G8 | **Claim consent (claim-consent-v2) is first-party only and manual.** That is adequate for staff calling or texting about the inquiry. It does **not** cover automated or AI-voice calls, texts by an autodialer, or passing the number to an advertiser. | Medium | [LAW] TCPA requires prior express written consent for autodialed or artificial-voice marketing. The FCC one-to-one rule was **vacated** ([11th Cir., Jan. 24 2025](https://www.mofo.com/resources/insights/250130-eleventh-circuit-vacates-fcc-s-tcpa-one-to-one-consent-rule)), but the advertiser's counsel should be asked about state mini-TCPAs such as Florida's FTSA and Oklahoma's. The FCC revocation rules (opt-out by any reasonable means) should be honored [VERIFY effective date]. | Keep the current consent. **Do not** use it for automated outreach or sharing. If outbound marketing is added later, add a separate, unchecked, optional consent naming the single advertiser, and log a new consent version. Honor "stop" in any wording. |
| G9 | **Consent records may exist only in logs.** If `FUNNEL_EVENTS_SHEET_ID` is not set, nothing durable records which consent text a consumer saw. There is also no written retention schedule. | Medium | [LAW] The TCPA puts the burden of proving consent on the caller (4-year statute of limitations). [BP] Keep records for at least 5 years. | Set the env var (on approval). Write a retention schedule: claim inquiries 24 months unless the consumer asks for deletion; consent records 5 years; editorial applications not selected 12 months; selected participants per the release. |
| G10 | **FL and NY are not yet excluded** in the campaign template (`excludeStates: []`). | Medium (config) | [LAW] Florida Rule 4-7.22 governs qualifying providers ([Fla. Bar](https://www.floridabar.org/ethics/etad/qualifying-providers-lawyer-referral-services/)). New York lead-generator limits are in [NYSBA Op. 1294](https://nysba.org/ethics-opinion-1294-solicitation-advertisement-lead-generators/). | Set `excludeStates: ["FL","NY"]` in the template **and** add a global server-side denylist, so no campaign can ever route those states. |
| G11 | **Claim and organic sources are client-asserted.** `/legal-options?from=claim` is not checked server-side, so a crafted request could get a tracking number without passing qualification. | Medium | [BP], plus advertiser-contract integrity. | See T1. |
| G12 | **Daily caps are not enforced** (no persistent store). | Low-Medium | [BP] | See T2. |
| G13 | **There is no per-campaign qualification.** Every campaign uses the global rules. | Low | [BP] | See T3. |
| G14 | **No "Do Not Sell or Share" mechanism and no CCPA notice at collection.** The policy says data may be sold. | Medium | [LAW] [CCPA](https://oag.ca.gov/privacy/ccpa) notice at collection; the opt-out link is required if selling or sharing. | Fixing G1 (no sale, no cross-context sharing) removes the link requirement. Still add a "Your Privacy Choices" footer link that honors GPC (already implemented) and a short notice at collection under each form. |
| G15 | **Meta advertising.** There is no pixel today, which is good. Ads that imply someone has a condition or was injured can breach Meta's personal-attributes policy, and sending health data to Meta would violate the FTC Health Breach Notification Rule and WA MHMDA. | Medium | [LAW] FTC Act §5 / HBNR. [BP] Meta advertising policies. | Keep the pixel off intake paths. If Conversions API is added later, send only a non-identifying "Lead" event, with no answers. Ad copy should avoid "you were injured" phrasing. |
| G16 | **Terms gaps.** There is no governing law clause, no editorial program section, no SMS terms, no revocation methods and no sponsor disclosure. | Low-Medium | [BP] AAT uses binding arbitration and a class waiver. That is a legitimate choice but aggressive for a consumer audience. | See §5. Arbitration is a **business decision for your attorney**; I don't recommend adopting it without that review. |
| G17 | **Compensation payment terms are not tied to case outcomes**, which is correct. The advertiser contract must keep it that way. | Medium | [LAW] [ABA Model Rule 7.2(b)](https://www.americanbar.org/groups/professional_responsibility/publications/model_rules_of_professional_conduct/rule_7_2_communications_concerning_a_lawyers_services/): a lawyer may pay for lead generation only if the generator does not recommend the lawyer. NY requires payment that does not vary with retention or fee ([Op. 1271](https://nysba.org/ethics-opinion-1271-sharing-of-legal-fees-with-non-lawyer/)). | Use a flat per-call or flat monthly fee only, never a percentage or a per-signed-case fee. The site must never say the advertiser is "recommended," "best" or "vetted." The current copy already says we don't endorse. |

---

## Technical recommendations (requested)

Each of these uses a **static tracking number**: no Retreaver, no number pools, no new infrastructure.

**T1. Server-side verification before showing the number.**
- The claim and story submit functions already classify answers server-side. On a qualified, non-duplicate, US-verified result, have them return a short-lived signed token (HMAC with an existing site secret; 15-minute expiry). The token carries the source, the accident state, the qualification-rules version and a submission ID.
- `legal-route` requires a valid token. It re-checks the state against the global FL/NY denylist and the campaign's allowlist, and only then returns the number.
- The number is never shipped in a static JS bundle.
- About 1 day of work and no new services.

**T2. Daily caps in the advertiser's call-tracking platform.**
- Do not build caps on the site. In the advertiser's platform (CallRail, Ringba, Invoca or similar), set daily and concurrency caps and business hours on the tracking number. Over-cap calls go to a polite overflow message.
- Our side keeps the hours gate (already built) and an operator kill switch (`routingEnabled`).
- The contract states the cap and who bears over-cap calls.

**T3. Campaign-specific qualification (only if an advertiser requires it).**
- Add an optional `qualification` block per campaign in `campaigns.js` that can only **tighten** the global rules, for example `maxAccidentAge: "1y"`. It is evaluated server-side within T1's token check.
- No UI change.

---

## 4. Proposed disclosure and consent language

These are drafts for attorney review. Each will be versioned (`*-v1`) and logged.

**A. Offer card (both funnels), directly under the Yes/No buttons, same font size as the body text:**
> Advertisement. If you choose to call, you'll speak with an independent law firm that pays Crash2Claim for advertising. Crash2Claim is not a law firm or lawyer referral service and doesn't recommend any attorney. Saying no won't affect your [story application / results].

**B. Call page, near the button (replaces or extends the current disclosure; keeps "not a law firm" and "no attorney-client relationship"):**
> Paid advertisement for [Firm], [City, State]. Responsible attorney: [Name]. Crash2Claim receives a flat fee for advertising and is not paid based on whether you hire this firm or the outcome of any case. You don't have to hire this firm, and you can ask for any attorney by name. We don't send your answers to this firm. Calls may be recorded by the firm; ask them about their practices. Past results don't guarantee future outcomes. The decision to hire a lawyer shouldn't be based on advertising alone.

The call acknowledgment `lc-call-v1` stays as is and becomes `lc-call-v2` with the "flat fee" sentence.

**C. Editorial contact line (only if G7 confirms texts or calls), optional and unchecked:**
> Text me updates about my story application at the number I provided. Up to 4 messages per week; message and data rates may apply. Reply STOP to cancel. This is only about my application. Not a condition of applying.

**D. Story byline (G4):**
> [First name] received a thank-you payment from Crash2Claim for sharing their story. The payment did not depend on what they said.

Use "they said" only if the participant's pronouns are unknown.

**E. Notice at collection (one line under each Submit button):**
> We use your answers to respond to you and, if you choose, show you optional resources. We don't sell your information. See our Privacy Policy and Consumer Health Data Policy.

**F. Footer additions:**
> Crash2Claim is not a law firm or lawyer referral service. Attorney advertisements on this site are paid for by participating law firms; see Sponsors.

Add links to Privacy Policy, Consumer Health Data Policy, Your Privacy Choices, Terms and Sponsors.

**Not recommended from AAT:** a pre-checked or bundled consent covering autodialed or AI-voice calls "even if on Do Not Call lists" for "related offers," and a mandatory-arbitration clause inside the form consent. These are aggressive and don't fit an inbound-call model.

---

## 5. Privacy Policy and Terms revisions (outline)

**Privacy Policy (rewrite):**
1. **Who we are:** 83 Advio LLC, Florida. We publish stories and run a free claim check. We are not a law firm.
2. **What we collect, by program:**
   - Claim Check: answers, contact information, state, consent version.
   - Storytelling: application, first name, DOB (age verification), story details, video interview and media release (selected participants), reward-payment details.
   - Automatic: IP (used for US verification through IPinfo and proxycheck.io), device data, first-party funnel events.
   - Analytics cookies only with consent; never on intake pages.
3. **Sensitive and health data:** what it is (injury and treatment status), the purpose, no sale, no ad targeting. Point to the Consumer Health Data Policy.
4. **How we use it.**
5. **Advertisers:** a consumer who calls reaches the advertiser directly. We do not send form answers. Advertisers may record calls under their own policies.
6. **Service providers:** Google Workspace/Sheets, Netlify, n8n, Brevo, IPinfo, proxycheck.io, Google Analytics (consent-based).
7. **No sale or sharing** (CCPA definitions). GPC honored.
8. **Retention schedule** (G9).
9. **Your rights:** access, deletion, correction and opt-out. Covers CA, CO, CT, VA, UT, TX, OR and other applicable states, plus authorized agents, appeal and non-discrimination.
10. **Children:** under 18 not permitted.
11. **Security; changes; contact:** privacy@crash2claim.com.

**New Consumer Health Data Policy (separate page):** categories, sources, purposes, the recipients (service providers only), how to exercise rights, and that health data is not sold. This page is required by WA law to stand alone.

**Terms (revise):**
1. Replace "lead-generation service" with a description of the two programs.
2. Add an **Editorial Program** section: no guarantee of selection or publication; rewards follow the program terms given to selected participants; release agreements control. This must stay consistent with existing commitments and **not** imply participants are unpaid.
3. Add an **Advertising** section: sponsors are independent; we don't endorse; no attorney-client relationship.
4. Messaging terms: STOP and HELP, plus revocation by any reasonable means.
5. Accuracy of submissions.
6. Florida governing law and venue.
7. Arbitration: **only if your attorney recommends it.**
8. Keep the current e-sign, no-legal-advice and no-guarantee sections.

---

## 6. Recommended launch states

**Approach:** the allowlist is the states where the advertiser is licensed, minus the exclusions and holds below. The advertiser's counsel signs off on each state in writing. Editorial storytelling stays national.

| Status | States | Reason / source |
|---|---|---|
| **Excluded (your instruction)** | FL, NY | Florida qualifying-provider rule and pay-per-lead history ([Fla. Bar](https://www.floridabar.org/the-florida-bar-news/opinion-spells-out-how-to-pay-for-profit-qualifying-providers/)); New York lead-generator opinions ([1131](https://nysba.org/ethics-opinion-1131/), [1213](https://nysba.org/ethics-opinion-1213/), [1294](https://nysba.org/ethics-opinion-1294-solicitation-advertisement-lead-generators/)) |
| **Hold: needs state counsel** | TX | Barratry is a criminal offense covering paid solicitation (Penal Code §38.12), and fee contracts procured by barratry can be voided ([State Bar of Texas](https://www.texasbar.com/AM/Template.cfm?Section=solicitation_and_barratry&Template=%2FCM%2FContentDisplay.cfm&ContentID=30300)). The ad filing requirement also applies. A reported 2025 amendment extends coverage to social-media DMs [VERIFY]. |
| **Hold** | CA | The lawyer referral service certification question under B&P §6155 depends on how information is passed to attorneys. The State Bar points to *Jackson v. LegalMatch.com* (2019) ([CalBar](https://www.calbar.ca.gov/es/node/4931), [§6155](https://law.justia.com/codes/california/2020/code-bpc/division-3/chapter-4/article-9/section-6155/)). Inbound-only, flat-fee advertising is likely the stronger position, but get an opinion first. |
| **Hold** | CO | CBA Formal Op. 122 reportedly restricts per-contact fees ([summary](https://ezel.ai/ethics-opinions/cobar/122-internet-lawyer-marketing-7-2)) [VERIFY primary]. |
| **Hold** | WA, NV | Consumer health data laws (G2) and Nevada's ad-filing rule. Reconsider after the health-data policy is live. |
| **Hold** | NJ, SC, LA | Commonly cited as strict on solicitation and advertising. **Not researched in this audit**, so verify. |
| **Candidates** | Other states with ABA-style Rule 7.2(b) where the advertiser is licensed | [ABA Model Rule 7.2](https://www.americanbar.org/groups/professional_responsibility/publications/model_rules_of_professional_conduct/rule_7_2_communications_concerning_a_lawyers_services/). Kentucky has adopted the ABA approach ([overview](https://www.attorneyatwork.com/lawyer-advertising-rules/)). |

I did not verify each candidate state's current rules. The final list should come from the advertiser's compliance team, which has to do this analysis for its own bar anyway. **Recommendation:** start with **3–5 states** where the advertiser is licensed and none are on the hold list.

Further background: [AU Law Review survey](https://digitalcommons.wcl.american.edu/cgi/viewcontent.cgi?httpsredir=1&article=1444&context=aulr); [Texas barratry overview](https://versustexas.com/blog/unsolicited-calls-from-personal-injury-lawyers/) (secondary source).

---

## 7. Items needing attorney or advertiser approval

**Your attorney:**
1. Final Privacy Policy, Consumer Health Data Policy and Terms (§5), including the arbitration decision.
2. The disclosure and consent drafts in §4, and the claim-consent-v2 attorney review that is still pending.
3. Whether the flat-fee, inbound-only model avoids lawyer-referral-service status in each launch state.
4. The FTC byline wording (G4), and any participant release that mentions endorsement use.
5. The TrustedForm removal decision and the session-replay exposure for past applicants.
6. The retention schedule.

**Advertiser (written):**
1. Approval of **both** traffic sources (Claim Check via Meta; storytelling applicants who opt in) and the exact offer and call-page copy.
2. Launch states (licensed, minus our exclusions), hours and the daily cap, configured on **its** call-tracking number (T2).
3. The responsible attorney's name and office for the disclosure, plus its state ad filings.
4. A flat fee not tied to retention or outcome; no "recommended" language.
5. Any campaign-specific qualification (T3).
6. Its call-recording disclosure and consent practice (two-party consent states).

**Your decisions:**
1. G5: rename to "Free Claim Check" and drop the dollar counter (recommended), or keep the counter with tightened labeling.
2. G7: confirm whether applicants are texted or called.
3. Approve setting `FUNNEL_EVENTS_SHEET_ID` and running the self-check in §0.

---

### Implementation order once approved
1. Remove TrustedForm from /apply.
2. Add the FL/NY global denylist.
3. Publish the Privacy, CHD and Terms rewrites.
4. Add the story byline disclosures.
5. Apply the Claim Check rename or counter change.
6. Build T1 (token gate).
7. Add the sponsor and responsible-attorney fields and the Sponsors page.
8. Configure the campaign only after advertiser approval.

Routing stays disabled throughout until you explicitly approve activation.

---

## Implementation status (compliance revision PR)

| Item | Status |
|---|---|
| G1 Privacy Policy and Terms rewritten for the real model (no sale, inbound calls, editorial program) | Done |
| G2 Separate Consumer Health Data Privacy Policy (`/consumer-health-data`), linked in every footer | Done |
| G3 TrustedForm removed from `/apply`. The Sheet column is kept (always blank) for n8n | Done |
| G4 Discreet compensation note on every published story (no amount) | Done (`compensated: false` turns it off for a confirmed unpaid interview) |
| G5 Claim Calculator name, hero and counter | **Kept by decision; flagged for advertiser and attorney approval** |
| G6 Sponsor disclosure (firm, office, responsible attorney, fixed fee) required on live campaigns | Done (the `/sponsors` page is deferred) |
| G7 Story applicant texting consent | Pending: confirm whether applicants are texted |
| G8 Claim consent (claim-consent-v2) | Unchanged, first-party only. Attorney review still pending |
| G9 `FUNNEL_EVENTS_SHEET_ID` and retention | The schedule is published in the Privacy Policy. Setting the env var is your step |
| G10 FL and NY never routed (hard-coded), plus `approvedStates` / `heldStates` | Done |
| G11 / T1 Server-side qualification and source verification (signed eligibility pass) | Done. Needs `LEGAL_ROUTE_SECRET` at activation |
| G12 / T2 Daily caps in the advertiser's call-tracking platform | Done (documented; site cap code removed) |
| G13 / T3 Campaign-specific qualification | Done |
| G14 Notice at collection on both forms; no sale or sharing | Done |
| Offer card and call page disclosures (audit §4 A–B), consent `lc-call-v2` | Done |
