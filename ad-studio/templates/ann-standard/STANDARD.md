# Crash2Claim V2 Impact — Ann Standard (v1.1)

**This is the approved default editing style for every Crash2Claim Short.** It was approved by
the user on 2026-12-18 after the four Ann shorts. v1.1 (approved 2026-12-27) adds the
**Crash2Claim Social Cover V1**: every short gets a matching branded 1080×1920 cover PNG. Trigger phrase: **"Create Crash2Claim Shorts using
the Ann Standard."** When you hear it, follow this document from step 0 to step 9. Do not ask the user
to explain the style again.

**Rule:** adapt framing and cut points to each participant, and keep the creative identity identical.
Any stylistic change needs the user's approval first. That covers new effects, a different caption
look, other music styles, transitions, end card, levels or pacing outside the ranges below. Approved
changes go in a new version (v2) of this document, followed by `python3 -m studio.standard_check --relock`.

## Where everything lives

All paths are relative to `ad-studio/`.

| What | Path |
|---|---|
| Frozen style values (self-contained, does not inherit) | `templates/ann-standard/standard.json` |
| New short config template | `templates/ann-standard/short.template.json` |
| New participant template | `templates/ann-standard/participant.template.json` |
| Engine fingerprint (sha256 of every engine file at approval) | `templates/ann-standard/engine.lock.json` |
| Reference: resolved configs, EDLs, verified bite list, deliverable hashes | `templates/ann-standard/reference/` |
| Ann's four original configs (permanent reference, **do not edit**) | `ads/ann/` (`_base.json` plus `ann-1…4`) |
| Ann's verified bites | `participants/ann/shorts.json` |
| Source prep (phone strip / stabilize) | `studio/strip_source.py` |
| Word transcript | `studio/transcribe.py` |
| Dialogue trimming tools | `studio/bites.py` |
| Render, hook, deliver and QA in one command | `studio/shorts.py` |
| Style guard and config lint | `studio/standard_check.py` |
| Social Cover V1 design (approved values) | `templates/social-cover-v1/cover.json` + `README.md` |
| Social cover renderer, grid preview, ZIP | `studio/cover.py` |
| Cover lists for shorts made outside this pipeline | `participants/<p>/covers.json` (Ann, Richard) |
| Engine | `studio/render.py` → `compose.py` (picture), `timeline.py` (cuts), `overlay.py` (captions), `endcards.py`, `audio.py` / `music.py` (mix), `hooks.py` (opening hook) |

Media, renders and transcripts are gitignored: `media/`, `output/`, `cache/` and
`participants/*/transcript_*.json`. The approved Ann MP4s were delivered to the user, and their hashes
are in `reference/deliverables.sha256`.

## Workflow

### 0. Intake

- Use the participant's approved edited interview, with the interviewer already removed.
- Copy it to `media/<p>/edit/<p>_edit.mp4` and never modify it.
- Read the participant's compliance notes before choosing stories. Ask the user if any are unknown:
  - **Name:** first name only on screen, never a last name.
  - **Pronouns:** use neutral wording on screen unless the participant's pronouns are known.
  - **Attorney service:** record whether they used Crash2Claim's attorney connection service. If
    unknown, never claim either way.
  - **Payment:** no gift card or paid-interview mentions.
  - **Crash2Claim:** it is not a law firm.
  - **Outcomes:** no guarantees and no outcome or settlement lines.

### 1. Source prep: stabilize and frame

```bash
python3 -m studio.strip_source media/<p>/edit/<p>_edit.mp4 media/<p>/edit/<p>_edit_studio.mp4 --strip X,Y,W,H --fps <source fps>
```

- **Phone or Zoom strip recordings:** pass `X,Y,W,H` of the person's strip. For Ann it was
  `437,0,404,720` in a 1280×720 file.
- **Full-frame 16:9 sources:** use the whole frame (`0,0,W,H`). This still stabilizes the footage.
- **What it does:**
  - Splits the footage into shots by frame difference, merging cuts less than 0.6 s apart.
  - Stabilizes each shot with vidstab (shakiness 5, accuracy 15, smoothing 10, zoom 2).
  - Scales each shot to 1080 px tall with Lanczos, centered on a 1920×1080 frame (x264 crf 12).
  - Copies the audio untouched.
- It prints `frame_bounds [x0, x1]`. Put those in the participant file (Ann: `[657, 1263]`) so every
  crop stays inside the picture and never shows black edges.
- `fps` must equal the source fps. The engine reads frames sequentially.

