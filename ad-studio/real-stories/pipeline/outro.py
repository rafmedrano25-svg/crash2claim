"""The 1.5 s Real Stories outro: wordmark, rule, tagline. No CTA, URL or offer, ever."""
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
    """(wordmark + rule, tagline) as RGBA float layers, each line centred and the group centred in the frame."""
    def blank():
        im = Image.new("RGBA", (W * SS, H * SS), (0, 0, 0, 0))
        return im, ImageDraw.Draw(im)
    white, orange, teal = (tuple(o[k]) + (255,) for k in ("white", "orange", "teal"))
    logo, d = blank()
    f, g = font(700, o["wordmark_px"] * SS), font(600, o["tagline_px"] * SS)
    cap = -f.getbbox("C", anchor="ls")[1]                         # visible letter heights, so the spacing is optical
    up, down = -g.getbbox("E", anchor="ls")[1], g.getbbox("y", anchor="ls")[3]
    space, rule = o["spacing_px"] * SS, 6 * SS
    y = (H * SS - (cap + space + rule + space + up + down)) / 2 + cap
    parts = list(zip(o["wordmark"], (white, orange, white)))
    x = (W * SS - sum(d.textlength(t, font=f) for t, _ in parts)) / 2
    for t, c in parts:
        d.text((x, y), t, font=f, fill=c, anchor="ls")
        x += d.textlength(t, font=f)
    y += space
    d.rounded_rectangle([(W / 2 - 60) * SS, y, (W / 2 + 60) * SS, y + rule], 3 * SS, fill=teal)
    tag, d = blank()
    d.text((W * SS / 2, y + rule + space + up), o["tagline"], font=g, fill=white, anchor="ms")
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
