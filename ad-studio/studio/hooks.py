"""Scroll-stopping hook layers for a FINISHED ad: change only the first seconds,
leave every other frame and sample as it was.

    python3 -m studio.hooks CONTROL.mp4 --style flicker      --out Max_V1_Flicker.mp4
    python3 -m studio.hooks CONTROL.mp4 --style impact       --out Max_V2_Impact.mp4 --accent 1.51
    python3 -m studio.hooks CONTROL.mp4 --style notification --out Max_V3_Notification.mp4 --accent 1.51

How quality is preserved:
  * frames are decoded as raw YUV 4:2:0; frames outside the effect window are passed
    to the encoder byte-for-byte as decoded (no colour conversion);
  * only effect frames are converted to RGB, modified and converted back;
  * the video is re-encoded near-losslessly (x264 CRF 14, same profile/level/GOP/colour tags);
  * sound effects are added to the decoded original audio; a limiter set above the
    original's peaks only touches the effect moments.
--accent is the time (s) of an existing emphasis beat (e.g. a punch-in word) that some
styles echo lightly. The input file is only ever read.
"""
import argparse
import json
import math
import os
import subprocess
import tempfile

import cv2
import numpy as np

from .audio import SR, bp, hp, lp, note

W, H = 1080, 1920
ORANGE = np.array([255, 90, 54], np.float32)


def probe(p):
    out = subprocess.run(["ffprobe", "-v", "error", "-show_entries",
                          "stream=codec_type,width,height,r_frame_rate,nb_frames,sample_rate,channels,bit_rate",
                          "-of", "json", p], capture_output=True, text=True, check=True).stdout
    s = json.loads(out)["streams"]
    v = next(x for x in s if x["codec_type"] == "video")
    a = next(x for x in s if x["codec_type"] == "audio")
    num, den = map(int, v["r_frame_rate"].split("/"))
    return {"w": int(v["width"]), "h": int(v["height"]), "fps": num / den, "fps_str": v["r_frame_rate"],
            "frames": int(v["nb_frames"]), "sr": int(a["sample_rate"]), "ch": int(a["channels"])}


# ---- frame helpers (RGB float32) ------------------------------------------------
def affine(img, scale=1.0, dx=0.0, dy=0.0):
    h, w = img.shape[:2]
    M = cv2.getRotationMatrix2D((w / 2, h / 2), 0, scale)
    M[0, 2] += dx
    M[1, 2] += dy
    return cv2.warpAffine(img, M, (w, h), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT)


def cover_scale(dx, dy, w, h):
    """Smallest zoom that keeps a shifted frame free of empty edges."""
    return 1.0 + 2 * max(abs(dx) / w, abs(dy) / h) + 0.002


def rgb_split(img, px):
    out = img.copy()
    out[..., 0] = affine(img[..., 0], dx=-px)
    out[..., 2] = affine(img[..., 2], dx=px)
    return out


def band_shift(img, rng, n):
    out = img.copy()
    h, w = img.shape[:2]
    for _ in range(n):
        bh = int(rng.integers(24, 110))
        y = int(rng.integers(int(h * 0.12), int(h * 0.85)))
        sh = int(rng.integers(28, 70)) * (1 if rng.random() < 0.5 else -1)
        out[y:y + bh] = np.roll(img[y:y + bh], sh, axis=1)
    return out


_edge = {}


def edge_glow(w, h, width):
    key = (w, h, width)
    if key not in _edge:
        yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
        d = np.minimum(np.minimum(xx, w - 1 - xx), np.minimum(yy, h - 1 - yy))
        _edge[key] = np.exp(-d / width)[..., None]
    return _edge[key]


def screen(img, color, alpha):
    """Screen-blend a colour layer with per-pixel alpha."""
    layer = color * alpha
    return 255 - (255 - img) * (1 - layer / 255)


# ---- styles: return {frame_index: fn(rgb)->rgb} and a list of (time, sound) ---------------
def style_flicker(info, accent):
    rng = np.random.default_rng(21)
    fx = {
        # frame 0 stays clean (it can be the auto thumbnail); the burst is over by 0.25 s
        1: lambda im: band_shift(rgb_split(im * 0.38, 11), rng, 3),
        2: lambda im: np.clip(im * 1.12, 0, 255),
        3: lambda im: band_shift(rgb_split(np.clip(im * 1.22 + 8, 0, 255), 6), rng, 1),
        4: lambda im: im,
        5: lambda im: rgb_split(im * 0.86, 3),
    }
    return fx, [(1 / info["fps"], "ping")]