### 2. Transcript

```bash
python3 -m studio.transcribe media/<p>/edit/<p>_edit.mp4 participants/<p>/transcript_edit.json
```

- Settings: faster-whisper medium.en, CPU int8, word timestamps.

### 3. Story selection and emotional pacing

Read the whole transcript. Pick **3–5 distinct storylines**. Never add a weak or duplicate clip
just to reach a number. The Ann set used four story types:

1. **The moment:** what happened, told chronologically.
2. **The people:** who was there and who was protected.
3. **The cause and the lesson:** fault, then the takeaway.
4. **The emotional aftermath:** guilt, fear, crying.

Leave out insurance, claims and outcome talk.

Each short follows this structure:

- **Hook (0–2 s):** the single most striking line, ideally 1.5–4 s long, and a complete sentence.
  - "It's like the world exploded."
  - "The gentleman who hit us was drunk."
  - "It's okay to cry. I cried for weeks afterwards."
- **Story:** 2–6 more bites that tell a complete mini-story with no outside context. Reorder only
  where meaning is unchanged. Never fabricate, splice words into new sentences, or sensationalize.
- **Close:** an emotional or reflective last line that lands before the CTA.
- **Length:** 3–8 bites. Dialogue runs about 26–30 s; with the 4.8 s end card the total is
  **30–40 s**.

### 4. Hard cuts and precise dialogue trimming

- **Write the bites.** Add them to `participants/<p>/shorts.json`, starting from the template:
  - `text`: the exact words.
  - `emphasis`: 1–3 key words per bite, which stay orange once spoken. Use the caption spelling,
    including punctuation, e.g. `"exploded."`.
  - `exact_in: true` and `exact_out: true`.
- **Find the cut points.**
  - Use `python3 -m studio.bites words P a b` to list words.
  - Use `python3 -m studio.bites envelope P a b` to see 20 ms dB levels.
  - Cut in the lowest dip between words. Whisper word times can be 0.3–0.6 s off.
- **Verify every bite.** Run `python3 -m studio.bites verify participants/<p>/shorts.json`.
  - Each bite is transcribed on its own, with a 12 ms fade and 0.5 s padding.
  - Iterate until HEAR equals WANT. A stray leading "that", "and" or "so" means the cut is off by a
    word.
  - Ann examples: `c3_right` moved from 55.29 to 55.40 (dropped a leading "that"); `c4_cry` uses
    200.45, because 200.43 caught an "And".

### 5. Configs

1. Copy `templates/ann-standard/short.template.json` to `ads/<p>/<p>-<n>-<slug>.json`.
2. Keep the `extends` line.
3. Set `participant`, `id`, `_title` and `sequence`.
4. Set `music.style` and `bpm`, and optionally `start` and `level_db`, from the mood table.
5. Fill `social_cover`: a headline of 3–8 words in 2–3 caps lines, specific to this short and never
   reused; `accent` names the orange line(s); `t` is a natural, eyes-open, flattering frame of the
   participant source (look at a contact sheet). Set `cover_name`, `cover_scale` (and
   `cover_sharpen` for phone strips) once in the participant file. See *Social Cover V1* below.
6. Run the lint: `python3 -m studio.standard_check ads/<p>/<p>-*.json` must PASS.

#### Approved ranges

The lint enforces these:

| Element | Approved values (from the Ann shorts) |
|---|---|
| Hook bite | Hard cut, no transition. Tight frame `zoom [1.10–1.12, 1.12–1.14]`. Punch-in on its key word, `1.18–1.23`. `hold` 0.2–0.3 s so the hook lands. |
| Bite 2 | `in: "whip_left"`, wide `zoom [1.0, 1.012–1.018]`. |
| Framing rhythm | Alternate wide (`1.0 → 1.012/1.018`) and tight (`1.06–1.12 → +0.018/0.024`). On tight shots set `face_x` to 0.46–0.47 or 0.53–0.54, alternating sides. Frame zoom 1.0–1.17 overall. |
| Punch-ins | 1–2 per bite on emphasis words, zoom `1.06–1.23`. Word in lowercase without punctuation: in Ann Short 2, the "God" punch never fired because it had a capital. |
| Transitions | 2–4 per short, from `whip_left`, `flash`, `zoom`, `whip_right`. The first is always `whip_left` on bite 2. Use `flash` for the turn (impact, revelation) and `zoom` into a detail or the emotional line. No J-cuts. |
| Last bite | `l: 0.3–0.4` (the picture lingers into the end card). |

