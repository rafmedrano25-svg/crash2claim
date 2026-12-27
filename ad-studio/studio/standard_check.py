"""Guard for "Crash2Claim V2 Impact — Ann Standard".

  python3 -m studio.standard_check                     # engine + standard intact?
  python3 -m studio.standard_check ads/<p>/<p>-*.json  # also lint new short configs
  python3 -m studio.standard_check --relock            # ONLY after the user approves a style change

Checks:
  1. engine.lock.json: sha256 of every engine file that shapes the look/sound. Any change = the
     style may have drifted -> needs the user's approval, then --relock.
  2. standard.json still equals the style of Ann's four approved reference renders
     (templates/ann-standard/reference/*.resolved.json).
  3. Each config given: extends standard.json, overrides no locked key, and keeps framing,
     punches, transitions, music and holds inside the approved ranges.
"""
import glob
import hashlib
import json
import os
import sys

from . import common as C

T = "templates/ann-standard"
ENGINE = ["audio.py", "common.py", "compose.py", "endcards.py", "hooks.py", "music.py", "overlay.py",
          "plan.py", "render.py", "timeline.py", "video.py", "strip_source.py", "shorts.py", "bites.py",
          "transcribe.py", "cover.py"]
LOCKED = ["engine", "fps", "target_duration", "captions", "caption_y", "geo_overlay", "brand", "layout",
          "voice", "grade", "sfx", "end_card", "opening_hook"]
MUSIC_FREE = {"style", "bpm", "start", "level_db"}          # chosen per story mood, within RANGES
RANGES = {
    "music.style": {"keys", "pulse"},
    "music.bpm": (76, 92), "music.start": (5.0, 6.0), "music.level_db": (-13, -12),
    "frame.zoom": (1.0, 1.17), "punch.zoom": (1.05, 1.23), "face_x": (0.44, 0.56),
    "hold": (0.0, 0.3), "l": (0.0, 0.4),
    "in": {"cut", "whip_left", "whip_right", "zoom", "flash"},
    "bites": (3, 8),
}


def _sha(p):
    return hashlib.sha256(open(p, "rb").read()).hexdigest()


def lock_path():
    return C.path(T, "engine.lock.json")


def check_engine():
    lock = C.load_json(lock_path())
    bad = [f for f in ENGINE if _sha(C.path("studio", f)) != lock["files"].get(f)]
    for f in bad:
        print(f"  CHANGED  studio/{f}  (approved at {lock['commit']})")
    return not bad


def check_standard():
    std = C.load_json(C.path(T, "standard.json"))
    ok = True
    for ref in sorted(glob.glob(C.path(T, "reference", "*.resolved.json"))):
        r = C.load_json(ref)
        for k in LOCKED:
            if k == "opening_hook":
                continue                                     # applied by studio.shorts, not in v1 configs
            if r.get(k) != std.get(k):
                ok = False
                print(f"  {os.path.basename(ref)}: '{k}' differs from standard.json")
        for k in set(std["music"]) - MUSIC_FREE:
            if r["music"].get(k) != std["music"][k]:
                ok = False
                print(f"  {os.path.basename(ref)}: music.{k} differs from standard.json")
    return ok


def _in(v, rng):
    return v in rng if isinstance(rng, set) else rng[0] - 1e-9 <= v <= rng[1] + 1e-9


