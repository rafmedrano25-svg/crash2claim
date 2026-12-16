# Crash2Claim · Final Meta assets · Amazon V3 + V4

Final production versions of the two approved Round 01 creatives. The only change from Round 01 is that the generic gift card now uses the supplied Amazon gift card artwork. Copy, layout, photo, disclosures and CTA are unchanged.

| Folder | Files |
|---|---|
| `01_Amazon_V3_Dark_Background/` | `C2C_Amazon_V3_Dark_1080x1080.png`, `_1080x1350.png`, `_1080x1920.png` |
| `02_Amazon_V4_Accident_Photo/` | `C2C_Amazon_V4_Accident_1080x1080.png`, `_1080x1350.png`, `_1080x1920.png` |

`C2C_Final_V3_V4_Square_SideBySide_PREVIEW.png` is for review only. Do not upload it.

## Gift card artwork
- As received: `../Crash2Claim_Meta_Creative_Testing_Round_01/_Editable_Source/assets/images/official/amazon-gift-card_AS-RECEIVED.png` (561×356).
- Production cut-out: `amazon-gift-card.png` in the same folder. It is 552×346, cropped to the card edge, and the white canvas outside the rounded corners is made transparent. The aspect ratio is kept at 1.595:1. The artwork is never stretched and never shown larger than its native size, so it stays sharp.
- No denomination was added to the card.
- **V3:** the existing −9° tilt, shadow and orange glow are kept, plus a subtle edge highlight.
- **V4:** the card is slightly larger (285 / 315 / 310 px wide) so the wordmark is easy to read on mobile.

## Re-render
From `../Crash2Claim_Meta_Creative_Testing_Round_01/_Editable_Source`:

    node tools/render.js configs/final/C2C_Amazon_V3_Dark.json configs/final/C2C_Amazon_V4_Accident.json

The configs `extend` the Round 01 V3/V4 configs, so any copy change made there carries through.

## Before upload
- Whoever buys and distributes the gift cards should confirm that this use of Amazon's card artwork follows Amazon's gift card promotional guidelines.
- Every asset keeps the "Amazon is not a sponsor of this promotion" disclosure and the published-stories-only disclosure.
- Nothing has been uploaded, published or launched.
