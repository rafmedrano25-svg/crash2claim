# Round 01: creative testing strategy

Budget: $30/day. Objective: Instant Form leads. Control: **Amazon V1** (Dec 1–16: $166.52, 86 leads,
$1.94 CPL). Targets: beat $1.94, stretch $1.50, long term reduce cost per published interview.

Everything below is a recommendation based on professional judgment. Rankings are **hypotheses** to be
tested, not predictions, and no performance numbers are forecast.

## 1. What the December data does and doesn't tell us

- Amazon V1 won delivery as well as CPL: Meta sent it 85% of spend. Its $1.94 vs Gas's $2.31 came from
  very unequal samples (86 vs 13 leads), so the CPL gap is directional, not proven.
- Cash V1 spent $0.34 and was never evaluated. That is a delivery outcome, not a creative verdict.
- The lesson for Round 01 is **control delivery**. If new creatives share one ad set with the control,
  Meta will likely repeat December's pattern and starve them before they collect enough data.

## 2. Launch order

**First two challengers: AMAZON V2 (Control Optimization) and AMAZON V5 (Native Social).**

- **V2** is the lowest-risk way to beat $1.94. It keeps everything that is working and only enlarges the
  incentive and card. If it wins, the lesson ("more incentive prominence") transfers to every later creative.
- **V5** is the most different hypothesis that is still clean: same offer, opposite presentation (organic
  post vs. ad). Pairing a near variation with a far one tells you both whether small tweaks matter and
  whether there is a different peak worth climbing.
- Why not V3, V4 or V6 first: V3 and V6 test the same family as V2 (incentive emphasis and contrast). If
  V2 loses, they are less likely to win, so test them second. V4 should wait until the illustrative
  stand-in photo is replaced with a licensed photo of a real damaged vehicle (see README).

**Round 2:** the Round 1 winner as control, plus V3 and V4 (with the new photo).
**Round 3:** V6, then the challengers. Casting Call and Time Commitment use the current offer and need no
business approval. Walmart, Target and Choose Your Reward need offer approval first.

## 3. Structure and budget

**Recommended: one A/B test (Meta Experiments), three ad sets at $10/day each.**

| ad set | ad | budget |
|---|---|---|
| A: Control | Amazon V1, **existing post** (select "Use existing post" / post ID) | $10/day |
| B | Amazon V2 | $10/day |
| C | Amazon V5 | $10/day |

Same audience, placements, Instant Form and **standardized primary text** and headline in all three, so the
image is the only variable. Use the same form so that lead quality differences come from the creative.

**Preserve the V1 control**
- Don't edit the live V1 ad (any edit resets learning and can drop its post engagement). Leave it untouched.
- In the test, reference it by **post ID** so it keeps its comments and reactions. Don't re-upload the image.
- Keep the original ad set paused rather than deleted while the test runs, so it can be restarted exactly.
- Pause **Gas V1** for this round. It isn't part of the test and would split a small budget further.

**Lower-effort alternative:** one ad set with V1 (post ID), V2 and V5 at $30/day. It's simpler and exits
learning faster, but Meta will likely skew delivery to whichever ad gets early leads. Use it only if you're
willing to judge creatives on unequal samples.