def lint(ad):
    raw = C.load_json(ad)
    cfg = C.load_ad(os.path.abspath(ad))
    errs, notes = [], []
    reference = os.path.abspath(ad).startswith(C.path("ads", "ann") + os.sep)
    if reference:
        raw = {k: v for k, v in raw.items() if k not in LOCKED}     # Ann's originals extend ads/ann/_base.json
    elif "ann-standard/standard.json" not in raw.get("extends", ""):
        errs.append("does not extend templates/ann-standard/standard.json")
    for k in LOCKED:
        if k in raw:
            errs.append(f"overrides locked key '{k}'")
    std_music = C.load_json(C.path(T, "standard.json"))["music"]
    for k, v in raw.get("music", {}).items():
        if k not in MUSIC_FREE and v != std_music.get(k):
            errs.append(f"overrides locked music.{k}")
        elif f"music.{k}" in RANGES and not _in(v, RANGES[f"music.{k}"]):
            errs.append(f"music.{k}={v} outside {RANGES['music.' + k]}")
    seq = cfg["sequence"]
    if not _in(len(seq), RANGES["bites"]):
        errs.append(f"{len(seq)} bites (approved 3-8)")
    if seq and seq[0].get("in", "cut") != "cut":
        errs.append("first bite must open on a hard cut (the impact hook is the opener)")
    if seq and not seq[0].get("punches"):
        errs.append("hook bite needs a punch-in on its key word")
    for i, it in enumerate(seq):
        for z in it.get("frame", {}).get("zoom", []):
            if not _in(z, RANGES["frame.zoom"]):
                errs.append(f"{it['bite']}: frame zoom {z} outside {RANGES['frame.zoom']}")
        for p in it.get("punches", []):
            if not _in(p["zoom"], RANGES["punch.zoom"]):
                errs.append(f"{it['bite']}: punch {p['zoom']} outside {RANGES['punch.zoom']}")
            if p["word"] != p["word"].strip(".,!?").lower():
                (notes if reference else errs).append(f"{it['bite']}: punch word '{p['word']}' must be lowercase, no punctuation")
        fx = it.get("frame", {}).get("face_x")
        if fx is not None and not _in(fx, RANGES["face_x"]):
            errs.append(f"{it['bite']}: face_x {fx} outside {RANGES['face_x']}")
        if not _in(it.get("in", "cut"), RANGES["in"]):
            errs.append(f"{it['bite']}: transition '{it['in']}' not in the standard set")
        for k in ("hold", "l"):
            if not _in(it.get(k, 0.0), RANGES[k]):
                errs.append(f"{it['bite']}: {k} {it[k]} outside {RANGES[k]}")
        if it.get("j"):
            errs.append(f"{it['bite']}: J-cuts are not part of the standard")
    n_tr = sum(1 for it in seq if it.get("in", "cut") != "cut")
    if not 2 <= n_tr <= 4:
        errs.append(f"{n_tr} transitions (approved: 2-4 per short, first one whip_left on bite 2)")
    if len(seq) > 1 and seq[1].get("in") != "whip_left":
        errs.append("bite 2 must enter with whip_left")
    sc = raw.get("social_cover")
    if not reference:
        if not sc:
            errs.append("missing social_cover (Social Cover V1: headline, accent, still time t)")
        else:
            w = len(" ".join(sc.get("headline", [])).split())
            if not 3 <= w <= 8:
                errs.append(f"social_cover headline has {w} words (approved 3-8)")
            if not 2 <= len(sc.get("headline", [])) <= 3:
                errs.append("social_cover headline must be 2-3 lines")
            if any(a not in sc.get("headline", []) for a in sc.get("accent", [])):
                errs.append("social_cover accent must name whole headline lines")
            if "t" not in sc:
                errs.append("social_cover needs the still time t (seconds in the participant source)")
    part = C.load_json(C.path("participants", cfg["participant"], cfg.get("participant_file", "participant.json")))
    for it in seq:
        b = part["soundbites"].get(it["bite"])
        if b is None:
            errs.append(f"unknown bite {it['bite']}")
        elif not (b.get("exact_in") and b.get("exact_out")):
            errs.append(f"{it['bite']}: verified bites must be exact_in/exact_out")
    print(f"  {'PASS' if not errs else 'FAIL'} {ad}")
    for e in errs:
        print(f"       - {e}")
    for n in notes:
        print(f"       note (approved reference, left as rendered): {n} -> this punch did not fire")
    return not errs


def main():
    args = sys.argv[1:]
    if args == ["--relock"]:
        import subprocess
        commit = subprocess.run(["git", "rev-parse", "--short", "HEAD"], capture_output=True, text=True,
                                cwd=C.path()).stdout.strip()
        json.dump({"standard": "Crash2Claim V2 Impact — Ann Standard", "commit": commit,
                   "files": {f: _sha(C.path("studio", f)) for f in ENGINE}},
                  open(lock_path(), "w"), indent=1, ensure_ascii=False)
        print("relocked at", commit)
        return
    print("engine lock:")
    e = check_engine()
    print("  PASS" if e else "  FAIL: engine changed since the standard was approved")
    print("standard.json vs Ann reference renders:")
    s = check_standard()
    print("  PASS" if s else "  FAIL")
    ok = e and s
    if args:
        print("configs:")
        ok &= all([lint(a) for a in args])
    sys.exit(0 if ok else 1)


if __name__ == "__main__":
    main()
