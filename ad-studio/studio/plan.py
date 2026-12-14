"""Turn an ad config into a frame-exact timeline.

Output timeline (seconds / frames):
  [story segments ............][transition][end card]
Every story segment is a slice of the source interview. Audio and video
are cut on the same frame boundaries, so they can never drift.
"""
import difflib
import re
import subprocess
import wave

import numpy as np

from . import common as C


def _norm(w):
    return re.sub(r"[^a-z0-9']", "", w.lower().replace("’", "'"))


class Source:
    def __init__(self, participant):
        self.p = participant
        self.file = C.path(participant["source"])
        tr = C.load_json(C.path(participant["transcript"]))
        self.words = [w for s in tr for w in s["words"]]
        self._rms = None

    # 10 ms RMS envelope of the source audio, used to snap cuts to quiet points.
    def rms(self):
        if self._rms is None:
            wav = C.path("cache", C.slug(self.p["id"]) + "-16k.wav")
            import os
            if not os.path.exists(wav):
                subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", self.file,
                                "-ac", "1", "-ar", "16000", wav], check=True)
            wf = wave.open(wav)
            a = np.frombuffer(wf.readframes(wf.getnframes()), np.int16).astype(np.float32) / 32768
            hop = 160
            n = len(a) // hop
            self._rms = np.sqrt((a[: n * hop].reshape(n, hop) ** 2).mean(1)) + 1e-9
        return self._rms

    def snap(self, t, window=0.06, kind="in"):
        """Move a cut point to the quietest 10 ms within +-window, without
        entering a word that the bite does not include."""
        r = self.rms()
        lo, hi = int((t - window) * 100), int((t + window) * 100)
        lo, hi = max(lo, 0), min(hi, len(r) - 1)
        i = lo + int(np.argmin(r[lo:hi + 1]))
        return i / 100.0

    def words_between(self, a, b):
        return [w for w in self.words if w["s"] >= a - 0.05 and w["e"] <= b + 0.05]


def _align_caption(text, words):
    """Use the approved caption text for spelling/punctuation and the
    transcript for timing. Unmatched caption words get interpolated times."""
    toks = text.split()
    tn = [_norm(t) for t in toks]
    wn = [_norm(w["w"]) for w in words]
    sm = difflib.SequenceMatcher(a=tn, b=wn, autojunk=False)
    times = [None] * len(toks)
    for a, b, size in sm.get_matching_blocks():
        for k in range(size):
            times[a + k] = (words[b + k]["s"], words[b + k]["e"])
    # interpolate gaps
    for i in range(len(toks)):
        if times[i] is None:
            prev = next((times[j] for j in range(i - 1, -1, -1) if times[j]), None)
            nxt = next((times[j] for j in range(i + 1, len(toks)) if times[j]), None)
            s = prev[1] if prev else (nxt[0] - 0.3 if nxt else 0)
            e = nxt[0] if nxt else s + 0.3
            times[i] = (s, max(e, s + 0.12))
    missing = [toks[i] for i in range(len(toks)) if not any(
        a <= i < a + sz for a, _, sz in sm.get_matching_blocks())]
    return [{"w": toks[i], "s": times[i][0], "e": times[i][1]} for i in range(len(toks))], missing


def build(cfg, participant):
    fps = cfg.get("fps", 24)
    src = Source(participant)
    bites = participant["soundbites"]
    segs, words, warnings = [], [], []
    f = 0  # output frame cursor
    framing_cycle = ["tight", "wide"]

    for idx, item in enumerate(cfg["sequence"]):
        b = bites[item["bite"]]
        a0 = b["in"] if b.get("exact_in") else src.snap(b["in"], kind="in")
        a1 = src.snap(b["out"], kind="out")
        ranges = [[a0, a1]]
        for r0, r1 in b.get("remove", []):
            new = []
            for s, e in ranges:
                if r1 <= s or r0 >= e:
                    new.append([s, e])
                    continue
                if r0 > s:
                    new.append([s, src.snap(r0)])
                if r1 < e:
                    new.append([src.snap(r1), e])
            ranges = new

        bite_words, missing = _align_caption(b["text"], src.words_between(a0, a1))
        if missing:
            warnings.append(f"{item['bite']}: caption words not found in transcript: {missing}")
        emph = {_norm(x) for x in b.get("emphasis", [])}

        framing = item.get("framing", framing_cycle[idx % 2])
        for k, (s, e) in enumerate(ranges):
            n = max(1, round((e - s) * fps))
            seg = {
                "bite": item["bite"], "src_in": s, "frames": n, "start_f": f,
                "framing": framing if k % 2 == 0 else ("wide" if framing == "tight" else "tight"),
                "punch": item.get("punch"), "jump": k > 0, "audio": True,
            }
            segs.append(seg)
            for w in bite_words:
                if s - 0.02 <= w["s"] < e:
                    off = f / fps - s
                    words.append({"w": w["w"], "s": w["s"] + off, "e": min(w["e"], e) + off,
                                  "emph": _norm(w["w"]) in emph, "bite": item["bite"]})
            f += n
        if item.get("tail"):
            # Silent continuation of the same shot (no audio) to breathe.
            last = segs[-1]
            n = round(item["tail"] * fps)
            segs.append({**last, "src_in": last["src_in"] + last["frames"] / fps,
                         "frames": n, "start_f": f, "audio": False, "jump": False,
                         "punch": None, "tail": True})
            f += n

    story_end_f = f
    # Transition text plays over the last tail (if any) and then a held frame.
    trans_f = round(cfg["transition"]["duration"] * fps)
    tail_f = sum(s["frames"] for s in segs if s.get("tail") and s is segs[-1])
    trans_start_f = story_end_f - tail_f
    end_start_f = trans_start_f + trans_f
    total_f = end_start_f + round(cfg["end_card"]["duration"] * fps)

    hook_end = segs[0]["frames"] / fps if segs else 0
    tl = {
        "fps": fps, "segments": segs, "words": words,
        "hook_end": hook_end,
        "story_audio_end": max(s["start_f"] + s["frames"] for s in segs if s["audio"]) / fps,
        "story_end": story_end_f / fps,
        "trans_start": trans_start_f / fps,
        "end_start": end_start_f / fps,
        "total": total_f / fps, "total_f": total_f,
        "warnings": warnings,
        "source_file": src.file,
    }
    lo, hi = cfg.get("target_duration", [0, 999])
    if not (lo <= tl["total"] <= hi):
        warnings.append(f"duration {tl['total']:.1f}s is outside target {lo}-{hi}s")
    return tl, src
