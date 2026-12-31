"""Ben: viral-style vertical interview shorts (15-20 s), built on the organic tools.

  cd ad-studio && python3 organic/ben_shorts.py [slug ...] [--sheet]

Per the production brief: hook in the first 1-2 s, fast cuts with punch-ins, synced captions with
selected words UNDERLINED (not orange), tasteful SFX and a beat change after the hook, studio-composed
music (no third-party tracks), and the approved Share Your Story outro (crash2claim.com/apply).
Dialogue: Ben's own track (Zoom separate audio 1); every bite is verified by transcription.
"""
import os
import sys

import numpy as np
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import fifteen as F  # noqa: E402
import fifteen_variations as V  # noqa: E402
from fifteen import O, SR, M, ease_out_cubic, lerp, prog, place, text_img, wordmark_c  # noqa: E402
from studio import common as C  # noqa: E402
from studio.overlay import with_shadow  # noqa: E402

NOCAPS = "--nocaps" in sys.argv
OUT = "output/Ben/Ben Shorts - No Captions" if NOCAPS else "output/Ben/Ben Shorts"
WORK = "media/ben/work"
os.makedirs(OUT, exist_ok=True)
O.PEOPLE["ben"] = {"label": ("Ben", "Rear-ended by a garbage truck"), "cx": 960, "fy": 468,
                   "vf": "eq=contrast=1.06:saturation=1.08:brightness=0.035:gamma=1.10"}
CAP_Y = 1330
END_DUR = 2.7
GAP = 0.05
import json as _json
import re as _re
_TR = _json.load(open("participants/ben/transcript_sep1.json"))
CTX = [(w["w"].strip(), w["s"], w["e"]) for seg in _TR for w in seg["words"]]
norm = lambda w: _re.sub(r"[^a-z0-9']", "", w.lower())

# bite: (src_in, src_out, caption text, underlined words, zoom, punch word)
SHORTS = {
    "garbage-truck": dict(title="It Was a Garbage Truck", track=("bounce", 5), bites=[
        (126.66, 131.18, "The person behind me did not stop at that red light. It was a garbage truck.", ["garbage", "truck."], 1.16, "garbage"),
        (131.21, 139.98, "He hit me so fast and so hard that it pushed me into the car in front of me and that car into the car in front of it.", ["fast", "hard"], 1.0, "hard"),
        (139.98, 143.36, "So total four cars, including the garbage truck.", ["four", "cars,"], 1.12, "four")]),
    "rearview-mirror": dict(title="He Wasn't Going to Stop", track=("drive", 9), bites=[
        (158.01, 163.56, "I was looking in my rearview mirror and I saw this truck was not going to stop", ["not", "stop"], 1.14, "stop"),
        (177.89, 184.68, "I didn't feel my head hitting the steering wheel but I know it did because I had a bump on my forehead", ["steering", "wheel", "bump"], 1.0, "bump"),
        (191.62, 194.82, "his hands are over his face, like, oh my god, I can't believe what I just did.", ["can't", "believe"], 1.14, "believe")]),
    "herniated-discs": dict(title="It Still Hurts to This Day", track=("bounce", 13), bites=[
        (413.62, 418.44, "I ended up having multiple herniated discs,", ["herniated", "discs,"], 1.16, "herniated"),
        (401.06, 406.44, "I remember having to go to physical therapy multiple times a week for months.", ["physical", "therapy", "months."], 1.0, "months"),
        (421.70, 428.69, "I didn't end up getting surgery, and I almost regret it sometimes, because it still hurts to this day.", ["still", "hurts"], 1.12, "hurts")]),
    "dont-delay": dict(title="Don't Delay Medical Care", track=("drive", 21), bites=[
        (602.50, 606.49, "Don't delay getting medical care.", ["Don't", "delay"], 1.16, "delay"),
        (607.75, 610.24, "I cannot stress enough.", ["stress"], 1.04, None),
        (610.24, 619.92, "even if you don't feel it in that moment, get medical care immediately. Get looked at, get x-rays, get an MRI if you think you got hit hard enough.", ["immediately.", "x-rays,", "MRI"], 1.12, "immediately")]),
    "look-both-ways": dict(title="I Look Both Ways, Even on Green", track=("bounce", 31), bites=[
        (499.46, 501.41, "my vigilance has definitely paid off.", ["paid", "off."], 1.16, "paid"),
        (474.25, 488.50, "when I come to a stoplight and, you know, it turns green, I always look both ways even before or even though I have the right-of-way because I've seen countless times of people running lights and getting t-boned.", ["green,", "both", "ways", "t-boned."], 1.02, "both")]),
    "in-the-right": dict(title="You Can Be 100% in the Right", track=("drive", 41), bites=[
        (666.97, 672.94, "you can be 100% in the right, and still suffer consequences,", ["100%", "consequences,"], 1.16, "consequences"),
        (676.63, 688.32, "if you lose an arm, a leg, if you get brain damage, if you get concussed, anything, no amount of money is going to make that perfectly better.", ["no", "amount", "money"], 1.02, "money")]),
}


