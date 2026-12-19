"""v2 music beds and sound effects, synthesised from scratch (no samples,
no third-party audio) so they are cleared for paid use.

music: {"style": "none" | "pulse" | "keys" | "pluck" | "documentary" | "modern" | "score" (v1),
        "start": 6.0, "fade_in": 1.5, "level_db": -2, "duck_db": -8, "bpm": ..., "seed": ...}
       or {"file": "media/licensed.wav", "start": 6.0}
"""
import numpy as np

from .audio import SR, add, bp, hp, lp, note, piano, reverb_ir
from scipy.signal import fftconvolve


def _kick(level=1.0):
    n = int(0.22 * SR)
    x = np.arange(n) / SR
    y = np.sin(2 * np.pi * np.cumsum(45 + 70 * np.exp(-x * 40)) / SR) * np.exp(-x * 14)
    return lp(y, 900) * level


def _hat(rng, level=1.0):
    n = int(0.04 * SR)
    x = np.arange(n) / SR
    return hp(rng.standard_normal(n), 7000) * np.exp(-x * 120) * level


def _stab(freqs, dur, rng, cutoff=1600):
    n = int(dur * SR)
    x = np.arange(n) / SR
    y = sum(2 * (((f * (1 + d) * x + rng.random()) % 1) - 0.5) for f in freqs for d in (-0.004, 0.004))
    y = lp(y / (2 * len(freqs)), cutoff)
    a = int(0.006 * SR)
    env = np.exp(-x * 7)
    env[:a] *= np.linspace(0, 1, a)
    return y * env


def _pluck(f, dur=0.9, level=1.0):
    n = int(dur * SR)
    x = np.arange(n) / SR
    y = np.sin(2 * np.pi * f * x) * np.exp(-x * 7) + 0.25 * np.sin(2 * np.pi * 4 * f * x) * np.exp(-x * 22) \
        + 0.12 * np.sin(2 * np.pi * 10 * f * x) * np.exp(-x * 45)
    a = int(0.002 * SR)
    y[:a] *= np.linspace(0, 1, a)
    return y * level


def _pad(freqs, dur, level=1.0):
    """Soft sustained chord: detuned sines, slow attack and release, darkened."""
    n = int(dur * SR)
    x = np.arange(n) / SR
    y = sum(np.sin(2 * np.pi * f * (1 + d) * x) + 0.18 * np.sin(4 * np.pi * f * (1 + d) * x)
            for f in freqs for d in (-0.0025, 0.0025))
    env = np.minimum(1, x / 0.9) * np.minimum(1, (dur - x) / 0.9).clip(0, 1)
    return lp(y / (2 * len(freqs)), 1500) * env * level


def _wet(dry_send, rng, secs=2.4, decay=3.5):
    ir = reverb_ir(secs, rng, decay)
    n = len(dry_send)
    return np.stack([fftconvolve(dry_send[:, c], ir[:, c])[:n] for c in range(2)], 1)


