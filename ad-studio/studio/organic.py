"""Organic multi-interview shorts: building blocks shared by the organic series.

Footage is decoded straight from the read-only sources in media/organic/src/ (1920x1080),
graded per speaker, then cropped, punched in and composited in PIL with the brand graphics.
Captions are the Ann Standard captions (studio.overlay.Captions). Audio is each clip verbatim
(8 ms edge fades), levelled per speaker, plus the studio's own music beds and SFX.
"""
import json
import math
import subprocess

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

from . import common as C
from .audio import SR
from .common import clamp, ease_in_out_cubic, ease_out_back, ease_out_cubic, lerp, prog
from .endcards import wordmark_c
from .overlay import Captions, _cache, pill, place, text_img, with_shadow

FPS = 25
W, H = C.W, C.H
NAVY, NAVY2, ORANGE, WHITE, INK = C.NAVY, C.NAVY_2, C.ORANGE, C.WHITE, C.INK
MUTED = (150, 166, 188)
SRC = "media/organic/src/{}.mp4"

# Per-speaker grade (decode-time ffmpeg filters) and face anchors in source pixels.
PEOPLE = {
    "max": {"label": ("Max", "Rear-ended"), "cx": 1010, "fy": 450,
            "vf": "eq=contrast=1.04:saturation=1.05,unsharp=5:5:0.35"},
    "taylor": {"label": ("Taylor", "Slid into a pole"), "cx": 945, "fy": 300,
               "vf": "eq=contrast=1.05:saturation=0.90:gamma=0.98,colorbalance=rs=-0.04:gs=0.0:bs=0.02,unsharp=5:5:0.4"},
    "auriel": {"label": ("Auriel", "Slid on ice"), "cx": 962, "fy": 385,
               "vf": "hqdn3d=2:2:4:4,eq=contrast=1.08:saturation=1.04:brightness=0.02,unsharp=5:5:0.6"},
    "kylee": {"label": ("Kylee", "Hit on her scooter"), "cx": 1440, "fy": 420, "vf": "unsharp=5:5:0.4"},
    "ann": {"label": ("Ann", "T-bone"), "cx": 960, "fy": 430, "vf": "unsharp=5:5:0.6"},
    "richard": {"label": ("Richard", "Sideswiped"), "cx": 1061, "fy": 430, "vf": "unsharp=5:5:0.6"},
}