# ---------------------------------------------------------------- underline captions
class ULCaps(O.Caps):
    """White captions; the chosen words get a coral underline once spoken (no orange words)."""

    def _layout(self, words, active):
        size, weight = self.SIZE, self.WEIGHT
        ims = []
        for k, w in enumerate(words):
            im = text_img(w["w"].upper(), size, weight, C.WHITE, tracking=-0.01, stroke=3, stroke_fill=C.INK)
            if w["emph"] and k <= active:
                u = Image.new("RGBA", (im.width, im.height + 16), (0, 0, 0, 0))
                u.alpha_composite(im, (0, 0))
                d = ImageDraw.Draw(u)
                y = im.height - 6
                d.rounded_rectangle((4, y, im.width - 4, y + 11), 5, fill=C.INK + (255,))
                d.rounded_rectangle((6, y + 1, im.width - 6, y + 9), 4, fill=C.ORANGE + (255,))
                im = u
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
                out.alpha_composite(im, (int(x), li * lh))
                x += im.width + space
        return with_shadow(out, radius=14, opacity=0.7, offset=(0, 5))


# ---------------------------------------------------------------- spot
def build(slug):
    s = SHORTS[slug]
    clips, t = [], 0.0
    for a, b, text, emph, z, pw in s["bites"]:
        ws = O.align_words(text, CTX, a, b)
        for w in ws:
            w["emph"] = w["w"] in emph
            w["bite"] = a
        pt = next((w["s"] for w in ws if norm(w["w"]) == pw.lower()), None) if pw else None
        clips.append(dict(start=t, a=a, b=b, dur=b - a, z=z, pt=pt, caps=ULCaps(ws, CAP_Y)))
        t += (b - a) + GAP
    talk = t - GAP
    dur = round(talk + 0.25 + END_DUR, 2)
    style, seed = s["track"]
    bed, beat = V.track(style, dur + 1, seed)
    return dict(slug=slug, title=s["title"], clips=clips, talk=talk, endcard=talk + 0.25, dur=dur,
                bed=bed, beat=beat, name="Ben_" + "_".join(x.capitalize() for x in slug.split("-")))


class Shot:
    def __init__(self, spec):
        self.s = spec
        self.readers = {}
        self.last = {}

    def frame(self, i, c):
        if i not in self.readers:
            self.readers[i] = O.Reader("ben", "ben", c["a"], c["dur"] + 0.3)
        f = self.readers[i].next()
        if f is not None:
            self.last[i] = f
        return self.last.get(i)

    def still(self, t):
        r = O.Reader("ben", "ben", t, 0.2)
        f = r.next()
        r.close()
        return f

    def close(self):
        for r in self.readers.values():
            r.close()


def frame_at(sh, t, _bgcache={}):
    s = sh.s
    cv = Image.new("RGBA", (O.W, O.H), O.NAVY + (255,))
    if t < s["endcard"]:
        i = max(k for k, c in enumerate(s["clips"]) if t >= c["start"])
        c = s["clips"][i]
        tl = min(t - c["start"], c["dur"])
        f = sh.frame(i, c)
        z = 1.08 * c["z"] * (1 + 0.035 * tl / max(c["dur"], 1))                      # slow push inside each bite
        if c["pt"] is not None and tl >= c["pt"]:                            # punch-in on the key word
            z *= 1 + 0.10 * ease_out_cubic(prog(tl, c["pt"], 0.12))
        if i > 0:
            z *= 1 + 0.07 * (1 - ease_out_cubic(prog(tl, 0, 0.18)))          # snap on every hard cut
        else:
            z *= 1 + 0.12 * np.exp(-tl / 0.11) * (tl < 0.5)                   # impact open on the hook
        cv.paste(O.vertical(f, "ben", zoom=z, fy_frac=0.36))
        if i == 0 and tl < 0.08:
            cv.alpha_composite(Image.new("RGBA", (O.W, O.H), (255, 255, 255, int(120 * (1 - tl / 0.08)))))
        if not NOCAPS:
            F.mid_shade(cv, 1050, 150)
            c["caps"].render(cv, tl)
        if t < 2.6:
            nm = F.name_only("Ben")
            a = ease_out_cubic(prog(t, 0.25, 0.2)) * (1 - prog(t, 2.35, 0.25))
            place(cv, nm, 70 + nm.width / 2, 1110, alpha=a)
        return cv
    q = t - s["endcard"]
    if "bg" not in _bgcache or _bgcache.get("slug") != s["slug"]:
        _bgcache.update(slug=s["slug"], bg=O.blurred_bg(sh.still(s["clips"][-1]["a"] + 0.5), darken=0.72))
    cv.paste(_bgcache["bg"])
    O.pop(cv, F.headline(["EVERY STORY", "MATTERS."], ["MATTERS."], 96), 540, 640, q, 0.0, dur=0.15)
    O.pop(cv, V.fit_button("SHARE YOUR STORY"), 540, 900, q, 0.08)
    O.pop(cv, wordmark_c(80), 540, 1070, q, 0.22)
    O.pop(cv, V.fit_text("crash2claim.com/apply", 46), 540, 1165, q, 0.3)
    return cv


