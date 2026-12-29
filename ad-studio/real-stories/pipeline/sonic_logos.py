"""Three original Crash2Claim sonic logo options (A, B, C).

    python3 -m pipeline.sonic_logos [out_dir]

All are in C major, the key of both launch stories' music beds, so the mark
resolves the end of a story instead of clashing with it. Synthesised from
scratch: owned outright, nothing licensed.
"""
import os
import subprocess
import sys

import numpy as np

from .synth import SR, edges, filt, hz, norm, pan, room, swept_noise, t_

LUFS = -16.0


def _bell(m, dur, bright=1.0, decay=5.0):
    t = t_(dur)
    f = hz(m)
    y = np.sin(2 * np.pi * f * t + 1.1 * bright * np.exp(-t * 14) * np.sin(2 * np.pi * 3.0 * f * t))
    y = y * np.exp(-t * decay) + 0.16 * bright * np.sin(2 * np.pi * 2.0 * f * t) * np.exp(-t * decay * 1.7)
    return y * np.minimum(1, t / 0.002)


def _warm(m, dur, attack=0.012, decay=3.0):
    """Felt-mallet tone: rounded attack, a little wood, soft upper partials."""
    t = t_(dur)
    f = hz(m)
    y = sum(a * np.sin(2 * np.pi * f * k * t) * np.exp(-t * decay * (0.75 + 0.6 * k)) for k, a in ((1, 1), (2, 0.42), (3, 0.16), (4, 0.09)))
    y += 0.10 * np.sin(2 * np.pi * f * 1.004 * t) * np.exp(-t * decay)
    return y * np.minimum(1, t / attack) ** 1.5


def _put(buf, x, at, g=1.0):
    i = int(at * SR)
    x = x[: len(buf) - i]
    buf[i:i + len(x)] += x * g


def option_a():
    """Modern digital chime, subtle bass accent. 1.2 s."""
    d = 1.2
    y = np.zeros((int(d * SR), 2))
    for m, at, p, g in ((79, 0.00, -0.35, 0.75), (84, 0.10, 0.30, 0.85), (88, 0.20, 0.05, 1.0)):   # G5 C6 E6
        _put(y, pan(_bell(m, d - at, 0.8), p), at, g * 0.5)
    t = t_(0.8)
    bass = np.sin(2 * np.pi * (65.4 * t + 1.2 * (1 - np.exp(-t * 30)))) * np.exp(-t * 5.5)
    bass += 0.35 * np.sin(2 * np.pi * 130.8 * t) * np.exp(-t * 7) + 0.12 * np.sin(2 * np.pi * 261.6 * t) * np.exp(-t * 9)
    _put(y, pan(bass * np.minimum(1, t / 0.006), 0), 0.20, 0.36)
    return y, 21, 0.30


def option_b():
    """Warm, ascending two-note melody: G4 up to C5, over a soft C. 1.4 s."""
    d = 1.4
    y = np.zeros((int(d * SR), 2))
    _put(y, pan(_warm(67, 0.9, decay=3.6), -0.18), 0.00, 0.62)
    _put(y, pan(_warm(72, d - 0.30, decay=2.4), 0.15), 0.30, 0.85)
    t = t_(d - 0.30)
    for m, g, p in ((48, 0.30, 0), (55, 0.16, -0.4), (64, 0.17, 0.4)):   # C3 G3 E4 arrive with the second note
        _put(y, pan(np.sin(2 * np.pi * hz(m) * t) * (1 - np.exp(-t * 14)) * np.exp(-t * 2.0), p), 0.30, g)
        _put(y, pan(np.sin(4 * np.pi * hz(m) * t) * (1 - np.exp(-t * 14)) * np.exp(-t * 3.0), -p), 0.30, g * 0.3)
    return y, 22, 0.28


def option_c():
    """Cinematic air sweep, soft tonal resolution (Cadd9). 1.5 s."""
    d = 1.5
    rng = np.random.default_rng(23)
    n = int(d * SR)
    y = np.zeros((n, 2))
    u = t_(0.95) / 0.95
    air = swept_noise(0.95, lambda v: 320 * (3200 / 320) ** np.exp(-((v - 0.52) / 0.33) ** 2), 0.7, rng, 0.7)[: len(u)]
    e = np.where(u < 0.52, (u / 0.52) ** 2, np.exp(-(u - 0.52) * 7.5))
    _put(y, air * e[:, None], 0.0, 0.95)
    t = t_(d - 0.38)
    for m, g, p in ((48, 0.34, 0), (60, 0.30, -0.3), (67, 0.24, 0.3), (74, 0.17, -0.5), (76, 0.17, 0.5)):   # C3 C4 G4 D5 E5
        a = (1 - np.exp(-t * 11)) * np.exp(-t * 1.7)
        tone = np.sin(2 * np.pi * hz(m) * t) + 0.35 * np.sin(2 * np.pi * hz(m) * 1.003 * t) + 0.14 * np.sin(4 * np.pi * hz(m) * t)
        _put(y, pan(tone * a, p), 0.38, g * 0.75)
    return y, 23, 0.30


OPTIONS = {
    "A": ("digital-chime", option_a),
    "B": ("warm-two-note", option_b),
    "C": ("air-sweep", option_c),
}


def loudness(x):
    p = subprocess.run(["ffmpeg", "-hide_banner", "-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "-", "-af", "ebur128", "-f", "null", "-"],
                       input=np.tile(np.pad(x, ((0, 0), (0, 0))), (4, 1)).astype("<f4").tobytes(), capture_output=True)
    return float(p.stderr.decode().rsplit("I:", 1)[1].split("LUFS")[0])


def build(key):
    y, seed, wet = OPTIONS[key][1]()
    n = len(y)
    y = room(y, np.random.default_rng(seed), 0.9, 6.5, wet, 6500)[:n]
    y = filt(y, 45, "high")
    y = edges(y, 0.001, 0.32)                       # tail always closes inside the 1.5 s outro
    y *= 10 ** ((LUFS - loudness(y)) / 20)
    pk = np.abs(y).max()
    return y * min(1.0, 10 ** (-2 / 20) / pk)


def write(path, y, rate=None):
    fmt = ["-c:a", "pcm_s24le"] if path.endswith(".wav") else ["-c:a", "libmp3lame", "-b:a", "320k"]
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "-", *fmt, path],
                   input=y.astype("<f4").tobytes(), check=True)


if __name__ == "__main__":
    out = sys.argv[1] if len(sys.argv) > 1 else "output/sonic-logos"
    os.makedirs(out, exist_ok=True)
    for k, (name, _) in OPTIONS.items():
        y = build(k)
        for ext in ("wav", "mp3"):
            write(f"{out}/C2C_SonicLogo_{k}_{name}.{ext}", y)
        print(k, name, f"{len(y) / SR:.2f}s", f"peak {20 * np.log10(np.abs(y).max()):.1f} dBFS", f"{loudness(y):.1f} LUFS")
