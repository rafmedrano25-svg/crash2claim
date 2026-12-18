"""Precise dialogue trimming for the Ann Standard (step 4).

  python3 -m studio.bites words    participants/<p>/shorts.json 55.0 63.0
        transcript words (with Whisper times) in a range
  python3 -m studio.bites envelope participants/<p>/shorts.json 55.2 56.0
        20 ms RMS levels (dB) of the ORIGINAL source: cut in the dips between words
  python3 -m studio.bites verify   participants/<p>/shorts.json [bite ...]
        transcribe every bite ON ITS OWN, exactly as it will be cut, and compare with its text

How the Ann shorts were trimmed:
  * Whisper times are only a starting point. Put each in/out in the lowest local dip of the
    10-20 ms envelope between words (the approved edit has a constant noise floor, so a dip is
    a relative low, often -30..-60 dB, not true silence).
  * verify fades 12 ms at each end and pads 0.5 s of silence, so a word fragment at a cut
    shows up as an extra/missing word in HEAR. Fix until HEAR == WANT (ignoring case/punctuation
    and fillers Whisper drops). A leading "that"/"and"/"so" means the cut is a word too early/late.
  * Then mark the bite exact_in/exact_out so the engine's +-60 ms snap cannot move it.
  * Finally transcribe the whole rendered short (studio.shorts does this): words that leak
    across a joint (e.g. "so" after "myself") only show up there.
"""
import re
import sys

import numpy as np

from . import common as C
from .transcribe import load_audio, text_of

SR = 16000


def _norm(s):
    return re.sub(r"[^a-z0-9' ]", "", s.lower().replace("’", "'")).split()


def _src(p):
    return C.path(p.get("source_original") or p["source"])


def main():
    cmd, pfile, *rest = sys.argv[1:]
    p = C.load_json(C.path(pfile) if not pfile.startswith("/") else pfile)
    if cmd == "words":
        a, b = map(float, rest)
        tr = C.load_json(C.path(p["transcript"]))
        for w in (w for s in tr for w in s["words"] if a <= w["s"] <= b):
            print(f"{w['s']:8.2f} {w['e']:8.2f} {w['w']}")
        return
    audio = load_audio(_src(p))
    if cmd == "envelope":
        a, b = map(float, rest)
        hop = SR // 100
        for i in range(int(a * 100), int(b * 100), 2):
            x = audio[i * hop:(i + 2) * hop]
            print(f"{i / 100:.2f}:{20 * np.log10(np.sqrt((x ** 2).mean()) + 1e-9):.0f}", end=" ")
        print()
        return
    if cmd == "verify":
        names = rest or list(p["soundbites"])
        bad = 0
        for k in names:
            b = p["soundbites"][k]
            x = audio[int(b["in"] * SR):int(b["out"] * SR)].copy()
            f = int(0.012 * SR)
            x[:f] *= np.linspace(0, 1, f)
            x[-f:] *= np.linspace(1, 0, f)
            pad = np.zeros(SR // 2, np.float32)
            heard = text_of(np.concatenate([pad, x, pad]))
            ok = _norm(heard) == _norm(b["text"])
            bad += not ok
            print(f"{'OK  ' if ok else 'DIFF'} {k} [{b['in']:.2f}, {b['out']:.2f}]\n   WANT: {b['text']}\n   HEAR: {heard}")
        print(f"\n{len(names) - bad}/{len(names)} match exactly. Review every DIFF by ear/envelope before rendering.")
        return
    sys.exit(f"unknown command {cmd}")


if __name__ == "__main__":
    main()
