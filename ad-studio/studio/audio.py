"""Voice edit + original generated score + sound design + mix.

The music and sound effects are synthesised here from scratch (no samples,
no third-party recordings), so they are owned outright and cleared for
paid advertising. Swap in a licensed track with "music": {"file": ...}.
"""
import subprocess

import numpy as np
from scipy.signal import butter, fftconvolve, sosfilt

from . import common as C

SR = 48000


def _read(file, t0, dur):
    out = subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{t0:.4f}", "-i", file, "-t", f"{dur:.4f}",
                          "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True, check=True)
    return np.frombuffer(out.stdout, np.float32).copy()


def _ffmpeg_filter(x, af):
    p = subprocess.run(["ffmpeg", "-v", "error", "-f", "f32le", "-ar", str(SR), "-ac", "1", "-i", "-",
                        "-af", af, "-f", "f32le", "-ar", str(SR), "-ac", "1", "-"],
                       input=x.astype(np.float32).tobytes(), capture_output=True, check=True)
    y = np.frombuffer(p.stdout, np.float32).copy()
    return np.pad(y, (0, max(0, len(x) - len(y))))[: len(x)]


def voice_track(tl, af=None):
    fps = tl["fps"]
    n = int(round(tl["total"] * SR))
    v = np.zeros(n, np.float32)
    fade = int(0.008 * SR)
    for s in tl["segments"]:
        if not s["audio"]:
            continue
        dur = s.get("a_dur", s["frames"] / fps)
        x = _read(tl["source_file"], s["src_in"], dur)
        x[:fade] *= np.linspace(0, 1, fade)
        x[-fade:] *= np.linspace(1, 0, fade)
        a = int(round(s.get("a_at", s["start_f"] / fps) * SR))
        x = x[: n - a]
        v[a: a + len(x)] += x
    # clean-up chain: rumble cut, gentle denoise, de-mud, presence, levelling
    af = af or ("highpass=f=80,afftdn=nf=-30:nr=8:tn=1,"
          "equalizer=f=250:t=q:w=1.2:g=-2,equalizer=f=3200:t=q:w=1.0:g=2.5,"
          "equalizer=f=9000:t=h:w=0.7:g=1.5,"
          "acompressor=threshold=-22dB:ratio=3:attack=6:release=90:makeup=3,"
          "alimiter=limit=0.89")
    return _ffmpeg_filter(v, af)


# ---- synthesis helpers -------------------------------------------------------
def note(n):
    """MIDI note -> Hz"""
    return 440.0 * 2 ** ((n - 69) / 12)


def lp(x, hz, order=2):
    return sosfilt(butter(order, hz, "low", fs=SR, output="sos"), x, axis=0)


def hp(x, hz, order=2):
    return sosfilt(butter(order, hz, "high", fs=SR, output="sos"), x, axis=0)


def bp(x, lo, hi):
    return sosfilt(butter(2, [lo, hi], "band", fs=SR, output="sos"), x, axis=0)


def env_adsr(n, a, d, s, r):
    e = np.ones(n) * s
    A, D, R = int(a * SR), int(d * SR), int(r * SR)
    A = max(A, 1)
    e[:A] = np.linspace(0, 1, A)
    e[A:A + D] = np.linspace(1, s, len(e[A:A + D]))
    if R:
        e[-R:] *= np.linspace(1, 0, R)
    return e


def piano(f, dur, vel=0.5, rng=None):
    n = int(dur * SR)
    t = np.arange(n) / SR
    y = np.zeros(n)
    for k in range(1, 8):
        fk = f * k * (1 + 0.0004 * k * k)
        y += (vel / k ** 1.3) * np.sin(2 * np.pi * fk * t + (rng.random() if rng is not None else 0)) \
            * np.exp(-t * (1.1 + 0.9 * k))
    hammer = np.exp(-t * 60) * (rng.standard_normal(n) if rng is not None else 0) * 0.02 * vel
    a = min(n, int(0.004 * SR))
    y[:a] *= np.linspace(0, 1, a)
    return y + hammer


