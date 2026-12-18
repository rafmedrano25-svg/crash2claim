"""Source footage -> graded, face-framed 1080x1920 frames."""
import json
import math
import os
import subprocess

import cv2
import numpy as np

from . import common as C

SRC_W, SRC_H = 1920, 1080


# ---- Face tracking ---------------------------------------------------------
_cascade = None


def face_center(file, t0, dur, samples=9):
    """Median face centre (x, y) in source pixels for a time range. Cached."""
    cache_f = C.path("cache", "faces.json")
    cache = C.load_json(cache_f) if os.path.exists(cache_f) else {}
    key = f"{os.path.basename(file)}|{t0:.2f}|{dur:.2f}"
    if key in cache:
        return tuple(cache[key])
    global _cascade
    if _cascade is None:
        _cascade = cv2.CascadeClassifier(cv2.data.haarcascades + "haarcascade_frontalface_default.xml")
    cap = cv2.VideoCapture(file)
    xs, ys = [], []
    for i in range(samples):
        t = t0 + dur * (i + 0.5) / samples
        cap.set(cv2.CAP_PROP_POS_MSEC, t * 1000)
        ok, fr = cap.read()
        if not ok:
            continue
        g = cv2.cvtColor(cv2.resize(fr, (960, 540)), cv2.COLOR_BGR2GRAY)
        faces = _cascade.detectMultiScale(g, 1.1, 5, minSize=(80, 80))
        if len(faces):
            x, y, w, h = max(faces, key=lambda r: r[2] * r[3])
            xs.append((x + w / 2) * 2)
            ys.append((y + h / 2) * 2)
    cap.release()
    c = (float(np.median(xs)), float(np.median(ys))) if xs else (SRC_W / 2, SRC_H * 0.42)
    cache[key] = c
    json.dump(cache, open(cache_f, "w"), indent=1)
    return c


# ---- Frame reader ----------------------------------------------------------
class SegmentReader:
    def __init__(self, file, t0, n):
        self.n = n
        self.p = subprocess.Popen(
            ["ffmpeg", "-v", "error", "-ss", f"{t0:.4f}", "-i", file, "-frames:v", str(n),
             "-f", "rawvideo", "-pix_fmt", "rgb24", "-"],
            stdout=subprocess.PIPE, bufsize=SRC_W * SRC_H * 3 * 2)
        self.last = None

    def read(self):
        buf = self.p.stdout.read(SRC_W * SRC_H * 3)
        if len(buf) == SRC_W * SRC_H * 3:
            self.last = np.frombuffer(buf, np.uint8).reshape(SRC_H, SRC_W, 3)
        return self.last  # repeat last frame if the source ran short

    def close(self):
        try:
            self.p.stdout.close()
            self.p.wait(timeout=5)
        except Exception:
            self.p.kill()


# ---- Framing ---------------------------------------------------------------
FRAMING = {
    # zoom at segment start -> end (1.0 = full source height)
    "wide": (1.00, 1.035),
    "tight": (1.11, 1.15),
}


def crop_frame(src, center, zoom, dx=0.0, dy=0.0, face_y=0.36, out_w=None, out_h=None, face_x=0.5,
               bounds=None):
    """Crop around the face and scale to out_w x out_h. face_x places the face
    horizontally (0.5 = centred, 0.38 = left third). bounds = [x0, x1]: the usable picture
    in the source (e.g. a phone strip); the crop never leaves it."""
    out_w, out_h = out_w or C.W, out_h or C.H
    bx0, bx1 = bounds or (0, SRC_W)
    crop_h = SRC_H / zoom
    crop_w = crop_h * out_w / out_h
    if crop_w > bx1 - bx0:
        crop_w = bx1 - bx0
        crop_h = min(SRC_H, crop_w * out_h / out_w)
    cx, cy = center
    x0 = min(max(cx - face_x * crop_w + dx, bx0), bx1 - crop_w)
    y0 = min(max(cy - face_y * crop_h + dy, 0), SRC_H - crop_h)
    s = crop_h / out_h
    M = np.float32([[1 / s, 0, -x0 / s], [0, 1 / s, -y0 / s]])
    out = cv2.warpAffine(src, M, (out_w, out_h), flags=cv2.INTER_LANCZOS4, borderMode=cv2.BORDER_REPLICATE)
    # gentle sharpening to offset the upscale
    blur = cv2.GaussianBlur(out, (0, 0), 1.4)
    return cv2.addWeighted(out, 1.35, blur, -0.35, 0)


