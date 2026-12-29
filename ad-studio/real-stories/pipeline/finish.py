"""Finish a Real Stories video: picture repairs, sound design, mix, branded outro.

    python3 -m pipeline.finish stories/max.json [--logo A|B|C] [--audio-only]

Never writes to media/ (the approved originals).
"""
import argparse
import glob
import json
import os
import re
import subprocess

import cv2
import numpy as np

from . import outro, sonic_logos, synth
from .uncaption import stream

STD = json.load(open(f"{outro.HERE}/standard.json"))
SR = STD["audio"]["rate"]
V = STD["video"]


# ------------------------------------------------------------------ picture
def retag(cfg, fr):
    """Drop words from a name tag, keeping the tag, type and remaining words pixel for pixel."""
    x0, y0, x1, y1 = cfg["box"]
    t = fr[y0:y1, x0:x1].astype(np.float32)
    inner = slice(cfg["bar_end"] - x0, x1 - x0 - 12)
    lum = t[:, inner].max(2)
    m = np.zeros(t.shape[:2], np.uint8)
    m[:, inner] = lum > np.median(lum) + 14
    m = cv2.dilate(m, np.ones((7, 7), np.uint8))
    m[:, : inner.start] = 0
    m[:, inner.stop:] = 0
    m[:6] = m[-6:] = 0
    bg = cv2.GaussianBlur(cv2.inpaint(t.astype(np.uint8), m, 5, cv2.INPAINT_TELEA).astype(np.float32), (0, 0), 1.2)
    out = np.where(m[..., None] > 0, bg, t)
    gaps = [b[0] - a[1] for a, b in zip(cfg["keep"], cfg["keep"][1:])]
    gaps = [min(g, 12) for g in gaps]
    total = sum(b - a for a, b in cfg["keep"]) + sum(gaps)
    x = cfg["bar_end"] - x0 + ((x1 - cfg["bar_end"]) - total) // 2
    delta = np.where(m[..., None] > 0, t - bg, 0)
    for i, (a, b) in enumerate(cfg["keep"]):
        out[:, x:x + b - a] += delta[:, a - x0:b - x0]
        x += b - a + (gaps[i] if i < len(gaps) else 0)
    fr[y0:y1, x0:x1] = np.clip(out, 0, 255)
    return fr


def patch(cfg, fr):
    """Fill a small glitch over flat background from the columns either side."""
    x0, y0, x1, y1 = cfg["box"]
    l, r = (cv2.blur(fr[y0:y1, c - 2:c + 3].astype(np.float32), (5, 7)).mean(1, keepdims=True) for c in (x0 - 3, x1 + 3))
    u = np.linspace(0, 1, x1 - x0)[None, :, None]
    fr[y0:y1, x0:x1] = np.clip(l * (1 - u) + r * u, 0, 255)
    return fr


def grade(s, fr):
    if "zoom" in s:
        z, (ax, ay) = s["zoom"], s["anchor"]
        w, h = V["w"], V["h"]
        M = np.float32([[z, 0, ax * w * (1 - z)], [0, z, ay * h * (1 - z)]])
        fr = cv2.warpAffine(fr, M, (w, h), flags=cv2.INTER_LANCZOS4)
    f = fr.astype(np.float32) / 255
    if "tame_cyan" in s:
        hsv = cv2.cvtColor(f, cv2.COLOR_BGR2HSV)
        near = np.exp(-0.5 * ((hsv[..., 0] - 200) / 22) ** 2) * np.clip((hsv[..., 1] - 0.25) / 0.3, 0, 1)
        hsv[..., 1] *= 1 - s["tame_cyan"] * near
        f = cv2.cvtColor(hsv, cv2.COLOR_HSV2BGR)
    if "gamma" in s:
        f = np.power(np.clip(f, 0, 1), s["gamma"])
    if "rgb" in s:
        f = f * np.array(s["rgb"][::-1], np.float32)
    if "sat" in s:
        g = f @ np.array([0.0722, 0.7152, 0.2126], np.float32)
        f = g[..., None] + (f - g[..., None]) * s["sat"]
    return np.clip(f * 255 + 0.5, 0, 255).astype(np.uint8)


def picture(st, path):
    v = V
    enc = subprocess.Popen(
        ["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{v['w']}x{v['h']}", "-r", str(v["fps"]), "-i", "-",
         "-vf", "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p", "-c:v", "libx264", "-preset", v["preset"], "-crf", str(v["crf"]),
         "-maxrate", v["maxrate"], "-bufsize", v["bufsize"], "-profile:v", "high", "-level", "4.2", "-g", "48", "-bf", "2",
         "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv", path], stdin=subprocess.PIPE)
    cap = stream(st["source"], v["fps"])
    unc = st.get("uncaption", {}).get("enabled", True) and st.get("uncaption")
    free = {int(os.path.basename(p)[:4]): p for p in glob.glob(f"cache/{st['id']}/caption-free/*.png")} if unc else {}
    if unc and len(free) != unc["off"] - unc["on"] + 1:
        raise SystemExit("run pipeline.uncaption first")
    for n in range(st["content_frames"]):
        fr = next(cap)
        if n in free:
            fr = cv2.imread(free[n])
        for key, fn in (("retag", retag), ("patch", patch)):
            c = st.get(key)
            if c and c["frames"][0] <= n <= c["frames"][1]:
                fr = fn(c, fr)
        for s in st["picture"]:
            if s["frames"][0] <= n < s["frames"][1]:
                fr = grade(s, fr)
        enc.stdin.write(fr.tobytes())
    cap.close()
    for f in outro.frames(STD["outro"], fr[..., ::-1].astype(np.float32)):
        enc.stdin.write(f[..., ::-1].tobytes())
    enc.stdin.close()
    assert enc.wait() == 0