def pad(freqs, dur, rng, cutoff=1400):
    n = int(dur * SR)
    t = np.arange(n) / SR
    y = np.zeros(n)
    for f in freqs:
        for det in (-0.006, 0, 0.0065):
            ph = rng.random()
            y += 2 * (((f * (1 + det) * t + ph) % 1.0) - 0.5) / 3  # saw
    y = lp(y, cutoff, 2) / max(1, len(freqs))
    return y * env_adsr(n, min(1.2, dur * 0.4), 0.2, 1.0, min(1.0, dur * 0.4))


def reverb_ir(seconds, rng, decay=3.2):
    n = int(seconds * SR)
    t = np.arange(n) / SR
    ir = rng.standard_normal((n, 2)) * np.exp(-t * decay)[:, None]
    ir = lp(ir, 6000)
    ir[: int(0.012 * SR)] = 0
    return ir / np.sqrt((ir ** 2).sum(0))


def add(buf, x, t, gain=1.0):
    a = int(t * SR)
    if a >= len(buf):
        return
    x = x[: len(buf) - a]
    if buf.ndim == 2 and x.ndim == 1:
        x = x[:, None]
    buf[a: a + len(x)] += x * gain


# ---- score -----------------------------------------------------------------------
CHORDS = {  # MIDI notes, D minor world
    "Dm": [50, 57, 62, 65], "Bb": [46, 53, 58, 62], "F": [41, 53, 57, 60],
    "C": [48, 55, 60, 64], "Gm": [43, 55, 58, 62], "Fadd9": [41, 53, 57, 67], "Csus": [48, 55, 60, 65],
}


def score(tl, cfg):
    m = cfg.get("music", {})
    rng = np.random.default_rng(m.get("seed", 7))
    T = tl["total"]
    n = int(T * SR) + SR
    dry = np.zeros((n, 2))
    wet_send = np.zeros((n, 2))
    he, te, es = tl["hook_end"], tl["trans_start"], tl["end_start"]
    bpm = m.get("bpm", 72)
    beat = 60 / bpm
    bar = beat * 4

    # drone under everything except the very end
    tt = np.arange(int(es * SR)) / SR
    drone = (np.sin(2 * np.pi * note(38) * tt) * 0.5 + np.sin(2 * np.pi * note(45) * tt) * 0.3)
    drone *= np.clip(tt / 0.8, 0, 1) * (0.7 + 0.3 * np.sin(2 * np.pi * tt / 5.3))
    drone[-int(0.6 * SR):] *= np.linspace(1, 0, int(0.6 * SR))
    add(dry, lp(drone, 300) * 0.16, 0)

    # hook: high glass tone swelling into the first cut
    tt = np.arange(int(he * SR)) / SR
    glass = sum(np.sin(2 * np.pi * note(k) * tt * (1 + 0.002 * np.sin(2 * np.pi * 5 * tt))) for k in (74, 81))
    glass *= (tt / he) ** 1.5 * 0.05
    add(wet_send, np.stack([glass, glass], 1), 0)

    # story: pad + sparse piano, chord per bar starting at the first cut
    prog_ = m.get("progression", ["Dm", "Bb", "F", "C", "Dm", "Bb", "Gm", "Csus"])
    t = he
    i = 0
    while t < te - 0.2:
        ch = CHORDS[prog_[i % len(prog_)]]
        d = min(bar, te - t) + 0.6
        pd = pad([note(x) for x in ch[1:]], d, rng, cutoff=1100)
        add(dry, np.stack([pd, pd], 1) * 0.07, t)
        add(wet_send, np.stack([pd, pd], 1) * 0.06, t)
        # piano: root an octave up then a gentle broken chord
        pattern = [ch[0] + 24, ch[2] + 12, ch[3] + 12, ch[1] + 24]
        for k, nn in enumerate(pattern):
            tk = t + k * beat
            if tk >= te - 0.1:
                break
            pn = piano(note(nn), 2.6, vel=0.18 if k else 0.24, rng=rng)
            pan = 0.5 + 0.25 * np.sin(k * 1.7 + i)
            add(dry, np.stack([pn * (1 - pan), pn * pan], 1) * 0.9, tk)
            add(wet_send, np.stack([pn, pn], 1) * 0.5, tk)
        # soft heartbeat-like pulse
        for kb in (0, 1.0 * beat * 0.55):
            tb = t + kb
            nb = int(0.25 * SR)
            x = np.arange(nb) / SR
            kick = np.sin(2 * np.pi * (52 * np.exp(-x * 9) + 38) * x) * np.exp(-x * 16)
            add(dry, np.stack([kick, kick], 1) * (0.10 if kb == 0 else 0.06), tb)
        t += bar
        i += 1

    # transition: swell + riser into the end card
    d = es - te
    tt = np.arange(int(d * SR)) / SR
    sw = pad([note(x) for x in CHORDS["Gm"][1:]], d + 0.4, rng, cutoff=1800)
    add(dry, np.stack([sw, sw], 1) * 0.09, te)
    noise = rng.standard_normal(len(tt))
    riser = np.zeros(len(tt))
    for k in range(8):
        a, b = int(k * len(tt) / 8), int((k + 1) * len(tt) / 8)
        f0 = 400 * 2 ** (k * 0.55)
        riser[a:b] = bp(noise, f0, min(f0 * 2.5, 18000))[a:b]
    riser *= (tt / d) ** 2.2 * 0.18
    add(wet_send, np.stack([riser, riser[::-1] * 0 + riser], 1), te)

    # end card: hopeful resolve F -> C -> Bb -> F with a simple piano line
    end_len = T - es + 1.0
    for k, (cn, dt) in enumerate([("Fadd9", 0), ("C", 1.5), ("Bb", 3.0), ("Fadd9", 4.4)]):
        if es + dt > T:
            break
        pd = pad([note(x) for x in CHORDS[cn][1:]], min(2.2, end_len - dt), rng, cutoff=2200)
        add(dry, np.stack([pd, pd], 1) * 0.08, es + dt)
        add(wet_send, np.stack([pd, pd], 1) * 0.07, es + dt)
        bass = piano(note(CHORDS[cn][0]), 3.0, 0.28, rng)
        add(dry, np.stack([bass, bass], 1) * 0.7, es + dt)
    for k, (nn, dt) in enumerate([(77, 0.02), (76, 0.75), (72, 1.5), (74, 2.6), (72, 3.3), (69, 4.4)]):
        if es + dt < T - 0.4:
            pn = piano(note(nn), 2.8, 0.2, rng)
            add(dry, np.stack([pn, pn], 1), es + dt)
            add(wet_send, np.stack([pn, pn], 1) * 0.6, es + dt)

    ir = reverb_ir(3.0, rng)
    wet = np.stack([fftconvolve(wet_send[:, c], ir[:, c])[:n] for c in range(2)], 1)
    mus = dry + wet * 0.55
    mus = hp(mus, 45)
    return mus[: int(T * SR)]


