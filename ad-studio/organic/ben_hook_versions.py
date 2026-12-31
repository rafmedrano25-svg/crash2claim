"""Ben: four hook-intro versions (search / kinetic / text / editorial) of two educational videos.

  cd ad-studio && python3 organic/ben_hook_versions.py [dont-delay|in-the-right] [--style search,...]

Hook -> Story -> Value -> Resolution. The interview edit (body) is rendered once per video and is identical
across its four versions; only the 2.2 s intro (organic/intro_hooks.py) changes.
  dont-delay    from the studio source: bump on the forehead he never felt -> "Don't delay getting medical
                care. I cannot stress enough" -> "even if you don't feel it in that moment ... get an MRI"
  in-the-right  the garbage truck that didn't stop (studio source) -> the 4K-enhanced "In the Right" footage
                (media/ben/raw/ben_iris_4k.mp4), with Ben's clean dialogue track re-laid in sync
No captions. Studio-composed music. Share Your Story outro (crash2claim.com/apply).
"""
import os
import subprocess
import sys

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.argv_saved = list(sys.argv)
sys.argv = [sys.argv[0], "--nocaps"]            # ben_shorts reads flags at import; keep its caption-free mode
import ben_shorts as B  # noqa: E402
sys.argv = sys.argv_saved
import intro_hooks as IH  # noqa: E402
from fifteen import O, SR, M, ease_out_cubic, prog, place, wordmark_c  # noqa: E402
import fifteen as F  # noqa: E402
import fifteen_variations as V  # noqa: E402

FPS = O.FPS
WORK = "media/ben/work/hooks"
ROOT = "output/Ben/Hook Intro Versions"
IRIS = "media/ben/raw/ben_iris_4k.mp4"
END = 2.2
GAP = B.GAP
os.makedirs(WORK, exist_ok=True)
INTRO = next((float(a.split("=", 1)[1]) for a in sys.argv if a.startswith("--intro=")), None)
BELL = "--endbell" in sys.argv       # end card: music out, a single bell "aha" instead of music + whoosh
SOFTEND = "--softend" in sys.argv    # same music, no jump at the end card: it eases down to silence over the last seconds
HORN = "--horn" in sys.argv          # oncoming semi-truck air horn under "garbage truck" (in-the-right)
if INTRO:
    IH.set_length(INTRO)
TAG = (f"_{INTRO:g}s_Intro" if INTRO else "") + ("_Horn" if HORN else "") + ("_Bell" if BELL else "") + ("_Soft_End" if SOFTEND else "")
# with a longer intro the text-message bubbles are spaced out for reading time
LONG_TEXT = {"dont-delay": [(0.8, "just got rear-ended. i feel totally fine tho"), (2.1, "do i still need to get checked out??")],
             "in-the-right": [(0.8, "the other driver was 100% at fault"), (2.1, "so i'm good, right?")]}

VIDEOS = {
    "dont-delay": dict(
        folder="Dont Delay - Medical Care", name="Ben_Dont_Delay", track=("drive", 21), nametag=True,
        bites=[(177.89, 184.68, "I didn't feel my head hitting the steering wheel but I know it did because I had a bump on my forehead", 1.0, "bump"),
               (602.50, 606.49, "Don't delay getting medical care.", 1.16, "delay"),
               (607.75, 610.24, "I cannot stress enough.", 1.04, None),
               (610.24, 619.92, "even if you don't feel it in that moment, get medical care immediately. Get looked at, get x-rays, get an MRI if you think you got hit hard enough.", 1.12, "immediately")],
        hooks={
            "search": {"query": "do i need a doctor if i feel fine after a car accident"},
            "kinetic": {"beats": [(0.06, "NO PAIN.", []), (0.92, "NO INJURY?", ["INJURY?"])]},
            "text": {"contact": "Jess", "messages": [(0.72, "just got rear-ended. i feel totally fine tho"),
                                                     (1.38, "do i still need to get checked out??")]},
            "editorial": {"question": "What if you feel fine after your accident?", "underline": "feel fine"},
        }),
    "in-the-right": dict(
        folder="In The Right - 4K", name="Ben_In_The_Right_4K", track=("bounce", 41), nametag=False,
        bites=[(126.66, 131.18, "The person behind me did not stop at that red light. It was a garbage truck.", 1.12, "garbage")],
        iris=True,
        hooks={
            "search": {"query": "the crash wasn't my fault so i'm fine right?"},
            "kinetic": {"beats": [(0.06, "100% IN THE RIGHT.", ["RIGHT."]), (0.92, "STILL HURT.", ["HURT."])]},
            "text": {"contact": "Marcus", "messages": [(0.72, "the other driver was 100% at fault"),
                                                       (1.38, "so i'm good, right?")]},
            "editorial": {"question": "Can you be 100% right and still get hurt?", "underline": "still get hurt?"},
        }),
}
STYLE_NAMES = {"search": "V1_Search_Bar", "kinetic": "V2_Kinetic_Type", "text": "V3_Text_Message",
               "editorial": "V4_Editorial"}


