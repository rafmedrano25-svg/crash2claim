"""One-command Ann Standard pipeline: render -> opening hook -> deliverables -> QA.

  python3 -m studio.shorts ads/<p>/<p>-*.json            # everything
  python3 -m studio.shorts ads/<p>/<p>-3-*.json --qa-only # re-run QA on existing files

For each config (must extend templates/ann-standard/standard.json):
  1. studio.render (engine 2)    -> output/<p>/shorts/<id>.mp4, -cover.png, -edl.json, -sheet.jpg
  2. studio.hooks --style impact  -> output/<p>/<P> Shorts/<P>_Short<n>_<Slug>.mp4 (+ cover PNG)
  2b. Social Cover V1 (studio.cover) -> output/thumbnails/social/<Name>/<P>_Short<n>_<Slug>.png
      from the config's "social_cover" (headline, accent, still time t in the source)
  3. QA (all must PASS before delivery):
       format   h264 1080x1920 @ cfg fps, AAC
       length   inside target_duration
       loudness integrated -14 +-0.5 LUFS, true peak <= -1.0 dBFS
       edges    no frame with black side edges (crop stayed inside frame_bounds)
       dialogue full transcript of the story part == the bites' approved text, in order
       cover    Social Cover V1 PNG exists for the short, all text inside the grid safe area
       sheet    1 fps contact sheet written for a visual check (captions in safe zone,
                framing, end card) - LOOK at it
Renders run in parallel (-j, default 4; each needs ~2 GB RAM).
"""
import argparse
import difflib
import json
import os
import re
import shutil
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor

import numpy as np

from . import common as C

STANDARD = "templates/ann-standard/standard.json"


def deliver_name(cfg):
    if cfg.get("_deliver_as"):
        return cfg["_deliver_as"]
    m = re.match(r"([a-z0-9]+)-(\d+)-(.+)", cfg["id"])
    p, n, slug = m.groups()
    return f"{p.capitalize()}_Short{n}_" + "_".join(w.capitalize() for w in slug.split("-"))


def paths(cfg):
    p = cfg["participant"]
    work = C.path("output", p, "shorts")
    final = C.path("output", p, f"{p.capitalize()} Shorts")
    return work, final, os.path.join(final, deliver_name(cfg) + ".mp4")


def build(ad):
    cfg = C.load_ad(os.path.abspath(ad))
    work, final, out = paths(cfg)
    os.makedirs(final, exist_ok=True)
    log = os.path.join(work, cfg["id"] + ".log")
    os.makedirs(work, exist_ok=True)
    with open(log, "w") as lf:
        subprocess.run([sys.executable, "-m", "studio.render", os.path.abspath(ad), "--out", work], check=True,
                       stdout=lf, stderr=subprocess.STDOUT, cwd=C.path())
        hk = cfg.get("opening_hook", {"style": "impact", "crf": 14, "sfx_db": 0.0})
        subprocess.run([sys.executable, "-m", "studio.hooks", os.path.join(work, cfg["id"] + ".mp4"),
                        "--style", hk["style"], "--out", out, "--crf", str(hk.get("crf", 14)),
                        "--sfx-db", str(hk.get("sfx_db", 0.0))], check=True,
                       stdout=lf, stderr=subprocess.STDOUT, cwd=C.path())
    shutil.copy(os.path.join(work, cfg["id"] + "-cover.png"), out[:-4] + "_cover.png")
    if cfg.get("social_cover"):
        social_cover(cfg)
    return ad


def _part(cfg):
    return C.load_json(C.path("participants", cfg["participant"], cfg.get("participant_file", "participant.json")))


def cover_name(part):
    """First name for the cover (shorts carry no name on screen, so fall back to the participant id)."""
    return part.get("cover_name") or part.get("on_screen_name") or part["id"].capitalize()


def cover_path(cfg):
    from . import cover
    return C.path(cover.OUT, cover_name(_part(cfg)), deliver_name(cfg) + ".png")


def social_cover(cfg):
    """Social Cover V1 for this short: a real frame of the participant's source at social_cover.t."""
    from . import cover
    part, sc = _part(cfg), cfg["social_cover"]
    im = cover.grab(part["source"], sc["t"])
    fb = part.get("frame_bounds")
    clip = [fb[0], 0, fb[1], im.height] if fb else None
    if clip:
        im = im.crop(tuple(clip))
    still = {"source": part["source"], "t": sc["t"], "clip": clip}
    for k in ("eye", "scale", "sharpen"):
        if k in sc:
            still[k] = sc[k]
    if "scale" not in still and "cover_scale" in part:
        still["scale"] = part["cover_scale"]
    if "sharpen" not in still and part.get("cover_sharpen"):
        still["sharpen"] = part["cover_sharpen"]
    entry = {"headline": sc["headline"], "accent": sc.get("accent", []), "still": still}
    return cover.render(entry, cover_name(part), cover_path(cfg), im=im)


