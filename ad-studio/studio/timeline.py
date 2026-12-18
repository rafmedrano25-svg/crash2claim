"""v2 timeline: separate picture and voice tracks.

Sequence item (all keys optional except "bite"):
  {
    "bite": "slammed",
    "frame":  {"zoom": [1.0, 1.04], "face_x": 0.5},   # framing; zoom eases z0 -> z1
    "jump":   {"zoom": [1.15, 1.17], "face_x": 0.42},  # framing after an internal pause cut
    "punches": [{"word": "slammed", "zoom": 1.18, "face_x": 0.5, "ease": 0.0}],
    "in": "cut" | "whip_left" | "whip_right" | "zoom" | "dip" | "push" | "flash",
    "j": 0.0,      # J-cut: voice starts this many s before the picture (over the previous shot's silent tail)
    "l": 0.0,      # L-cut: voice keeps going this many s over whatever comes next (e.g. the end card)
    "hold": 0.0    # silent beat: picture keeps running this many s after the line ends
  }
"""
from . import common as C
from .plan import Source, _align_caption, _norm


def build(cfg, participant):
    fps = cfg.get("fps", 24)
    src = Source(participant)
    bites = participant["soundbites"]
    pic, aud, words, warnings = [], [], [], []
    f = 0

    for idx, item in enumerate(cfg["sequence"]):
        b = bites[item["bite"]]
        a0 = b["in"] if b.get("exact_in") else src.snap(b["in"])
        a1 = b["out"] if b.get("exact_out") else src.snap(b["out"])
        ranges = [[a0, a1]]
        for r0, r1 in b.get("remove", []):
            new = []
            for s, e in ranges:
                if r1 <= s or r0 >= e:
                    new.append([s, e])
                    continue
                if r0 > s:
                    new.append([s, r0])
                if r1 < e:
                    new.append([r1, e])
            ranges = new
        bw, missing = _align_caption(b["text"], src.words_between(a0, a1))
        if missing:
            warnings.append(f"{item['bite']}: caption words not matched in transcript: {missing}")
        emph = {_norm(x) for x in b.get("emphasis", [])}

        j = item.get("j", 0.0)
        l = item.get("l", 0.0)
        hold = item.get("hold", 0.0)
        frame = item.get("frame", {})
        jump = item.get("jump", {"zoom": [z * 1.12 for z in frame.get("zoom", [1.0, 1.03])],
                                  "face_x": frame.get("face_x", 0.5)})

        for k, (s, e) in enumerate(ranges):
            n_a = round((e - s) * fps)                   # audio frames of this range
            first, last = k == 0, k == len(ranges) - 1
            jf = round(j * fps) if first else 0
            lf = round(l * fps) if last else 0
            v_src = s + jf / fps                          # picture skips what the J-cut covers
            n_v = max(1, n_a - jf - lf)
            aud.append({"src_in": s, "a_dur": n_a / fps, "a_at": (f - jf) / fps, "frames": n_a,
                        "start_f": f - jf, "audio": True, "bite": item["bite"]})
            pic.append({"kind": "clip", "bite": item["bite"], "src_in": v_src, "frames": n_v, "start_f": f,
                        "frame": frame if k % 2 == 0 else jump, "punches": item.get("punches", []),
                        "in": item.get("in", "cut") if first else item.get("jump_in", "cut"),
                        "first_of_bite": first})
            off = (f - jf) / fps - s
            for w in bw:
                if s - 0.02 <= w["s"] < e:
                    words.append({"w": w["w"], "s": w["s"] + off, "e": min(w["e"], e) + off,
                                  "emph": _norm(w["w"]) in emph, "bite": item["bite"]})
            f += n_v
        if hold:
            last = pic[-1]
            n = round(hold * fps)
            pic.append({**last, "src_in": last["src_in"] + last["frames"] / fps, "frames": n,
                        "start_f": f, "in": "cut", "hold": True, "first_of_bite": False})
            f += n

    end_start_f = f
    end_f = round(cfg["end_card"]["duration"] * fps)
    total_f = end_start_f + end_f
    voice_end = max(a["a_at"] + a["a_dur"] for a in aud)
    tl = {
        "fps": fps, "segments": aud, "pic": pic, "words": words,
        "hook_end": pic[0]["frames"] / fps,
        "story_audio_end": voice_end, "story_end": end_start_f / fps,
        "trans_start": end_start_f / fps, "end_start": end_start_f / fps,
        "total": total_f / fps, "total_f": total_f, "warnings": warnings,
        "source_file": src.file,
    }
    lo, hi = cfg.get("target_duration", [0, 999])
    if not (lo <= tl["total"] <= hi):
        warnings.append(f"duration {tl['total']:.1f}s is outside target {lo}-{hi}s")
    return tl, src
