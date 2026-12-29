"""Two 15-second social spots from published interview footage.

  cd ad-studio && python3 organic/fifteen.py [share|max] [--sheet]

  share: Share Your Story (Ann, Auriel, Max, Richard, Taylor: every published interviewee).
  max:   Max | Claim Check.
Every spoken moment is a complete phrase from the interview, cut at word boundaries
(timings checked by word-level transcription). Exactly 15.00 s, 1080x1920, 25 fps.
"""
import math
import os
import sys

import numpy as np
from PIL import Image, ImageDraw

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from studio import organic as O  # noqa: E402
from studio import music as M  # noqa: E402
from studio.audio import SR  # noqa: E402
from studio.common import ease_out_back, ease_out_cubic, lerp, prog  # noqa: E402
from studio.endcards import wordmark_c  # noqa: E402
from studio.overlay import pill, place, text_img, with_shadow  # noqa: E402

os.chdir(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
DUR = 15.0
NF = int(DUR * O.FPS)
WORK = "media/organic/work"
OUT = "output/organic/15s Spots"
os.makedirs(OUT, exist_ok=True)
DIS = "Crash2Claim is not a law firm and does not provide legal advice. No outcome is guaranteed."


# ---------------------------------------------------------------- spot definitions
# clip: (start_in_spot, who, src, in, out, caption, zoom, punch_word, punch_zoom)
SHARE = {
    "name": "C2C_15s_Share_Your_Story",
    "flash": [("max", 64.9), ("ann", 60.0), ("richard", 40.0), ("auriel", 30.0), ("taylor", 70.0)],
    "clips": [
        (1.20, "max", "max", 28.22, 29.36, "I got rear-ended.", 1.06, "rear-ended.", 1.16),
        (2.44, "ann", "ann", 0.00, 1.30, "It was traumatic,", 1.0, None, 1.0),
        (3.82, "richard", "richard", 2.56, 4.06, "Out of nowhere, out of the blue.", 1.0, "blue.", 1.08),
        (5.40, "auriel", "auriel", 50.62, 51.50, "It wasn't a hard hit.", 1.18, None, 1.0),
        (6.36, "taylor", "taylor", 51.22, 52.16, "Pure shock.", 1.0, "shock.", 1.12),
        (7.39, "ann", "ann", 222.82, 223.44, "What's yours?", 1.08, "yours?", 1.16),
    ],
    "broll": [(8.10, "max", 72.0), (8.90, "taylor", 100.0), (9.70, "richard", 120.0), (10.50, "auriel", 140.0),
              (11.30, "ann", 90.0)],
    "endcard": 12.10,
}
MAX = {
    "name": "C2C_15s_Max_Claim_Check",
    "clips": [
        (0.25, "max", "max", 98.62, 100.60, "I didn't have any injuries,", 1.04, "injuries,", 1.14),
        (2.95, "max", "max", 104.02, 107.72, "My back was hurting a couple days after the accident,", 1.08, "couple", 1.2),
        (6.74, "max", "max", 186.20, 187.70, "my neck was really tight,", 1.22, None, 1.0),
        (8.30, "max", "max", 108.19, 111.50, "I do wish I seeked physical therapy after the accident.", 1.02, "therapy", 1.14),
    ],
    "endcard": 11.62,
    "fy_frac": 0.30,
}


def words_for(text, t0, t1):
    """Even word timing inside a clip (clips are 1-4 s and cut on word boundaries)."""
    ws = text.split()
    n = sum(len(w) + 2 for w in ws)
    out, acc = [], 0.0
    span = t1 - t0
    for w in ws:
        d = span * (len(w) + 2) / n
        out.append({"w": w, "s": acc, "e": acc + d, "bite": t0, "emph": False})
        acc += d
    return out


def setup(spec):
    clips = []
    for st, who, src, a, b, text, z, pw, pz in spec["clips"]:
        ws = words_for(text, a, b)
        for w in ws:
            w["emph"] = w["w"] == pw
        pt = next((w["s"] for w in ws if w["w"] == pw), None)
        clips.append(dict(start=st, who=who, src=src, a=a, b=b, dur=b - a, z=z, pt=pt, pz=pz,
                          caps=O.Caps(ws, 1220)))
    return clips


# ---------------------------------------------------------------- shared graphics
def name_only(name):
    key = ("nm", name)
    if key in O._cache:
        return O._cache[key]
    t = text_img(name, 40, 800, O.WHITE)
    w, h = t.width + 46, 70
    p = pill(w, h, O.NAVY, radius=18).copy()
    ImageDraw.Draw(p).rounded_rectangle((0, 0, 7, h - 1), 3, fill=O.ORANGE + (255,))
    p.alpha_composite(t, (26, (h - t.height) // 2))
    O._cache[key] = with_shadow(p, radius=12, opacity=0.5)
    return O._cache[key]


def top_shade(cv, h=760, a=150):
    key = ("tshade", h, a)
    if key not in O._cache:
        g = (np.linspace(1, 0, h) ** 1.6 * a).astype(np.uint8)
        m = Image.fromarray(np.repeat(g[:, None], O.W, 1), "L")
        lay = Image.new("RGBA", (O.W, h), O.INK + (0,))
        lay.putalpha(m)
        O._cache[key] = lay
    cv.alpha_composite(O._cache[key])


def mid_shade(cv, y0=900, a=175):
    key = ("mshade", y0, a)
    if key not in O._cache:
        h = O.H - y0
        g = (np.clip(np.linspace(0, 1.4, h), 0, 1) ** 1.2 * a).astype(np.uint8)
        lay = Image.new("RGBA", (O.W, h), O.INK + (0,))
        lay.putalpha(Image.fromarray(np.repeat(g[:, None], O.W, 1), "L"))
        O._cache[key] = lay
    cv.alpha_composite(O._cache[key], (0, y0))


def button(label, size=46):
    t = text_img(label, size, 900, O.WHITE, tracking=0.03)
    p = pill(t.width + 84, t.height + 40, O.ORANGE).copy()
    p.alpha_composite(t, (42, 20))
    return with_shadow(p, radius=14, opacity=0.55, offset=(0, 6))


def headline(lines, accent, size, width=960):
    return O.kinetic(lines, size, accent=accent, width=width, lh=1.0)


# ---------------------------------------------------------------- frame builders
class Spot:
    def __init__(self, spec):
        self.spec, self.clips = spec, setup(spec)
        self.readers, self.last = {}, {}

    def frame_of(self, key, who, src, t0, dur):
        if key not in self.readers:
            self.readers[key] = O.Reader(who, src, t0, dur)
        f = self.readers[key].next()
        if f is not None:
            self.last[key] = f
        return self.last.get(key)

    def still(self, who, src, t):
        key = ("still", who, t)
        if key not in O._cache:
            r = O.Reader(who, src, t, 0.2)
            O._cache[key] = r.next()
            r.close()
        return O._cache[key]

    def active_clip(self, t):
        cur = None
        for i, c in enumerate(self.clips):
            if t >= c["start"]:
                cur = i
        return cur

    def footage(self, cv, t):
        i = self.active_clip(t)
        if i is None:
            return None
        c = self.clips[i]
        tl = t - c["start"]
        f = self.frame_of(i, c["who"], c["src"], c["a"], c["dur"] + 0.5)
        z = c["z"]
        if c["pt"] is not None and tl >= c["pt"]:
            z = c["pz"]
        cv.paste(O.vertical(f, c["who"], zoom=z, fy_frac=self.spec.get("fy_frac", 0.40)))
        return c, tl, f

    def close(self):
        for r in self.readers.values():
            r.close()


def share_frame(sp, t):
    s = sp.spec
    cv = Image.new("RGBA", (O.W, O.H), O.NAVY + (255,))
    if t < 1.2:   # rapid open: every face, one beat each
        k = min(int(t / 0.24), 4)
        who, ts = s["flash"][k]
        f = sp.still(who, who, ts)
        z = lerp(1.14, 1.06, (t % 0.24) / 0.24)
        cv.paste(O.vertical(f, who, zoom=z))
        nm = name_only(O.PEOPLE[who]["label"][0])
        place(cv, nm, 70 + nm.width / 2, 1090)
        if t < 0.24:
            fl = 1 - t / 0.24
            cv.alpha_composite(Image.new("RGBA", (O.W, O.H), (255, 255, 255, int(160 * fl))))
        return cv
    if t < 8.10:
        c, tl, f = sp.footage(cv, t)
        nm = name_only(O.PEOPLE[c["who"]]["label"][0])
        place(cv, nm, 70 + nm.width / 2 - 30 * (1 - ease_out_cubic(prog(tl, 0, 0.18))), 1090,
              alpha=ease_out_cubic(prog(tl, 0, 0.18)))
        c["caps"].render(cv, tl)
        return cv
    if t < s["endcard"]:
        k = max(i for i, b in enumerate(s["broll"]) if t >= b[0])
        st, who, ts = s["broll"][k]
        f = sp.frame_of(("b", k), who, who, ts, 0.9)
        cv.paste(O.vertical(f, who, zoom=lerp(1.04, 1.1, (t - st) / 0.8)))
        nm = name_only(O.PEOPLE[who]["label"][0])
        place(cv, nm, 70 + nm.width / 2, 470)
        mid_shade(cv, 820, 200)
        if t < 10.0:
            h = headline(["THEY SHARED THEIR", "ACCIDENT STORIES."], ["ACCIDENT STORIES."], 96)
            O.pop(cv, h, 540, 1230, t, 8.12)
        else:
            h = headline(["WE WANT TO", "HEAR YOURS."], ["HEAR YOURS."], 128)
            O.pop(cv, h, 540, 1230, t, 10.0)
        return cv
    # end card: real faces, blurred under navy
    tl = t - s["endcard"]
    f = sp.still("ann", "ann", 90.0)
    cv.paste(O.blurred_bg(f, darken=0.72))
    if tl < 1.45:
        O.pop(cv, headline(["SETTLED OR", "UNSETTLED."], [], 116), 540, 760, tl, 0.0)
        O.pop(cv, headline(["EVERY STORY", "MATTERS."], ["MATTERS."], 116), 540, 1050, tl, 0.35)
    else:
        q = tl - 1.45
        O.pop(cv, headline(["EVERY STORY", "MATTERS."], ["MATTERS."], 96), 540, 640, q, 0.0, dur=0.15)
        O.pop(cv, button("SHARE YOUR STORY"), 540, 900, q, 0.08)
        O.pop(cv, wordmark_c(80), 540, 1070, q, 0.22)
        O.pop(cv, text_img("Crash2Claim.com", 46, 800, O.WHITE), 540, 1165, q, 0.3)
    return cv


def max_frame(sp, t):
    s = sp.spec
    cv = Image.new("RGBA", (O.W, O.H), O.NAVY + (255,))
    if t < s["endcard"]:
        r = sp.footage(cv, max(t, s["clips"][0][0]))
        c, tl, f = r
        top_shade(cv)
        if t < 2.95:
            O.pop(cv, headline(["MAX THOUGHT", "HE WAS FINE", "AFTER HIS ACCIDENT."], ["HE WAS FINE"], 100),
                  540, 420, t, 0.0, dur=0.18)
        elif 8.30 <= t:
            O.pop(cv, headline(["HE DIDN'T REALIZE", "HOW IMPORTANT IT WAS", "TO TAKE HIS INJURIES",
                                "SERIOUSLY."], ["SERIOUSLY."], 80), 540, 400, t, 8.30, dur=0.18)
        else:
            O.pop(cv, headline(["DAYS LATER\u2026"], ["DAYS LATER\u2026"], 104), 540, 400, t, 2.98, dur=0.18)
        if t < 2.95:
            nm = name_only("Max")
            place(cv, nm, 70 + nm.width / 2, 1090, alpha=ease_out_cubic(prog(t, 0.3, 0.2)))
        if t >= c["start"]:
            c["caps"].render(cv, tl)
        return cv
    tl = t - s["endcard"]
    f = sp.still("max", "max", 110.0)
    cv.paste(O.blurred_bg(f, darken=0.72))
    O.pop(cv, headline(["BEEN IN AN", "ACCIDENT?"], ["ACCIDENT?"], 120), 540, 640, tl, 0.0)
    O.pop(cv, text_img("Check if you're eligible.", 54, 800, O.WHITE), 540, 830, tl, 0.3)
    O.pop(cv, button("TRY CLAIM CHECK"), 540, 960, tl, 0.55)
    O.pop(cv, wordmark_c(72), 540, 1120, tl, 0.8)
    O.pop(cv, text_img("Free at Crash2Claim.com", 40, 700, (214, 224, 236)), 540, 1205, tl, 0.85)
    for i, ln in enumerate(["Crash2Claim is not a law firm and does not provide legal advice.", "No outcome is guaranteed."]):
        place(cv, text_img(ln, 24, 500, (160, 176, 198)), 540, 1330 + i * 34, alpha=ease_out_cubic(prog(tl, 1.0, 0.3)))
    return cv


# ---------------------------------------------------------------- audio
def audio(spec, clips, path):
    n = int(DUR * SR)
    dia, mus, fx = np.zeros((n, 2)), np.zeros((n, 2)), np.zeros((n, 2))
    for c in clips:
        x = O.clip_audio(c["src"], c["a"], c["dur"])
        O.put(dia, x, c["start"], -20.0 - O.active_rms_db(x))
    bed = O.rms_norm(M.bed("pulse", DUR + 1, {"bpm": 120, "seed": 21}), -27)[:n]
    env = np.full(n, 10 ** (-6 / 20))            # under dialogue
    talk_end = max(c["start"] + c["dur"] for c in clips)
    env[: int(1.2 * SR)] = 1.0 if spec is SHARE else 10 ** (-6 / 20)
    env[int(talk_end * SR):] = 1.0
    env = np.convolve(env, np.ones(int(0.08 * SR)) / int(0.08 * SR), mode="same")
    bed *= env[:, None]
    bed[: int(0.02 * SR)] *= np.linspace(0, 1, int(0.02 * SR))[:, None]
    fo = int(0.45 * SR)
    bed[-fo:] *= np.linspace(1, 0, fo)[:, None]
    mus += bed
    rng = np.random.default_rng(4)
    hits = [spec["endcard"] - 0.08]
    if spec is SHARE:
        hits += [8.02, 9.92, spec["endcard"] + 1.37]
        for k in range(5):
            O.put(fx, M.sfx_sound("tick", rng), k * 0.24, -10)
    else:
        hits += [2.9, 8.22]
    for h in hits:
        O.put(fx, M.sfx_sound("whoosh", rng), h, -11)
    O.write_wav(f"{WORK}/{spec['name']}_premix.wav", dia + mus + fx)
    O.loudnorm(f"{WORK}/{spec['name']}_premix.wav", path)


def render(spec, builder, sheet_only=False):
    sp = Spot(spec)
    wav = f"{WORK}/{spec['name']}.wav"
    if not sheet_only:
        audio(spec, sp.clips, wav)
    wr = None if sheet_only else O.Writer(f"{WORK}/{spec['name']}_v.mp4")
    sheet = []
    for i in range(NF):
        cv = builder(sp, i / O.FPS)
        if wr:
            wr.write(cv)
        if i % 6 == 0:
            sheet.append(cv.convert("RGB").resize((180, 320)))
    sp.close()
    if wr:
        wr.close()
        O.mux(f"{WORK}/{spec['name']}_v.mp4", wav, f"{OUT}/{spec['name']}.mp4")
    cols = 13
    sh = Image.new("RGB", (180 * cols, 320 * math.ceil(len(sheet) / cols)))
    for k, im in enumerate(sheet):
        sh.paste(im, ((k % cols) * 180, (k // cols) * 320))
    sh.save(f"{WORK}/{spec['name']}_sheet.jpg", quality=85)
    print("done", spec["name"])


if __name__ == "__main__":
    which = [a for a in sys.argv[1:] if not a.startswith("--")] or ["share", "max"]
    so = "--sheet" in sys.argv
    if "share" in which:
        render(SHARE, share_frame, so)
    if "max" in which:
        render(MAX, max_frame, so)