# ---- sound design -------------------------------------------------------------------
def sfx(tl, cfg, words):
    rng = np.random.default_rng(11)
    n = int(tl["total"] * SR)
    out = np.zeros((n, 2))

    def boom(level, f0=62, f1=30, dur=1.4):
        m = int(dur * SR)
        x = np.arange(m) / SR
        f = f1 + (f0 - f1) * np.exp(-x * 5)
        y = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-x * 3.2)
        y += lp(rng.standard_normal(m), 700) * np.exp(-x * 22) * 0.6
        return np.stack([y, y], 1) * level

    def whoosh(level, dur=0.45, lo=300, hi=5000, rev=False):
        m = int(dur * SR)
        x = np.linspace(0, 1, m)
        y = bp(rng.standard_normal(m), lo, hi) * np.sin(np.pi * x) ** 2
        if rev:
            y *= x
        L = y * (1 - x * 0.6)
        R = y * (0.4 + x * 0.6)
        return np.stack([L, R], 1) * level

    def chime(level):
        m = int(1.8 * SR)
        x = np.arange(m) / SR
        y = sum(a * np.sin(2 * np.pi * f * x) * np.exp(-x * d) for f, a, d in
                [(note(89), 0.5, 3), (note(96), 0.3, 4), (note(101), 0.15, 6), (note(77), 0.4, 2.5)])
        y[: int(0.003 * SR)] *= np.linspace(0, 1, int(0.003 * SR))
        return np.stack([y, y], 1) * level

    s = cfg.get("sfx", {})
    if s.get("enabled", True):
        add(out, boom(0.55), 0.0)                                       # hook lands
        add(out, whoosh(0.10, 0.35, 900, 7000), 0.02)
        p = next((it.get("punch") for it in cfg["sequence"] if it.get("punch")), None)
        if p:
            tw = next((w["s"] for w in words if w["w"].strip(".,").lower() == p["word"]), None)
            if tw is not None:
                add(out, boom(0.22, 55, 34, 0.6), tw)                  # subtle sub on the punch-in
        add(out, whoosh(0.09, 0.5, 400, 4000), tl["hook_end"] - 0.25)  # into the story
        add(out, whoosh(0.16, 0.6, 250, 6000, rev=True), tl["end_start"] - 0.45)
        add(out, boom(0.38, 70, 32, 1.6), tl["end_start"])             # end-card hit
        add(out, chime(0.07), tl["end_start"] + cfg["end_card"].get("button_at", 1.25) + 0.08)
    return out


