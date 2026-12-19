"""Motion graphics drawn per frame with Pillow (RGBA, 1080x1920).

Everything on screen is driven by the ad config, so a new state, hook,
participant or CTA is a config change, not a re-edit.
"""
import math
import re

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

from . import common as C
from .common import ease_out_back, ease_out_cubic, ease_out_expo, prog, lerp

_cache = {}


# ---- primitives ------------------------------------------------------------
def text_img(text, size, weight, fill=C.WHITE, tracking=0.0, stroke=0, stroke_fill=C.INK):
    key = ("t", text, size, weight, fill, tracking, stroke, stroke_fill)
    if key in _cache:
        return _cache[key]
    f = C.font(size, weight)
    asc, desc = f.getmetrics()
    track = tracking * size
    widths = [f.getlength(ch) for ch in text]
    w = int(sum(widths) + track * max(len(text) - 1, 0) + stroke * 2 + 4)
    h = asc + desc + stroke * 2 + 4
    im = Image.new("RGBA", (max(w, 1), h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    if tracking == 0:
        d.text((stroke + 2, stroke + 2), text, font=f, fill=fill + (255,),
               stroke_width=stroke, stroke_fill=stroke_fill + (255,))
    else:
        x = stroke + 2
        for ch, cw in zip(text, widths):
            d.text((x, stroke + 2), ch, font=f, fill=fill + (255,),
                   stroke_width=stroke, stroke_fill=stroke_fill + (255,))
            x += cw + track
    _cache[key] = im
    return im


def with_shadow(im, radius=10, opacity=0.55, offset=(0, 4), color=C.INK):
    key = ("s", id(im), radius, opacity, offset, color)
    if key in _cache and _cache[key][0] is im:
        return _cache[key][1]
    pad = radius * 3
    out = Image.new("RGBA", (im.width + pad * 2, im.height + pad * 2), (0, 0, 0, 0))
    a = im.getchannel("A").point(lambda v: int(v * opacity))
    sh = Image.new("RGBA", im.size, color + (0,))
    sh.putalpha(a)
    out.alpha_composite(sh, (pad + offset[0], pad + offset[1]))
    out = out.filter(ImageFilter.GaussianBlur(radius))
    out.alpha_composite(im, (pad, pad))
    _cache[key] = (im, out)  # keep im alive so its id is never reused
    return out


def place(canvas, im, cx, cy, scale=1.0, alpha=1.0):
    """Composite im centred at (cx, cy)."""
    if alpha <= 0.003 or scale <= 0.01:
        return
    if abs(scale - 1) > 0.002:
        im = im.resize((max(1, round(im.width * scale)), max(1, round(im.height * scale))), Image.BICUBIC)
    if alpha < 0.997:
        im = im.copy()
        im.putalpha(im.getchannel("A").point(lambda v: int(v * alpha)))
    canvas.alpha_composite(im, (round(cx - im.width / 2), round(cy - im.height / 2)))


def pill(w, h, color, radius=None, ss=3):
    key = ("pill", w, h, color, radius)
    if key in _cache:
        return _cache[key]
    r = radius if radius is not None else h // 2
    big = Image.new("RGBA", (w * ss, h * ss), (0, 0, 0, 0))
    ImageDraw.Draw(big).rounded_rectangle((0, 0, w * ss - 1, h * ss - 1), r * ss, fill=color + (255,))
    im = big.resize((w, h), Image.LANCZOS)
    _cache[key] = im
    return im


def pin_icon(size, color=C.WHITE):
    key = ("pin", size, color)
    if key in _cache:
        return _cache[key]
    ss = 4
    s = size * ss
    im = Image.new("RGBA", (s, int(s * 1.3)), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.ellipse((0, 0, s, s), fill=color + (255,))
    d.polygon([(s * 0.14, s * 0.70), (s * 0.86, s * 0.70), (s * 0.5, s * 1.28)], fill=color + (255,))
    d.ellipse((s * 0.32, s * 0.32, s * 0.68, s * 0.68), fill=(0, 0, 0, 0))
    im = im.resize((size, int(size * 1.3)), Image.LANCZOS)
    _cache[key] = im
    return im


def arrow_icon(size, color=C.WHITE):
    key = ("arrow", size, color)
    if key in _cache:
        return _cache[key]
    ss = 4
    s = size * ss
    im = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    t = s * 0.13
    d.rounded_rectangle((s * 0.06, s / 2 - t / 2, s * 0.78, s / 2 + t / 2), t / 2, fill=color + (255,))
    d.line([(s * 0.52, s * 0.22), (s * 0.86, s / 2), (s * 0.52, s * 0.78)], fill=color + (255,), width=int(t), joint="curve")
    for x, y in [(s * 0.52, s * 0.22), (s * 0.86, s / 2), (s * 0.52, s * 0.78)]:
        d.ellipse((x - t / 2, y - t / 2, x + t / 2, y + t / 2), fill=color + (255,))
    im = im.resize((size, size), Image.LANCZOS)
    _cache[key] = im
    return im


def wordmark(size, weight=800):
    """Crash2Claim wordmark: white with an orange '2' (as on the site)."""
    key = ("wm", size, weight)
    if key in _cache:
        return _cache[key]
    parts = [("Crash", C.WHITE), ("2", C.ORANGE), ("Claim", C.WHITE)]
    ims = [text_img(t, size, weight, col, tracking=-0.02) for t, col in parts]
    w = sum(i.width for i in ims) - 8
    im = Image.new("RGBA", (w, ims[0].height), (0, 0, 0, 0))
    x = 0
    for i in ims:
        im.alpha_composite(i, (x, 0))
        x += i.width - 4
    _cache[key] = im
    return im


def wrap(text, size, weight, max_w):
    f = C.font(size, weight)
    lines, cur = [], ""
    for w in text.split():
        trial = (cur + " " + w).strip()
        if f.getlength(trial) <= max_w or not cur:
            cur = trial
        else:
            lines.append(cur)
            cur = w
    if cur:
        lines.append(cur)
    return lines


def fit_size(text, size, weight, max_w, tracking=0.0):
    while size > 20 and text_img(text, size, weight, tracking=tracking).width > max_w:
        size -= 2
    return size


def word_line(canvas, words, size, weight, cx, cy, t, start, stagger=0.09, dur=0.38,
              rise=34, accent=(), shadow=True, alpha=1.0, tracking=-0.02):
    """A centred line that reveals word by word (slide up + fade)."""
    ims = []
    for w in words:
        col = C.ORANGE if w in accent else C.WHITE
        im = text_img(w, size, weight, col, tracking=tracking)
        ims.append(with_shadow(im, radius=12, opacity=0.45) if shadow else im)
    space = C.font(size, weight).getlength(" ")
    pad = (ims[0].width - text_img(words[0], size, weight, tracking=tracking).width) // 2 if shadow else 0
    inner = [i.width - 2 * pad for i in ims]
    total = sum(inner) + space * (len(ims) - 1)
    x = cx - total / 2
    for k, (im, iw) in enumerate(zip(ims, inner)):
        p = prog(t, start + k * stagger, dur)
        e = ease_out_cubic(p)
        place(canvas, im, x + iw / 2, cy + (1 - e) * rise, alpha=min(1.0, p * 1.6) * alpha)
        x += iw + space


# ---- captions --------------------------------------------------------------
def chunk_words(words, max_words=3, max_chars=17):
    chunks, cur = [], []
    for w in words:
        trial = " ".join(x["w"] for x in cur + [w])
        gap = cur and (w["s"] - cur[-1]["e"] > 0.35 or w["bite"] != cur[-1]["bite"])
        if cur and (len(cur) >= max_words or len(trial) > max_chars or gap):
            chunks.append(cur)
            cur = []
        cur.append(w)
        if re.search(r"[.,?!]$", w["w"]) and len(cur) >= 2:
            chunks.append(cur)
            cur = []
    if cur:
        chunks.append(cur)
    out = []
    for i, c in enumerate(chunks):
        s = c[0]["s"] - 0.04
        nxt = chunks[i + 1][0]["s"] - 0.04 if i + 1 < len(chunks) else c[-1]["e"] + 0.4
        e = min(nxt, c[-1]["e"] + 0.45)
        out.append({"words": c, "s": s, "e": e})
    return out


class Captions:
    SIZE, WEIGHT = 76, 900

    def __init__(self, words, y):
        self.chunks = chunk_words(words)
        self.y = y

    def render(self, canvas, t):
        for ci, ch in enumerate(self.chunks):
            if not (ch["s"] <= t < ch["e"]):
                continue
            active = max([k for k, w in enumerate(ch["words"]) if w["s"] - 0.03 <= t] or [0])
            key = ("cap", ci, active)
            if key not in _cache:
                _cache[key] = self._layout(ch["words"], active)
            im = _cache[key]
            p = prog(t, ch["s"], 0.12)
            fade = 1 - prog(t, ch["e"] - 0.08, 0.08)
            place(canvas, im, C.W / 2, self.y, scale=lerp(0.9, 1.0, ease_out_back(p, 2.2)), alpha=min(p * 2, fade))

    def _layout(self, words, active):
        size, weight = self.SIZE, self.WEIGHT
        ims = []
        for k, w in enumerate(words):
            txt = w["w"].upper()
            spoken = k <= active
            col = C.ORANGE if (k == active or (w["emph"] and spoken)) else C.WHITE
            im = text_img(txt, size, weight, col, tracking=-0.01, stroke=3, stroke_fill=C.INK)
            if k == active and w["emph"]:
                im = im.resize((round(im.width * 1.1), round(im.height * 1.1)), Image.BICUBIC)
            ims.append(im)
        space = C.font(size, weight).getlength(" ") * 0.9
        lines, cur, cw = [], [], 0
        for im in ims:
            if cur and cw + space + im.width > 930:
                lines.append(cur)
                cur, cw = [], 0
            cw += (space if cur else 0) + im.width
            cur.append(im)
        lines.append(cur)
        lh = max(i.height for i in ims)
        tw = max(sum(i.width for i in l) + space * (len(l) - 1) for l in lines)
        out = Image.new("RGBA", (int(tw) + 4, lh * len(lines)), (0, 0, 0, 0))
        for li, l in enumerate(lines):
            lw = sum(i.width for i in l) + space * (len(l) - 1)
            x = (tw - lw) / 2
            for im in l:
                out.alpha_composite(im, (int(x), li * lh + (lh - im.height) // 2))
                x += im.width + space
        return with_shadow(out, radius=14, opacity=0.7, offset=(0, 5))


# ---- the ad's graphic layer --------------------------------------------------
class Overlay:
    def __init__(self, cfg, tl, participant):
        self.cfg, self.tl, self.p = cfg, tl, participant
        self.captions = Captions(tl["words"], y=cfg.get("caption_y", 1135))

    def frame(self, t):
        canvas = Image.new("RGBA", (C.W, C.H), (0, 0, 0, 0))
        tl, cfg = self.tl, self.cfg
        if t < tl["hook_end"] + 0.4:
            self.hook(canvas, t)
        if tl["hook_end"] - 0.1 <= t < tl["trans_start"] + 0.3:
            self.story_tag(canvas, t)
        if t < tl["story_audio_end"] + 0.5:
            self.captions.render(canvas, t)
        if tl["trans_start"] <= t < tl["end_start"] + 0.35:
            self.transition(canvas, t)
        if t >= tl["end_start"] - 0.25:
            self.end_card(canvas, t - tl["end_start"])
        return canvas

    # -- 0-3 s: state call-out + headline over the first sound bite
    def hook(self, canvas, t):
        h = self.cfg["hook"]
        out = 1 - ease_out_cubic(prog(t, self.tl["hook_end"] - 0.22, 0.3))
        lift = (1 - out) * -40
        badge_text = C.fill(h["badge"], self.cfg)
        size = fit_size(badge_text, 54, 800, 780, tracking=0.06)
        txt = text_img(badge_text, size, 800, C.WHITE, tracking=0.06)
        icon = pin_icon(int(size * 0.62))
        bw, bh = txt.width + icon.width + 96, int(size * 1.95)
        key = ("badge", badge_text, size)
        if key not in _cache:
            b = pill(bw, bh, C.ORANGE).copy()
            b.alpha_composite(icon, (40, (bh - icon.height) // 2 + 1))
            b.alpha_composite(txt, (40 + icon.width + 18, (bh - txt.height) // 2 - 1))
            _cache[key] = with_shadow(b, radius=18, opacity=0.4, offset=(0, 8))
        # visible from frame 0; lands with a small overshoot
        sc = lerp(1.14, 1.0, ease_out_back(prog(t, 0, 0.32), 2.0))
        place(canvas, _cache[key], C.W / 2, h.get("badge_y", 335) + lift, scale=sc, alpha=out)
        y = h.get("headline_y", 478)
        lh = h.get("headline_size", 104) * 1.04
        for li, line in enumerate(h["lines"]):
            line = C.fill(line, self.cfg)
            size = fit_size(line, h.get("headline_size", 104), 900, 940)
            word_line(canvas, line.split(), size, 900, C.W / 2, y + li * lh + lift, t,
                      start=0.06 + li * 0.22, stagger=0.07, accent=set(h.get("accent", [])), alpha=out)

    # -- small authenticity tag during the story
    def story_tag(self, canvas, t):
        tl = self.tl
        a = ease_out_cubic(prog(t, tl["hook_end"], 0.35)) * (1 - prog(t, tl["trans_start"], 0.3))
        x0, y0 = C.SAFE_X - 6, C.SAFE_TOP + 18
        wm = wordmark(50)
        place(canvas, with_shadow(wm, 8, 0.5), x0 + wm.width / 2 + 24, y0 + wm.height / 2, alpha=a)
        tag = self.cfg["story_tag"]["text"]
        if self.cfg["story_tag"].get("show_location") and self.p.get("location_label"):
            tag += "  ·  " + self.p["location_label"].upper()
        ti = text_img(tag, 27, 700, C.WHITE, tracking=0.08)
        dot = pill(12, 12, C.ORANGE)
        row = Image.new("RGBA", (ti.width + 26, max(ti.height, 12)), (0, 0, 0, 0))
        row.alpha_composite(dot, (0, (row.height - 12) // 2 + 2))
        row.alpha_composite(ti, (24, 0))
        place(canvas, with_shadow(row, 8, 0.6), x0 + row.width / 2 + 24, y0 + wm.height + 12, alpha=a * 0.95)

    # -- bridge from his story to the brand message
    def transition(self, canvas, t):
        tl, tr = self.tl, self.cfg["transition"]
        t0 = tl["trans_start"] + 0.15
        out = 1 - prog(t, tl["end_start"] - 0.12, 0.2)
        cy = tr.get("y", 900)
        sizes = tr.get("sizes", [62, 92])
        weights = [600, 900]
        y = cy - (sum(sizes) * 0.6)
        for li, line in enumerate(tr["lines"]):
            s = fit_size(line, sizes[min(li, len(sizes) - 1)], weights[min(li, 1)], 920)
            word_line(canvas, line.split(), s, weights[min(li, 1)], C.W / 2, y, t,
                      start=t0 + li * 0.45, stagger=0.07, dur=0.45, accent=set(tr.get("accent", [])),
                      alpha=out)
            y += s * 1.25
        # thin orange rule
        p = ease_out_expo(prog(t, t0 + 0.9, 0.6))
        if p > 0:
            bar = pill(max(2, int(160 * p)), 8, C.ORANGE)
            place(canvas, bar, C.W / 2, y + 30, alpha=out)

    # -- end card (background is drawn by the compositor)
    def end_card(self, canvas, t):
        e = self.cfg["end_card"]
        L = e.get("layout", {})
        # wordmark
        p = ease_out_cubic(prog(t, 0.05, 0.45))
        place(canvas, wordmark(L.get("wordmark_size", 58)), C.W / 2, L.get("wordmark_y", 330) - (1 - p) * 20, alpha=p)
        # headline
        y = L.get("headline_y", 470)
        hs = L.get("headline_size", 108)
        for li, line in enumerate(e["headline"]):
            line = C.fill(line, self.cfg)
            s = fit_size(line, hs, 900, 960)
            word_line(canvas, line.split(), s, 900, C.W / 2, y + li * hs * 1.02, t, start=0.18 + li * 0.16,
                      stagger=0.07, accent=set(e.get("accent", [])), shadow=False)
        # sub copy
        sy = L.get("sub_y", 820)
        lines = wrap(C.fill(e["sub"], self.cfg), 40, 500, 880)
        p = ease_out_cubic(prog(t, 0.85, 0.45))
        for i, ln in enumerate(lines):
            place(canvas, text_img(ln, 40, 500, (226, 233, 242)), C.W / 2, sy + i * 54 + (1 - p) * 16, alpha=p)
        # CTA button
        by = L.get("button_y", 1000)
        label = C.fill(e["button"], self.cfg)
        fs = fit_size(label, 44, 800, 760, tracking=0.03)
        txt = text_img(label, fs, 800, C.WHITE, tracking=0.03)
        arrow = arrow_icon(int(fs * 0.9))
        bw, bh = min(960, txt.width + arrow.width + 120), 124
        key = ("btn", label, fs)
        if key not in _cache:
            b = pill(bw, bh, C.ORANGE).copy()
            b.alpha_composite(txt, ((bw - txt.width - arrow.width - 16) // 2, (bh - txt.height) // 2 - 2))
            b.alpha_composite(arrow, ((bw + txt.width - arrow.width + 16) // 2, (bh - arrow.height) // 2))
            _cache[key] = b
        btn = _cache[key]
        tb = e.get("button_at", 1.25)
        p = prog(t, tb, 0.42)
        if p > 0:
            # shine sweep every 1.6 s after it lands
            ph = ((t - tb - 0.5) % 1.6) / 0.55 if t > tb + 0.5 else 2
            img = btn
            if ph < 1:
                arr = np.array(btn).astype(np.float32)
                xx = np.arange(bw)[None, :] - (ph * (bw + 300) - 150)
                yy = np.arange(bh)[:, None]
                band = np.exp(-((xx + (yy - bh / 2) * 0.6) / 46) ** 2) * 0.35
                arr[..., :3] = arr[..., :3] + (255 - arr[..., :3]) * band[..., None]
                img = Image.fromarray(arr.clip(0, 255).astype(np.uint8), "RGBA")
            breathe = 1 + 0.018 * math.sin(max(0, t - tb - 0.6) * 2 * math.pi / 1.6) if t > tb + 0.6 else 1
            glow = with_shadow(img, radius=26, opacity=0.55, offset=(0, 10), color=(120, 30, 10))
            place(canvas, glow, C.W / 2, by, scale=lerp(0.6, 1, ease_out_back(p, 1.9)) * breathe, alpha=min(1, p * 2))
        # URL
        p = ease_out_cubic(prog(t, tb + 0.3, 0.4))
        place(canvas, text_img(C.fill(e["url"], self.cfg), 46, 800, C.WHITE, tracking=0.01),
              C.W / 2, L.get("url_y", 1112), alpha=p)
        # disclaimer
        p = ease_out_cubic(prog(t, tb + 0.45, 0.4))
        dl = wrap(C.fill(e["disclaimer"], self.cfg), 25, 500, 950)
        dy = L.get("disclaimer_y", 1168)
        for i, ln in enumerate(dl):
            place(canvas, text_img(ln, 25, 500, (190, 202, 220)), C.W / 2, dy + i * 32, alpha=p)
