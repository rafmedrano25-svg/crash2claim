"""Ben long-form without the YouTube intro panel or outro card: the same edit (cuts, timing and audio as
BEN_YOUTUBE_LONGFORM_No_Music) on Ben's original 16:9 camera frame.
Frames where Zoom's active-speaker view still showed the interviewer use Ben's gallery tile, as in the studio source.
  cd ad-studio && python3 organic/ben_plain_longform.py"""
import json
import subprocess

import numpy as np

EDL = "media/ben/work/BEN_YOUTUBE_LONGFORM-edl.json"
AVO, GVO = "media/ben/raw/ben_avo.mp4", "media/ben/raw/ben_gvo.mp4"
AUDIO = "output/Ben/BEN_YOUTUBE_LONGFORM_No_Music.mp4"
OUT = "output/Ben/BEN_LONGFORM_Plain_Frame_No_Music.mp4"
W, H = 1280, 720

e = json.load(open(EDL))
fps = e["fps"]
seq = [s for s in e["sequence"] if "f0" in s]
gal = json.load(open("participants/ben/studio_src_gallery.json"))
nk = seq[-1]["k1"]
src = []                                   # source frame for each timeline frame; gaps run on from the previous shot
for i, s in enumerate(seq):
    src += list(range(s["f0"], s["f1"]))
    nxt = seq[i + 1]["k0"] if i + 1 < len(seq) else nk
    src += [s["f1"] + j for j in range(nxt - s["k1"])]
assert len(src) == nk and all(a <= b for a, b in zip(src, src[1:]))


def reader(p, vf=None):
    cmd = ["ffmpeg", "-nostdin", "-v", "error", "-i", p] + (["-vf", vf] if vf else []) + \
          ["-f", "rawvideo", "-pix_fmt", "rgb24", "-"]
    return subprocess.Popen(cmd, stdout=subprocess.PIPE)


ra, rg = reader(AVO), reader(GVO, f"crop=640:360:0:180,scale={W}:{H}:flags=lanczos")
dur = nk / fps
wr = subprocess.Popen(["ffmpeg", "-nostdin", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}",
                       "-r", str(fps), "-i", "-", "-i", AUDIO, "-map", "0:v", "-map", "1:a",
                       "-vf", "scale=1920:1080:flags=lanczos,unsharp=5:5:0.4", "-af", f"afade=t=out:st={dur - 0.3:.3f}:d=0.3",
                       "-t", f"{dur:.3f}", "-c:v", "libx264", "-preset", "slow", "-crf", "16", "-pix_fmt", "yuv420p",
                       "-profile:v", "high", "-c:a", "aac", "-b:a", "320k", "-ar", "48000", "-movflags", "+faststart", OUT],
                      stdin=subprocess.PIPE)
pos, fa, fg = -1, None, None
for f in src:
    while pos < f:
        fa, fg, pos = ra.stdout.read(W * H * 3), rg.stdout.read(W * H * 3), pos + 1
    wr.stdin.write(fg if f < len(gal) and gal[f] else fa)
wr.stdin.close()
wr.wait()
ra.kill()
rg.kill()
print(OUT, round(dur, 2), "gallery frames:", sum(1 for f in src if f < len(gal) and gal[f]))
