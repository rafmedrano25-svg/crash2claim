"""Variations of the two approved 15-second spots (originals in output/organic/15s Spots/ stay untouched).

  cd ad-studio && python3 organic/fifteen_variations.py [share] [max] [--sheet]

Share Your Story V1-V3: approved edit, no spoken captions, no "What's yours?" and no
"They shared..." line; the face montage runs straight into the closing message + CTA.
Max | Claim Check A/B: approved edit, no spoken captions, cuts tightened onto the beat of two
new upbeat tracks composed by the studio's own music engine (no third-party music).
"""
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import fifteen as F  # noqa: E402
from fifteen import O, SR, M, Image, ease_out_cubic, lerp, prog, place, text_img, wordmark_c  # noqa: E402
from studio.audio import bp, hp, lp, note  # noqa: E402

OUTV = "output/organic/15s Spots/Variations"
os.makedirs(OUTV, exist_ok=True)


def fit_text(s, size, weight=800, maxw=940, col=O.WHITE):
    im = text_img(s, size, weight, col)
    while im.width > maxw and size > 24:
        size -= 2
        im = text_img(s, size, weight, col)
    return im


def fit_button(label, size=46, maxw=960):
    b = F.button(label, size)
    while b.width > maxw and size > 28:
        size -= 2
        b = F.button(label, size)
    return b


# ================================================================ Share Your Story V1-V3
SHARE_BASE = dict(F.SHARE)
SHARE_BASE["clips"] = F.SHARE["clips"][:5]                      # drop Ann's "What's yours?"
SHARE_BASE["broll"] = [(7.39 + k * 0.80, w, ts) for k, (_, w, ts) in enumerate(F.SHARE["broll"])]
SHARE_BASE["endcard"] = 11.40
VARIANTS = {
    "V1": dict(name="C2C_15s_Share_Your_Story_V1_Share_Your_Story", lines=(["SETTLED OR", "UNSETTLED."], ["EVERY STORY", "MATTERS."]),
               reprise=["EVERY STORY", "MATTERS."], cta="SHARE YOUR STORY", url="crash2claim.com/apply"),
    "V2": dict(name="C2C_15s_Share_Your_Story_V2_Claim_Check", lines=(["SETTLED OR", "UNSETTLED."], ["EVERY STORY", "MATTERS."]),
               reprise=["EVERY STORY", "MATTERS."], cta="CHECK YOUR CLAIM OPTIONS", url="crash2claim.com/tools/claim-calculator"),
    "V3": dict(name="C2C_15s_Share_Your_Story_V3_Claim_Check_Alt", lines=(["REAL PEOPLE.", "REAL ACCIDENTS."], ["REAL STORIES."]),
               reprise=["REAL STORIES."], cta="EXPLORE YOUR CLAIM OPTIONS", url="crash2claim.com/tools/claim-calculator"),
}


def share_v_frame(sp, t):
    s, v = sp.spec, sp.spec["v"]
    cv = Image.new("RGBA", (O.W, O.H), O.NAVY + (255,))
    if t < 1.2:
        return F.share_frame(sp, t)               # identical rapid open
    if t < s["broll"][0][0]:
        c, tl, f = sp.footage(cv, t)
        nm = F.name_only(O.PEOPLE[c["who"]]["label"][0])
        place(cv, nm, 70 + nm.width / 2 - 30 * (1 - ease_out_cubic(prog(tl, 0, 0.18))), 1090,
              alpha=ease_out_cubic(prog(tl, 0, 0.18)))
        return cv
    if t < s["endcard"]:
        k = max(i for i, b in enumerate(s["broll"]) if t >= b[0])
        st, who, ts = s["broll"][k]
        f = sp.frame_of(("b", k), who, who, ts, 0.9)
        cv.paste(O.vertical(f, who, zoom=lerp(1.04, 1.1, (t - st) / 0.8)))
        nm = F.name_only(O.PEOPLE[who]["label"][0])
        place(cv, nm, 70 + nm.width / 2, 1090)
        return cv
    tl = t - s["endcard"]
    f = sp.still("ann", "ann", 90.0)
    cv.paste(O.blurred_bg(f, darken=0.72))
    l1, l2 = v["lines"]
    p1 = s.get("p1", 1.6)
    if tl < p1:
        O.pop(cv, F.headline(l1, [], 116), 540, 760, tl, 0.0)
        O.pop(cv, F.headline(l2, [l2[-1]], 116), 540, 1050 if len(l1) == 2 and len(l2) == 2 else 990, tl, 0.35)
    else:
        q = tl - p1
        O.pop(cv, F.headline(v["reprise"], [v["reprise"][-1]], 96), 540, 640, q, 0.0, dur=0.15)
        O.pop(cv, fit_button(v["cta"]), 540, 900, q, 0.08)
        O.pop(cv, wordmark_c(80), 540, 1070, q, 0.22)
        O.pop(cv, fit_text(v["url"], 46), 540, 1165, q, 0.3)
    return cv


