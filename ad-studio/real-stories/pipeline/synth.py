"""Original sound design for Crash2Claim Real Stories.

Everything is synthesised here from oscillators and noise: no samples, no
third-party recordings, nothing to license. Every function returns a stereo
float array (n, 2) at 48 kHz, peak about 1.0 unless noted. Seeds are fixed,
so the same cue sheet always renders the same audio.
"""
import numpy as np
from scipy.signal import butter, fftconvolve, istft, sosfilt, stft

SR = 48000


def t_(d):
    return np.arange(int(round(d * SR))) / SR


def hz(m):
    return 440.0 * 2 ** ((m - 69) / 12)


def filt(x, f, kind, order=2):
    return sosfilt(butter(order, f, kind, fs=SR, output="sos"), x, axis=0)


def norm(x, peak=1.0):
    return x * (peak / (np.abs(x).max() + 1e-9))


def edges(x, a=0.004, r=0.02):
    n, m = max(1, int(a * SR)), max(1, int(r * SR))
    x = x.copy()
    x[:n] *= np.sin(np.linspace(0, np.pi / 2, n))[:, None] ** 2
    x[-m:] *= np.cos(np.linspace(0, np.pi / 2, m))[:, None] ** 2
    return x


def pan(x, p=0.0):
    """p: -1 left .. 1 right; scalar or per-sample array."""
    a = (np.clip(p, -1, 1) + 1) * np.pi / 4
    return np.stack([x * np.cos(a), x * np.sin(a)], 1) * np.sqrt(2)