# ---------------------------------------------------------------- footage
class Reader:
    """Sequential frames of one clip, graded, at FPS, as RGB numpy arrays."""

    def __init__(self, who, src, t0, dur):
        p = PEOPLE[who]
        probe = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries",
                                "stream=width,height", "-of", "csv=p=0", SRC.format(src)],
                               capture_output=True, text=True).stdout.strip().split(",")
        self.sw, self.sh = int(probe[0]), int(probe[1])
        vf = f"fps={FPS},{p['vf']},scale=1920:1080:flags=lanczos"
        self.proc = subprocess.Popen(["ffmpeg", "-nostdin", "-v", "error", "-ss", f"{t0:.3f}", "-t", f"{dur + 0.2:.3f}",
                                      "-i", SRC.format(src), "-vf", vf, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"],
                                     stdout=subprocess.PIPE)
        self.last, self.n = None, 0

    def next(self):
        raw = self.proc.stdout.read(1920 * 1080 * 3)
        if len(raw) == 1920 * 1080 * 3:
            self.last = np.frombuffer(raw, np.uint8).reshape(1080, 1920, 3)
        self.n += 1
        return self.last

    def close(self):
        self.proc.stdout.close()
        self.proc.kill()


def scale_xy(who, src_w):
    """Face anchor scaled when the source was not 1920 wide (Ann, Richard are 1280x720)."""
    p = PEOPLE[who]
    k = 1920 / src_w
    return p["cx"] * (k if src_w != 1920 else 1), p["fy"] * (k if src_w != 1920 else 1)


def vertical(frame, who, zoom=1.0, dx=0, dy=0, out=(W, H), src_w=1920, fy_frac=0.40):
    """Crop a 9:16 window (or out's aspect) around the speaker's face and scale to `out`."""
    cx, fy = scale_xy(who, src_w)
    cx, fy = cx + dx, fy + dy
    asp = out[0] / out[1]
    hw = 1080 / zoom
    ww = hw * asp
    if ww > 1920:
        ww, hw = 1920, 1920 / asp
    x0 = clamp(cx - ww / 2, 0, 1920 - ww)
    y0 = clamp(fy - fy_frac * hw, 0, 1080 - hw)
    im = Image.fromarray(frame)
    return im.resize(out, Image.LANCZOS, box=(x0, y0, x0 + ww, y0 + hw))


def blurred_bg(frame, darken=0.55):
    small = Image.fromarray(frame).resize((240, 135), Image.BILINEAR).filter(ImageFilter.GaussianBlur(4))
    im = small.resize((int(1920 * 1.0), 1080), Image.BILINEAR)
    im = im.resize((3413, 1920), Image.BILINEAR).crop((1166, 0, 1166 + W, H))
    nav = Image.new("RGB", (W, H), NAVY)
    return Image.blend(im, nav, darken)


def circle_pip(frame, who, d=280, zoom=2.6, ring=ORANGE):
    cx, fy = PEOPLE[who]["cx"], PEOPLE[who]["fy"]
    s = 1080 / zoom
    box = (cx - s / 2, fy - s * 0.45, cx + s / 2, fy + s * 0.55)
    ss = 2
    face = Image.fromarray(frame).resize((d * ss, d * ss), Image.LANCZOS, box=box)
    mask = Image.new("L", (d * ss, d * ss), 0)
    ImageDraw.Draw(mask).ellipse((0, 0, d * ss - 1, d * ss - 1), fill=255)
    out = Image.new("RGBA", (d * ss + 16 * ss, d * ss + 16 * ss), (0, 0, 0, 0))
    ImageDraw.Draw(out).ellipse((0, 0, out.width - 1, out.height - 1), fill=ring + (255,))
    face = face.convert("RGBA")
    face.putalpha(mask)
    out.alpha_composite(face, (8 * ss, 8 * ss))
    return with_shadow(out.resize((out.width // ss, out.height // ss), Image.LANCZOS), radius=16, opacity=0.6)


def rounded_frame(im, radius=36):
    key = ("rmask", im.size, radius)
    if key not in _cache:
        m = Image.new("L", (im.width * 2, im.height * 2), 0)
        ImageDraw.Draw(m).rounded_rectangle((0, 0, m.width - 1, m.height - 1), radius * 2, fill=255)
        _cache[key] = m.resize(im.size, Image.LANCZOS)
    o = im.convert("RGBA")
    o.putalpha(_cache[key])
    return o


# ---------------------------------------------------------------- graphics
def bg_navy():
    key = ("bgnavy",)
    if key not in _cache:
        y = np.linspace(0, 1, H)[:, None, None]
        x = np.linspace(-1, 1, W)[None, :, None]
        top, bot = np.array(NAVY2, float), np.array(INK, float)
        g = top * (1 - y) + bot * y
        g = g * (1 - 0.18 * (x ** 2))
        _cache[key] = Image.fromarray(np.clip(np.broadcast_to(g, (H, W, 3)), 0, 255).astype(np.uint8))
    return _cache[key].copy()


def bg_road():
    """Navy gradient with a simple perspective road: context, clearly an illustration."""
    key = ("bgroad",)
    if key not in _cache:
        base = bg_navy().convert("RGBA")
        ss = 2
        lay = Image.new("RGBA", (W * ss, H * ss), (0, 0, 0, 0))
        d = ImageDraw.Draw(lay)
        hz = 640
        road = Image.new("RGBA", (W * ss, H * ss), (0, 0, 0, 0))
        ImageDraw.Draw(road).polygon([(-500 * ss, H * ss), ((W + 500) * ss, H * ss), (600 * ss, hz * ss),
                                      (480 * ss, hz * ss)], fill=(30, 62, 102, 255))
        fade = np.clip((np.arange(H * ss) / ss - hz) / 700, 0, 1) ** 0.8 * (1 - np.clip((np.arange(H * ss) / ss - 1300) / 620, 0, 1) * 0.75)
        al = np.array(road.getchannel("A"), np.float32) * fade[:, None]
        road.putalpha(Image.fromarray(al.astype(np.uint8)))
        lay.alpha_composite(road)
        for i in range(9):
            a, b = i / 9, (i + 0.45) / 9
            ya, yb = hz + (H - hz) * a ** 1.8, hz + (H - hz) * b ** 1.8
            wa, wb = 2 + 22 * a ** 1.8, 2 + 22 * b ** 1.8
            d.polygon([((540 - wa) * ss, ya * ss), ((540 + wa) * ss, ya * ss), ((540 + wb) * ss, yb * ss),
                       ((540 - wb) * ss, yb * ss)], fill=(255, 255, 255, 40))
        base.alpha_composite(lay.resize((W, H), Image.LANCZOS))
        _cache[key] = base.convert("RGB")
    return _cache[key].copy()


def car_layers():
    """Front view of a generic car, 900x700, as separate RGBA layers (body, grille, cams)."""
    if ("car",) in _cache:
        return _cache[("car",)]
    S = 2
    def canvas():
        return Image.new("RGBA", (900 * S, 700 * S), (0, 0, 0, 0))
    def R(v):
        return [int(a * S) for a in v]
    body, grille, cams = canvas(), canvas(), canvas()
    d = ImageDraw.Draw(body)
    LIGHT, MID, SHADE = (226, 233, 242, 255), (196, 207, 222, 255), (170, 183, 202, 255)
    d.ellipse(R((70, 630, 830, 690)), fill=(0, 0, 0, 90))
    for x in (130, 650):
        d.rounded_rectangle(R((x, 520, x + 120, 670)), 24 * S, fill=INK + (255,))
    d.polygon([(230 * S, 110 * S), (670 * S, 110 * S), (765 * S, 335 * S), (135 * S, 335 * S)], fill=MID)
    d.polygon([(258 * S, 136 * S), (642 * S, 136 * S), (722 * S, 318 * S), (178 * S, 318 * S)], fill=NAVY2 + (255,))
    d.polygon([(300 * S, 140 * S), (360 * S, 140 * S), (260 * S, 314 * S), (200 * S, 314 * S)], fill=(255, 255, 255, 38))
    for x in (85, 755):
        d.rounded_rectangle(R((x, 298, x + 62, 348)), 14 * S, fill=MID)
    d.rounded_rectangle(R((80, 320, 820, 565)), 70 * S, fill=LIGHT)
    d.line(R((170, 345, 730, 345)), fill=SHADE, width=4 * S)
    for x in (110, 640):
        d.rounded_rectangle(R((x, 372, x + 150, 436)), 24 * S, fill=(255, 255, 255, 255))
        d.rounded_rectangle(R((x + 16, 418, x + 134, 426)), 4 * S, fill=ORANGE + (255,))
    d.rounded_rectangle(R((60, 498, 840, 578)), 38 * S, fill=MID)
    d.rounded_rectangle(R((330, 520, 570, 556)), 16 * S, fill=INK + (255,))
    g = ImageDraw.Draw(grille)
    g.rounded_rectangle(R((310, 378, 590, 482)), 26 * S, fill=INK + (255,))
    for y in (402, 422, 442, 462):
        g.line(R((334, y, 566, y)), fill=(74, 92, 116, 255), width=6 * S)
    g.ellipse(R((436, 416, 464, 444)), fill=ORANGE + (255,))
    c = ImageDraw.Draw(cams)
    for box in ((428, 142, 472, 166), (428, 486, 472, 508)):
        c.rounded_rectangle(R(box), 8 * S, fill=INK + (255,))
        cx, cy = (box[0] + box[2]) / 2, (box[1] + box[3]) / 2
        c.ellipse(R((cx - 7, cy - 7, cx + 7, cy + 7)), fill=ORANGE + (255,))
    out = {k: v.resize((900, 700), Image.LANCZOS) for k, v in (("body", body), ("grille", grille), ("cams", cams))}
    _cache[("car",)] = out
    return out


def draw_car(cv, cx, cy, scale=1.0, grille_off=(0, 0), grille_rot=0.0, cams=0.0):
    L = car_layers()
    lay = L["body"].copy()
    g = L["grille"]
    if grille_rot or grille_off != (0, 0):
        g = g.rotate(grille_rot, resample=Image.BICUBIC, center=(450, 430))
        sh = Image.new("RGBA", g.size, (0, 0, 0, 0))
        sh.alpha_composite(g, (int(grille_off[0]), int(grille_off[1])))
        g = sh
    lay.alpha_composite(g)
    if cams > 0:
        cl = L["cams"].copy()
        cl.putalpha(cl.getchannel("A").point(lambda v: int(v * min(1, cams))))
        lay.alpha_composite(cl)
    place(cv, lay, cx, cy, scale=scale)


def label_tag(text, size=22, col=(200, 212, 228)):
    return text_img(text.upper(), size, 700, col, tracking=0.16)


def check_icon(d=46, bg=NAVY, fg=WHITE, kind="check"):
    key = ("chk", d, bg, fg, kind)
    if key in _cache:
        return _cache[key]
    S = 4
    im = Image.new("RGBA", (d * S, d * S), (0, 0, 0, 0))
    dr = ImageDraw.Draw(im)
    dr.ellipse((0, 0, d * S - 1, d * S - 1), fill=bg + (255,))
    w = int(d * S * 0.12)
    if kind == "check":
        dr.line([(d * S * .27, d * S * .53), (d * S * .44, d * S * .69), (d * S * .74, d * S * .35)], fill=fg + (255,), width=w,
                joint="curve")
    else:
        dr.line([(d * S * .5, d * S * .24), (d * S * .5, d * S * .58)], fill=fg + (255,), width=w)
        dr.ellipse((d * S * .5 - w * .6, d * S * .7, d * S * .5 + w * .6, d * S * .7 + w * 1.2), fill=fg + (255,))
    _cache[key] = im.resize((d, d), Image.LANCZOS)
    return _cache[key]


def stamp(kicker, text, half):
    """The 'how it looked / what it was' tag: same position and style in both halves."""
    key = ("stamp", kicker, text, half)
    if key in _cache:
        return _cache[key]
    first = half == 1
    bg, fg = (WHITE, NAVY) if first else (ORANGE, WHITE)
    ic = check_icon(48, NAVY if first else WHITE, WHITE if first else ORANGE, "check" if first else "bang")
    t = text_img(text, 54, 900, fg, tracking=-0.01)
    w, h = ic.width + t.width + 64, 92
    p = pill(w, h, bg).copy()
    p.alpha_composite(ic, (20, (h - ic.height) // 2))
    p.alpha_composite(t, (20 + ic.width + 14, (h - t.height) // 2 - 2))
    k = label_tag(kicker, 24, WHITE)
    out = Image.new("RGBA", (max(w, k.width) + 8, h + k.height + 12), (0, 0, 0, 0))
    out.alpha_composite(k, ((out.width - k.width) // 2, 0))
    out.alpha_composite(p, ((out.width - w) // 2, k.height + 12))
    _cache[key] = with_shadow(out, radius=16, opacity=0.55, offset=(0, 6))
    return _cache[key]


def name_chip(who):
    key = ("chip", who)
    if key in _cache:
        return _cache[key]
    n, d = PEOPLE[who]["label"]
    a = text_img(n, 40, 800, WHITE)
    b = text_img("·  " + d, 34, 600, (204, 214, 228))
    w, h = a.width + b.width + 52, 74
    p = pill(w, h, NAVY, radius=18).copy()
    ImageDraw.Draw(p).rounded_rectangle((0, 0, 7, h - 1), 3, fill=ORANGE + (255,))
    p.alpha_composite(a, (24, (h - a.height) // 2))
    p.alpha_composite(b, (24 + a.width + 8, (h - b.height) // 2 + 2))
    _cache[key] = with_shadow(p, radius=12, opacity=0.5)
    return _cache[key]


def show_chip(cv, who, tl, x=70, y=1060, start=0.1, hold=2.4):
    if tl < start or tl > start + hold + 0.3:
        return
    p = ease_out_cubic(prog(tl, start, 0.28))
    a = min(p, 1 - prog(tl, start + hold, 0.25))
    im = name_chip(who)
    place(cv, im, x + im.width / 2 - 40 * (1 - p), y, alpha=a)


def kinetic(lines, size=104, accent=(), width=940, lh=1.02, color=WHITE):
    """Stacked display text, accent words in coral."""
    key = ("kin", tuple(lines), size, tuple(accent), color)
    if key in _cache:
        return _cache[key]
    ims = []
    for ln in lines:
        s = size
        im = text_img(ln, s, 900, ORANGE if ln in accent else color, tracking=-0.02)
        while im.width > width and s > 40:
            s -= 4
            im = text_img(ln, s, 900, ORANGE if ln in accent else color, tracking=-0.02)
        ims.append(im)
    hh = sum(int(i.height * lh) for i in ims)
    out = Image.new("RGBA", (max(i.width for i in ims), hh), (0, 0, 0, 0))
    y = 0
    for i in ims:
        out.alpha_composite(i, ((out.width - i.width) // 2, y))
        y += int(i.height * lh)
    _cache[key] = with_shadow(out, radius=18, opacity=0.6, offset=(0, 6))
    return _cache[key]


def pop(cv, im, cx, cy, tl, start, end=None, dur=0.2):
    if tl < start or (end is not None and tl > end):
        return
    p = prog(tl, start, dur)
    a = p if end is None else min(p, 1 - prog(tl, end - 0.12, 0.12))
    place(cv, im, cx, cy, scale=lerp(0.86, 1.0, ease_out_back(p, 2.0)), alpha=min(1, a * 1.6))


# ---------------------------------------------------------------- words / captions
def align_words(text, ctx_words, t_in, t_out):
    """Caption words (verbatim `text`) timed from Whisper words (absolute times) inside the clip."""
    import difflib
    import re
    want = text.split()
    norm = lambda s: re.sub(r"[^a-z0-9']", "", s.lower())
    have = [w for w in ctx_words if t_in - 0.35 <= w[1] < t_out]
    sm = difflib.SequenceMatcher(a=[norm(w) for w in want], b=[norm(h[0]) for h in have], autojunk=False)
    times = [None] * len(want)
    for tag, i1, i2, j1, j2 in sm.get_opcodes():
        if tag in ("equal", "replace") and (i2 - i1) == (j2 - j1):
            for k in range(i2 - i1):
                times[i1 + k] = (have[j1 + k][1], have[j1 + k][2])
    known = [i for i, t in enumerate(times) if t]
    for i in range(len(want)):
        if times[i] is None:
            prv = max([k for k in known if k < i] or [-1])
            nxt = min([k for k in known if k > i] or [len(want)])
            a = times[prv][1] if prv >= 0 else t_in
            b = times[nxt][0] if nxt < len(want) else t_out
            f0, f1 = (i - prv) / (nxt - prv), (i - prv + 0.8) / (nxt - prv)
            times[i] = (lerp(a, b, f0), lerp(a, b, f1))
    out, last = [], 0.0
    for w, (s, e) in zip(want, times):
        s = max(s - t_in, last, 0.0)
        e = max(e - t_in, s + 0.08)
        out.append({"w": w, "s": s, "e": min(e, t_out - t_in)})
        last = s + 0.02
    return out


def word_time(words, needle, nth=0):
    import re
    hits = [w for w in words if re.sub(r"[^a-z']", "", w["w"].lower()) == needle]
    return hits[min(nth, len(hits) - 1)]["s"] if hits else None


# ---------------------------------------------------------------- audio
def clip_audio(src, t0, dur, fade=0.008):
    raw = subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-ss", f"{t0:.3f}", "-t", f"{dur:.3f}", "-i", SRC.format(src),
                          "-ac", "2", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True, check=True).stdout
    x = np.frombuffer(raw, np.float32).reshape(-1, 2).astype(np.float64).copy()
    n = int(fade * SR)
    if len(x) > 2 * n:
        r = np.linspace(0, 1, n)[:, None]
        x[:n] *= r
        x[-n:] *= r[::-1]
    return x


def active_rms_db(x):
    m = x.mean(1)
    fr = int(0.02 * SR)
    k = len(m) // fr
    r = np.sqrt((m[: k * fr].reshape(k, fr) ** 2).mean(1) + 1e-12)
    db = 20 * np.log10(r)
    act = db[db > db.max() - 28]
    return 10 * np.log10(np.mean(10 ** (act / 10)))


def put(buf, x, t, gain_db=0.0):
    a = int(round(t * SR))
    if a >= len(buf):
        return
    x = x[: len(buf) - a] * (10 ** (gain_db / 20))
    buf[a: a + len(x)] += x


def rms_norm(x, target_db):
    r = 20 * np.log10(np.sqrt((x ** 2).mean() + 1e-12))
    return x * 10 ** ((target_db - r) / 20)


def write_wav(path, x):
    import wave
    y = np.clip(x, -1, 1)
    with wave.open(path, "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes((y * 32767).astype("<i2").tobytes())


def loudnorm(inp, out, i=-14.0, tp=-1.5):
    r = subprocess.run(["ffmpeg", "-nostdin", "-hide_banner", "-i", inp, "-af", f"loudnorm=I={i}:TP={tp}:LRA=11:print_format=json",
                        "-f", "null", "-"], capture_output=True, text=True).stderr
    js = json.loads(r[r.rindex("{"): r.rindex("}") + 1])
    af = (f"loudnorm=I={i}:TP={tp}:LRA=11:measured_I={js['input_i']}:measured_TP={js['input_tp']}:"
          f"measured_LRA={js['input_lra']}:measured_thresh={js['input_thresh']}:offset={js['target_offset']}:linear=true")
    subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", "-i", inp, "-af", af, "-ar", str(SR), out], check=True)


# ---------------------------------------------------------------- output
class Writer:
    def __init__(self, path_video):
        self.p = subprocess.Popen(["ffmpeg", "-nostdin", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24",
                                   "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-", "-c:v", "libx264", "-preset", "slow",
                                   "-crf", "15", "-pix_fmt", "yuv420p", "-profile:v", "high", path_video],
                                  stdin=subprocess.PIPE)

    def write(self, im):
        self.p.stdin.write(im.convert("RGB").tobytes())

    def close(self):
        self.p.stdin.close()
        self.p.wait()


def mux(video, wav, out):
    subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", "-i", video, "-i", wav, "-map", "0:v", "-map", "1:a",
                    "-c:v", "copy", "-c:a", "aac", "-b:a", "256k", "-shortest", "-movflags", "+faststart", out], check=True)


class Caps(Captions):
    """Ann Standard captions with a per-instance layout cache (several caption tracks per video)."""

    def render(self, canvas, t):
        from .overlay import _cache as cache
        from .common import ease_out_back as eob, lerp as lp, prog as pg
        for ci, ch in enumerate(self.chunks):
            if not (ch["s"] <= t < ch["e"]):
                continue
            active = max([k for k, w in enumerate(ch["words"]) if w["s"] - 0.03 <= t] or [0])
            key = ("ocap", id(self), ci, active)
            if key not in cache:
                cache[key] = self._layout(ch["words"], active)
            p = pg(t, ch["s"], 0.12)
            fade = 1 - pg(t, ch["e"] - 0.08, 0.08)
            place(canvas, cache[key], C.W / 2, self.y, scale=lp(0.9, 1.0, eob(p, 2.2)), alpha=min(p * 2, fade))