def _probe(f):
    j = json.loads(subprocess.run(["ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", f],
                                  capture_output=True, text=True).stdout)
    v = next(s for s in j["streams"] if s["codec_type"] == "video")
    a = next(s for s in j["streams"] if s["codec_type"] == "audio")
    n, d = map(int, v["r_frame_rate"].split("/"))
    return v["codec_name"], v["width"], v["height"], n / d, a["codec_name"], float(j["format"]["duration"])


def _loud(f):
    e = subprocess.run(["ffmpeg", "-nostdin", "-i", f, "-af", "ebur128=peak=true", "-f", "null", "-"],
                       capture_output=True, text=True).stderr
    i = float(re.findall(r"I:\s+(-?[\d.]+) LUFS", e)[-1])
    pk = float(re.findall(r"Peak:\s+(-?[\d.]+) dBFS", e)[-1])
    return i, pk


def _edges(f):
    import cv2
    cap, bad = cv2.VideoCapture(f), 0
    while True:
        ok, fr = cap.read()
        if not ok:
            break
        bad += fr[:, [0, 1, 2, -3, -2, -1]].mean() < 6
    return int(bad)


def _words(s):
    return re.sub(r"[^a-z0-9' ]", " ", s.lower().replace("’", "'").replace("-", " ")).split()


def qa(ad):
    from .transcribe import load_audio, text_of
    cfg = C.load_ad(os.path.abspath(ad))
    work, final, out = paths(cfg)
    part = C.load_json(C.path("participants", cfg["participant"], cfg.get("participant_file", "participant.json")))
    edl = C.load_json(os.path.join(work, cfg["id"] + "-edl.json"))
    res, ok = {}, True
    vc, w, h, fps, ac, dur = _probe(out)
    res["format"] = (vc == "h264" and (w, h) == (1080, 1920) and abs(fps - cfg["fps"]) < 0.01 and ac == "aac",
                     f"{vc} {w}x{h} {fps:g}fps {ac}")
    lo, hi = cfg.get("target_duration", [30, 40])
    res["length"] = (lo <= dur <= hi, f"{dur:.2f}s (target {lo}-{hi})")
    i, pk = _loud(out)
    res["loudness"] = (abs(i + 14) <= 0.5 and pk <= -1.0, f"{i} LUFS, peak {pk} dBFS")
    bad = _edges(out)
    res["edges"] = (bad == 0, f"{bad} frames with black side edges")
    story_end = edl["end_card_at"]
    a = load_audio(out)[: int((story_end + 0.3) * 16000)]
    heard = text_of(a)
    want = " ".join(part["soundbites"][it["bite"]]["text"] for it in cfg["sequence"])
    sm = difflib.SequenceMatcher(a=_words(want), b=_words(heard))
    diffs = [(t, " ".join(sm.a[i1:i2]), " ".join(sm.b[j1:j2])) for t, i1, i2, j1, j2 in sm.get_opcodes() if t != "equal"]
    res["dialogue"] = (sm.ratio() >= 0.97, f"match {sm.ratio():.3f}; diffs (want -> heard): {diffs}")
    sheet = os.path.join(work, cfg["id"] + "-qa-sheet.jpg")
    subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", "-i", out, "-vf", "fps=1,scale=270:480,tile=8x5",
                    "-frames:v", "1", sheet], check=True)
    cp = cover_path(cfg)
    if cfg.get("social_cover"):
        rep = social_cover(cfg)
        res["cover"] = (rep["safe"] and rep["words_ok"], f"{cp} (headline {rep['words']} words, text ends y={rep['name_bottom']})")
    else:
        res["cover"] = (os.path.exists(cp), f"{cp} {'exists' if os.path.exists(cp) else 'MISSING: add social_cover to the config'}")
    res["sheet"] = (True, sheet + "  <- LOOK at it")
    for k, (good, msg) in res.items():
        ok &= good
        print(f"  {'PASS' if good else 'FAIL'} {k:9s} {msg}")
    print(f"  HEARD: {heard}")
    json.dump({k: {"pass": bool(g), "detail": m} for k, (g, m) in res.items()} | {"heard": heard},
              open(os.path.join(work, cfg["id"] + "-qa.json"), "w"), indent=1)
    return ok


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("ads", nargs="+")
    ap.add_argument("-j", type=int, default=4)
    ap.add_argument("--qa-only", action="store_true")
    args = ap.parse_args()
    for ad in args.ads:
        if "ann-standard/standard.json" not in C.load_json(ad).get("extends", ""):
            print(f"note: {ad} does not extend the Ann Standard directly (reference configs do this via ads/ann/_base.json)")
    if not args.qa_only:
        with ThreadPoolExecutor(args.j) as ex:
            for ad in ex.map(build, args.ads):
                print("built", ad)
    allok = True
    for ad in args.ads:
        print(f"QA {ad} -> {paths(C.load_ad(os.path.abspath(ad)))[2]}")
        allok &= qa(ad)
    print("\nALL PASS" if allok else "\nQA FAILED: fix before delivery")
    sys.exit(0 if allok else 1)


if __name__ == "__main__":
    main()
