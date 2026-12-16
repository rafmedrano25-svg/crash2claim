# Amazon V1: control analysis

**File:** `C2C_Amazon_V1_Control_AS-RECEIVED_46x46.jpg` is byte-for-byte the image attached to the brief.
It has not been edited, resized, recompressed or replaced.

**Important limitation:** the attachment came through as a **46 × 46 pixel thumbnail** (1.6 KB). At that
size the layout, colors and proportions can be read, but individual words cannot. The analysis below covers
what is visible and doesn't guess at the exact wording. Please add the full-resolution control file to this
folder next to the thumbnail. Don't replace the thumbnail.

The new variations were rebuilt from high-resolution assets (fonts, vector gift cards, a 1392 px photo).
Nothing was enlarged from the thumbnail.

## What the control is, structurally

Reading top to bottom (centered, single column):

| zone | what is visible | approx. share of height |
|---|---|---|
| 1 | small dark text line(s): brand / kicker | ~10% |
| 2 | **"$50" in orange**, the largest element | ~20% |
| 3 | one line of dark grey text under the price (reads as the gift card label) | ~5% |
| 4 | **black gift card** photo, centered | ~25% |
| 5 | one line of grey supporting text | ~5% |
| 6 | **full-width orange CTA bar** | ~10% |
| background | flat very light blue-white | n/a |

**Extracted colors** (thumbnail palette, so expect JPEG shift):
background `#EAF0F7`, orange around `#DB572B` to `#F29573` (renders as the brand orange; the site's brand
token is `#FF5A36`), dark text around `#323438`, gift card near-black.
The variations use `#EAF0F7` for the light background and the site's brand tokens (`#0F2540` navy,
`#FF5A36` orange) from `styles-site.css`.

## Assessment

| factor | read | implication for testing |
|---|---|---|
| Visual hierarchy | Clear: price first, card second, CTA third. The eye lands on "$50". | This is likely why it beats Gas: one number, instantly legible. Keep "$50" dominant in every variation. |
| Typography | Heavy sans, centered. The headline/kicker above "$50" is small relative to the price. | The ask ("share your story") is subordinate to the reward, so people may not grasp *what* they are applying for. V2 tests a stronger kicker. |
| Color palette | Light background, orange price, orange CTA. Friendly, low-threat, native to a light feed. | Light backgrounds blend into Facebook's white feed. V3 tests the opposite (dark navy). |
| Gift card placement | Center, moderate size, flat. | A familiar, tangible card is a strong trust cue. V2 and V6 make it bigger and more three-dimensional. |
| Headline | The reward is the headline. | Strong for CTR, weak for relevance. V4 and V5 lead with the story instead. |
| Incentive prominence | Very high. | Good for volume. It may also attract incentive-seekers with no real accident story, which only downstream data will show. |
| Call to action | Full-width orange bar, high contrast, thumb-friendly. | Keep the bar pattern in V2. |
| Information density | Low: about six elements. | Good. The variations add at most one or two elements. |
| Mobile readability | Price and CTA survive a thumbnail. Supporting text and any disclosure almost certainly don't. | Disclosures in the variations are 19–22 px on a 1080 px canvas, and the condition also appears in large text. |
| Psychological appeal | Concrete reward + low perceived effort + familiar retailer. Amazon is a near-universal "cash-equivalent" with high trust. | Explains why Amazon outperforms Gas: a broader use case and fewer constraints. |

## Risks to watch in the control

- If the control's text doesn't state that the gift card is **only for published stories** in a readable
  size, it under-discloses the selection process. Every new variation states it on the image.
- There's no "Amazon is not a sponsor" line visible. Every variation includes one.
