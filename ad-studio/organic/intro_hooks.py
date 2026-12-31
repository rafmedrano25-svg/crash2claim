"""Crash2Claim hook intros: four reusable motion-graphic styles for educational interview videos.

Each style is a function  frame(t, hook, footage) -> RGBA 1080x1920  plus  sfx(hook) -> [(t, kind, dB)].
  t        seconds since the start of the intro (0 .. DUR)
  hook     dict with the style's text (see HOOK_KEYS)
  footage  the first frames of the interview as a PIL image (None before T_IN). Every style hands over to it
           with its own transition between T_IN and DUR, so the interview starts under the intro.

Styles: "search"     animated search bar, rapid typing, blinking cursor, mask-reveal into the footage
        "kinetic"    bold kinetic typography beats, zoom-through into the footage
        "text"       incoming text message: typing indicator, bubbles, notification sound, slide-up reveal
        "editorial"  minimalist editorial question, animated coral underline, wipe into the footage
Brand: Crash2Claim navy / coral / white, Inter (studio.common.font).
"""
import math

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

from studio import common as C

W, H = 1080, 1920
DUR = 2.2        # total intro length (s); set_length() changes it (e.g. 4.0 for a longer read)
T_IN = 1.9       # footage starts here; DUR - T_IN is the hand-over transition


def set_length(dur):
    """Hold the finished intro on screen longer: the animation keeps its timing, the hand-over moves."""
    global DUR, T_IN
    DUR, T_IN = dur, dur - 0.3
NAVY, CORAL, WHITE, INK = C.NAVY, C.ORANGE, C.WHITE, C.INK
HOOK_KEYS = {"search": ["query"], "kinetic": ["beats"], "text": ["contact", "messages"],
             "editorial": ["question", "underline"]}


def ease(x):
    return C.ease_in_out_cubic(C.clamp(x))


def outc(x):
    return C.ease_out_cubic(C.clamp(x))


def wrap(words, fnt, width):
    lines, cur = [], []
    for w in words:
        if cur and fnt.getlength(" ".join(cur + [w])) > width:
            lines.append(cur)
            cur = []
        cur.append(w)
    if cur:
        lines.append(cur)
    return lines


def shadow_rect(box, radius, blur=28, alpha=60, dy=14):
    x0, y0, x1, y1 = box
    pad = blur * 3
    im = Image.new("RGBA", (int(x1 - x0) + 2 * pad, int(y1 - y0) + 2 * pad), (0, 0, 0, 0))
    ImageDraw.Draw(im).rounded_rectangle((pad, pad, pad + x1 - x0, pad + y1 - y0), radius, fill=INK + (alpha,))
    return im.filter(ImageFilter.GaussianBlur(blur)), (int(x0) - pad, int(y0) - pad + dy)


