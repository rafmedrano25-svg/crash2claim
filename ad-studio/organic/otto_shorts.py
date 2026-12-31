"""Otto & Miles Ep 2 ("Everything's bigger in Texas") cut into two vertical shorts with the approved
Share Your Story outro (crash2claim.com/apply).  cd ad-studio && python3 organic/otto_shorts.py"""
import os
import subprocess
import sys

import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import fifteen as F  # noqa: E402
import fifteen_variations as V  # noqa: E402
import otto_outro as OT  # noqa: E402
from fifteen import O, SR, M, wordmark_c  # noqa: E402

SRC = "media/otto/raw/otto_ep2.mp4"
OUT = "output/Otto & Miles/Ep2 Texas Shorts"
WORK = "media/otto/work"
FPS = 30
os.makedirs(OUT, exist_ok=True)
CLIPS = {   # name: (in, out, end-card seconds); cut points sit in measured pauses between sentences
    "Otto_Miles_Ep2_Texas_Fatal_Crashes": (0.00, 11.84, 2.6),
    "Otto_Miles_Ep2_Texas_Miles": (15.44, 28.44, 2.1),
}
SIGNATURE = "--signature" in sys.argv     # Otto & Miles signature outro instead of the Share Your Story card
EP_END = (28.40, 30.30)                   # the episode's own closing music tail, carried under the signature card
if SIGNATURE:
    OUT = "output/Otto & Miles/Ep2 Texas Shorts - Signature Outro"
    os.makedirs(OUT, exist_ok=True)
    CLIPS = {k: (a, b, 1.9) for k, (a, b, _) in CLIPS.items()}


def frames(a, b):
    p = subprocess.Popen(["ffmpeg", "-nostdin", "-v", "error", "-ss", f"{a}", "-t", f"{b - a}", "-i", SRC,
                          "-vf", f"fps={FPS},scale=1080:1920", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"],
                         stdout=subprocess.PIPE)
    while True:
        raw = p.stdout.read(1080 * 1920 * 3)
        if len(raw) < 1080 * 1920 * 3:
            break
        yield Image.fromarray(np.frombuffer(raw, np.uint8).reshape(1920, 1080, 3))
    p.wait()


def endcard(bg, q):
    cv = Image.new("RGBA", (O.W, O.H), O.NAVY + (255,))
    cv.paste(bg)
    O.pop(cv, F.headline(["EVERY STORY", "MATTERS."], ["MATTERS."], 96), 540, 640, q, 0.0, dur=0.15)
    O.pop(cv, V.fit_button("SHARE YOUR STORY"), 540, 900, q, 0.08)
    O.pop(cv, wordmark_c(80), 540, 1070, q, 0.22)
    O.pop(cv, V.fit_text("crash2claim.com/apply", 46), 540, 1165, q, 0.3)
    return cv


def render(name, a, b, ec):
    dur = (b - a) + ec
    vid = f"{WORK}/{name}_v.mp4"
    w = subprocess.Popen(["ffmpeg", "-nostdin", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", "1080x1920",
                          "-r", str(FPS), "-i", "-", "-c:v", "libx264", "-preset", "slow", "-crf", "15", "-pix_fmt", "yuv420p",
                          "-profile:v", "high", vid], stdin=subprocess.PIPE)
    last, n = None, 0
    for im in frames(a, b):
        w.stdin.write(im.tobytes())
        last, n = im, n + 1
    if SIGNATURE:
        layers = OT.card_layers()
        for k in range(int(round(ec * FPS))):
            w.stdin.write(OT.card_frame(k / FPS, last.convert("RGB"), layers).tobytes())
    else:
        bg = O.blurred_bg(np.asarray(last), darken=0.72)
        for k in range(int(round(ec * FPS))):
            w.stdin.write(endcard(bg, k / FPS).convert("RGB").tobytes())
    w.stdin.close()
    w.wait()
    # audio: the episode's own mix for the clip, then a whoosh and a short tail into the outro
    raw = subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-ss", f"{a}", "-t", f"{b - a}", "-i", SRC, "-ac", "2",
                          "-ar", str(SR), "-f", "f32le", "-"], capture_output=True, check=True).stdout
    x = np.frombuffer(raw, np.float32).reshape(-1, 2).astype(np.float64).copy()
    fi, fo = int(0.01 * SR), int(0.12 * SR)
    x[:fi] *= np.linspace(0, 1, fi)[:, None]
    x[-fo:] *= np.linspace(1, 0, fo)[:, None]
    nt = int((n / FPS + ec) * SR)
    mix = np.zeros((nt, 2))
    mix[:len(x)] += x[:nt]
    if SIGNATURE:
        raw = subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-ss", f"{EP_END[0]}", "-t", f"{EP_END[1] - EP_END[0]}",
                              "-i", SRC, "-ac", "2", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True, check=True).stdout
        tail = np.frombuffer(raw, np.float32).reshape(-1, 2).astype(np.float64).copy()
        f2 = int(0.02 * SR)
        tail[:f2] *= np.linspace(0, 1, f2)[:, None]
        tail *= np.clip(np.linspace(1.25, 0, len(tail)), 0, 1)[:, None] ** 1.5     # smooth fade-out
        i0 = int(n / FPS * SR)
        mix[i0:i0 + len(tail)] += tail[: max(0, nt - i0)]
    else:
        rng = np.random.default_rng(5)
        O.put(mix, M.sfx_sound("whoosh", rng), n / FPS - 0.12, -10)
        O.put(mix, M.sfx_sound("chime", rng), n / FPS + 0.25, -16)
    O.write_wav(f"{WORK}/{name}_premix.wav", mix)
    O.loudnorm(f"{WORK}/{name}_premix.wav", f"{WORK}/{name}.wav")
    O.mux(vid, f"{WORK}/{name}.wav", f"{OUT}/{name}.mp4")
    print("done", name, round(n / FPS + ec, 2))


if __name__ == "__main__":
    for k, (a, b, ec) in CLIPS.items():  # noqa
        render(k, a, b, ec)