def share_audio(spec, clips, path):
    D = spec.get("dur", F.DUR)
    n = int(D * SR)
    dia, fx = np.zeros((n, 2)), np.zeros((n, 2))
    for c in clips:
        x = O.clip_audio(c["src"], c["a"], c["dur"])
        O.put(dia, x, c["start"], -20.0 - O.active_rms_db(x))
    bed = O.rms_norm(M.bed("pulse", D + 1, {"bpm": 120, "seed": 21}), -27)[:n]   # approved track
    env = np.full(n, 10 ** (-6 / 20))
    env[: int(1.2 * SR)] = 1.0
    env[int(max(c["start"] + c["dur"] for c in clips) * SR):] = 1.0
    env = np.convolve(env, np.ones(int(0.08 * SR)) / int(0.08 * SR), mode="same")
    bed *= env[:, None]
    fo = int(spec.get("fade", 0.45) * SR)
    bed[-fo:] *= np.linspace(1, 0, fo)[:, None] ** 1.5
    rng = np.random.default_rng(4)
    for k in range(5):
        O.put(fx, M.sfx_sound("tick", rng), k * 0.24, -10)
    for h in (spec["endcard"] - 0.08, spec["endcard"] + spec.get("p1", 1.6) - 0.08):
        O.put(fx, M.sfx_sound("whoosh", rng), h, -11)
    O.write_wav(f"{F.WORK}/{spec['name']}_premix.wav", dia + bed + fx)
    O.loudnorm(f"{F.WORK}/{spec['name']}_premix.wav", path)


# ================================================================ studio-composed upbeat tracks
def _clap(rng, level=1.0):
    m = int(0.22 * SR)
    x = np.arange(m) / SR
    env = sum(np.exp(-np.clip(x - d, 0, None) * 38) * (x >= d) for d in (0, 0.011, 0.022))
    return bp(rng.standard_normal(m), 900, 5200) * env * level


def _sub(f, dur, level=1.0):
    m = int(dur * SR)
    x = np.arange(m) / SR
    y = np.tanh(1.6 * np.sin(2 * np.pi * f * x)) * np.minimum(1, x * 200) * np.exp(-x * 2.2)
    y[-int(0.01 * SR):] *= np.linspace(1, 0, int(0.01 * SR))
    return lp(y, 400) * level


