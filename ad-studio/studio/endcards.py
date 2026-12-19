"""v2 end-card designs. Each returns (background RGB float array, RGBA overlay)
for time t (seconds since the card started) and lists its sound cues.

end_card: {
  "style": "on_footage" | "kinetic" | "minimal_light" | "curtain" | "brand_navy" | "design_layers",
  "duration": 5.5,
  "headline": ["EVERY STORY", "DESERVES TO", "BE HEARD."], "accent": ["HEARD."],
  "sub": "...", "button": "REQUEST A CASE EVALUATION", "url": "Crash2Claim.com",
  "disclaimer": "..."
}
"""
import math

import cv2
import numpy as np
from PIL import Image, ImageDraw

from . import common as C
from .common import ease_out_back, ease_out_cubic, ease_in_out_cubic, ease_out_expo, prog, lerp
from .overlay import _cache, fit_size, pill, place, text_img, with_shadow, wrap, arrow_icon

OFFWHITE = (242, 240, 235)
SLATE = (92, 104, 122)


def wordmark_c(size, base=C.WHITE, two=C.ORANGE, weight=800):
    key = ("wmc", size, base, two, weight)
    if key in _cache:
        return _cache[key]
    ims = [text_img(t, size, weight, col, tracking=-0.02) for t, col in (("Crash", base), ("2", two), ("Claim", base))]
    im = Image.new("RGBA", (sum(i.width for i in ims) - 8, ims[0].height), (0, 0, 0, 0))
    x = 0
    for i in ims:
        im.alpha_composite(i, (x, 0))
        x += i.width - 4
    _cache[key] = im
    return im