**Run no more than three creatives at once.** At about $2 CPL, $30/day buys roughly 15 leads/day in total
(December's rate, not a forecast). Splitting that four or more ways pushes each ad below the volume needed to
compare within two weeks.

## 4. Duration and thresholds

- **Duration:** at least 7 full days (a full weekday/weekend cycle), at most 14. Don't change budgets,
  audiences or copy during the test.
- **Minimum before comparing CPL:** each creative has spent **at least $50** and has **at least 25 leads**.
  At $10/day and December's CPL that is roughly day 5–7 per ad set. If a creative hasn't reached it by day 14,
  that is itself the result: it doesn't win delivery.
- These thresholds are decision rules for a small budget, not a statistical-significance test. With 25–40
  leads per arm, only large differences (roughly 25% or more) are worth acting on. Smaller gaps are noise
  until they repeat.

## 5. Pause and promote rules

**Pause a challenger early if:**
- it spends $15 (about 8× the control CPL) with **zero** leads, or
- after the minimum threshold, its CPL is **more than 25% above** the control's over the same dates, or
- lead quality is visibly worse (for example, many empty or nonsense answers on the form) regardless of CPL.

**Promote a challenger to new control if all of these hold:**
- both it and the control passed the minimum threshold;
- its CPL is **at least 15% below** the control's over the same dates;
- the advantage holds in **both halves** of the test window (days 1–7 and 8–14, or two 3-day blocks), not
  just overall;
- its downstream rates (section 7), once available, are no worse than the control's.

If nothing clears 15%, keep V1 and log the result. A tie still tells you which direction not to pursue.

## 6. Uneven delivery and early versus reliable signals

- **Read CPM first.** A creative with a higher CPM can still win on CPL. Look at CPL, not CTR, for the decision.
- Compare **over identical dates** only. Never compare a creative's first week to the control's December.
- **Early signals (first 48–72 hours)** are directional only: CPM, link CTR, form-open rate,
  form-completion rate. Use them only to catch a broken ad (zero delivery, very low CTR).
- **Reliable signal:** CPL after the minimum threshold, holding in both halves of the window.
- **Final judge:** cost per signed release, completed interview and published story. These lag by weeks.
  A creative that wins CPL but loses downstream is not the winner.

## 7. Downstream measurement (set up before launch)

Meta's lead export includes the ad ID and ad name. Carry them into the CRM with every lead, then track per
creative:

| stage | metric |
|---|---|
| Lead | cost per lead |
| Qualified applicant (passes your screen) | cost per qualified applicant |
| Media release signed | cost per signed release |
| Interview completed | cost per completed interview |
| Story published | **cost per published story** (the real objective) |

Review downstream metrics once each creative has 25+ leads that have had time to move through the funnel.
Because $50 is paid only on publication, the reward cost sits only on the last stage. Include it in a
"fully loaded cost per published story" (ad spend ÷ published stories + $50).

## 8. Creative comparison and ranking (hypotheses)

Launch priority is a ranking hypothesis: 1 = launch first.

| Creative | Primary testing variable | Consumer psychology | Testing hypothesis | Expected strength | Potential weakness | Launch priority |
|---|---|---|---|---|---|---|
| Amazon V2: Control Optimization | Incentive size/prominence (layout held constant) | Salience: the bigger the reward, the faster the decision | A larger $50 and card improve response vs. V1 | Closest to the proven winner; learning transfers | Small difference may be too small to detect at this budget | **1** |
| Amazon V5: Native Social | Ad style: organic post vs. advertisement | Lower ad resistance; looks like a genuine call for participants | A native look raises trust and response | Most different hypothesis; may attract more genuine storytellers | Weaker thumb-stop; smaller visual reward | **2** |
| Amazon V3: Dark Background | Contrast/background color | Pattern interrupt against a light feed | Dark navy stops more scrolls | Strong thumb-stop and premium feel | Dark ads can read as "advertising" and raise CPM | 3 |
| Amazon V4: Accident Photo | Contextual imagery (vehicle damage) | Relevance and self-selection: "this is about people like me" | Context attracts more relevant applicants | Likely best for lead quality and downstream rates | Lower CTR from incentive-seekers; current photo is an illustrative stand-in | 4 (after photo swap) |
| Amazon V6: Gift Card Stack | Tangibility of the reward | Physical, three-dimensional reward feels more real and valuable | A 3D card presentation raises perceived value | Very clear reward, clean layout | Similar to V2; stacked cards may be read as "multiple rewards" despite the badge | 5 |
| Challenger 04: Casting Call | Hook: being featured vs. the money | Recognition and contribution ("be on camera") | Positioning as media casting attracts better storytellers | Likely higher-quality, more motivated applicants | Higher CPL possible; some people are camera-shy | 6 (first non-Amazon) |
| Challenger 05: Time Commitment | Effort reduction (5–7 min, 3 steps) | Lowers perceived cost of participating | Showing how little time it takes lifts completion | Sets accurate expectations; may help interview completion | Less visual punch | 7 |
| Challenger 03: Choose Your Reward | Offer: choice of card | Autonomy, plus broader appeal across shoppers | Choice increases conversion | Removes "I don't use Amazon" objection | Needs approval and fulfillment for three card types; busier design | 8 (needs approval) |
| Challenger 01: Walmart | Retailer: everyday essentials | Practical value and necessity | Walmart appeals to budget-focused audiences | Strong utility message | Needs approval; may skew audience | 9 (needs approval) |
| Challenger 02: Target | Retailer: discretionary retail | Treat/lifestyle value | Target appeals to a different demographic | Clean, recognizable | Needs approval; narrower appeal than Amazon | 10 (needs approval) |

## 9. One-page summary

1. Pause Gas. Leave Amazon V1's ad unedited.
2. Run an A/B test: V1 (existing post) vs V2 vs V5, $10/day each, same audience, form and standardized copy.
3. Run 7–14 days. Compare only after each creative has $50+ spend and 25+ leads.
4. Pause at $15 with 0 leads, or more than 25% worse CPL past the threshold. Promote only at 15%+ better
   CPL, holding in both halves, with downstream no worse.
5. Track every lead's ad name through to publication. Judge the final winner on cost per published story.
6. Next round: winner vs V3 vs V4 (with a licensed real photo).