def swept_noise(dur, fc, width, rng, stereo=0.5):
    """Noise through a band whose centre frequency follows fc(u), u in 0..1. width in octaves."""
    n = int(round(dur * SR))
    common = rng.standard_normal(n + SR // 4)
    out = []
    for _ in range(2):
        x = np.sqrt(1 - stereo) * common + np.sqrt(stereo) * rng.standard_normal(len(common))
        f, tt, Z = stft(x, SR, nperseg=1024, noverlap=768)
        c = fc(np.clip(tt / dur, 0, 1))
        Z *= np.exp(-0.5 * (np.log2(np.maximum(f, 20)[:, None] / c[None]) / width) ** 2)
        out.append(istft(Z, SR, nperseg=1024, noverlap=768)[1][:n])
    y = np.stack(out, 1)
    return y / (np.sqrt((y ** 2).mean()) + 1e-9) * 0.25


def room(x, rng, secs=1.0, decay=6.0, wet=0.25, bright=5000):
    n = int(secs * SR)
    ir = rng.standard_normal((n, 2)) * np.exp(-np.arange(n) / SR * decay)[:, None]
    ir = filt(filt(ir, bright, "low"), 180, "high")
    ir[: int(0.008 * SR)] = 0
    ir /= np.sqrt((ir ** 2).sum(0))
    x2 = np.pad(x, ((0, n), (0, 0)))
    return x2 + wet * np.stack([fftconvolve(x2[:, c], ir[:, c])[: len(x2)] for c in (0, 1)], 1)


# ---------------------------------------------------------------- transitions
def whoosh(dur=0.5, peak=0.55, lo=350, hi=2400, seed=1, direction=1):
    """Soft air movement across a cut. `peak` = where the loudest point sits."""
    rng = np.random.default_rng(seed)
    y = swept_noise(dur, lambda u: lo * (hi / lo) ** np.exp(-((u - peak) / 0.28) ** 2), 0.75, rng)
    u = t_(dur) / dur
    e = np.where(u < peak, (u / peak) ** 2.2, np.exp(-(u - peak) / (1 - peak) * 4.0))
    y = y[: len(u)] * e[:, None]
    p = np.linspace(-0.45, 0.45, len(u)) * direction
    y = np.stack([y[:, 0] * (1 - p), y[:, 1] * (1 + p)], 1)
    return norm(edges(y))


def swell(dur=0.7, lo=250, hi=1800, seed=2):
    """Reversed-air intake that resolves exactly at its end."""
    rng = np.random.default_rng(seed)
    y = swept_noise(dur, lambda u: lo * (hi / lo) ** u, 0.8, rng)
    u = t_(dur) / dur
    return norm(edges(y[: len(u)] * (u ** 2.6)[:, None], r=0.03))


# ---------------------------------------------------------------- ambience
def street(dur, seed=3, birds=0.0, bright=1100):
    """Quiet outdoor air: distant traffic wash, optional sparse birds."""
    rng = np.random.default_rng(seed)
    y = swept_noise(dur, lambda u: 260 + 0 * u, 1.5, rng, 0.8)
    y = filt(y, bright, "low")
    m = np.interp(t_(dur), np.linspace(0, dur, 9), 1 + 0.22 * rng.standard_normal(9))
    y = norm(y[: len(m)] * m[:, None], 0.8)
    if birds:
        b = np.zeros_like(y)
        at = 0.35 + 0.3 * rng.random()
        while at < dur - 0.4:
            f0 = rng.uniform(3000, 4300)
            p = rng.uniform(-0.8, 0.8)
            for k in range(rng.integers(2, 5)):
                d = rng.uniform(0.05, 0.10)
                t = t_(d)
                s = np.sin(2 * np.pi * (f0 * t + rng.uniform(1500, 5000) * t ** 2 * rng.choice([-1, 1]))) * np.hanning(len(t))
                i = int((at + k * rng.uniform(0.11, 0.15)) * SR)
                if i + len(s) < len(b):
                    b[i:i + len(s)] += pan(s, p) * rng.uniform(0.4, 1)
            at += rng.uniform(0.8, 1.5)
        y = y + birds * room(b, rng, 0.8, 7, 0.8)[: len(y)]
    return edges(y, 0.25, 0.3)


def cabin(dur, seed=4):
    """Inside a stationary car: low muffled hum and soft air."""
    rng = np.random.default_rng(seed)
    t = t_(dur)
    y = swept_noise(dur, lambda u: 150 + 0 * u, 0.9, rng, 0.4)[: len(t)]
    h = sum(np.sin(2 * np.pi * f * t + rng.random() * 6) / k for k, f in enumerate((92, 138, 184, 276), 1))
    return edges(norm(y * 3 + h[:, None] * 0.12, 0.9), 0.15, 0.2)


# ---------------------------------------------------------------- vehicles and people
def pass_by(dur, at, width=0.35, seed=5, frm=-0.9, to=0.9, f_engine=96):
    """A car going past the camera: tyre noise and a muted engine, closest at `at` seconds."""
    rng = np.random.default_rng(seed)
    t = t_(dur)
    near = 1 / (1 + ((t - at) / width) ** 2)
    tyre = swept_noise(dur, lambda u: 420 + 900 / (1 + ((u * dur - at) / width) ** 2), 1.0, rng, 0.3)[: len(t)]
    f = f_engine * (1 - 0.07 * np.tanh((t - at) / width))
    ph = 2 * np.pi * np.cumsum(f) / SR
    eng = sum(np.sin(k * ph + k) / k ** 1.1 for k in range(1, 9))
    y = tyre * 2.4 * near[:, None] + pan(eng * 0.12 * near ** 1.3, 0)
    p = np.interp(np.tanh((t - at) / width), [-1, 1], [frm, to])
    a = (p + 1) * np.pi / 4
    y = np.stack([y[:, 0] * np.cos(a), y[:, 1] * np.sin(a)], 1)
    return norm(edges(y, 0.12, 0.15))


def approach(dur, seed=6):
    """A vehicle closing in from behind, heard from inside the car: muffled, opening up as it nears."""
    rng = np.random.default_rng(seed)
    t = t_(dur)
    u = t / dur
    near = u ** 2.4
    road = swept_noise(dur, lambda v: 170 + 520 * v ** 2.5, 0.9, rng, 0.35)[: len(t)]
    ph = 2 * np.pi * np.cumsum(74 + 26 * u ** 1.6) / SR
    eng = sum(np.sin(k * ph + 0.7 * k) / k ** 0.9 for k in range(1, 10))
    y = road * 1.7 * near[:, None] + pan(eng * 0.10 * near, 0)
    return norm(edges(y, 0.2, 0.05))


def roll_to_stop(dur=1.25, seed=7):
    """Tyres slowing to a halt, then the suspension settling."""
    rng = np.random.default_rng(seed)
    t = t_(dur)
    u = t / dur
    y = swept_noise(dur, lambda v: 1050 - 720 * v ** 0.8, 0.65, rng, 0.35)[: len(t)] * (np.maximum(0, 1 - u / 0.94) ** 1.25)[:, None]
    grit = (rng.random(len(t)) > 0.9994) * rng.uniform(0.2, 1, len(t)) * (1 - u) ** 1.5
    y = y + pan(filt(fftconvolve(grit, np.exp(-t_(0.02) * 350) * rng.standard_normal(960))[: len(t)], [700, 3800], "band"), 0.1) * 0.30
    s = t_(0.22)
    k = np.sin(2 * np.pi * (85 * s - 110 * s ** 2)) * np.exp(-s * 24) + 0.25 * filt(rng.standard_normal(len(s)), [160, 700], "band") * np.exp(-s * 38)
    i = int(0.90 * dur * SR)
    k = k[: len(y) - i]
    y[i:i + len(k)] += pan(k, 0) * 0.5
    return norm(edges(y, 0.01, 0.06))


def footsteps(dur, start=0.0, people=3, seed=8):
    """Several people walking on asphalt, light shoes, moving gently right to left."""
    rng = np.random.default_rng(seed)
    y = np.zeros((int(round(dur * SR)), 2))
    for q in range(people):
        at, step = start + 0.17 * q + 0.05 * rng.random(), rng.uniform(0.40, 0.52)
        while at < dur - 0.12:
            s = t_(0.11)
            n = filt(rng.standard_normal(len(s)), [220, rng.uniform(1300, 2400)], "band") * np.exp(-s * rng.uniform(45, 70))
            n += 0.45 * np.sin(2 * np.pi * rng.uniform(95, 135) * s) * np.exp(-s * 55)
            g = rng.uniform(0.55, 1.0) * min(1, 0.35 + (at - start) / 0.9)
            i = int(at * SR)
            y[i:i + len(s)] += pan(n * g * np.minimum(1, s / 0.002), 0.75 - 1.0 * at / dur)
            at += step * rng.uniform(0.95, 1.05)
    return norm(edges(y))


def stroller(dur, seed=9):
    """Small wheels rolling: soft patter with a light frame rattle."""
    rng = np.random.default_rng(seed)
    t = t_(dur)
    y = swept_noise(dur, lambda u: 620 + 0 * u, 0.8, rng, 0.3)[: len(t)]
    am = 0.55 + 0.45 * np.abs(np.sin(2 * np.pi * 5.3 * t + 0.8 * np.sin(2 * np.pi * 1.1 * t)))
    e = np.clip(t / (0.5 * dur), 0, 1) ** 1.2
    y = y * (am * e)[:, None]
    p = 0.8 - 0.9 * t / dur
    return norm(edges(np.stack([y[:, 0] * (1 - p) , y[:, 1] * (1 + p)], 1), 0.1, 0.4))


# ---------------------------------------------------------------- contact (restrained)
def thud(seed=10, rattle=0.18):
    """A felt, not frightening, impact: body around 90-600 Hz so it survives phone speakers."""
    rng = np.random.default_rng(seed)
    t = t_(0.6)
    body = np.sin(2 * np.pi * (62 * t + 6.5 * (1 - np.exp(-t * 16)))) * np.exp(-t * 11)
    knock = filt(rng.standard_normal(len(t)), [170, 750], "band") * np.exp(-t * 30) * 1.3
    r = np.zeros(len(t))
    for _ in range(16):
        i = int(rng.uniform(0.03, 0.30) * SR)
        g = t_(0.03)
        r[i:i + len(g)] += np.sin(2 * np.pi * rng.uniform(1700, 4200) * g) * np.exp(-g * 170) * rng.uniform(0.2, 1) * np.exp(-i / SR * 7)
    return norm(edges(room(pan(body + knock, 0) + pan(r, 0.2) * rattle, rng, 0.5, 9, 0.22), 0.001, 0.15))


def scrape(dur=0.5, seed=11):
    """Panel-on-panel contact texture for a sideswipe. Mid band only: it sits above an existing boom."""
    rng = np.random.default_rng(seed)
    t = t_(dur)
    y = swept_noise(dur, lambda u: 1250 - 500 * u, 0.55, rng, 0.4)[: len(t)]
    g = np.interp(t, np.linspace(0, dur, 40), rng.uniform(0.35, 1, 40))
    e = np.minimum(1, t / 0.02) * np.exp(-t / dur * 3.2)
    return norm(edges(room(y * (g * e)[:, None], rng, 0.4, 10, 0.18), 0.002, 0.12))


CUES = {k: v for k, v in globals().items() if callable(v) and k in (
    "whoosh swell street cabin pass_by approach roll_to_stop footsteps stroller thud scrape".split())}