def button(label, size, fg, bg, w=None, h=118, arrow=True, tracking=0.04):
    key = ("btn2", label, size, fg, bg, w, h, arrow)
    if key in _cache:
        return _cache[key]
    txt = text_img(label, size, 800, fg, tracking=tracking)
    ar = arrow_icon(int(size * 0.85), fg) if arrow else None
    aw = ar.width + 16 if ar else 0
    bw = w or txt.width + aw + 110
    b = pill(bw, h, bg).copy()
    x = (bw - txt.width - aw) // 2
    b.alpha_composite(txt, (x, (h - txt.height) // 2 - 2))
    if ar:
        b.alpha_composite(ar, (x + txt.width + 16, (h - ar.height) // 2))
    _cache[key] = b
    return b


def disclaimer(canvas, text, y, color, alpha, size=25, width=950, lh=33):
    for i, ln in enumerate(wrap(text, size, 500, width)):
        place(canvas, text_img(ln, size, 500, color), C.W / 2, y + i * lh, alpha=alpha)


class EndCard:
    def __init__(self, cfg, layout=None):
        self.cfg = cfg
        self.e = cfg["end_card"]
        self.style = self.e.get("style", "on_footage")
        self.layout = layout
        self.headline = [C.fill(x, cfg) for x in self.e.get("headline", [])]
        self.accent = set(self.e.get("accent", []))

    # sound cues: (seconds from card start, kind)
    def cues(self):
        s = self.style
        if s == "kinetic":
            return [(0.0, "whoosh"), (0.22, "thump"), (0.42, "thump"), (0.62, "thump"), (1.45, "click")]
        if s == "minimal_light":
            return [(0.0, "swish"), (1.55, "click")]
        if s in ("brand_navy", "design_layers"):
            return [(0.0, "swish")]
        if s == "curtain":
            n = sum(len(x) for x in self.headline)
            cps = 24
            return [(0.0, "swish")] + [(0.5 + k / cps, "type") for k in range(n) if k % 2 == 0] + [(2.05, "click")]
        return []

    def render(self, t, under, f):
        return getattr(self, "_" + self.style)(t, under, f)

    # ---- A: native, over the last shot -------------------------------------------
    def _on_footage(self, t, under, f):
        k = ease_in_out_cubic(prog(t, 0, 0.55))
        bg = under.copy()
        if k > 0:
            bg = cv2.GaussianBlur(bg, (0, 0), 0.5 + 26 * k)
            lum = bg @ np.float32([0.299, 0.587, 0.114])
            bg = lum[..., None] + (bg - lum[..., None]) * (1 - 0.6 * k)
            navy = np.array(C.NAVY, np.float32)
            bg = bg * (1 - 0.72 * k) + navy * 0.72 * k * 0.6
        cv = Image.new("RGBA", (C.W, C.H), (0, 0, 0, 0))
        y = 560
        for i, line in enumerate(["Every story deserves", "to be heard."]):
            p = ease_out_cubic(prog(t, 0.35 + i * 0.12, 0.5))
            im = text_img(line, 84, 800, C.WHITE, tracking=-0.02)
            if line.endswith("heard."):
                im2 = text_img("to be ", 84, 800, C.WHITE, tracking=-0.02)
                im3 = text_img("heard.", 84, 800, C.ORANGE, tracking=-0.02)
                im = Image.new("RGBA", (im2.width + im3.width - 4, im2.height), (0, 0, 0, 0))
                im.alpha_composite(im2, (0, 0))
                im.alpha_composite(im3, (im2.width - 4, 0))
            place(cv, im, C.W / 2, y + i * 96 + (1 - p) * 18, alpha=p)
        p = ease_out_cubic(prog(t, 0.8, 0.5))
        for i, ln in enumerate(wrap(C.fill(self.e["sub"], self.cfg), 38, 500, 960)):
            place(cv, text_img(ln, 38, 500, (225, 231, 240)), C.W / 2, 790 + i * 50, alpha=p)
        p = prog(t, 1.15, 0.35)
        if p > 0:
            b = button(C.fill(self.e["button"], self.cfg), 38, C.NAVY, C.WHITE)
            place(cv, b, C.W / 2, 940, scale=lerp(0.92, 1, ease_out_back(p)), alpha=min(1, p * 2))
        p = ease_out_cubic(prog(t, 1.4, 0.4))
        place(cv, text_img(C.fill(self.e["url"], self.cfg), 42, 700, C.WHITE), C.W / 2, 1052, alpha=p)
        place(cv, wordmark_c(46), C.W / 2, 330, alpha=ease_out_cubic(prog(t, 0.2, 0.5)))
        disclaimer(cv, C.fill(self.e["disclaimer"], self.cfg), 1118, (200, 208, 222), ease_out_cubic(prog(t, 1.55, 0.4)))
        return bg, cv

    # ---- B: kinetic orange ---------------------------------------------------------
    def _kinetic(self, t, under, f):
        orange = np.empty((C.H, C.W, 3), np.float32)
        orange[:] = C.ORANGE
        p = ease_in_out_cubic(prog(t, 0, 0.2))
        if p < 1:
            # whip: footage slides out left with motion blur, orange slides in
            sh = int(-C.W * p)
            M = np.float32([[1, 0, sh], [0, 1, 0]])
            u = cv2.warpAffine(under, M, (C.W, C.H), borderMode=cv2.BORDER_CONSTANT)
            k = int(10 + 90 * math.sin(math.pi * p)) | 1
            u = cv2.blur(u, (k, 1))
            xs = np.arange(C.W)[None, :, None]
            bg = np.where(xs >= C.W + sh, orange, u)
        else:
            bg = orange
        # navy band rises for URL + disclaimer
        band_p = ease_out_cubic(prog(t, 1.3, 0.45))
        if band_p > 0:
            top = int(lerp(C.H, 1110, band_p))
            bg[top:] = C.NAVY
        cv = Image.new("RGBA", (C.W, C.H), (0, 0, 0, 0))
        lines = self.e.get("kinetic_lines", ["EVERY STORY", "DESERVES", "TO BE HEARD."])
        y0, lh = 420, 138
        for i, line in enumerate(lines):
            ts = 0.22 + i * 0.2
            p = prog(t, ts, 0.16)
            if p <= 0:
                continue
            s = fit_size(line, 136, 900, 960)
            words = line.split()
            ims = [text_img(w, s, 900, C.NAVY if w in self.accent else C.WHITE, tracking=-0.03) for w in words]
            sp = C.font(s, 900).getlength(" ")
            w = sum(i.width for i in ims) + sp * (len(ims) - 1)
            row = Image.new("RGBA", (int(w) + 2, ims[0].height), (0, 0, 0, 0))
            x = 0
            for im in ims:
                row.alpha_composite(im, (int(x), 0))
                x += im.width + sp
            place(cv, row, C.W / 2, y0 + i * lh, scale=lerp(1.45, 1.0, ease_out_expo(p)), alpha=min(1, p * 3))
        p = ease_out_cubic(prog(t, 1.0, 0.4))
        for i, ln in enumerate(wrap(C.fill(self.e["sub"], self.cfg), 38, 600, 960)):
            place(cv, text_img(ln, 38, 600, C.WHITE), C.W / 2, 860 + i * 50 + (1 - p) * 14, alpha=p)
        p = prog(t, 1.45, 0.35)
        if p > 0:
            b = button(C.fill(self.e["button"], self.cfg), 40, C.WHITE, C.NAVY)
            pulse = 1 + 0.02 * math.sin(max(0, t - 2.0) * 2 * math.pi / 1.4) if t > 2 else 1
            place(cv, with_shadow(b, 18, 0.35, (0, 8), (120, 30, 10)), C.W / 2, 1010,
                  scale=lerp(0.7, 1, ease_out_back(p, 2.0)) * pulse, alpha=min(1, p * 2))
        p = ease_out_cubic(prog(t, 1.6, 0.4))
        place(cv, text_img(C.fill(self.e["url"], self.cfg), 46, 800, C.WHITE), C.W / 2, 1172, alpha=p)
        disclaimer(cv, C.fill(self.e["disclaimer"], self.cfg), 1232, (196, 206, 222), ease_out_cubic(prog(t, 1.75, 0.4)), size=24, lh=31)
        return bg, cv

    # ---- E: brand navy (2026-12-19) -----------------------------------------------
    # Navy field, white type, orange accents, no CTA. Copy comes from end_card.brand_lines:
    # line 1 is the wordmark ("Crash2Claim", orange "2"); words listed in end_card.accent are orange.
    def _brand_navy(self, t, under, f):
        navy = np.empty((C.H, C.W, 3), np.float32)
        navy[:] = C.NAVY
        k = ease_in_out_cubic(prog(t, 0, 0.4))
        if k < 1:
            u = cv2.GaussianBlur(under, (0, 0), 0.5 + 18 * k)
            bg = u * (1 - k) + navy * k
        else:
            bg = navy
        cv = Image.new("RGBA", (C.W, C.H), (0, 0, 0, 0))
        lines = self.e.get("brand_lines", ["Crash2Claim"])
        acc = self.accent

        def rise(ts, dur=0.55):
            return ease_out_cubic(prog(t, ts, dur))

        # 1: wordmark
        p = rise(0.3, 0.6)
        if p > 0:
            place(cv, wordmark_c(118, weight=800), C.W / 2, 800 + (1 - p) * 26, scale=lerp(0.96, 1, p), alpha=p)
        # orange rule draws out from the centre
        p = ease_in_out_cubic(prog(t, 0.65, 0.5))
        if p > 0:
            w = int(150 * p)
            ImageDraw.Draw(cv).rounded_rectangle([C.W // 2 - w, 893, C.W // 2 + w, 899], radius=3,
                                                 fill=C.ORANGE + (255,))
        # 2..n: supporting lines, staggered
        y = 985
        for i, line in enumerate(lines[1:]):
            p = rise(1.0 + i * 0.5)
            size, weight = (50, 500) if i == 0 else (60, 800)
            size = fit_size(line, size, weight, 960)
            words = line.split()
            ims = [text_img(w_, size, weight, C.ORANGE if w_.strip(",.") in acc else C.WHITE, tracking=-0.01)
                   for w_ in words]
            sp = C.font(size, weight).getlength(" ")
            wd = sum(im.width for im in ims) + sp * (len(ims) - 1)
            row = Image.new("RGBA", (int(wd) + 2, max(im.height for im in ims)), (0, 0, 0, 0))
            x = 0
            for im in ims:
                row.alpha_composite(im, (int(x), 0))
                x += im.width + sp
            if p > 0:
                place(cv, row, C.W / 2, y + (1 - p) * 22, alpha=p)
            y += 92
        return bg, cv

    # ---- F: a supplied 1080x1920 design, animated layer by layer (2026-12-19) ----------
    # end_card.design = PNG on a flat background. Its rows split into layers top to bottom:
    # 1st = logo (fade + rise), 2nd = divider (draws out from the centre), rest = tagline lines
    # (fade + rise, staggered). Pixels come straight from the design, so type, colour, size and
    # layout are exactly the supplied artwork.
    def _design_layers(self, t, under, f):
        if not hasattr(self, "_dl"):
            a = np.asarray(Image.open(C.path(self.e["design"])).convert("RGB"))
            assert a.shape[:2] == (C.H, C.W), "design must be 1080x1920"
            bgc = a[5, 5].astype(np.float32)
            ink = (np.abs(a.astype(int) - a[5, 5].astype(int)).sum(2) > 30).any(1)
            rows = np.where(ink)[0]
            bands, s0, prev = [], rows[0], rows[0]
            for r in rows[1:]:
                if r > prev + 1:
                    bands.append((s0, prev))
                    s0 = r
                prev = r
            bands.append((s0, prev))
            layers = []
            for y0, y1 in bands:
                y0, y1 = max(0, y0 - 6), min(C.H, y1 + 7)
                layers.append((Image.fromarray(a[y0:y1]).convert("RGBA"), (y0 + y1) / 2))
            self._dl = (bgc, layers)
        bgc, layers = self._dl
        field = np.empty((C.H, C.W, 3), np.float32)
        field[:] = bgc
        k = ease_in_out_cubic(prog(t, 0, 0.4))
        bg = field if k >= 1 else cv2.GaussianBlur(under, (0, 0), 0.5 + 18 * k) * (1 - k) + field * k
        cv = Image.new("RGBA", (C.W, C.H), (0, 0, 0, 0))
        tm = self.e.get("timing", {"logo": 0.45, "divider": 0.85, "lines": 1.2, "stagger": 0.32})
        for i, (im, cy) in enumerate(layers):
            if i == 1 and len(layers) > 2:                      # divider: draw out from the centre
                p = ease_in_out_cubic(prog(t, tm["divider"], 0.5))
                if p > 0:
                    w = max(2, int(im.width * p)) // 2 * 2
                    x0 = (im.width - w) // 2
                    cv.alpha_composite(im.crop((x0, 0, x0 + w, im.height)), (x0, int(cy - im.height / 2)))
                continue
            ts = tm["logo"] if i == 0 else tm["lines"] + (i - 2) * tm["stagger"]
            p = ease_out_cubic(prog(t, ts, 0.6))
            if p > 0:
                place(cv, im, C.W / 2, cy + (1 - p) * 22, alpha=p)
        return bg, cv

    # ---- C: premium minimal, the video panel collapses into an orange rule ------------
    def _minimal_light(self, t, under, f):
        L = self.layout
        bg = np.empty((C.H, C.W, 3), np.float32)
        bg[:] = OFFWHITE
        cv = Image.new("RGBA", (C.W, C.H), (0, 0, 0, 0))
        line_y = 850
        p = ease_in_out_cubic(prog(t, 0, 0.75))
        if p < 1 and L is not None:
            w = lerp(L["w"], 150, p)
            h = lerp(L["h"], 8, p)
            cy = lerp(L["cy"], line_y, p)
            r = lerp(L.get("radius", 40), 4, p)
            content = cv2.resize(under, (max(2, int(w)), max(2, int(h))), interpolation=cv2.INTER_AREA)
            col = np.array(C.ORANGE, np.float32)
            mixk = ease_in_out_cubic(prog(t, 0.15, 0.4))
            content = content * (1 - mixk) + col * mixk
            pane = Image.fromarray(np.clip(content, 0, 255).astype(np.uint8)).convert("RGBA")
            mask = Image.new("L", pane.size, 0)
            ImageDraw.Draw(mask).rounded_rectangle((0, 0, pane.width - 1, pane.height - 1), int(r), fill=255)
            pane.putalpha(mask)
            place(cv, with_shadow(pane, int(lerp(30, 4, p)), 0.25 * (1 - p), (0, 14)), C.W / 2, cy)
        else:
            grow = ease_out_cubic(prog(t, 0.75, 0.5))
            place(cv, pill(int(150 + 30 * grow), 8, C.ORANGE, radius=4), C.W / 2, line_y)
        place(cv, wordmark_c(48, base=C.NAVY), C.W / 2, 300)
        for i, line in enumerate(["Every story deserves", "to be heard."]):
            p = ease_out_cubic(prog(t, 0.7 + i * 0.12, 0.55))
            place(cv, text_img(line, 80, 700, C.NAVY, tracking=-0.03), C.W / 2, 640 + i * 92 + (1 - p) * 22, alpha=p)
        p = ease_out_cubic(prog(t, 1.05, 0.5))
        for i, ln in enumerate(wrap(C.fill(self.e["sub"], self.cfg), 36, 500, 900)):
            place(cv, text_img(ln, 36, 500, SLATE), C.W / 2, 935 + i * 48, alpha=p)
        p = prog(t, 1.5, 0.4)
        if p > 0:
            b = button(C.fill(self.e["button"], self.cfg), 34, C.WHITE, C.NAVY, h=108, tracking=0.08)
            place(cv, b, C.W / 2, 1060, scale=lerp(0.94, 1, ease_out_cubic(p)), alpha=min(1, p * 2))
        p = ease_out_cubic(prog(t, 1.75, 0.4))
        place(cv, text_img(C.fill(self.e["url"], self.cfg), 38, 600, C.NAVY, tracking=0.01), C.W / 2, 1160, alpha=p)
        disclaimer(cv, C.fill(self.e["disclaimer"], self.cfg), 1222, (110, 118, 132), ease_out_cubic(prog(t, 1.9, 0.4)), size=24, lh=31)
        return bg, cv

    # ---- D: navy curtain + typewriter headline ----------------------------------------
    def _curtain(self, t, under, f):
        p = ease_in_out_cubic(prog(t, 0, 0.5))
        top = int(lerp(C.H, 0, p))
        bg = under * (1 - 0.5 * p)
        bg = bg.copy()
        bg[top:] = C.NAVY
        edge = min(C.H, top + 10)
        if p < 1:
            bg[top:edge] = C.ORANGE
        cv = Image.new("RGBA", (C.W, C.H), (0, 0, 0, 0))
        cps = 24
        shown = int(max(0, t - 0.5) * cps)
        y = 470
        for i, line in enumerate(self.headline):
            vis = line[:max(0, shown)]
            shown -= len(line)
            if vis:
                s = fit_size(line, 112, 900, 960)
                full = text_img(line, s, 900, C.WHITE, tracking=-0.02)
                part = Image.new("RGBA", full.size, (0, 0, 0, 0))
                xx = 2
                cols = [C.WHITE] * len(line)
                pos = 0
                for wd in line.split(" "):
                    st = line.index(wd, pos)
                    if wd in self.accent:
                        cols[st:st + len(wd)] = [C.ORANGE] * len(wd)
                    pos = st + len(wd)
                for ci, ch in enumerate(vis):
                    g = text_img(ch, s, 900, cols[ci])
                    part.alpha_composite(g, (int(xx), 0))
                    xx += C.font(s, 900).getlength(ch) - 0.02 * s
                place(cv, part, C.W / 2, y + i * 118)
                if 0 <= shown < 1 or (shown < 0 and len(vis) < len(line)):
                    blink = (t * 2.4) % 1 < 0.6
                    if blink:
                        cx = C.W / 2 - full.width / 2 + xx + 10
                        place(cv, pill(14, int(s * 0.8), C.ORANGE, radius=2), cx, y + i * 118 + 4)
        p = ease_out_cubic(prog(t, 1.8, 0.45))
        for i, ln in enumerate(wrap(C.fill(self.e["sub"], self.cfg), 38, 500, 960)):
            place(cv, text_img(ln, 38, 500, (214, 223, 236)), C.W / 2, 860 + i * 50, alpha=p)
        p = prog(t, 2.05, 0.4)
        if p > 0:
            b = button(C.fill(self.e["button"], self.cfg), 40, C.WHITE, C.ORANGE)
            place(cv, with_shadow(b, 22, 0.45, (0, 10), (5, 10, 25)), C.W / 2, 1000,
                  scale=lerp(0.8, 1, ease_out_back(p, 1.8)), alpha=min(1, p * 2))
        p = ease_out_cubic(prog(t, 2.3, 0.4))
        place(cv, text_img(C.fill(self.e["url"], self.cfg), 44, 800, C.WHITE), C.W / 2, 1110, alpha=p)
        place(cv, wordmark_c(44), C.W / 2, 320, alpha=ease_out_cubic(prog(t, 0.45, 0.4)))
        disclaimer(cv, C.fill(self.e["disclaimer"], self.cfg), 1170, (178, 192, 212), ease_out_cubic(prog(t, 2.4, 0.4)), size=24, lh=31)
        return bg, cv