# ---- Grade -----------------------------------------------------------------
class Grader:
    """Documentary grade: soft S-curve, lifted navy shadows, warm highlights,
    a touch of saturation, vignette and fine grain."""

    def __init__(self, strength=1.0, seed=3, w=None, h=None, vignette=0.30, grain=4.2,
                 shadow_tint=(0.010, 0.018, 0.040), sat=1.07):
        w, h = w or C.W, h or C.H
        self.sat = sat
        x = np.arange(256) / 255.0
        s = x * x * (3 - 2 * x)
        base = x + (s - x) * 0.42 * strength
        lut = []
        for ch, (lift, gain) in enumerate(zip(shadow_tint, (1.025, 1.0, 0.975))):
            y = lift * (1 - base) + base * (1 - lift)          # tinted toe (navy-ish shadows)
            hi = np.clip((base - 0.55) / 0.45, 0, 1)
            y = y * (1 + (gain - 1) * hi)                       # warm highlights
            lut.append(np.clip(y * 255, 0, 255).astype(np.uint8))
        self.lut = np.stack(lut, 1)[None]  # 1x256x3 for cv2.LUT
        yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
        r = np.sqrt(((xx - w / 2) / (w * 0.62)) ** 2 + ((yy - h * 0.42) / (h * 0.62)) ** 2)
        self.vig = (1 - vignette * np.clip(r, 0, 1.4) ** 2.2)[..., None].astype(np.float32)
        rng = np.random.default_rng(seed)
        small = rng.normal(0, grain, (6, h // 2, w // 2)).astype(np.float32)
        self.grain = [cv2.resize(g, (w, h), interpolation=cv2.INTER_NEAREST)[..., None] for g in small]

    def __call__(self, img, i, sat=None):
        sat = self.sat if sat is None else sat
        img = cv2.LUT(img, self.lut)
        f = img.astype(np.float32)
        lum = f @ np.float32([0.299, 0.587, 0.114])
        f = lum[..., None] + (f - lum[..., None]) * sat
        f = f * self.vig + self.grain[i % len(self.grain)]
        return np.clip(f, 0, 255).astype(np.uint8)


def zoom_for(seg, local_t, words, fps):
    z0, z1 = FRAMING[seg["framing"]]
    dur = seg["frames"] / fps
    z = C.lerp(z0, z1, C.clamp(local_t / max(dur, 1e-3)))
    if not seg.get("tail") and not seg.get("hold"):
        # "settle" after every cut: starts 3.5% in and eases out
        z *= 1 + 0.035 * (1 - C.ease_out_cubic(C.prog(local_t, 0, 8 / fps)))
    dx = dy = 0.0
    p = seg.get("punch")
    if p:
        tw = next((w["s"] for w in words if w["bite"] == seg["bite"]
                   and w["w"].strip(".,!?").lower() == p["word"]), None)
        if tw is not None:
            seg_t0 = seg["start_f"] / fps
            k = C.ease_out_expo(C.prog(seg_t0 + local_t, tw, 0.16))
            z *= 1 + (p.get("zoom", 1.08) - 1) * k
            age = seg_t0 + local_t - tw
            if 0 <= age < 0.3:
                amp = 7 * (1 - age / 0.3)
                dx = amp * math.sin(age * 90)
                dy = amp * 0.6 * math.cos(age * 77)
    return z, dx, dy