# ------------------------------------------------------------------ body (interview + outro), shared by versions
def plan(key):
    v = VIDEOS[key]
    clips, t = [], 0.0
    for a, b, text, z, pw in v["bites"]:
        ws = O.align_words(text, B.CTX, a, b)
        pt = next((w["s"] for w in ws if B.norm(w["w"]) == pw.lower()), None) if pw else None
        clips.append(dict(kind="src", start=t, a=a, b=b, dur=b - a, z=z, pt=pt))
        t += (b - a) + GAP
    if v.get("iris"):
        itr = B.build("in-the-right")                    # the timeline the 4K file was rendered from
        dur = itr["talk"]
        clips.append(dict(kind="iris", start=t, dur=dur, sub=itr["clips"]))
        t += dur + GAP
    talk = t - GAP
    return dict(key=key, clips=clips, talk=talk, endcard=talk + 0.25, dur=round(talk + 0.25 + END, 2), v=v)


class IrisReader:
    def __init__(self):
        self.p = subprocess.Popen(["ffmpeg", "-nostdin", "-v", "error", "-i", IRIS, "-vf",
                                   "scale=1080:1920:flags=lanczos", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"],
                                  stdout=subprocess.PIPE)
        self.k, self.f = -1, None

    def at(self, k):
        k = max(k, 2)                                    # frames 0-1 carry the old hook flash
        while self.k < k:
            raw = self.p.stdout.read(1080 * 1920 * 3)
            if len(raw) < 1080 * 1920 * 3:
                break
            self.f, self.k = Image.fromarray(np.frombuffer(raw, np.uint8).reshape(1920, 1080, 3)), self.k + 1
        return self.f

    def close(self):
        self.p.kill()


def render_body(pl):
    sh = B.Shot({"clips": [c for c in pl["clips"] if c["kind"] == "src"]})
    iris = IrisReader() if pl["v"].get("iris") else None
    path = f"{WORK}/{pl['v']['name']}_body.mp4"
    wr = subprocess.Popen(["ffmpeg", "-nostdin", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", "1080x1920",
                           "-r", str(FPS), "-i", "-", "-c:v", "libx264", "-preset", "slow", "-crf", "10", "-pix_fmt",
                           "yuv420p", path], stdin=subprocess.PIPE)
    last, bg = None, None
    nf = int(round(pl["dur"] * FPS))
    for k in range(nf):
        t = k / FPS
        cv = Image.new("RGBA", (O.W, O.H), O.NAVY + (255,))
        if t < pl["endcard"]:
            i = max(j for j, c in enumerate(pl["clips"]) if t >= c["start"])
            c = pl["clips"][i]
            tl = min(t - c["start"], c["dur"])
            if c["kind"] == "iris":
                cv.paste(iris.at(int(round(tl * FPS))))
            else:
                si = [j for j, x in enumerate(pl["clips"]) if x["kind"] == "src"].index(i)
                f = sh.frame(si, c)
                z = 1.08 * c["z"] * (1 + 0.035 * tl / max(c["dur"], 1))
                if c["pt"] is not None and tl >= c["pt"]:
                    z *= 1 + 0.10 * ease_out_cubic(prog(tl, c["pt"], 0.12))
                if i > 0:
                    z *= 1 + 0.07 * (1 - ease_out_cubic(prog(tl, 0, 0.18)))
                cv.paste(O.vertical(f, "ben", zoom=z, fy_frac=0.36))
                if pl["v"]["nametag"] and t < 2.9:
                    nm = F.name_only("Ben")
                    a = ease_out_cubic(prog(t, 0.45, 0.2)) * (1 - prog(t, 2.6, 0.25))
                    place(cv, nm, 70 + nm.width / 2, 1110, alpha=a)
            last = cv.convert("RGB")
        else:
            if bg is None:
                bg = O.blurred_bg(np.asarray(last), darken=0.72)
            q = t - pl["endcard"]
            cv.paste(bg)
            O.pop(cv, F.headline(["EVERY STORY", "MATTERS."], ["MATTERS."], 96), 540, 640, q, 0.0, dur=0.15)
            O.pop(cv, V.fit_button("SHARE YOUR STORY"), 540, 900, q, 0.08)
            O.pop(cv, wordmark_c(80), 540, 1070, q, 0.22)
            O.pop(cv, V.fit_text("crash2claim.com/apply", 46), 540, 1165, q, 0.3)
        wr.stdin.write(cv.convert("RGB").tobytes())
    wr.stdin.close()
    wr.wait()
    sh.close()
    if iris:
        iris.close()
    return path


def body_audio(pl):
    n = int(pl["dur"] * SR)
    dia, fx = np.zeros((n, 2)), np.zeros((n, 2))
    rng = np.random.default_rng(7)
    for i, c in enumerate(pl["clips"]):
        subs = [(c["start"], c["a"], c["dur"])] if c["kind"] == "src" else \
               [(c["start"] + s["start"], s["a"], s["dur"]) for s in c["sub"]]
        for st, a, d in subs:
            x = O.clip_audio("ben", a, d, fade=0.012)
            O.put(dia, x, st, -19.0 - O.active_rms_db(x))
        if i > 0:
            O.put(fx, M.sfx_sound("whoosh", rng), c["start"] - 0.12, -16)
        if c.get("pt") is not None:
            O.put(fx, M.sfx_sound("tick", rng), c["start"] + c["pt"], -18)
    if BELL:
        O.put(fx, aha_bell(), pl["endcard"] + 0.04, -14)
    else:
        O.put(fx, M.sfx_sound("whoosh", rng), pl["endcard"] - 0.1, -13)
    if HORN and pl["key"] == "in-the-right":
        c = pl["clips"][0]                                  # "...It was a garbage truck."
        O.put(fx, truck_horn(), c["start"] + c["pt"] - 1.25, -15)
    style, seed = pl["v"]["track"]
    bed, _ = V.track(style, pl["dur"] + 1, seed)
    bed = O.rms_norm(bed, -26.0)[:n]
    if len(bed) < n:
        bed = np.pad(bed, ((0, n - len(bed)), (0, 0)))
    env = np.full(n, 10 ** (-7.0 / 20))
    if BELL:                                             # music fades away under the last words, gone by the card
        e0 = int((pl["endcard"] - 0.6) * SR)
        env[e0:] *= np.clip(1 - np.arange(n - e0) / (0.6 * SR), 0, 1)
    elif SOFTEND:
        e0 = int((pl["dur"] - 3.2) * SR)
        env[e0:] *= np.clip(1 - np.arange(n - e0) / (n - e0), 0, 1) ** 1.6
    else:
        env[int(pl["endcard"] * SR):] = 1.0
    w = int(0.08 * SR)
    env = np.convolve(env, np.ones(w) / w, mode="same")
    env[: int(0.12 * SR)] *= np.linspace(0, 1, int(0.12 * SR))
    bed = bed * env[:, None]
    fo = int(0.6 * SR)
    bed[-fo:] *= (np.linspace(1, 0, fo) ** 1.5)[:, None]
    return dia + bed + fx


def aha_bell():
    """A clean two-note bell 'aha' (rising fifth), long natural ring: the end-card moment."""
    n = int(2.6 * SR)
    t = np.arange(n) / SR
    y = np.zeros(n)
    for t0, f0, g in ((0.0, 659.3, 0.8), (0.13, 987.8, 1.0)):     # E5 then B5
        tt = np.clip(t - t0, 0, None)
        on = (t >= t0).astype(float)
        for ratio, amp, dec in ((1.0, 1.0, 1.6), (2.0, 0.35, 0.9), (2.76, 0.22, 0.6), (5.4, 0.08, 0.25)):
            y += on * g * amp * np.sin(2 * np.pi * f0 * ratio * tt) * np.exp(-tt / dec) * np.clip(tt / 0.004, 0, 1)
    y /= np.abs(y).max()
    return np.stack([y * 0.95, y], 1) * 0.5


def truck_horn(dur=1.85, seed=4):
    """Oncoming semi-truck air horn (synthesised): a detuned three-note chord that swells and brightens as it
    approaches, peaking about 1.25 s in (on "garbage truck"), then cuts off quickly."""
    from scipy.signal import butter, sosfilt
    n = int(dur * SR)
    t = np.arange(n) / SR
    peak = 1.25
    near = np.clip(t / peak, 0, 1)
    vib = 1 + 0.004 * np.sin(2 * np.pi * 5.3 * t)
    dop = 1 + 0.018 * near ** 2                              # slight rise in pitch as it closes in
    y = np.zeros(n)
    rng = np.random.default_rng(seed)
    for f, g in ((174.6, 1.0), (220.0, 0.85), (261.6, 0.7)):
        ph = 2 * np.pi * np.cumsum(f * vib * dop * (1 + rng.uniform(-0.003, 0.003))) / SR
        y += g * (2 * ((ph / (2 * np.pi)) % 1) - 1)            # sawtooth: brassy reed tone
    far = sosfilt(butter(2, 900, "low", fs=SR, output="sos"), y)
    close = sosfilt(butter(2, 3800, "low", fs=SR, output="sos"), y)
    y = far * (1 - near) + close * near                      # distance -> presence
    y = sosfilt(butter(2, [140, 5000], "band", fs=SR, output="sos"), y)
    env = (0.08 + 0.92 * near ** 2.2) * np.clip((dur - t) / 0.22, 0, 1) * np.clip(t / 0.05, 0, 1)
    y = np.tanh(1.6 * y * env) / np.tanh(1.6)
    pan = 0.35 + 0.65 * near                                 # comes in from one side to centre
    return np.stack([y * (1.2 - 0.4 * pan), y * (0.4 + 0.6 * pan)], 1) * 0.6


# ------------------------------------------------------------------ versions
def frames(path):
    p = subprocess.Popen(["ffmpeg", "-nostdin", "-v", "error", "-i", path, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"],
                         stdout=subprocess.PIPE)
    while True:
        raw = p.stdout.read(1080 * 1920 * 3)
        if len(raw) < 1080 * 1920 * 3:
            break
        yield Image.fromarray(np.frombuffer(raw, np.uint8).reshape(1920, 1080, 3))
    p.wait()


def render_version(pl, body_path, style):
    fr, sfx = IH.STYLES[style]
    hook = dict(pl["v"]["hooks"][style])
    if style == "text" and INTRO and INTRO >= 3:
        hook["messages"] = LONG_TEXT[pl["key"]]
    out_dir = f"{ROOT}/{pl['v']['folder']}" + (" - Updated" if TAG else "")
    os.makedirs(out_dir, exist_ok=True)
    name = f"{pl['v']['name']}_{STYLE_NAMES[style]}{TAG}"
    vid = f"{WORK}/{name}_v.mp4"
    wr = O.Writer(vid)
    sheet = []
    for k in range(int(round(IH.T_IN * FPS))):
        cv = fr(k / FPS, hook, None)
        wr.write(cv)
        if k % 6 == 3:
            sheet.append(cv.convert("RGB").resize((216, 384)))
    for j, f in enumerate(frames(body_path)):
        t = IH.T_IN + j / FPS
        cv = fr(t, hook, f) if t < IH.DUR else f
        wr.write(cv)
        if j in (2, 5, 12):
            sheet.append(cv.convert("RGB").resize((216, 384)))
    wr.close()
    body = body_wav_cache[pl["key"]]
    n = int((IH.T_IN + pl["dur"]) * SR)
    mix = np.zeros((n, 2))
    rng = np.random.default_rng(13)
    for t, kind, db in sfx(hook):
        O.put(mix, M.sfx_sound(kind, rng), t, db)
    i0 = int(IH.T_IN * SR)
    mix[i0:i0 + len(body)] += body[: n - i0]
    O.write_wav(f"{WORK}/{name}_premix.wav", mix)
    O.loudnorm(f"{WORK}/{name}_premix.wav", f"{WORK}/{name}.wav")
    O.mux(vid, f"{WORK}/{name}.wav", f"{out_dir}/{name}.mp4")
    print("done", name, round(IH.T_IN + pl["dur"], 2), flush=True)
    return sheet


body_wav_cache = {}

if __name__ == "__main__":
    keys = [a for a in sys.argv[1:] if not a.startswith("--")] or list(VIDEOS)
    styles = next((a.split("=", 1)[1].split(",") for a in sys.argv if a.startswith("--style=")), list(IH.STYLES))
    for key in keys:
        pl = plan(key)
        body_path = f"{WORK}/{pl['v']['name']}_body.mp4"
        if "--rebody" in sys.argv or not os.path.exists(body_path):
            body_path = render_body(pl)
        body_wav_cache[key] = body_audio(pl)
        sheets = []
        for s in styles:
            sheets += render_version(pl, body_path, s)
        im = Image.new("RGB", (216 * 8, 384 * (-(-len(sheets) // 8))))
        for k, s in enumerate(sheets):
            im.paste(s, ((k % 8) * 216, (k // 8) * 384))
        im.save(f"{WORK}/{pl['v']['name']}{TAG}_intros_sheet.jpg", quality=85)