def style_impact(info, accent):
    fps = info["fps"]
    fx = {}
    for f in range(int(0.5 * fps)):
        t = f / fps

        def fn(im, t=t):
            punch = 1 + 0.11 * math.exp(-t / 0.11)                     # snaps in, settles in ~0.3 s
            amp = 24 * math.exp(-t / 0.13)
            dx = amp * math.sin(t * 2 * math.pi * 11)
            dy = amp * 0.7 * math.cos(t * 2 * math.pi * 9 + 0.8)
            s = max(punch, cover_scale(dx, dy, im.shape[1], im.shape[0]))
            out = affine(im, s, dx, dy)
            if t < 0.09:                                               # a hint of motion blur on the hit
                k = int(9 - t * 60) | 1
                out = cv2.blur(out, (k, k // 2 | 1))
            return out
        fx[f] = fn
    if accent is not None:                                             # echo on the existing punch-in
        a0 = int(round(accent * fps))
        for k in range(int(0.3 * fps)):
            t = k / fps

            def fn2(im, t=t):
                amp = 9 * math.exp(-t / 0.09)
                dx = amp * math.sin(t * 2 * math.pi * 12)
                dy = amp * 0.6 * math.cos(t * 2 * math.pi * 10)
                return affine(im, cover_scale(dx, dy, im.shape[1], im.shape[0]), dx, dy)
            fx[a0 + k] = fn2
    return fx, [(0.0, "impact")]


def style_notification(info, accent):
    fps = info["fps"]
    fx = {}

    def pulse(t0, strength, frames):
        for k in range(frames):
            t = k / fps

            def fn(im, t=t):
                # elastic "pop" of the frame + an orange ring that sweeps in from the edges
                pop = 1 + strength * 0.05 * math.exp(-t / 0.12) * math.sin(min(t, 0.4) / 0.4 * math.pi * 2.2 + 0.6)
                out = affine(im, max(1.0, pop))
                width = 40 + 160 * (t / (frames / fps))
                a = strength * 0.75 * math.exp(-t / 0.2)
                return screen(out, ORANGE, edge_glow(im.shape[1], im.shape[0], width) * a)
            fx[int(round(t0 * fps)) + k] = fn
    pulse(0.0, 1.0, int(0.55 * fps))
    if accent is not None:
        pulse(accent, 0.5, int(0.4 * fps))
    return fx, [(0.0, "notify")]


STYLES = {"flicker": style_flicker, "impact": style_impact, "notification": style_notification}


# ---- sounds (synthesised; original, cleared for paid use) -------------------------------------
def sound(kind, rng):
    if kind == "ping":
        n = int(0.6 * SR)
        x = np.arange(n) / SR
        f = 2350 * (1 + 0.04 * np.exp(-x * 60))
        y = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-x * 9)
        y += 0.35 * np.sin(2 * np.pi * 4700 * x) * np.exp(-x * 18)
        y += hp(rng.standard_normal(n), 6000) * np.exp(-x * 400) * 0.4            # digital click
        y[: int(0.002 * SR)] *= np.linspace(0, 1, int(0.002 * SR))
        return np.stack([y * 0.9, y], 1) * 0.15
    if kind == "impact":
        n = int(1.2 * SR)
        x = np.arange(n) / SR
        sub = np.sin(2 * np.pi * np.cumsum(34 + 30 * np.exp(-x * 7)) / SR) * np.exp(-x * 3.4)
        body = lp(rng.standard_normal(n), 1200) * np.exp(-x * 30) * 0.5
        crack = hp(rng.standard_normal(n), 2500) * np.exp(-x * 160) * 0.35
        tail = lp(rng.standard_normal(n), 300) * np.exp(-x * 5) * 0.15
        y = lp(sub, 140) * 1.0 + body + crack + tail
        y[: int(0.001 * SR)] *= np.linspace(0, 1, int(0.001 * SR))
        return np.stack([y, y], 1) * 0.17
    if kind == "notify":
        n = int(0.9 * SR)
        x = np.arange(n) / SR
        y = np.zeros(n)
        for t0, nn in ((0.0, 88), (0.085, 95)):               # E6 -> B6, soft glassy bell
            a = int(t0 * SR)
            xx = x[: n - a]
            f = note(nn)
            tone = (np.sin(2 * np.pi * f * xx) + 0.3 * np.sin(2 * np.pi * f * 2.0 * xx) * np.exp(-xx * 10)
                    + 0.12 * np.sin(2 * np.pi * f * 3.01 * xx) * np.exp(-xx * 18)) * np.exp(-xx * 7)
            tone[: int(0.003 * SR)] *= np.linspace(0, 1, int(0.003 * SR))
            y[a:] += tone
        return np.stack([y * 0.95, y], 1) * 0.11
    raise ValueError(kind)


def process_audio(src, cues, wav_out, level_db):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", src, "-vn", "-ac", "2", "-ar", str(SR), "-f", "f32le", "-"],
                         capture_output=True, check=True).stdout
    a = np.frombuffer(raw, np.float32).reshape(-1, 2).astype(np.float64).copy()
    rng = np.random.default_rng(5)
    g = 10 ** (level_db / 20)
    for t, kind in cues:
        s = sound(kind, rng) * g
        i = int(round(t * SR))
        s = s[: len(a) - i]
        a[i:i + len(s)] += s
    pre = wav_out + ".f32"
    a.astype(np.float32).tofile(pre)
    # limiter ceiling sits above the control's own peaks (-1.5 dBTP), so only effect moments can be touched
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", pre,
                    "-af", "alimiter=limit=0.891:attack=1:release=40:level=disabled:latency=1",
                    "-c:a", "pcm_s24le", wav_out], check=True)
    os.remove(pre)


