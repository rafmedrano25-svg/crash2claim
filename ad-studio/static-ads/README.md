# Crash2Claim Static Ads (Meta)

Static image ads for the **motor vehicle accident → attorney connection** campaign on
Facebook and Instagram. Six concepts, each finished in three placements: 18 ads.

This is separate from the storytelling recruitment campaign: no gift cards, paid interviews
or incentives appear anywhere in this folder. It sits inside the Ad Studio next to the video
pipeline (`../studio`, `../ads`), which it does not touch.

| file | what |
|---|---|
| `exports/<concept>/*.png` | **the 18 finished ads** (1080×1080, 1080×1350, 1080×1920 PNG) |
| `contact-sheet.png` | the six concepts side by side (4:5) |
| `contact-sheet-all.png` | all 18 ads, one row per concept |
| `COPY-DECK.md` | Meta primary text, headline, description, CTA button and the marketing angle for each concept |
| `concepts/*.json` | editable copy and settings for each concept (source of truth) |
| `templates/*.html` | editable design source for each concept (HTML/CSS, one file covers all three sizes) |
| `campaign.json` | shared settings: disclosure, URL, sizes, state |
| `variants/*.json` | saved variations (state versions, copy tests) |
| `assets/` | fonts (SIL OFL, licences included), image plates, photo |
| `tools/` | renderer, contact-sheet builder, copy-deck builder, plate generators |

## The six concepts

| # | Concept | Look | Angle |
|---|---|---|---|
| 01 | Every Story Deserves to Be Heard | human photo, cinematic grade, serif | brand empathy, ties to the video line |
| 02 | Beyond the Crash | full-bleed night rain + hazard lights, heavy sans, frosted panel | problem awareness: consequences beyond the car |
| 03 | Know Your Options | light consumer-guide layout, vector signpost, checklist | trust and transparency for cautious researchers |
| 04 | Accident Case Review | solid orange, full-width condensed type, dominant CTA | pure direct response |
| 05 | The Questions Nobody Answers | editorial magazine page, paper stock, numbered questions | curiosity and education |
| 06 | The Crash2Claim Connection | navy information graphic, three steps | friction removal: what happens when you click |

Full rationale and copy: `COPY-DECK.md`.

## Rendering

Requirements: Node 18+ and Playwright with Chromium (`npm i -g playwright && npx playwright install chromium`).

```bash
cd ad-studio/static-ads
node tools/render.js                 # all 6 concepts x 3 sizes -> exports/
node tools/contact-sheet.js          # contact-sheet.png, contact-sheet-all.png
node tools/copydeck.js               # COPY-DECK.md from the concept files
```

One concept, one size, or a quick copy test:

```bash
node tools/render.js concepts/04-case-review.json
node tools/render.js concepts/04-case-review.json --sizes 9x16
node tools/render.js concepts/04-case-review.json --set copy.cta="Start Here" --out exports-tests
```

Every render checks itself and prints `!!` (and exits non-zero) if text is wider than its box,
leaves the canvas, or, in 9:16, enters the Stories/Reels interface area (top 250 px, bottom 340 px).

To preview or design in a browser, open a template directly:
`templates/02-beyond-the-crash.html?size=4x5` (sizes: `1x1`, `4x5`, `9x16`).
The template file shows placeholder copy unless the renderer injects the config.

## Editing copy

Edit `concepts/<concept>.json` → `copy`, then re-render. Markup:

| write | get |
|---|---|
| `[[word]]` | orange accent (italic in the serif concepts) |
| `\n` | line break |
| `"headline@9x16": "..."` | a different line for one size only |
| `{State}` / `{STATE}` | the state name, when a state is set |

The disclosure comes from `campaign.json` → `disclaimer` and is added to every ad.
Concepts 01 and 02 add "Illustrative image." through their `image_note`; concept 05 labels its photo in a caption.

## State versions (geographic variations)

The initial 18 ads carry no state or geographic reference. Each concept has a `state_copy`
block that switches on only when a state is set, so state versions need no template work:

```bash
node tools/render.js --state "Arizona" --out exports-states                          # all six concepts
node tools/render.js concepts/01-every-story.json --state "New Mexico" --out exports-states
node tools/render.js variants/example-state-beyond-the-crash.json --out exports-states   # saved variation
```

| concept | where the state appears |
|---|---|
| 01 | outlined pill top right: "ARIZONA DRIVERS" |
| 02 | after the wordmark: "ARIZONA" |
| 03 | the badge: "Arizona consumer resource" |
| 04 | the outlined tag: "ARIZONA" |
| 05 | the masthead issue line: "Arizona edition" |
| 06 | the label: "How it works in Arizona" |

Change the wording in each concept's `state_copy`. Any copy field can use `{State}`; a field that
uses it is hidden automatically when no state is set. Before running state ads, check that state's
attorney-advertising rules (see compliance below): some states require specific wording.

## Adding a new concept or angle

1. Copy the closest template in `templates/` and its config in `concepts/`.
2. Keep the structure: `data-copy="key"` fills text from `copy.key`; `data-disclaimer` places the
   disclosure; `data-fit="name"` turns on the overflow and safe-zone checks; `data-if="key"`
   removes an element when that copy is empty; `data-fill` sizes each line to the full width.
3. Size-specific layout goes under `.s-1x1`, `.s-4x5`, `.s-9x16` in the template's CSS.
4. Render, look at all three sizes, then rebuild the contact sheet and copy deck.

## Imagery and licensing

- **Concept 01 photo** (`assets/images/illustrative-driver.jpg`): the illustrative photo already used
  on the site's `/apply` page (`images/apply/hero-illustrative.jpg`), upscaled for the ad
  sizes. It is labelled "Illustrative image" on the ad. **Confirm the licence or generation terms for
  this image cover paid social advertising before launch.** Swap the file to change the photo.
- **Concepts 02 and 05 plates** (`assets/plates/*.jpg`): original images generated by code in
  `tools/plates/` (`node tools/render-plates.js`). They are not stock and not real incidents.
  `--seed N` produces alternate takes.
- **Concept 03 illustration and concept 06 icons**: original vector art inline in the templates.
- **Fonts**: Inter, Fraunces, Archivo and Anton, all SIL Open Font License (`assets/fonts/*-OFL.txt`),
  which allows commercial use, including in advertising.
- No watermarked, scraped or stock images are used.

## Compliance notes

Built to the campaign rules:

- Every ad carries a readable disclosure (18–23 px on a 1080 px canvas): Crash2Claim is an independent
  media and consumer resource platform, not a law firm; no legal advice; no guarantee of representation
  or outcome.
- No compensation, settlement amounts, guarantees, urgency or deadlines; nothing says "free".
- Copy never states that the viewer was injured or in an accident. It speaks about accidents in general
  (Meta personal-attributes policy).
- No gavels, courtrooms, suits, cash, crash wreckage or injuries. Accident imagery is non-graphic and
  labelled illustrative.
- No testimonials or outcomes.

To confirm before launch (these depend on facts outside this folder):

- **"Case evaluation" / "case review" wording.** Some state bars treat these phrases as attorney
  advertising and may require a label such as "Attorney Advertising" or a responsible-attorney name
  on ads for participating firms. If needed, add it to `campaign.json` → `disclaimer` (or to a state
  variant) and re-render; every ad updates.
- **"Free".** Not used anywhere. Add it only once the evaluation is confirmed to be free.
- **The concept 01 image licence**, as above.
- The landing page these ads point to should carry the same disclosure.
