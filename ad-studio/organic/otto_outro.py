"""Otto & Miles signature outro: "More miles." (white) / "More Otto." (coral), Inter, centred on Crash2Claim navy.

  cd ad-studio && python3 organic/otto_outro.py <episode.mp4> <out.mp4> --cut <seconds> [--dur 1.9]

Everything before --cut (the end of the episode's final scene) is kept frame for frame and the episode's
audio continues under the card with a smooth fade-out. The card dissolves in from the final scene, then
the two lines fade in, staggered.
"""
import argparse
import subprocess
import sys
import os

import numpy as np
from PIL import Image

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from studio import common as C  # noqa: E402
from studio.overlay import text_img  # noqa: E402

SIZE, WEIGHT, GAP = 120, 800, 18           # both lines identical size and weight
DISSOLVE = 0.30                            # final scene -> navy
LINES = [("More miles.", C.WHITE, 0.30), ("More Otto.", C.ORANGE, 0.60)]   # text, colour, start (s)
FADE = 0.45


def card_layers():
    ims = [text_img(t, SIZE, WEIGHT, col) for t, col, _ in LINES]
    ims = [im.crop((0, 0, im.width, im.height)) for im in ims]
    lh = max(im.height for im in ims)
    total = lh * 2 + GAP
    y0 = (1920 - total) / 2
    return [(im, (1080 - im.width) // 2, int(y0 + k * (lh + GAP) + (lh - im.height) / 2), LINES[k][2])
            for k, im in enumerate(ims)]


def card_frame(t, last, layers):
    navy = Image.new("RGB", (1080, 1920), C.NAVY)
    base = Image.blend(last, navy, C.ease_in_out_cubic(min(1.0, t / DISSOLVE))) if t < DISSOLVE else navy
    cv = base.convert("RGBA")
    for im, x, y, st in layers:
        a = C.ease_out_cubic(C.prog(t, st, FADE))
        if a <= 0:
            continue
        lay = im.copy()
        lay.putalpha(lay.getchannel("A").point(lambda v: int(v * a)))
        cv.alpha_composite(lay, (x, int(y + (1 - a) * 14)))
    return cv.convert("RGB")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("src")
    ap.add_argument("out")
    ap.add_argument("--cut", type=float, required=True)
    ap.add_argument("--dur", type=float, default=1.9)
    a = ap.parse_args()
    fps = round(eval(subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries",
                                     "stream=r_frame_rate", "-of", "csv=p=0", a.src],
                                    capture_output=True, text=True).stdout.strip()))
    nk = int(round(a.cut * fps))
    nc = int(round(a.dur * fps))
    total = (nk + nc) / fps
    rd = subprocess.Popen(["ffmpeg", "-nostdin", "-v", "error", "-i", a.src, "-frames:v", str(nk), "-vf",
                           "scale=1080:1920", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], stdout=subprocess.PIPE)
    sr = 48000
    wr = subprocess.Popen(["ffmpeg", "-nostdin", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", "1080x1920",
                           "-r", str(fps), "-i", "-", "-i", a.src, "-map", "0:v", "-map", "1:a",
                           "-af", f"afade=t=out:st={a.cut + 0.2:.3f}:d={a.dur - 0.25:.3f},apad",
                           "-t", f"{total:.3f}", "-c:v", "libx264", "-preset", "slow", "-crf", "12", "-pix_fmt", "yuv420p",
                           "-profile:v", "high", "-c:a", "aac", "-b:a", "256k", "-ar", str(sr), "-movflags", "+faststart",
                           a.out], stdin=subprocess.PIPE)
    last = None
    for _ in range(nk):
        raw = rd.stdout.read(1080 * 1920 * 3)
        if len(raw) < 1080 * 1920 * 3:
            break
        wr.stdin.write(raw)
        last = raw
    rd.wait()
    last = Image.fromarray(np.frombuffer(last, np.uint8).reshape(1920, 1080, 3))
    layers = card_layers()
    for k in range(nc):
        wr.stdin.write(card_frame(k / fps, last, layers).tobytes())
    wr.stdin.close()
    wr.wait()
    print(a.out, round(total, 3))


if __name__ == "__main__":
    main()
