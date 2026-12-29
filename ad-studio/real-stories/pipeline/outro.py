"""The 1.5 s Real Stories outro: logo, rule, tagline. No CTA, URL or offer, ever."""
import os

import numpy as np
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
W, H, SS = 1080, 1920, 2


def font(w, size):
    return ImageFont.truetype(f"{HERE}/fonts/Poppins-{w}.ttf", size)


def background(o):
    y, x = np.mgrid[0:H, 0:W].astype(np.float32)
    r = np.clip(np.hypot((x - W / 2) / 760, (y - 880) / 1080), 0, 1)[..., None]
    r = r * r * (3 - 2 * r)
    bg = np.array(o["navy_centre"]) * (1 - r) + np.array(o["navy_edge"]) * r
    return bg + np.random.default_rng(1).uniform(-0.6, 0.6, (H, W, 1))      # dither: no banding after compression


def layers(o):
    """(logo, tagline) as RGBA float layers. Lockup geometry follows the approved end card."""
    def blank():
        im = Image.new("RGBA", (W * SS, H * SS), (0, 0, 0, 0))
        return im, ImageDraw.Draw(im)
    white, orange, teal = (tuple(o[k]) + (255,) for k in ("white", "orange", "teal"))
    logo, d = blank()
    f = font(700, 72 * SS)
    parts = list(zip(o["wordmark"], (white, orange, white)))
    ww = sum(d.textlength(t, font=f) for t, _ in parts)
    badge, gap = 108 * SS, 28 * SS
    x, cy = (W * SS - badge - gap - ww) / 2, 820 * SS
    d.rounded_rectangle([x, cy - badge / 2, x + badge, cy + badge / 2], 20 * SS, outline=teal, width=4 * SS)
    small, big = font(800, 45 * SS), font(800, 56 * SS)
    bits = (("c", small, white), ("2", big, orange), ("c", small, white))
    bw = sum(d.textlength(t, font=q) for t, q, _ in bits)
    bx, base = x + (badge - bw) / 2, cy + 19 * SS
    for t, q, c in bits:
        d.text((bx, base), t, font=q, fill=c, anchor="ls")
        bx += d.textlength(t, font=q)
    x += badge + gap
    for t, c in parts:
        d.text((x, cy + 25 * SS), t, font=f, fill=c, anchor="ls")
        x += d.textlength(t, font=f)
    d.rounded_rectangle([(W / 2 - 60) * SS, 918 * SS, (W / 2 + 60) * SS, 924 * SS], 3 * SS, fill=teal)
    tag, d = blank()
    d.text((W * SS / 2, 1010 * SS), o["tagline"], font=font(600, 56 * SS), fill=white, anchor="ms")
    return [np.asarray(l.resize((W, H), Image.LANCZOS)).astype(np.float32) for l in (logo, tag)]


def ease(u):
    u = float(np.clip(u, 0, 1))
    return u * u * (3 - 2 * u)


def frames(o, last):
    """Yield RGB outro frames, dissolving out of `last` (the story's final frame)."""
    bg = background(o)
    logo, tag = layers(o)
    for i in range(o["frames"]):
        f = bg.copy()
        for l, a in ((logo, ease((i - 2) / 8)), (tag, ease((i - 7) / 8))):
            k = l[..., 3:] / 255 * a
            f = f * (1 - k) + l[..., :3] * k
        m = ease((i + 1) / (o["dissolve"] + 1))
        yield np.clip(last * (1 - m) + f * m, 0, 255).astype(np.uint8)