def bed(style, length, m):
    """Return a stereo bed of `length` seconds that starts at 0 (caller offsets it)."""
    rng = np.random.default_rng(m.get("seed", 3))
    n = int(length * SR) + SR
    out = np.zeros((n, 2))
    send = np.zeros((n, 2))
    if style == "pulse":
        bpm = m.get("bpm", 100)
        beat = 60 / bpm
        prog = [[53, 57, 60, 64], [48, 55, 59, 64], [45, 52, 55, 60], [43, 50, 55, 59]]   # Fmaj7 C Am G
        roots = [41, 36, 33, 31]
        t, i = 0.0, 0
        while t < length:
            ch = prog[(i // 4) % 4]
            bt = t
            add(out, np.stack([_kick(0.55)] * 2, 1), bt)
            add(out, np.stack([_hat(rng, 0.10) * 0.7, _hat(rng, 0.10)], 1), bt + beat / 2)
            if i % 2 == 1:
                st = _stab([note(x) for x in ch], beat * 0.9, rng)
                add(out, np.stack([st * 0.9, st], 1) * 0.16, bt + beat / 2)
                add(send, np.stack([st, st], 1) * 0.10, bt + beat / 2)
            if i % 4 in (0, 2):
                nb = int(beat * 1.8 * SR)
                xx = np.arange(nb) / SR
                sub = np.sin(2 * np.pi * note(roots[(i // 4) % 4] + 12) * xx) * np.minimum(1, xx * 60) * np.exp(-xx * 1.5)
                add(out, np.stack([sub, sub], 1) * 0.22, bt)
            t += beat
            i += 1
    elif style == "keys":
        bpm = m.get("bpm", 68)
        beat = 60 / bpm
        chords = [[65, 69, 72, 76], [64, 67, 71, 74], [62, 65, 69, 72], [58, 62, 65, 69]]  # Fmaj7 Em7 Dm7 Bbmaj7
        t, i = 0.0, 0
        while t < length:
            ch = chords[(i // 4) % 4]
            pick = [ch[0], ch[2], ch[3], ch[1]][i % 4]
            pn = lp(piano(note(pick), 3.0, 0.16, rng), 2600)
            pan = 0.35 + 0.3 * ((i * 0.618) % 1)
            add(out, np.stack([pn * (1 - pan), pn * pan], 1), t)
            add(send, np.stack([pn, pn], 1) * 0.8, t)
            if i % 4 == 0:
                bass = lp(piano(note(ch[0] - 24), 4.0, 0.22, rng), 900)
                add(out, np.stack([bass, bass], 1) * 0.8, t)
            t += beat
            i += 1
        air = lp(rng.standard_normal(n), 3000) * 0.004
        out += air[:, None]
    elif style == "pluck":
        bpm = m.get("bpm", 96)
        e = 60 / bpm / 2
        seq = [62, None, 69, 65, None, 72, 69, None, 62, None, 67, 64, None, 71, 67, None]   # D dorian, gaps
        bass = [38, 38, 36, 36]
        t, i = 0.0, 0
        while t < length:
            nn = seq[i % len(seq)]
            if nn:
                p = _pluck(note(nn), 0.9, 0.16 if i % 4 else 0.2)
                pan = 0.3 if (i // 2) % 2 else 0.7
                add(out, np.stack([p * (1 - pan), p * pan], 1), t)
                add(send, np.stack([p, p], 1) * 0.5, t)
            if i % 8 == 0:
                b = _pluck(note(bass[(i // 8) % 4]), 1.6, 0.35)
                add(out, np.stack([lp(b, 500)] * 2, 1), t)
            t += e
            i += 1
    elif style == "documentary":
        # neutral, understated: warm pads + sparse piano, no drums, no tension
        bpm = m.get("bpm", 70)
        bar = 4 * 60 / bpm
        chords = [[48, 55, 62, 64], [47, 55, 62, 67], [45, 52, 60, 67], [41, 53, 60, 64]]   # Cadd9 G/B Am7 Fmaj7
        mel = [76, 74, 72, 72]
        t, i = 0.0, 0
        while t < length:
            ch = chords[i % 4]
            pd = _pad([note(x) for x in ch[1:]], bar + 0.9, 0.07)
            add(out, np.stack([pd * 0.95, pd], 1), t)
            add(send, np.stack([pd, pd], 1) * 0.4, t)
            b = lp(np.sin(2 * np.pi * note(ch[0] - 12) * np.arange(int(bar * SR)) / SR), 300) \
                * np.minimum(1, np.arange(int(bar * SR)) / SR / 0.4) * np.exp(-np.arange(int(bar * SR)) / SR * 0.6)
            add(out, np.stack([b, b], 1) * 0.10, t)
            for k, (dt, nn) in enumerate([(0.0, ch[2] + 12), (bar / 2, mel[i % 4])]):
                pn = lp(piano(note(nn), 3.0, 0.11, rng), 2400)
                pan = 0.4 + 0.2 * k
                add(out, np.stack([pn * (1 - pan), pn * pan], 1), t + dt)
                add(send, np.stack([pn, pn], 1) * 0.7, t + dt)
            t += bar
            i += 1
    elif style == "modern":
        # light, slightly upbeat, modern: plucked arpeggio, soft shaker, gentle low end
        bpm = m.get("bpm", 104)
        beat = 60 / bpm
        chords = [[60, 64, 67, 71], [55, 59, 62, 67], [57, 60, 64, 69], [53, 57, 60, 65]]   # Cmaj7 G Am F
        roots = [36, 31, 33, 29]
        t, i = 0.0, 0
        while t < length:
            ch = chords[(i // 8) % 4]
            nn = [ch[0], ch[2], ch[1], ch[3], ch[2], ch[1], ch[3], ch[2]][i % 8] + 12
            pl = lp(_pluck(note(nn), 0.6, 0.11), 3500)
            pan = 0.3 if i % 2 else 0.7
            add(out, np.stack([pl * (1 - pan), pl * pan], 1), t)
            add(send, np.stack([pl, pl], 1) * 0.35, t)
            if i % 2 == 1:
                add(out, np.stack([_hat(rng, 0.05) * 0.8, _hat(rng, 0.05)], 1), t)
            if i % 4 == 0:
                add(out, np.stack([_kick(0.22)] * 2, 1), t)
            if i % 8 == 0:
                bb = lp(_pluck(note(roots[(i // 8) % 4]), 1.8, 0.3), 400)
                add(out, np.stack([bb, bb], 1), t)
                pd = _pad([note(x) for x in ch[1:]], 8 * beat / 2 + 0.9, 0.035)
                add(out, np.stack([pd, pd], 1), t)
            t += beat / 2
            i += 1
    out = out + _wet(send, rng) * 0.45
    out = hp(out, 40)
    return out[: int(length * SR)]


def place_bed(m, total, start, fade_in):
    """Bed placed at `start` with a fade-in and an opening low-pass sweep."""
    n = int(total * SR)
    track = np.zeros((n, 2))
    style = m.get("style", "none")
    if m.get("file"):
        import subprocess
        from . import common as C
        raw = subprocess.run(["ffmpeg", "-v", "error", "-i", C.path(m["file"]), "-ac", "2", "-ar", str(SR),
                              "-f", "f32le", "-"], capture_output=True, check=True).stdout
        b = np.frombuffer(raw, np.float32).reshape(-1, 2).astype(np.float64)[: n - int(start * SR)]
    elif style in ("pulse", "keys", "pluck", "documentary", "modern"):
        b = bed(style, total - start, m)
    else:
        return track
    fi = int(fade_in * SR)
    ramp = np.ones(len(b))
    ramp[:fi] = np.linspace(0, 1, min(fi, len(b))) ** 2
    dark = lp(b, 700)
    mixk = np.clip(np.arange(len(b)) / max(1, int(fade_in * 1.6 * SR)), 0, 1)[:, None]
    b = (dark * (1 - mixk) + b * mixk) * ramp[:, None]
    tail = int(0.5 * SR)
    b[-tail:] *= np.linspace(1, 0, tail)[:, None]
    a = int(start * SR)
    track[a: a + len(b)] = b[: n - a]
    return track


# ---- sound effects ---------------------------------------------------------------
def sfx_sound(kind, rng):
    if kind in ("whoosh", "swish"):
        dur = 0.32 if kind == "whoosh" else 0.5
        m = int(dur * SR)
        x = np.linspace(0, 1, m)
        lo, hi = (500, 6000) if kind == "whoosh" else (300, 3000)
        y = bp(rng.standard_normal(m), lo, hi) * np.sin(np.pi * x) ** (2 if kind == "whoosh" else 3)
        return np.stack([y * (1 - 0.6 * x), y * (0.4 + 0.6 * x)], 1) * (0.5 if kind == "whoosh" else 0.35)
    if kind == "tick":
        m = int(0.05 * SR)
        x = np.arange(m) / SR
        y = np.sin(2 * np.pi * 1800 * x) * np.exp(-x * 160) + hp(rng.standard_normal(m), 4000) * np.exp(-x * 300) * 0.3
        return np.stack([y, y], 1) * 0.35
    if kind == "type":
        m = int(0.03 * SR)
        x = np.arange(m) / SR
        y = hp(rng.standard_normal(m), 2500) * np.exp(-x * 260)
        return np.stack([y, y], 1) * 0.12
    if kind == "thump":
        m = int(0.4 * SR)
        x = np.arange(m) / SR
        y = np.sin(2 * np.pi * np.cumsum(50 + 60 * np.exp(-x * 30)) / SR) * np.exp(-x * 11)
        return np.stack([y, y], 1) * 0.55
    if kind == "click":
        m = int(0.08 * SR)
        x = np.arange(m) / SR
        y = np.sin(2 * np.pi * 1100 * x) * np.exp(-x * 70) + np.sin(2 * np.pi * 2300 * x) * np.exp(-x * 120) * 0.4
        return np.stack([y, y], 1) * 0.3
    if kind == "chime":
        m = int(1.4 * SR)
        x = np.arange(m) / SR
        y = sum(a * np.sin(2 * np.pi * f * x) * np.exp(-x * d) for f, a, d in
                [(note(84), 0.5, 3.5), (note(91), 0.25, 5), (note(96), 0.12, 7)])
        return np.stack([y, y], 1) * 0.18
    if kind == "dip":
        m = int(0.45 * SR)
        x = np.linspace(0, 1, m)
        y = lp(rng.standard_normal(m), 900) * np.sin(np.pi * x) ** 2
        return np.stack([y, y], 1) * 0.35
    raise ValueError(kind)