#### Music mood

| Story mood | Style | bpm | start | level_db |
|---|---|---|---|---|
| Moment / people / aftermath | `keys` | 76–84 (slower = sadder) | 5.0–6.0 | -12 |
| Cause / anger / lesson | `pulse` | 92 | 6.0 | -13 |

### 6. Render, opening hook and delivery

Run everything with one command:

```bash
python3 -m studio.shorts ads/<p>/<p>-*.json
```

1. **Render.** `studio.render` (engine 2), four renders in parallel, about 6–7 min each. Output goes
   to `output/<p>/shorts/`: `<id>.mp4`, `-cover.png`, `-edl.json`, `-sheet.jpg` and `-mix.wav`.
2. **Opening hook.** `studio.hooks --style impact --crf 14`. Frames 0–11 (≤ 0.44 s) get:
   - a punch that snaps in, 1 + 0.11·e^(−t/0.11);
   - a decaying shake (24 px, 11/9 Hz);
   - a hint of motion blur on the first 2 frames;
   - an impact sound at 0.0 s.

   Same cuts, dialogue and duration as the render.
3. **Deliver.** Files go to `output/<p>/<P> Shorts/<P>_Short<n>_<Slug>.mp4`, with `_cover.png` next
   to each. Override the name with `_deliver_as`.
4. **Social cover.** `studio.cover` draws the Social Cover V1 from `social_cover` to
   `output/thumbnails/social/<Name>/<P>_Short<n>_<Slug>.png` (same name as the MP4).

### 7. QA: all must PASS before delivery

`studio.shorts` runs these automatically. Re-run them with `--qa-only`.

| Check | Requirement |
|---|---|
| Format | H.264 1080×1920, source fps (25 for Ann), AAC 48 kHz stereo 256k |
| Length | 30–40 s |
| Loudness | −14 ±0.5 LUFS integrated, true peak ≤ −1.0 dBFS |
| Edges | 0 frames with black side edges |
| Dialogue | Full-short transcript up to the end card matches the approved bite text, in order (ratio ≥ 0.97). Read every listed diff: Whisper mishears ("knocks" for "knots"), but a real leak such as "so" after "myself" must be fixed. |
| Cover | Social Cover V1 PNG exists, headline 3–8 words, every word inside the grid safe area (y 240–1560) |
| Visual | **Look at** `<id>-qa-sheet.jpg`: captions readable and inside the safe zone, face framed, no head cut off at the mouth, end card complete |
| Style | `python3 -m studio.standard_check ads/<p>/<p>-*.json` passes (engine lock and config ranges) |

### 8. Hand-off to the user

- Send the MP4s and their social covers, plus a simulated grid
  (`python3 -m studio.cover <list> --grid`) and the ZIP (`python3 -m studio.cover --zip`).
- The user uploads covers to TikTok and Instagram by hand: never post or change accounts.
- Give a table: file, suggested title (Title Case, first person, plain and specific, no clickbait),
  hook line, length.
- Note anything left out and why.

### 9. Commit

- Commit the participant `shorts.json`, the configs, and any notes.
- Never commit media or outputs.
- Commit and push only to the session's development branch.

## Exact style values

The values are in `standard.json`; this table summarizes what they do.

| Area | Value |
|---|---|
| Canvas | 1080×1920, fps = source (25), `layout: full` |
| Grade | strength 1.0, sat 1.02, vignette 0.22, grain 2.5 |
| Captions | On. Chunks of ≤ 3 words / 17 characters, 76 px weight 900, uppercase, 3 px ink stroke, centered at **y = 1220** (safe zone: top 270, bottom 1250, sides 70 px). The active word is orange `#FF5A36`. Emphasis words stay orange once spoken; the active emphasis word is scaled 1.1×. Each chunk fades out over 80 ms. |
| Voice | Chain `natural`: highpass 70, afftdn nf −35 nr 4, +1.2 dB at 3 kHz, compressor −24 dB 2:1 (10/150 ms, +2), limiter 0.89 |
| Music | Per mood table. fade_in 2.0 s, duck_db −9 under the voice, end_lift_db +5 under the end card |
| SFX | whoosh on whip, zoom and flash; tick on punch-ins; end-card sting; level −9 dB (always under the dialogue) |
| Mix | Two-pass loudnorm I=−14 LUFS, TP −1.5, LRA 9 |
| Opening hook | `impact` (see step 6) |
| End card | `kinetic`, 4.8 s, orange field. Lines: "EVERY STORY / DESERVES / TO BE **HEARD.**" (HEARD in navy `#0F2540`), sub "Connect with an attorney to discuss an accident.", navy button "REQUEST A CASE EVALUATION →", URL "Crash2Claim.com" on a navy band. Disclaimer: "Crash2Claim is not a law firm and does not provide legal advice. Submitting a request does not guarantee representation or compensation. The person shown is sharing a personal experience." |
| No | Geo or state badge, wordmark bug, names, gift cards, outcome claims |
| Video export | x264 preset slow, crf 18 (maxrate 12M) for the render, then crf 14 for the hooked deliverable (about 20 Mbps, about 80 MB per 32 s); AAC 256k 48 kHz; `+faststart` |
| Social cover | **Social Cover V1** (below): the cover to upload on TikTok and Instagram |
| Thumbnail (frame grab) | Composed frame at `cover.t` = 0.9 s (the hook, captions included), saved as `<id>-cover.png` and copied to `<Name>_cover.png` |

