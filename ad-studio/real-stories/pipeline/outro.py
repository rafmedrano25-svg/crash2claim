"""The Real Stories end card. Copy and layout come from each story's approved card; the wordmark is shared."""
import os

import numpy as np
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
W, H, SS = 1080, 1920, 2


def font(w, size):
    return ImageFont.truetype(f"{HERE}/fonts/Poppins-{w}.ttf", size)


def background(card):
    y, x = np.mgrid[0:H, 0:W].astype(np.float32)
    r = np.clip(np.hypot((x - W / 2) / 760, (y - card["centre_y"]) / 1080), 0, 1)[..., None]
    r = r * r * (3 - 2 * r)
    bg = np.array(card["navy"][0]) * (1 - r) + np.array(card["navy"][1]) * r
    return bg + np.random.default_rng(1).uniform(-0.6, 0.6, (H, W, 1))      # dither: no banding after compression


def layout(o, card):
    """The card as an RGBA float layer. Items stack with their `gap` above; the group is centred in the frame."""
    im = Image.new("RGBA", (W * SS, H * SS), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    colour = lambda c: tuple(o["colours"][c]) + (255,)
    cap = lambda f: -f.getbbox("H", anchor="ls")[1]                # spacing is measured from capital heights
    rows = []
    for it in card["items"]:
        if "rule" in it:
            h = it["rule"][1] * SS
        elif "button" in it:
            h = it["size"][1] * SS
        else:
            h = cap(font(it["weight"], it["px"] * SS))
        rows.append((it, it.get("gap", 0) * SS, h))
    y = (H * SS - sum(g + h for _, g, h in rows)) / 2
    for it, g, h in rows:
        y += g
        if "rule" in it:
            w = it["rule"][0] * SS
            d.rounded_rectangle([(W * SS - w) / 2, y, (W * SS + w) / 2, y + h], h / 2, fill=colour(it["colour"]))
        else:
            if "button" in it:
                w = it["size"][0] * SS
                d.rounded_rectangle([(W * SS - w) / 2, y, (W * SS + w) / 2, y + h], 22 * SS, fill=colour("coral"))
                it = {"spans": [[it["button"], "white"]], **it}
            fs = [font(s[2] if len(s) > 2 else it["weight"], it["px"] * SS) for s in it["spans"]]
            c = cap(fs[0])
            x = (W * SS - sum(d.textlength(s[0], font=f) for s, f in zip(it["spans"], fs))) / 2
            for s, f in zip(it["spans"], fs):
                d.text((x, y + (h + c) / 2), s[0], font=f, fill=colour(s[1]), anchor="ls")
                x += d.textlength(s[0], font=f)
        y += h
    b = 14 * SS
    for edge, y0 in (("top", 0), ("bottom", H * SS - b)):
        n = len(card[edge])
        for i, c in enumerate(card[edge]):
            d.rectangle([i * W * SS // n, y0, (i + 1) * W * SS // n - 1, y0 + b - 1], fill=colour(c))
    return np.asarray(im.resize((W, H), Image.LANCZOS)).astype(np.float32)


def ease(u):
    u = float(np.clip(u, 0, 1))
    return u * u * (3 - 2 * u)


def frames(o, card, last):
    """Yield RGB end-card frames, dissolving out of `last` (the story's final frame), then holding to be read."""
    l = layout(o, card)
    k = l[..., 3:] / 255
    f = background(card) * (1 - k) + l[..., :3] * k
    for i in range(o["frames"]):
        m = ease((i + 1) / (o["dissolve"] + 1))
        yield np.clip(last * (1 - m) + f * m, 0, 255).astype(np.uint8)