def mix(tl, cfg, out_wav):
    voice = voice_track(tl)
    n = len(voice)
    m = cfg.get("music", {})
    if m.get("file"):
        mus = _read(C.path(m["file"]), m.get("offset", 0), tl["total"])
        mus = np.stack([mus, mus], 1)[:n]
        mus = np.pad(mus, ((0, n - len(mus)), (0, 0)))
    else:
        mus = score(tl, cfg)
        mus = np.pad(mus, ((0, max(0, n - len(mus))), (0, 0)))[:n]
    fx = sfx(tl, cfg, tl["words"])[:n]

    # sidechain duck: music dips under the voice
    hop = int(0.01 * SR)
    e = np.sqrt(np.convolve(voice ** 2, np.ones(hop * 3) / (hop * 3), "same"))
    active = (20 * np.log10(e + 1e-9) > -38).astype(float)
    # one-pole smoothing (attack fast, release slow), done in blocks for speed
    blk = active[::hop]
    gb = np.zeros_like(blk)
    s = 0.0
    for i, x in enumerate(blk):
        s = s + (x - s) * (0.35 if x > s else 0.03)
        gb[i] = s
    g = np.repeat(gb, hop)[:n]
    g = np.pad(g, (0, n - len(g)), mode="edge")
    duck_db = m.get("duck_db", -8)
    music_gain = 10 ** ((m.get("level_db", -2) + duck_db * g) / 20)
    # music comes up in the transition/end card where there is no voice
    tt = np.arange(n) / SR
    ramp = np.clip((tt - tl["trans_start"]) / max(0.1, tl["end_start"] - tl["trans_start"]), 0, 1)
    ramp = ramp * ramp * (3 - 2 * ramp)
    lift = 10 ** (m.get("end_lift_db", 4) * ramp / 20)
    mixd = voice[:, None] * 1.0 + mus * (music_gain * lift)[:, None] + fx * 10 ** (s_db(cfg) / 20)
    # tiny fades at the head/tail to avoid clicks
    f = int(0.004 * SR)
    mixd[:f] *= np.linspace(0, 1, f)[:, None]
    mixd[-int(0.3 * SR):] *= np.linspace(1, 0, int(0.3 * SR))[:, None]
    raw = out_wav.replace(".wav", "-pre.wav")
    _write_wav(raw, mixd)
    # two-pass loudness normalisation to -14 LUFS (Meta/Reels norm), -1.5 dBTP
    import json
    import re
    pass1 = subprocess.run(["ffmpeg", "-hide_banner", "-i", raw, "-af",
                            "loudnorm=I=-14:TP=-1.5:LRA=9:print_format=json", "-f", "null", "-"],
                           capture_output=True, text=True).stderr
    js = json.loads(re.search(r"\{[^{}]*\"input_i\"[^{}]*\}", pass1, re.S).group(0))
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", raw, "-af",
                    f"loudnorm=I=-14:TP=-1.5:LRA=9:measured_I={js['input_i']}:measured_TP={js['input_tp']}:"
                    f"measured_LRA={js['input_lra']}:measured_thresh={js['input_thresh']}:offset={js['target_offset']}:linear=true",
                    "-ar", str(SR), out_wav], check=True)
    return out_wav


def s_db(cfg):
    return cfg.get("sfx", {}).get("level_db", 0)


def _write_wav(p, x):
    import wave
    x = np.clip(x, -1, 1)
    with wave.open(p, "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes((x * 32767).astype(np.int16).tobytes())
