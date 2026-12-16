# Crash2Claim: Meta Creative Testing, Round 01

Story recruitment campaign (Instant Form leads). This round has five Amazon gift card variations built on
the Amazon V1 control, plus five future challenger concepts.
It is a storytelling and media recruitment campaign: no legal services, claims or settlements.

Nothing here has been published or uploaded, and no Meta account was touched.

| folder | contents |
|---|---|
| `00_Original_Control/` | the control **exactly as received** (a 46×46 thumbnail; see note) + `CONTROL-ANALYSIS.md` |
| `01_Amazon_V2_ControlOptimization/` | `C2C_Amazon_V2_ControlOptimization_1080x1080 / 1080x1350 / 1080x1920.png` |
| `02_Amazon_V3_DarkBackground/` | `C2C_Amazon_V3_DarkBackground_*.png` (3 sizes) |
| `03_Amazon_V4_AccidentPhoto/` | `C2C_Amazon_V4_AccidentPhoto_*.png` (3 sizes) |
| `04_Amazon_V5_NativeSocial/` | `C2C_Amazon_V5_NativeSocial_*.png` (3 sizes) |
| `05_Amazon_V6_GiftCardStack/` | `C2C_Amazon_V6_GiftCardStack_*.png` (3 sizes) |
| `06_Future_Challengers/` | five 1080×1080 concept mockups, each marked "not for launch" |
| `07_Creative_Comparison/` | control vs V2–V6 (square), all 15 placements, challenger board |
| `08_Ad_Copy_and_Testing_Strategy/` | `AD-COPY.md` (3 primary texts, 3 headlines, description, CTA, ad name per creative + standardized text), `TESTING-STRATEGY.md` |
| `_Editable_Source/` | HTML/CSS templates, JSON copy configs, fonts, images and the render tools |

Totals: 15 Amazon ads + 5 challenger mockups = 20 creative files, all PNG at exact pixel size.

## Notes to act on before launch

1. **Control resolution.** The control arrived as a 46×46 px thumbnail. It's preserved unedited. Please add
   the full-resolution original next to it so the comparison board shows it properly.
2. **Gift card artwork.** No official Amazon, Walmart or Target artwork was available, and recreating their
   logos was ruled out. The cards are clean generic faces showing the retailer name in plain type and "$50".
   To use official artwork you have rights to, save it as, for example,
   `_Editable_Source/assets/giftcards/amazon.png`, set `"image": "assets/giftcards/amazon.png"` for that
   card in `_Editable_Source/configs/campaign.json`, and re-render. Every ad updates.
3. **V4 photo.** V4 uses the illustrative photo already on the site's `/apply` page (a person beside a
   car with front-bumper damage). It's labelled "Illustrative photo, not a participant". For launch, swap
   in a licensed, higher-resolution photo of real non-graphic damage (rear-end or bumper) at
   `_Editable_Source/assets/images/illustrative-driver.jpg`, or change the path in the template.
4. **Trademark line.** Every ad says "Amazon is not a sponsor of this promotion." Confirm the gift card
   program follows Amazon's promotional guidelines.
5. **Challengers 01–03** (Walmart, Target, Choose Your Reward) are proposed offers pending business
   approval. Their mockups carry a "pending approval / not for launch" ribbon. Challengers 04–05 use the
   current Amazon offer and carry a "for review" ribbon. Remove the ribbon (`copy.ribbon`) only once a
   concept is approved for production.

## Compliance built into every Amazon ad

- The $50 Amazon gift card is stated, and so is the condition: given **only if the story is published**.
- The recorded interview is stated.
- "Amazon is not a sponsor of this promotion."
- No guaranteed, instant or "free" money language; no urgency or scarcity.
- No assumption about the viewer's accident history; no lawyers, claims, insurance or settlements.
- No testimonials or engagement counts; no Facebook interface elements.
- CTA: APPLY NOW.
- 9:16 versions keep all text between 250 px from the top and 340 px from the bottom (Stories/Reels interface).

## Editing and re-rendering

Requirements: Node 18+ and Playwright with Chromium.

```bash
cd _Editable_Source
node tools/render.js                                    # all 20 files into the numbered folders
node tools/render.js configs/amazon-v3-dark.json        # one creative
node tools/render.js configs/amazon-v3-dark.json --sizes 9x16
node tools/render.js configs/amazon-v2-control-optimization.json --set copy.cta="APPLY TODAY" --out ../_tests
node tools/boards.js                                    # rebuild the comparison boards
```

- **Copy:** `configs/<creative>.json` → `copy`. `[[text]]` = orange accent, `**text**` = bold, `\n` = line
  break, `"key@9x16"` = an override for one size only. The disclosure is `copy.disclosure`; the sponsor line
  comes from `campaign.json` → `sponsor_note`.
- **Layout:** `templates/<creative>.html`. One file per creative covers all three sizes (`.s-1x1`, `.s-4x5`,
  `.s-9x16`). Open a template in a browser with `?size=4x5` to preview the layout.
- **Gift cards:** colors, names and optional artwork per retailer in `configs/campaign.json` → `cards`.
- Each render checks for text overflow, overlapping blocks and the 9:16 safe zone, prints `!!` and exits
  non-zero on any problem.

## Licences

Fonts: Inter, Anton and Caveat, all SIL Open Font License (`_Editable_Source/assets/fonts/*-OFL.txt`).
Gift cards, icons and layouts are original vector/CSS work. The V4 photo is the brand's existing
illustrative image (see note 3).