def track(style, length, seed=1):
    """'drive': 124 bpm four-on-the-floor pop-house. 'bounce': 102 bpm syncopated pop with claps."""
    rng = np.random.default_rng(seed)
    n = int((length + 1) * SR)
    drums, music, send = np.zeros((n, 2)), np.zeros((n, 2)), np.zeros((n, 2))
    kicks = []
    if style == "drive":
        bpm = 124
        b = 60 / bpm
        prog_ = [[57, 60, 64, 69], [53, 57, 60, 65], [48, 55, 60, 64], [55, 59, 62, 67]]   # Am F C G
        roots = [45, 41, 48, 43]
        nb = int(length / b) + 2
        for i in range(nb):
            t = i * b
            bar, beat = i // 4, i % 4
            M.add(drums, np.stack([M._kick(0.9)] * 2, 1), t)
            kicks.append(t)
            if beat in (1, 3):
                c = _clap(rng, 0.42)
                M.add(drums, np.stack([c * 0.9, c], 1), t)
            for h, lv in ((0.5, 0.16), (0.25, 0.05), (0.75, 0.06)):
                hh = M._hat(rng, lv)
                M.add(drums, np.stack([hh * 0.8, hh], 1), t + h * b)
            r = roots[bar % 4]
            sb = _sub(note(r), b * 0.42, 0.42)
            M.add(music, np.stack([sb, sb], 1), t + 0.5 * b)
            ch = prog_[bar % 4]
            for k in range(4):                     # 16th arpeggio pluck
                nn = ch[(i * 4 + k) % 4] + (12 if (i + k) % 7 == 0 else 0)
                p = M._pluck(note(nn), 0.32, 0.11)
                pan = 0.3 + 0.4 * ((k + i) % 2)
                M.add(music, np.stack([p * (1 - pan), p * pan], 1), t + k * b / 4)
                M.add(send, np.stack([p, p], 1) * 0.3, t + k * b / 4)
            if beat == 0:
                st = M._stab([note(x) for x in ch], b * 1.8, rng, 2400)
                M.add(music, np.stack([st, st * 0.92], 1) * 0.07, t)
    else:
        bpm = 102
        b = 60 / bpm
        prog_ = [[62, 65, 69, 72], [58, 62, 65, 69], [60, 64, 67, 70], [57, 60, 64, 67]]   # Dm Bb C Am
        roots = [38, 34, 36, 33]
        nb = int(length / b) + 4
        kick_pat = [0, 1.5, 2.25]
        for bar in range(nb // 4 + 1):
            t0 = bar * 4 * b
            for kp in kick_pat:
                M.add(drums, np.stack([M._kick(0.95)] * 2, 1), t0 + kp * b)
                kicks.append(t0 + kp * b)
                sb = _sub(note(roots[bar % 4]), b * 0.9, 0.5)
                M.add(music, np.stack([sb, sb], 1), t0 + kp * b)
            for bt in (1, 3):
                c = _clap(rng, 0.5)
                M.add(drums, np.stack([c, c * 0.9], 1), t0 + bt * b)
            for s16 in range(16):
                lv = 0.13 if s16 % 2 == 0 else 0.06
                hh = M._hat(rng, lv)
                M.add(drums, np.stack([hh, hh * 0.8], 1), t0 + s16 * b / 4)
            ch = prog_[bar % 4]
            for off in (0.5, 1.5, 2.5, 3.0, 3.5):
                st = M._stab([note(x) for x in ch], b * 0.35, rng, 3200)
                M.add(music, np.stack([st * 0.9, st], 1) * 0.14, t0 + off * b)
                M.add(send, np.stack([st, st], 1) * 0.06, t0 + off * b)
            mel = [ch[3] + 12, ch[2] + 12, ch[3] + 12, ch[1] + 12]
            for k, nn in enumerate(mel):
                p = M._pluck(note(nn), 0.5, 0.1)
                M.add(music, np.stack([p * 0.7, p], 1), t0 + (k * 0.75 + 0.25) * b)
                M.add(send, np.stack([p, p], 1) * 0.4, t0 + (k * 0.75 + 0.25) * b)
    # sidechain the music to the kick for the modern pump
    sc = np.ones(n)
    x = np.arange(int(0.25 * SR)) / SR
    dip = 1 - 0.55 * np.exp(-x / 0.07)
    for k in kicks:
        a = int(k * SR)
        if a >= n:
            continue
        e = min(n, a + len(dip))
        sc[a:e] = np.minimum(sc[a:e], dip[: e - a])
    music = (music + M._wet(send, rng, 1.6, 4.5) * 0.35) * sc[:, None]
    out = hp(drums + music, 35)
    return out[: int(length * SR)], 60 / bpm


def boxed(lines, accent, size, alpha=0.80, padx=40, pady=26, radius=26):
    """Marketing text on a compact semi-transparent navy panel (bold white, coral accent lines)."""
    key = ("boxed", tuple(lines), tuple(accent), size)
    if key in O._cache:
        return O._cache[key]
    ims = []
    for ln in lines:
        sz = size
        im = text_img(ln, sz, 900, O.ORANGE if ln in accent else O.WHITE, tracking=-0.02)
        while im.width > 900 and sz > 40:
            sz -= 4
            im = text_img(ln, sz, 900, O.ORANGE if ln in accent else O.WHITE, tracking=-0.02)
        ims.append(im)
    lh = int(size * 1.08)
    w = max(i.width for i in ims) + 2 * padx
    h = lh * (len(ims) - 1) + ims[-1].height + 2 * pady - 8
    S = 3
    big = Image.new("RGBA", (w * S, h * S), (0, 0, 0, 0))
    from PIL import ImageDraw as _D
    _D.Draw(big).rounded_rectangle((0, 0, w * S - 1, h * S - 1), radius * S, fill=O.NAVY + (int(255 * alpha),))
    panel = big.resize((w, h), Image.LANCZOS)
    y = pady - 6
    for im in ims:
        panel.alpha_composite(im, ((w - im.width) // 2, y))
        y += lh
    O._cache[key] = panel
    return panel


# ================================================================ Max | Claim Check A/B
MAX_TRACKS = {"A": ("drive", 7), "B": ("bounce", 3)}


def max_spec(tag):
    style, seed = MAX_TRACKS[tag]
    bed, beat = track(style, F.DUR, seed)
    grid = beat / 2
    q = lambda x: np.ceil(x / grid - 1e-6) * grid
    base = F.MAX["clips"]
    clips, t = [], 0.0
    for i, (st, who, src, a, b, text, z, pw, pz) in enumerate(base):
        s0 = 0.0 if i == 0 else float(q(t + 0.04))
        clips.append((s0, who, src, a, b, text, z, pw, pz))
        t = s0 + (b - a)
    end = float(np.ceil((t + 0.05) / beat) * beat)
    spec = dict(F.MAX, clips=clips, endcard=end, beat=beat, bed=bed,
                name=f"C2C_15s_Max_Claim_Check_{tag}_{'Drive' if tag == 'A' else 'Bounce'}")
    return spec


def max_v_frame(sp, t):
    s = sp.spec
    cv = Image.new("RGBA", (O.W, O.H), O.NAVY + (255,))
    c2, c4 = s["clips"][1][0], s["clips"][3][0]
    if t < s["endcard"]:
        c, tl, f = sp.footage(cv, t)
        # beat-synced reframe: every 2 beats inside a clip, alternate a tighter crop
        if (int(tl / (2 * s["beat"])) % 2 == 1) and c["pt"] is None:
            cv.paste(O.vertical(f, c["who"], zoom=c["z"] * 1.1, fy_frac=s["fy_frac"]))
        F.top_shade(cv)
        if t < c2:
            O.pop(cv, boxed(["MAX THOUGHT", "HE WAS FINE", "AFTER HIS ACCIDENT."], ["HE WAS FINE"], 74), 540, 372, t, 0.0, dur=0.15)
            nm = F.name_only("Max")
            place(cv, nm, 70 + nm.width / 2, 1090, alpha=ease_out_cubic(prog(t, 0.15, 0.15)))
        elif t < c4:
            O.pop(cv, boxed(["DAYS LATER\u2026"], ["DAYS LATER\u2026"], 84), 540, 330, t, c2, dur=0.15)
        else:
            O.pop(cv, boxed(["HE UNDERESTIMATED", "HIS INJURIES."], ["HIS INJURIES."], 84), 540, 352, t, c4, dur=0.15)
        return cv
    return F.max_frame(sp, t)   # identical approved end card (timed from this spot's end-card start)


def max_audio(spec, clips, path):
    n = int(F.DUR * SR)
    dia, fx = np.zeros((n, 2)), np.zeros((n, 2))
    for c in clips:
        x = O.clip_audio(c["src"], c["a"], c["dur"])
        O.put(dia, x, c["start"], -19.0 - O.active_rms_db(x))
    bed = O.rms_norm(spec["bed"], -26.5)[:n]
    env = np.full(n, 10 ** (-7 / 20))
    env[int(spec["endcard"] * SR):] = 1.0
    env = np.convolve(env, np.ones(int(0.06 * SR)) / int(0.06 * SR), mode="same")
    bed = bed * env[:, None]
    bed[-int(0.35 * SR):] *= np.linspace(1, 0, int(0.35 * SR))[:, None]
    rng = np.random.default_rng(4)
    for h in (spec["clips"][1][0] - 0.06, spec["clips"][3][0] - 0.06, spec["endcard"] - 0.08):
        O.put(fx, M.sfx_sound("whoosh", rng), h, -12)
    O.write_wav(f"{F.WORK}/{spec['name']}_premix.wav", dia + bed + fx)
    O.loudnorm(f"{F.WORK}/{spec['name']}_premix.wav", path)


# ================================================================ render
def render(spec, builder, audio_fn, sheet_only):
    sp = F.Spot(spec)
    wav = f"{F.WORK}/{spec['name']}.wav"
    if not sheet_only:
        audio_fn(spec, sp.clips, wav)
    wr = None if sheet_only else O.Writer(f"{F.WORK}/{spec['name']}_v.mp4")
    sheet = []
    for i in range(int(round(spec.get("dur", F.DUR) * O.FPS))):
        cv = builder(sp, i / O.FPS)
        if wr:
            wr.write(cv)
        if i % 6 == 0:
            sheet.append(cv.convert("RGB").resize((180, 320)))
    sp.close()
    if wr:
        wr.close()
        O.mux(f"{F.WORK}/{spec['name']}_v.mp4", wav, f"{OUTV}/{spec['name']}.mp4")
    cols = 13
    sh = Image.new("RGB", (180 * cols, 320 * (-(-len(sheet) // cols))))
    for k, im in enumerate(sheet):
        sh.paste(im, ((k % cols) * 180, (k // cols) * 320))
    sh.save(f"{F.WORK}/{spec['name']}_sheet.jpg", quality=85)
    print("done", spec["name"], "endcard", round(spec["endcard"], 2))


if __name__ == "__main__":
    which = [a for a in sys.argv[1:] if not a.startswith("--")] or ["share", "max"]
    which = [w for w in which if w != "maxqa"] if "maxqa" not in sys.argv[1:2] else []
    so = "--sheet" in sys.argv
    if "share" in which:
        for k, v in VARIANTS.items():
            render(dict(SHARE_BASE, name=v["name"], v=v), share_v_frame, share_audio, so)
    if "share12" in which:
        # 12 s cut: montage hard-cuts to the ending as Taylor finishes; V1/V2 read "SETTLED OR ONGOING."
        last = SHARE_BASE["clips"][-1]
        cut = round(last[0] + (last[4] - last[3]), 2)
        base12 = dict(SHARE_BASE, dur=12.0, endcard=cut, p1=1.8, fade=0.9,
                      broll=[(cut, w, ts) for _, w, ts in SHARE_BASE["broll"]])
        for k, v in VARIANTS.items():
            v12 = dict(v, name=v["name"].replace("C2C_15s_", "C2C_12s_"))
            if k in ("V1", "V2"):
                v12["lines"] = (["SETTLED OR", "ONGOING."], ["EVERY STORY", "MATTERS."])
            render(dict(base12, name=v12["name"], v=v12), share_v_frame, share_audio, so)
    if "max" in which:
        for tag in MAX_TRACKS:
            render(max_spec(tag), max_v_frame, max_audio, so)


# ================================================================ Max | Claim Check Q&A (narrator questions)
NARR_VOICE = "/tmp/claude-0/s/127242339395/scratchpad/piper/en_US-ljspeech-high.onnx"   # LJSpeech: public domain
MALE_VOICE = "/tmp/claude-0/s/127242339395/scratchpad/piper/en_US-joe-medium.onnx"   # Joe: CC0
QUESTIONS = ["Did you have any injuries?", "How severe were your injuries?", "What should you have done?"]


def narrator_lines(ls=0.92, voice=None, n=3):
    """Synthesize the three questions with Piper, trim silence, return 48 kHz mono arrays."""
    import subprocess
    out = []
    tag = "" if voice is None else "_" + os.path.basename(voice).split("-")[1]
    for k, q in enumerate(QUESTIONS[:n]):
        raw, wav = f"{F.WORK}/narr{tag}_q{k}_raw.wav", f"{F.WORK}/narr{tag}_q{k}.wav"
        subprocess.run(["python3", "-m", "piper", "-m", voice or NARR_VOICE, "-f", raw, "--length-scale", str(ls)],
                       input=q.encode(), check=True, capture_output=True)
        subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", raw, "-af",
                        "silenceremove=start_periods=1:start_threshold=-45dB,areverse,"
                        "silenceremove=start_periods=1:start_threshold=-45dB,areverse,"
                        "highpass=f=90,acompressor=threshold=-20dB:ratio=3:attack=5:release=80,"
                        "afade=t=in:d=0.01,areverse,afade=t=in:d=0.03,areverse",
                        "-ar", str(SR), "-ac", "1", "-c:a", "pcm_s16le", wav], check=True)
        from scipy.io import wavfile
        _, y = wavfile.read(wav)
        out.append(y.astype(float) / 32768.0)
    return out


def max_qa_spec(tag="B", fast=False, one_q=False):
    style, seed = MAX_TRACKS[tag]
    qs = narrator_lines(0.86 if fast else 0.92, MALE_VOICE if one_q else None, 1 if one_q else 3)
    qd = [len(y) / SR for y in qs]
    beat = 60 / (124 if style == "drive" else 102)
    grid = beat / 4
    q = (lambda x: float(x)) if fast else (lambda x: float(np.ceil(x / grid - 1e-6) * grid))
    A = F.MAX["clips"]
    listen = [165.00, 166.30, 167.10]        # Max silently listening (pause in his interview, 164.8-168.8 s)
    plan = ([("L", 0), ("A", 0), ("A", 1), ("A", 2), ("A", 3)] if one_q else
            [("L", 0), ("A", 0), ("L", 1), ("A", 1), ("A", 2), ("L", 2), ("A", 3)])
    clips, narr, sections, t = [], [], [], 0.0
    for kind, k in plan:
        s0 = 0.0 if not clips else q(t + (0.0 if fast else 0.02))
        if kind == "L":
            d = qd[k] + (0.07 if fast else 0.16)
            clips.append((s0, "max", "max", listen[k], listen[k] + d, "", 1.06, None, 1.0))
            narr.append((s0 + (0.03 if fast else 0.08), k))
            sections.append(s0)
        else:
            _, who, src, a, b, text, z, pw, pz = A[k]
            clips.append((s0, who, src, a, b, text, z, pw, pz))
            d = b - a
        t = s0 + d
    if one_q:   # headline sections follow the answers: "Days later..." on the back line, the new line on the PT line
        sections = [0.0, clips[2][0], clips[4][0]]
    end = round(t + 0.05, 2) if fast else float(np.ceil((t + 0.05) / beat) * beat)
    dur = round(end + (2.6 if fast else 2.9), 2)
    bed, _ = track(style, dur, seed)
    return dict(F.MAX, clips=clips, endcard=end, beat=beat, bed=bed, dur=dur, narr=narr, qs=qs,
                sections=sections, first_answer=clips[1][0], fast=fast,
                name=f"C2C_Max_Claim_Check_QA_{'Drive' if tag == 'A' else 'Bounce'}" + ("_v3_OneQuestion" if one_q else "_v2" if fast else ""))


def max_qa_frame(sp, t):
    s = sp.spec
    cv = Image.new("RGBA", (O.W, O.H), O.NAVY + (255,))
    s1, s2, s3 = s["sections"]
    if t < s["endcard"]:
        c, tl, f = sp.footage(cv, t)
        listening = 164 < c["b"] < 169
        z = c["z"]
        if c["pt"] is not None and tl >= c["pt"]:
            z = c["pz"]
        elif (int(tl / (2 * s["beat"])) % 2 == 1) and c["pt"] is None and not listening:
            z = c["z"] * 1.1
        if s.get("fast"):
            if listening:
                z = lerp(1.02, 1.12, min(1, tl / c["dur"]))          # slow push-in while he listens
            z *= 1 + 0.16 * (1 - ease_out_cubic(prog(tl, 0, 0.22)))  # punch-in on every hard cut
        cv.paste(O.vertical(f, c["who"], zoom=z, fy_frac=s["fy_frac"]))
        if s.get("fast"):
            for sc in (s2, s3):
                if 0 <= t - sc < 0.12:
                    cv.alpha_composite(Image.new("RGBA", (O.W, O.H), (255, 255, 255, int(150 * (1 - (t - sc) / 0.12)))))
        F.top_shade(cv)
        if t < s2:
            O.pop(cv, boxed(["MAX THOUGHT", "HE WAS FINE", "AFTER HIS ACCIDENT."], ["HE WAS FINE"], 74), 540, 372, t, 0.0, dur=0.15)
            if t >= s["first_answer"]:
                nm = F.name_only("Max")
                place(cv, nm, 70 + nm.width / 2, 1090, alpha=ease_out_cubic(prog(t, s["first_answer"], 0.15)))
        elif t < s3:
            O.pop(cv, boxed(["DAYS LATER\u2026"], ["DAYS LATER\u2026"], 84), 540, 330, t, s2, dur=0.15)
        else:
            O.pop(cv, boxed(["HE UNDERESTIMATED", "HIS INJURIES."], ["HIS INJURIES."], 84), 540, 352, t, s3, dur=0.15)
        return cv
    return F.max_frame(sp, t)


def max_qa_audio(spec, clips, path):
    D = spec["dur"]
    n = int(D * SR)
    dia, fx = np.zeros((n, 2)), np.zeros((n, 2))
    for c in clips:
        if c["b"] > 164 and c["b"] < 169:        # listening shots: picture only
            continue
        x = O.clip_audio(c["src"], c["a"], c["dur"])
        O.put(dia, x, c["start"], -19.0 - O.active_rms_db(x))
    for st, k in spec["narr"]:
        y = spec["qs"][k]
        y2 = np.stack([y, y], 1)
        O.put(dia, y2, st, -19.5 - O.active_rms_db(y2))
    bed = O.rms_norm(spec["bed"], -26.5)[:n]
    env = np.full(n, 10 ** (-7 / 20))
    env[int(spec["endcard"] * SR):] = 1.0
    env = np.convolve(env, np.ones(int(0.06 * SR)) / int(0.06 * SR), mode="same")
    bed = bed * env[:, None]
    bed[-int(0.6 * SR):] *= (np.linspace(1, 0, int(0.6 * SR)) ** 1.5)[:, None]
    rng = np.random.default_rng(4)
    for h in (spec["sections"][1] - 0.06, spec["sections"][2] - 0.06, spec["endcard"] - 0.08):
        O.put(fx, M.sfx_sound("whoosh", rng), h, -12)
    if spec.get("fast"):
        for c in clips[1:]:
            O.put(fx, M.sfx_sound("thump", rng), c["start"], -13 if c["a"] in spec["sections"] else -15)
    O.write_wav(f"{F.WORK}/{spec['name']}_premix.wav", dia + bed + fx)
    O.loudnorm(f"{F.WORK}/{spec['name']}_premix.wav", path)


if __name__ == "__main__" and "maxqa" in sys.argv:
    sp_ = max_qa_spec("B", fast="--fast" in sys.argv or "--oneq" in sys.argv, one_q="--oneq" in sys.argv)
    print("dur", sp_["dur"], "sections", [round(x, 2) for x in sp_["sections"]], "endcard", round(sp_["endcard"], 2))
    render(sp_, max_qa_frame, max_qa_audio, "--sheet" in sys.argv)