def fit_footage(footage, scale=1.0):
    f = footage.convert("RGBA")
    if abs(scale - 1) > 1e-3:
        w, h = int(W * scale), int(H * scale)
        f = f.resize((w, h), Image.LANCZOS).crop(((w - W) // 2, (h - H) // 2, (w - W) // 2 + W, (h - H) // 2 + H))
    return f


# ------------------------------------------------------------------ 1. search bar
SEARCH_BG = (243, 245, 249)


def _typing_times(query, t0=0.16, t1=1.30, seed=3):
    rng = np.random.default_rng(seed)
    gaps = rng.uniform(0.6, 1.4, len(query))
    gaps[[i for i, ch in enumerate(query) if ch == " "]] *= 1.5
    ts = t0 + np.cumsum(gaps) / gaps.sum() * (t1 - t0)
    return ts


def search_frame(t, hook, footage):
    q = hook["query"]
    ts = _typing_times(q)
    n = int((ts <= t).sum())
    typed = q[:n]
    cv = Image.new("RGBA", (W, H), SEARCH_BG + (255,))
    d = ImageDraw.Draw(cv)
    fnt = C.font(58, 500)
    x0, x1 = 50, 1030
    tx = x0 + 120
    lines = wrap(q.split(" "), fnt, x1 - tx - 50)          # final layout decides the bar height
    lh = 78
    bh = max(150, len(lines) * lh + 76)
    yc = 900
    enter = 1.42
    s = 1 + 0.03 * math.sin(math.pi * C.clamp((t - enter) / 0.22))
    bw = (x1 - x0) * s
    bx0, bx1 = W / 2 - bw / 2, W / 2 + bw / 2
    by0, by1 = yc - bh * s / 2, yc + bh * s / 2
    sh, pos = shadow_rect((bx0, by0, bx1, by1), 68)
    cv.alpha_composite(sh, pos)
    d.rounded_rectangle((bx0, by0, bx1, by1), 68, fill=WHITE + (255,))
    # magnifier
    ic = CORAL if t >= enter else NAVY
    cx, cy = bx0 + 70, by0 + 75
    d.ellipse((cx - 24, cy - 24, cx + 16, cy + 16), outline=ic + (255,), width=8)
    d.line((cx + 12, cy + 12, cx + 30, cy + 30), fill=ic + (255,), width=9)
    # typed text, wrapped like the final layout
    words, k, out = q.split(" "), 0, []
    for ln in lines:
        s_ln = " ".join(ln)
        out.append(typed[k:k + len(s_ln)])
        k += len(s_ln) + 1
    ty = by0 + 36
    cur_x, cur_y = tx, ty
    for i, s_ln in enumerate(out):
        if s_ln or i == 0:
            d.text((tx, ty + i * lh), s_ln, font=fnt, fill=INK + (255,))
        if s_ln or i == 0:
            cur_x, cur_y = tx + fnt.getlength(s_ln) + 4, ty + i * lh
    if not typed:
        d.text((tx, ty), "Search", font=fnt, fill=(160, 168, 180, 255))
        cur_x = tx
    typing = 0 < n < len(q)
    if typing or (t % 0.5) < 0.28:
        if t < enter:
            d.rounded_rectangle((cur_x, cur_y + 8, cur_x + 5, cur_y + 72), 2, fill=CORAL + (255,))
    # loading line after "enter"
    if t >= enter:
        p = ease((t - enter - 0.06) / 0.42)
        d.rounded_rectangle((bx0 + 60, by1 + 34, bx0 + 60 + (bw - 120) * p, by1 + 42), 4, fill=CORAL + (255,))
    if footage is not None:                                   # the search bar opens into the interview
        p = ease((t - T_IN) / (DUR - T_IN))
        m = Image.new("L", (W, H), 0)
        rx0, ry0, rx1, ry1 = (C.lerp(bx0, 0, p), C.lerp(by0, 0, p), C.lerp(bx1, W, p), C.lerp(by1, H, p))
        ImageDraw.Draw(m).rounded_rectangle((rx0, ry0, rx1, ry1), C.lerp(68, 0, p), fill=255)
        cv.paste(fit_footage(footage, C.lerp(1.12, 1.0, p)), (0, 0), m)
    return cv


def search_sfx(hook):
    ts = _typing_times(hook["query"])
    rng = np.random.default_rng(11)
    ev = [(float(x), "type", float(rng.uniform(-24, -20))) for x in ts]
    return ev + [(1.42, "click", -14), (T_IN - 0.04, "whoosh", -17)]


# ------------------------------------------------------------------ 2. kinetic typography
def _beat_layout(words, accent, size=200, width=940):
    fnt = C.font(size, 900)
    while max(fnt.getlength(w) for w in words) > width and size > 90:
        size -= 6
        fnt = C.font(size, 900)
    lines = wrap(words, fnt, width)
    lh = size * 0.98
    y0 = 900 - lh * len(lines) / 2
    items = []
    for i, ln in enumerate(lines):
        lw = fnt.getlength(" ".join(ln))
        x = W / 2 - lw / 2
        for w in ln:
            items.append((w, x, y0 + i * lh, CORAL if w in accent else WHITE))
            x += fnt.getlength(w + " ")
    return fnt, items


def kinetic_frame(t, hook, footage):
    beats = hook["beats"]          # [(start, "TEXT WORDS", ["ACCENT"]), ...]
    cv = Image.new("RGBA", (W, H), NAVY + (255,))
    k = max(i for i, b in enumerate(beats) if t >= b[0]) if t >= beats[0][0] else -1
    out_p = ease((t - T_IN + 0.04) / (DUR - T_IN))           # zoom-through at the end
    if k >= 0:
        st, text, accent = beats[k]
        fnt, items = _beat_layout(text.split(" "), accent)
        lt = t - st
        shake = 9 * math.exp(-lt / 0.06) * math.sin(lt * 90)
        layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        for j, (w, x, y, col) in enumerate(items):
            p = outc((lt - 0.045 * j) / 0.16)
            if p <= 0:
                continue
            g = Image.new("RGBA", (int(fnt.getlength(w)) + 40, int(fnt.size * 1.3)), (0, 0, 0, 0))
            ImageDraw.Draw(g).text((20, 0), w, font=fnt, fill=col + (255,))
            sc = C.lerp(1.45, 1.0, p)
            g = g.resize((max(1, int(g.width * sc)), max(1, int(g.height * sc))), Image.LANCZOS)
            g.putalpha(g.getchannel("A").point(lambda v: int(v * p)))
            cx, cy = x + fnt.getlength(w) / 2, y + fnt.size * 0.62
            layer.alpha_composite(g, (int(cx - g.width / 2 + shake), int(cy - g.height / 2)))
        # previous beat zips up and out
        if k > 0 and lt < 0.12:
            pf, pitems = _beat_layout(beats[k - 1][1].split(" "), beats[k - 1][2])
            q = lt / 0.12
            d2 = ImageDraw.Draw(layer)
            for w, x, y, col in pitems:
                d2.text((x, y - 160 * outc(q)), w, font=pf, fill=col + (int(255 * (1 - q)),))
        if out_p > 0:
            sc = 1 + 2.2 * out_p ** 2
            layer = layer.resize((int(W * sc), int(H * sc)), Image.BILINEAR)
            layer = layer.crop(((layer.width - W) // 2, (layer.height - H) // 2,
                                (layer.width - W) // 2 + W, (layer.height - H) // 2 + H))
            layer.putalpha(layer.getchannel("A").point(lambda v: int(v * (1 - out_p))))
        cv.alpha_composite(layer)
    if footage is not None:
        p = ease((t - T_IN) / (DUR - T_IN))
        f = fit_footage(footage, C.lerp(1.15, 1.0, p))
        f.putalpha(int(255 * p))
        base = cv.copy()
        base.alpha_composite(f)
        # keep the flying text on top for the first half of the hand-over
        cv = base
    return cv


def kinetic_sfx(hook):
    ev = []
    for st, text, _ in hook["beats"]:
        ev.append((st, "thump", -13))
        for j, _w in enumerate(text.split(" ")):
            ev.append((st + 0.045 * j + 0.02, "tick", -21))
    return ev + [(T_IN - 0.06, "whoosh", -14)]


# ------------------------------------------------------------------ 3. incoming text message
CHAT_BG = (236, 239, 244)
BUBBLE = (255, 255, 255)


def _bubble(text, fnt, maxw=880):
    lines = wrap(text.split(" "), fnt, maxw - 84)
    lh = int(fnt.size * 1.28)
    tw = max(fnt.getlength(" ".join(l)) for l in lines)
    bw, bh = int(tw + 84), int(lh * len(lines) + 54)
    im = Image.new("RGBA", (bw, bh), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rounded_rectangle((0, 0, bw - 1, bh - 1), 52, fill=BUBBLE + (255,))
    for i, l in enumerate(lines):
        d.text((42, 22 + i * lh), " ".join(l), font=fnt, fill=INK + (255,))
    return im


def _dots(t):
    im = Image.new("RGBA", (220, 120), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rounded_rectangle((0, 0, 219, 119), 60, fill=BUBBLE + (255,))
    for j in range(3):
        ph = math.sin((t * 7.5) - j * 0.9)
        a = int(110 + 100 * max(0, ph))
        y = 60 - 9 * max(0, ph)
        d.ellipse((60 + j * 50 - 14, y - 14, 60 + j * 50 + 14, y + 14), fill=(120, 128, 142, a))
    return im


def text_frame(t, hook, footage):
    msgs = hook["messages"]            # [(appear_time, text), ...] ; typing indicator runs before each
    cv = Image.new("RGBA", (W, H), CHAT_BG + (255,))
    d = ImageDraw.Draw(cv)
    # header
    d.rectangle((0, 0, W, 420), fill=(250, 251, 253, 255))
    d.line((0, 420, W, 420), fill=(214, 219, 227, 255), width=2)
    d.ellipse((W / 2 - 78, 130, W / 2 + 78, 286), fill=NAVY + (255,))
    ini = hook["contact"][0].upper()
    f_ini = C.font(76, 700)
    d.text((W / 2 - f_ini.getlength(ini) / 2, 160), ini, font=f_ini, fill=WHITE + (255,))
    f_nm = C.font(44, 600)
    d.text((W / 2 - f_nm.getlength(hook["contact"]) / 2, 302), hook["contact"], font=f_nm, fill=INK + (255,))
    f_now = C.font(32, 500)
    d.text((W / 2 - f_now.getlength("now") / 2, 360), "now", font=f_now, fill=(140, 148, 160, 255))
    fnt = C.font(66, 500)
    bubbles = [(_bubble(txt, fnt), at) for at, txt in msgs]
    x0, gap = 56, 26
    shown = [(b, at) for b, at in bubbles if t >= at]
    typing = next((at for _b, at in bubbles if at - 0.55 <= t < at), None)
    items = [b for b, _ in shown] + ([_dots(t)] if typing is not None else [])
    total = sum(i.height for i in items) + gap * max(0, len(items) - 1)
    y = 1010 - total / 2
    slide = -H * ease((t - T_IN) / (DUR - T_IN)) if footage is not None else 0
    layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    for i, im in enumerate(items):
        at = shown[i][1] if i < len(shown) else t
        p = C.ease_out_back(C.clamp((t - at) / 0.22), 1.8) if i < len(shown) else outc((t - (typing - 0.55)) / 0.12)
        sc = C.lerp(0.6, 1.0, p)
        g = im.resize((max(1, int(im.width * sc)), max(1, int(im.height * sc))), Image.LANCZOS)
        g.putalpha(g.getchannel("A").point(lambda v: int(v * C.clamp(p * 1.4))))
        sh, pos = shadow_rect((x0, y, x0 + g.width, y + g.height), 44, blur=16, alpha=30, dy=6)
        layer.alpha_composite(sh, (pos[0], int(pos[1])))
        layer.alpha_composite(g, (x0, int(y + (im.height - g.height))))
        y += im.height + gap
    cv.alpha_composite(layer)
    if footage is not None:                     # chat screen slides up off the interview
        out = fit_footage(footage, 1.0).copy()
        out.alpha_composite(cv, (0, int(slide)))
        return out
    return cv


def text_sfx(hook):
    ev = []
    for i, (at, _txt) in enumerate(hook["messages"]):
        ev.append((at, "chime", -15 if i == 0 else -19))
        ev.append((at, "tick", -20))
    return ev + [(T_IN - 0.04, "swish", -16)]


# ------------------------------------------------------------------ 4. minimalist editorial
PAPER = (248, 246, 242)


def editorial_frame(t, hook, footage):
    cv = Image.new("RGBA", (W, H), PAPER + (255,))
    d = ImageDraw.Draw(cv)
    lab = C.font(30, 700)
    d.rounded_rectangle((80, 330, 128, 338), 4, fill=CORAL + (255,))
    d.text((80, 352), hook.get("label", "REAL STORIES"), font=lab, fill=NAVY + (200,))
    size = 116
    fnt = C.font(size, 800)
    words = hook["question"].split(" ")
    lines = wrap(words, fnt, 920)
    while len(lines) > 4:
        size -= 6
        fnt = C.font(size, 800)
        lines = wrap(words, fnt, 920)
    lh = size * 1.1
    y0 = 960 - lh * len(lines) / 2
    key = hook["underline"].split(" ")
    # locate the underline words (first occurrence of the phrase)
    flat = [(i, j, w) for i, ln in enumerate(lines) for j, w in enumerate(ln)]
    ws = [w for _, _, w in flat]
    st = next(k for k in range(len(ws)) if ws[k:k + len(key)] == key)
    ul = flat[st:st + len(key)]
    for i, ln in enumerate(lines):
        p = outc((t - 0.08 - 0.11 * i) / 0.32)
        y = y0 + i * lh + 30 * (1 - p)
        d.text((80, y), " ".join(ln), font=fnt, fill=NAVY + (int(255 * p),))
    # underline segments per line, drawn left to right in sequence
    segs = {}
    for i, j, w in ul:
        x = 80 + fnt.getlength(" ".join(lines[i][:j]) + (" " if j else ""))
        x1 = x + fnt.getlength(w)
        a, b = segs.get(i, (x, x1))
        segs[i] = (min(a, x), max(b, x1))
    total = sum(b - a for a, b in segs.values())
    p = ease((t - 0.62) / 0.55) * total
    for i in sorted(segs):
        a, b = segs[i]
        L = min(b - a, max(0.0, p))
        p -= b - a
        if L > 0:
            y = y0 + i * lh + size * 1.02
            d.rounded_rectangle((a, y, a + L, y + 16), 8, fill=CORAL + (255,))
    if footage is not None:                     # wipe up into the interview with a coral leading edge
        pw = ease((t - T_IN) / (DUR - T_IN))
        top = int(H * (1 - pw))
        f = fit_footage(footage, C.lerp(1.06, 1.0, pw))
        cv.paste(f.crop((0, top, W, H)), (0, top))
        if 0 < pw < 1:
            ImageDraw.Draw(cv).rectangle((0, top - 10, W, top), fill=CORAL + (255,))
    return cv


def editorial_sfx(hook):
    return [(0.08, "swish", -22), (1.17, "tick", -17), (T_IN - 0.04, "whoosh", -16)]


STYLES = {
    "search": (search_frame, search_sfx),
    "kinetic": (kinetic_frame, kinetic_sfx),
    "text": (text_frame, text_sfx),
    "editorial": (editorial_frame, editorial_sfx),
}