# ------------------------------------------------------------------ sound
def db(x):
    return 10 ** (x / 20)


def load(path):
    p = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-vn", "-ac", "2", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True, check=True)
    return np.frombuffer(p.stdout, "<f4").reshape(-1, 2).astype(np.float64)


def voice_activity(x):
    """0..1 envelope of speech in the approved mix. Uses 2.2-8 kHz, where the music beds and siren are silent."""
    b = synth.filt(x.mean(1), [2200, 8000], "band", 4)
    k = int(0.03 * SR)
    e = np.sqrt(np.convolve(b ** 2, np.ones(k) / k, "same"))
    on = np.clip((20 * np.log10(e + 1e-9) + 56) / 8, 0, 1)
    out, a, r = np.empty_like(on), np.exp(-1 / (0.02 * SR / 48)), np.exp(-1 / (0.30 * SR / 48))
    s = 0.0
    for i in range(0, len(on), 48):
        c = a if on[i] > s else r
        s = c * s + (1 - c) * on[i]
        out[i:i + 48] = s
    return out


def stems(st, logo):
    a = STD["audio"]
    T = st["content_frames"] / V["fps"]
    n = int(round((T + STD["outro"]["frames"] / V["fps"]) * SR))
    src = load(st["source"])[:n]
    src = np.pad(src, ((0, n - len(src)), (0, 0)))
    t = np.arange(n) / SR
    auto = np.array(st["bed_automation"])
    f0, f1 = st["source_fade_out"]
    fade = np.cos(np.clip((t - f0) / (f1 - f0), 0, 1) * np.pi / 2) ** 2
    base = src * (db(np.interp(t, auto[:, 0], auto[:, 1]) + st["voice_gain_db"]) * fade)[:, None]
    sfx = np.zeros((n, 2))
    for c in st["cues"]:
        y = synth.CUES[c["fx"]](**c.get("args", {})) * db(c["db"])
        i = int(round(c["at"] * SR))
        y = y[: n - i]
        sfx[i:i + len(y)] += y
    sfx *= db(a["sfx_duck_db"] * voice_activity(src))[:, None]
    end = np.cos(np.clip((t - (T - 0.05)) / 0.3, 0, 1) * np.pi / 2) ** 2      # effects clear out for the logo
    sfx *= end[:, None]
    lg = np.zeros((n, 2))
    if logo:
        y = sonic_logos.build(logo) * db(a["logo_db_in_mix"])
        i = int(round(T * SR))
        y = y[: n - i]
        lg[i:i + len(y)] = y
    return base, sfx, lg


def master(x, path):
    a = STD["audio"]
    raw = x.astype("<f4").tobytes()
    pipe = ["-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "-"]

    def measure(b, extra=""):
        e = subprocess.run(["ffmpeg", "-hide_banner", *pipe, "-af", extra + "ebur128=peak=true", "-f", "null", "-"], input=b, capture_output=True).stderr.decode()
        s = e[e.rindex("Summary"):]
        return float(re.search(r"I:\s+(-?[\d.]+)", s)[1]), float(re.search(r"Peak:\s+(-?[\d.]+)", s)[1])
    g = a["lufs"] - measure(raw)[0]
    lim = ""
    for _ in range(4):                                       # static gain + transparent peak limiter, never a pumping AGC
        lim = f"volume={g:.3f}dB,aresample=192000,alimiter=limit={db(a['true_peak'] - 0.3):.4f}:attack=3:release=60:level=false,aresample={SR},"
        i, tp = measure(raw, lim)
        g += a["lufs"] - i
    subprocess.run(["ffmpeg", "-v", "error", "-y", *pipe, "-af", lim.rstrip(","), "-c:a", "pcm_s24le", path], input=raw, check=True)
    return i, tp


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("story")
    ap.add_argument("--logo", default=STD["sonic_logo"]["approved"] or STD["sonic_logo"]["review_default"])
    ap.add_argument("--audio-only", action="store_true", help="reuse the rendered picture")
    q = ap.parse_args()
    st = json.load(open(q.story))
    os.makedirs("cache/render", exist_ok=True)
    os.makedirs("output", exist_ok=True)
    pic, wav = f"cache/render/{st['id']}.mp4", f"cache/render/{st['id']}.wav"
    if not q.audio_only:
        picture(st, pic)
    b, s, l = stems(st, q.logo)
    np.savez_compressed(f"cache/render/{st['id']}-stems.npz", base=b.astype("f4"), sfx=s.astype("f4"), logo=l.astype("f4"))
    i, tp = master(b + s + l, wav)
    tagged = STD["sonic_logo"]["approved"] == q.logo
    out = f"output/{st['output']}" if tagged else f"output/{st['output'].replace('.mp4', '')}_REVIEW-logo{q.logo}.mp4"
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", pic, "-i", wav, "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac",
                    "-b:a", STD["audio"]["bitrate"], "-movflags", "+faststart", "-map_metadata", "-1", out], check=True)
    print(out, f"{i:.1f} LUFS, {tp:.1f} dBTP")