def audio(spec, path):
    n = int(spec["dur"] * SR)
    dia, fx = np.zeros((n, 2)), np.zeros((n, 2))
    for c in spec["clips"]:
        x = O.clip_audio("ben", c["a"], c["dur"], fade=0.012)
        O.put(dia, x, c["start"], -19.0 - O.active_rms_db(x))
    bed = O.rms_norm(spec["bed"], -26.0)[:n]
    if len(bed) < n:
        bed = np.pad(bed, ((0, n - len(bed)), (0, 0)))
    h = spec["clips"][1]["start"] if len(spec["clips"]) > 1 else 1.5
    from studio.audio import lp
    filt = np.stack([lp(bed[:, 0], 500), lp(bed[:, 1], 500)], 1)            # beat change: muffled under the hook
    m = np.clip((np.arange(n) / SR - (h - 0.12)) / 0.12, 0, 1)[:, None]
    bed = filt * 0.8 * (1 - m) + bed * m
    env = np.full(n, 10 ** (-6.5 / 20))
    env[int(spec["endcard"] * SR):] = 1.0
    env = np.convolve(env, np.ones(int(0.06 * SR)) / int(0.06 * SR), mode="same")
    bed = bed * env[:, None]
    fo = int(0.6 * SR)
    bed[-fo:] *= (np.linspace(1, 0, fo) ** 1.5)[:, None]
    rng = np.random.default_rng(7)
    O.put(fx, M.sfx_sound("thump", rng), 0.0, -12)
    for c in spec["clips"][1:]:
        O.put(fx, M.sfx_sound("whoosh", rng), c["start"] - 0.12, -15)
    for c in spec["clips"]:
        if c["pt"] is not None:
            O.put(fx, M.sfx_sound("tick", rng), c["start"] + c["pt"], -17)
    O.put(fx, M.sfx_sound("whoosh", rng), spec["endcard"] - 0.1, -12)
    O.write_wav(f"{WORK}/{spec['name']}_premix.wav", dia + bed + fx)
    O.loudnorm(f"{WORK}/{spec['name']}_premix.wav", path)


def render(slug, sheet_only=False):
    spec = build(slug)
    sh = Shot(spec)
    wav = f"{WORK}/{spec['name']}.wav"
    if not sheet_only:
        audio(spec, wav)
    wr = None if sheet_only else O.Writer(f"{WORK}/{spec['name']}_v.mp4")
    sheet = []
    nf = int(round(spec["dur"] * O.FPS))
    for k in range(nf):
        cv = frame_at(sh, k / O.FPS)
        if wr:
            wr.write(cv)
        if k % 6 == 0:
            sheet.append(cv.convert("RGB").resize((180, 320)))
    sh.close()
    if wr:
        wr.close()
        O.mux(f"{WORK}/{spec['name']}_v.mp4", wav, f"{OUT}/{spec['name']}.mp4")
    cols = 13
    im = Image.new("RGB", (180 * cols, 320 * (-(-len(sheet) // cols))))
    for k, s in enumerate(sheet):
        im.paste(s, ((k % cols) * 180, (k // cols) * 320))
    im.save(f"{WORK}/{spec['name']}_sheet.jpg", quality=85)
    print("done", spec["name"], round(spec["dur"], 2), flush=True)


if __name__ == "__main__":
    which = [a for a in sys.argv[1:] if not a.startswith("--")] or list(SHORTS)
    for w in which:
        render(w, "--sheet" in sys.argv)