## Social Cover V1

Approved 2026-12-27. Every short gets one branded cover, 1080×1920 PNG, named like its video. All
values are in `templates/social-cover-v1/cover.json`; change none without the user's approval.

| Element | Value |
|---|---|
| Photo | Top 940 px: a real, unretouched frame of the interview, fading into navy over the last 130 px. Eyes at y 470; one scale per participant (Ann 1.79, Richard 1.45), so faces never get bigger than approved. **Always edge to edge, never blurred sidebars:** for a narrow phone strip, use the scale that fills the 1080 px width (strip centre as eye x) and pick stills where the person sits farther from the camera so the face stays the approved size. If that is impossible without over-zooming, ask the user before using a subtle navy side gradient |
| Navy panel | `#0F2E43` (15, 46, 67) below the photo |
| Logo | "Crash2Claim", the 2 in orange `#F58A44` (245, 138, 68), Inter 800 62 px, ink top y 965, x 84 |
| Tagline | "REAL ACCIDENT STORIES", Inter 700 22 px, tracking 0.2, ink top y 1049 |
| Accent line | Orange, 120×10 px at y 1111 |
| Headline | Inter 850, up to 112 px (fitted to 912 px width), line height 1.02, from y 1161. 2–3 caps lines, 3–8 words, white with the `accent` line(s) orange |
| Name | First name only, Inter 700 46 px, 44 px under the headline |
| Safe area | All text inside y 240–1560: profile grids show the centre 3:4 (y 240–1680) and TikTok's view count covers ~y 1560–1680 |
| Not used | No bands, borders, CTA, URL, last names, outcome claims or sensational words |

**Headlines:** specific to what the short actually says, plain and factual, preferably the
participant's own words ("IT'S OKAY / TO CRY"). No fear-based or exaggerated wording, no
outcomes, no company names on the cover, never reused across clips (`studio.cover` refuses
duplicates in a list).

**Stills:** pick from a contact sheet of the source: eyes open, natural expression, mouth closed or
mid-word but relaxed, a different frame for every cover of the same person. For phone strips, scan
the source for the smallest face widths (OpenCV) first: those frames allow edge-to-edge framing.

**Commands:**

```bash
python3 -m studio.cover participants/<p>/covers.json --grid   # shorts made outside studio.shorts
python3 -m studio.cover --zip                                  # output/thumbnails/Crash2Claim_Social_Covers.zip
```

Shorts made with `studio.shorts` get their cover automatically from the config's `social_cover`.

## Reference: the approved Ann set

| File | Title | Bites | Length |
|---|---|---|---|
| Ann_Short1_Pickup_Truck.mp4 | Hit by a Pickup Truck With My Grandkids in the Car | exploded → burger → green → truck → smashed → screaming → scariest | 32.00 s |
| Ann_Short2_Four_Grandkids.mp4 | Holding My Four Grandkids After the Crash | fear → turned / goose eggs → lap | 31.24 s |
| Ann_Short3_Drunk_Driver.mp4 | The Driver Who Hit Us Was Drunk | drunk → right → green → vigilant → right thing → lesson | 30.96 s |
| Ann_Short4_Guilt.mp4 | The Guilt No One Talks About After a Crash | cry → physical → struggled → protector → fear → knots → I cried | 34.68 s |

Reproduce any of them with `python3 -m studio.shorts ads/ann/ann-1-pickup.json`. This needs
`media/ann/edit/ann_edit_studio.mp4` and `participants/ann/transcript_edit.json`.
