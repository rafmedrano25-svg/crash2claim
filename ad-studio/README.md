# Crash2Claim Ad Studio

> **Shorts default:** every Crash2Claim Short uses **Crash2Claim V2 Impact — Ann Standard**. See
> [`templates/ann-standard/STANDARD.md`](templates/ann-standard/STANDARD.md), or run
> `python3 -m studio.shorts ads/<p>/<p>-*.json`.

A programmatic video template for the paid "real story → attorney
evaluation" campaign. Rendering an ad for a new state, participant,
hook, CTA or length is a config change and one command. You don't need
to re-edit anything by hand.

This folder is **not** part of the public website. `netlify.toml` returns
404 for `/ad-studio/*`, and source footage, renders and caches are
git-ignored (`media/`, `output/`, `cache/`).

## Quick start

```bash
pip install faster-whisper "opencv-python-headless<5" scipy fonttools brotli pillow numpy
# ffmpeg must be on PATH (libx264 + aac)

# put the raw interview where participant.json says it is:
#   ad-studio/media/max/Max5minRaw_studio.mp4

cd ad-studio
python3 -m studio.render ads/nm-max-a.json                       # New Mexico (as configured)
python3 -m studio.render ads/nm-max-a.json --state "Arizona"     # same ad, Arizona
python3 -m studio.render ads/nm-max-a.json --states "Arizona,Texas,Nevada"
python3 -m studio.render ads/nm-max-a.json --cover-only          # just the cover image
```

Each render writes to `output/`:

| file | what |
|---|---|
| `<id>-<state>.mp4` | the ad: 1080×1920, 24 fps, H.264 High, AAC 48 kHz, −14 LUFS |
| `<id>-<state>-cover.png` | 1080×1920 cover / thumbnail |
| `<id>-<state>-sheet.jpg` | one frame per second for quick review |
| `<id>-<state>-edl.json` | source timestamps used + caption timing |

A 29 s ad renders in about 2.5 minutes on 4 CPU cores.

## V2 engine (`"engine": 2`)

V2 ads (`ads/v2/`) use a separate picture track and voice track. This allows J-cuts, L-cuts and silent beats. These are all set independently per ad:
- captions and geo overlay
- music style and start time
- framing and punches per shot
- transitions per cut
- layout and grade
- end-card design

The full option table is in `CAMPAIGN-V2.md`. Code: `studio/timeline.py`, `studio/compose.py`,
`studio/endcards.py`, `studio/music.py`.

```bash
python3 -m studio.render ads/v2/b-fast.json --out output/v2
```

## How it's organised

```
ads/_template-story-cta.json   shared look & structure: hook, transition, end card, disclaimer, music, SFX
ads/nm-max-a.json              an ad: participant + state + sound-bite sequence (+ any overrides)
ads/nm-max-b|c|d-*.json        alternate opening hooks (extend nm-max-a.json)
participants/<id>/participant.json   sound-bite library: in/out times, approved caption text, notes
participants/<id>/transcript.json    word-level transcript (faster-whisper)
studio/plan.py                 config -> frame-exact timeline; cuts snap to quiet points
studio/video.py                face-tracked 9:16 framing, push-ins, punch-ins, colour grade
studio/overlay.py              all motion graphics (hook, captions, tag, transition, end card)
studio/audio.py                voice clean-up, original generated score, SFX, ducking, loudness
studio/render.py               compositor + CLI
```

Configs can `extend` another config and override only what changes.
Any on-screen string can use `{STATE}` (upper-case) or `{State}`.

### What you can change

| to change | edit |
|---|---|
| target state | `"state"` in the ad file, or `--state` / `--states` |
| opening hook | `hook.badge`, `hook.lines`, `hook.accent` |
| sound bites / order / length | `sequence` (ids from the participant file); `tail` adds a silent beat |
| punch-in on a word | `"punch": {"word": "slammed", "zoom": 1.09}` on a sequence item |
| bridge line | `transition.lines` |
| CTA, URL, disclaimer | `end_card.*` |
| music | `music.seed` / `bpm` / `progression` for a new generated score, or `"music": {"file": "media/track.wav"}` for a licensed track |
| duration | follows from the bites + `transition.duration` + `end_card.duration`; a warning prints outside `target_duration` |

### Adding a participant

1. Put the raw interview in `media/<id>/`.
2. Transcribe with word timings (see `tools` note below) to `participants/<id>/transcript.json`.
3. Write `participants/<id>/participant.json`: pick sound bites (`in`, `out`, verbatim `text`,
   `emphasis`), set `location_label` (shown in the story tag) and add notes on anything to avoid.
4. Copy an ad file, point `participant` at the new id, list the bites.
5. Update the participant sentence in `end_card.disclaimer` (pronoun, and "not a {State} resident"
   only if that is true). If the participant **is** from the target state, rewrite it.

Transcription used for Max (Python):

```python
from faster_whisper import WhisperModel
m = WhisperModel("small.en", device="cpu", compute_type="int8")
segs, _ = m.transcribe(audio_float32_16k, word_timestamps=True, language="en")
```

## Rules the template enforces / relies on

- Captions use the approved `text` from the participant file, and their timing comes from the transcript.
  Check every new bite by ear and with a second transcription pass (see CAMPAIGN.md QA notes).
- Cuts never splice words from different sentences into a new sentence. `remove` only tightens pauses.
- No names on screen (`on_screen_name: null`). The story tag shows the participant's real home state,
  so the ad never suggests they live in the targeted state.
- The music and SFX are synthesised in `studio/audio.py`. They use no samples or third-party audio,
  so they are cleared for paid use. A licensed track can replace them.
