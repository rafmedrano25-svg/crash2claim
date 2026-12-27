# Crash2Claim: notes for Claude sessions

This repo holds the Crash2Claim website (root) and the video ad studio (`ad-studio/`).
Do not change or deploy the website unless the user asks.

## Shorts: the approved editing standard

**"Crash2Claim V2 Impact — Ann Standard"** is the official default for every Crash2Claim Short.
When the user says **"Create Crash2Claim Shorts using the Ann Standard"**, or simply asks for
Crash2Claim Shorts or short-form clips from an interview, follow
`ad-studio/templates/ann-standard/STANDARD.md` step by step. Do not ask the user to explain the style
again.

- Start by reading `ad-studio/templates/ann-standard/STANDARD.md`. Then run
  `cd ad-studio && python3 -m studio.standard_check`: it must PASS. If the engine lock fails, the
  style may have drifted, so tell the user before rendering.
- **Adapt per participant:** story selection, cut points, framing (`frame_bounds`, `face_x`,
  zooms within range) and the music mood within the table.
- **Keep identical:** everything in `ad-studio/templates/ann-standard/standard.json`. That covers
  captions, colors, the opening hook, transitions set, SFX, levels, loudness, end card, CTA,
  disclaimer and export.
- **No stylistic changes without the user's approval.** That includes new effects, other music,
  caption look and end card. Approved changes become a new version of the standard; then run
  `python3 -m studio.standard_check --relock`.
- **Templates:**
  - `ad-studio/templates/ann-standard/participant.template.json` becomes `participants/<p>/shorts.json`.
  - `ad-studio/templates/ann-standard/short.template.json` becomes `ads/<p>/<p>-<n>-<slug>.json`.
- **Pipeline:** `python3 -m studio.shorts ads/<p>/<p>-*.json` renders, adds the impact hook,
  delivers and runs QA. Deliver only when everything passes and you have looked at the contact sheets.
- **Social covers (Social Cover V1, part of the standard since v1.1):** every short gets a branded
  1080×1920 PNG cover named like its video, in `ad-studio/output/thumbnails/social/<Name>/`. New
  shorts: fill `social_cover` in the config (headline 3–8 words, unique, factual; still time `t`).
  Other shorts: `participants/<p>/covers.json` + `python3 -m studio.cover … --grid`. Design values
  are locked in `ad-studio/templates/social-cover-v1/cover.json`. Never upload or post covers: the
  user does that.
- **Reference examples:** `ad-studio/ads/ann/` holds the four approved Ann shorts. They are
  permanent: never edit them.

## Standing rules (all ad work)

- **Compliance:**
  - Crash2Claim is not a law firm.
  - No guarantees or outcome claims.
  - Never mention gift cards or paid interviews.
  - First names only on screen.
  - Never imply whether a participant used the attorney connection service unless it is known.
- **Files:**
  - Never overwrite or modify source or control files (e.g. `ad-studio/control/Max_Control.mp4`).
  - Preserve all originals.
- **Git:** media, outputs, caches and transcripts stay out of git (see `ad-studio/.gitignore`).
- **Dialogue:**
  - Never fabricate or splice words into new sentences.
  - Verify every cut by transcription (`studio.bites verify`).
