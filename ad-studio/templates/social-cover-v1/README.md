# Crash2Claim Social Cover V1

The approved branded cover for every Crash2Claim Short on TikTok and Instagram (approved by the user
on 2026-12-27). It is part of **Crash2Claim V2 Impact — Ann Standard v1.1**; the full spec is in
`../ann-standard/STANDARD.md` under *Social Cover V1*.

- `cover.json`: every color, size and position. Do not change without the user's approval; an
  approved change becomes Social Cover V2.
- Renderer: `studio/cover.py` (Pillow, Inter variable font, OpenCV face finder).

## Make covers

**New shorts (studio.shorts):** add to each `ads/<p>/<p>-<n>-<slug>.json`:

```json
"social_cover": { "headline": ["IT'S OKAY", "TO CRY"], "accent": ["TO CRY"], "t": 58.0 }
```

and once in `participants/<p>/shorts.json`: `"cover_name": "Ann", "cover_scale": 1.4` (plus
`"cover_sharpen": 70` for low-resolution phone or Zoom strips). `python3 -m studio.shorts …` then
writes `output/thumbnails/social/<Name>/<P>_Short<n>_<Slug>.png` and QA checks it.

**Shorts made elsewhere:** list them in `participants/<p>/covers.json` (see Ann's and Richard's):

```bash
python3 -m studio.cover participants/<p>/covers.json --grid
python3 -m studio.cover --zip
```

- `video`: the delivered video file; the PNG gets the same name.
- `headline` and `accent`: 2–3 caps lines, 3–8 words, unique per clip, plain and factual.
- `still`: `source` video, time `t`, optional `clip` (phone strip box), `scale` (one per
  participant: keeps faces the approved size), `eye` [x, y] to set the framing by hand.

`--grid` writes `_TikTok_Grid_Preview.png` (centre 3:4 crops with a view-count overlay). The tool
fails any cover whose text leaves the safe area (y 240–1560) or whose headline is outside 3–8 words.

## Editing a cover by hand

All covers are drawn from these JSON files, so edit the headline or still time and re-run the
command. For a one-off manual edit in a design app, match the values in `cover.json`: canvas
1080×1920, navy (15, 46, 67), orange (245, 138, 68), Inter 800/700/850, left margin 84 px.