def build(src, style, out, accent=None, level_db=0.0, crf=14):
    info = probe(src)
    w, h = info["w"], info["h"]
    fx, cues = STYLES[style](info, accent)
    with tempfile.TemporaryDirectory() as td:
        wav = os.path.join(td, "a.wav")
        process_audio(src, cues, wav, level_db)
        dec = subprocess.Popen(["ffmpeg", "-v", "error", "-i", src, "-f", "rawvideo", "-pix_fmt", "yuv420p", "-"],
                               stdout=subprocess.PIPE)
        enc = subprocess.Popen([
            "ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "yuv420p", "-s", f"{w}x{h}",
            "-r", info["fps_str"], "-i", "-", "-i", wav, "-map", "0:v", "-map", "1:a",
            "-c:v", "libx264", "-preset", "slow", "-crf", str(crf), "-profile:v", "high", "-level", "4.2",
            "-pix_fmt", "yuv420p", "-g", str(round(info["fps"] * 2)), "-bf", "2",
            "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv",
            "-c:a", "aac", "-b:a", "320k", "-ar", str(SR), "-ac", "2",
            "-t", f"{info['frames'] / info['fps']:.6f}",
            "-movflags", "+faststart", out], stdin=subprocess.PIPE)
        fsize = w * h * 3 // 2
        i = 0
        while True:
            buf = dec.stdout.read(fsize)
            if len(buf) < fsize:
                break
            if i in fx:
                yuv = np.frombuffer(buf, np.uint8).reshape(h * 3 // 2, w)
                rgb = cv2.cvtColor(yuv, cv2.COLOR_YUV2RGB_I420).astype(np.float32)
                rgb = np.clip(fx[i](rgb), 0, 255).astype(np.uint8)
                buf = cv2.cvtColor(rgb, cv2.COLOR_RGB2YUV_I420).tobytes()
            enc.stdin.write(buf)
            i += 1
        enc.stdin.close()
        enc.wait()
        dec.wait()
    return {"frames": i, "effect_frames": sorted(fx), "cues": cues}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("src")
    ap.add_argument("--style", required=True, choices=sorted(STYLES))
    ap.add_argument("--out", required=True)
    ap.add_argument("--accent", type=float, default=None, help="time of an existing emphasis beat to echo")
    ap.add_argument("--sfx-db", type=float, default=0.0, help="sound-effect level trim")
    ap.add_argument("--crf", type=int, default=14, help="x264 CRF for the re-encode (lower = closer to the input)")
    a = ap.parse_args()
    if os.path.abspath(a.src) == os.path.abspath(a.out):
        raise SystemExit("refusing to overwrite the input file")
    r = build(a.src, a.style, a.out, a.accent, a.sfx_db, a.crf)
    last = max(r["effect_frames"])
    print(f"{a.out}: {r['frames']} frames, effects on frames {min(r['effect_frames'])}-{last} "
          f"(<= {last / probe(a.src)['fps']:.2f}s), sounds {r['cues']}")


if __name__ == "__main__":
    main()
