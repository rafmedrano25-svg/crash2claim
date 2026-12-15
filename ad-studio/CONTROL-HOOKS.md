# Max control: opening-hook tests

The **control** is `Maxvideoad.mp4`, kept unmodified as `control/Max_Control.mp4`
(read-only; video files are not committed).

| File | SHA-256 |
|---|---|
| Max_Control.mp4 (= uploaded Maxvideoad.mp4, = V2 "B Fast-Paced") | `5d8bbfda38aeb27fb993ba7766e27b2dd6bdf368eef0c611a769bafae511857e` |
| Max_V1_Flicker.mp4 | `9ad04f0937bc987dc1badfb523f1d6492323923d1f856832f3eaa36c137df0fe` |
| Max_V2_Impact.mp4 | `596dbee1860301f034f1708f270b453c5f3c12382460bec86faf08d972c4f979` |
| Max_V3_Notification.mp4 | `f8d63781c8e3107cf3564db7985d6d0c13b0b265ef42d185a6177fa82c7bdbf7` |

Each variation is the control with effects layered onto its own opening frames
(`studio/hooks.py`). Same cuts, footage, order, dialogue, end card and CTA. Same length:
20.625 s, 495 frames. Nothing is inserted before the interview.

The control opens on Max: "The vehicle behind me slammed into me." (0.00–3.21 s), with its
own punch-in on "slammed" at frame 37 (1.54 s).

| Variation | Picture (sound off) | Sound | Changed frames |
|---|---|---|---|
| V1 Flicker | Frame 1 drops to a dark RGB-split glitch with a few shifted scan bands, then a brief flare and a softer echo. One burst, over by 0.21 s, with no repeat flashing. Frame 0 stays clean for the thumbnail. | A short, bright digital ping (2.35 kHz) at 0.04 s | 1–5 |
| V2 Impact | Opens on an 11% punch-in that settles over about 0.3 s, with a decaying camera shake and one frame of motion blur on the hit. A lighter shake echoes the existing punch-in on "slammed". | A low sub-drop impact with a short crack | 0–11, 37–43 |
| V3 Notification | An elastic frame "pop" with an orange (brand) edge glow sweeping in from the borders. A lighter repeat lands on "slammed". | An original two-note glass chime (E6→B6) | 0–12, 37–45 |

**About V3.** The control has no captions: the V2 batch removed them all. So there was no
opening caption to animate, and the emphasis acts on the frame itself. It deliberately
avoids anything that looks like a phone notification banner or system UI, because Meta
rejects ads that imitate system notifications. If a caption is wanted, it would be a new
element on top of the control, which is a separate decision.

## QA (all three)
- 1080×1920, 24 fps, H.264 High yuv420p bt709, AAC-LC 48 kHz stereo 320 kbps, +faststart.
  495 frames and 20.625 s, as in the control.
- Picture after the effect frames matches the control at 49.9 dB PSNR on average, which is
  visually lossless. Re-encoding uses x264 CRF 14, and untouched frames are passed through
  in YUV with no colour conversion.
- Audio is sample-aligned with the control (0-sample cross-correlation lag). After 3 s, the
  difference from the control is −55 to −59 dB, which is AAC generation loss only.
  Integrated loudness is −14.0 LUFS, unchanged.
- The sound effects sit under the dialogue in every 100 ms window. Loudest is V2's impact
  on its first hit, about 2 dB under the voice and mostly sub-bass. Over the first 2 s
  they average 13–19 dB under the dialogue.
- A Whisper (medium.en) transcript of the first 5 s matches the control word for word in
  all three.
- All sounds are synthesised in code: original and cleared for paid use.

Rebuild:
```
python3 -m studio.hooks control/Max_Control.mp4 --style flicker      --out output/control-tests/Max_V1_Flicker.mp4
python3 -m studio.hooks control/Max_Control.mp4 --style impact       --accent 1.5417 --out output/control-tests/Max_V2_Impact.mp4
python3 -m studio.hooks control/Max_Control.mp4 --style notification --accent 1.5417 --out output/control-tests/Max_V3_Notification.mp4
```
