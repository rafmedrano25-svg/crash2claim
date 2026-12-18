"""Render an ad.

    python3 -m studio.render ads/nm-max-a.json
    python3 -m studio.render ads/nm-max-a.json --state "Arizona"
    python3 -m studio.render ads/nm-max-a.json --states "Arizona,Texas,Nevada"
    python3 -m studio.render ads/nm-max-a.json --cover-only

Writes output/<ad-id>-<state>.mp4, a cover PNG, a QA contact sheet and an
edit decision list (EDL) with the source timestamps used.
"""
import argparse
import json
import os
import subprocess
import sys
import time

import cv2
import numpy as np
from PIL import Image

from . import audio, common as C, plan, video
from .overlay import Overlay, place, text_img, wordmark, with_shadow, pin_icon, pill


def navy_bg():
    yy, xx = np.mgrid[0:C.H, 0:C.W].astype(np.float32)
    r = np.sqrt(((xx - C.W * 0.5) / C.W) ** 2 + ((yy - C.H * 0.38) / C.H) ** 2)
    k = np.clip(1 - r * 1.6, 0, 1)[..., None]
    bg = np.array(C.NAVY, np.float32) * (1 - k) + np.array(C.NAVY_2, np.float32) * k
    return bg


def glow(t):
    """Slow-moving soft orange glow for the end card (cheap: computed small)."""
    h, w = C.H // 8, C.W // 8
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    cx = w * (0.85 + 0.05 * np.sin(t * 0.9))
    cy = h * (0.95 - 0.04 * t)
    g = np.exp(-(((xx - cx) / (w * 0.55)) ** 2 + ((yy - cy) / (h * 0.30)) ** 2))
    g2 = np.exp(-(((xx - w * 0.1) / (w * 0.45)) ** 2 + ((yy - h * 0.08) / (h * 0.2)) ** 2)) * 0.5
    g = cv2.resize((g + g2).astype(np.float32), (C.W, C.H), interpolation=cv2.INTER_CUBIC)
    return g[..., None] * np.array(C.ORANGE, np.float32) * 0.22


def light_leak(t, t0, dur=0.5):
    p = (t - t0) / dur
    if not (0 <= p <= 1):
        return None
    h, w = C.H // 8, C.W // 8
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    cx = w * (-0.3 + 1.6 * p)
    g = np.exp(-(((xx - cx) / (w * 0.35)) ** 2 + ((yy - h * 0.35) / (h * 0.6)) ** 2))
    g = cv2.resize(g, (C.W, C.H), interpolation=cv2.INTER_CUBIC)
    a = np.sin(np.pi * p) * 0.42
    return g[..., None] * np.array([255, 140, 80], np.float32) * a


def vgrad(y0, y1, a0, a1):
    y = np.arange(C.H, dtype=np.float32)
    k = np.clip((y - y0) / (y1 - y0), 0, 1)
    return (a0 + (a1 - a0) * k)[:, None, None]


class Compositor:
    def __init__(self, cfg, tl, participant):
        self.cfg, self.tl, self.p = cfg, tl, participant
        self.ov = Overlay(cfg, tl, participant)
        self.grade = video.Grader()
        self.bg = navy_bg()
        self.top_scrim = np.maximum(vgrad(0, 900, 0.62, 0.0), 0)
        self.bot_scrim = np.maximum(vgrad(880, 1500, 0.0, 0.55), 0)
        rng = np.random.default_rng(5)
        self.grain = [cv2.resize(rng.normal(0, 3.0, (C.H // 2, C.W // 2)).astype(np.float32), (C.W, C.H))[..., None]
                      for _ in range(4)]
        for s in tl["segments"]:
            s["center"] = video.face_center(tl["source_file"], s["src_in"], s["frames"] / tl["fps"])

    def frames(self):
        tl, fps = self.tl, self.tl["fps"]
        segs = tl["segments"]
        story_end_f = round(tl["story_end"] * fps)
        end_f = round(tl["end_start"] * fps)
        swipe = 0.42
        reader, cur, last_raw, last_seg = None, -1, None, None
        for f in range(tl["total_f"]):
            t = f / fps
            base = None
            if f < story_end_f:
                si = max(i for i, s in enumerate(segs) if s["start_f"] <= f)
                if si != cur:
                    if reader:
                        reader.close()
                    s = segs[si]
                    reader = video.SegmentReader(tl["source_file"], s["src_in"], s["frames"])
                    cur = si
                seg = segs[si]
                raw = reader.read()
                last_raw, last_seg = raw, seg
                z, dx, dy = video.zoom_for(seg, (f - seg["start_f"]) / fps, tl["words"], fps)
                base = video.crop_frame(raw, seg["center"], z, dx, dy)
            elif t < tl["end_start"] + swipe / 2 and last_raw is not None:
                # hold the last frame with a continuing slow push
                held = dict(last_seg, hold=True)
                lt = (f - last_seg["start_f"]) / fps
                z, dx, dy = video.zoom_for(held, lt, tl["words"], fps)
                z *= 1 + 0.02 * (t - tl["story_end"])
                base = video.crop_frame(last_raw, last_seg["center"], z, dx, dy)
            if base is not None:
                img = self.grade(base, f).astype(np.float32)
                # transition: progressive blur + darken
                if t >= tl["trans_start"]:
                    k = C.ease_in_out_cubic(C.prog(t, tl["trans_start"], 0.9))
                    if k > 0.01:
                        img = cv2.GaussianBlur(img, (0, 0), 0.5 + 16 * k)
                        img *= 1 - 0.55 * k
                # scrims for legibility
                hook_a = 1 - C.prog(t, tl["hook_end"] - 0.2, 0.4)
                if hook_a > 0:
                    img *= 1 - self.top_scrim * hook_a
                cap_a = 1 - C.prog(t, tl["story_audio_end"] + 0.2, 0.4)
                if cap_a > 0:
                    img *= 1 - self.bot_scrim * cap_a
                tag_a = C.prog(t, tl["hook_end"], 0.3) * (1 - C.prog(t, tl["trans_start"], 0.3))
                if tag_a > 0:
                    img *= 1 - np.maximum(vgrad(0, 520, 0.42, 0.0), 0) * tag_a
                for tl0 in (tl["hook_end"] - 0.18,):
                    lk = light_leak(t, tl0, 0.55)
                    if lk is not None:
                        img = 255 - (255 - img) * (1 - lk / 255)  # screen blend
            end_img = None
            if t >= tl["end_start"] - swipe / 2:
                te = t - tl["end_start"]
                end_img = self.bg + glow(max(te, 0)) + self.grain[f % 4]
            if base is not None and end_img is not None:
                # diagonal orange swipe from bottom to top
                p = C.ease_in_out_cubic(C.prog(t, tl["end_start"] - swipe / 2, swipe))
                yb = C.lerp(C.H + 260, -420, p)
                xx = np.arange(C.W, dtype=np.float32)[None, :]
                yy = np.arange(C.H, dtype=np.float32)[:, None]
                edge = yb + (xx - C.W / 2) * 0.32
                new = (yy > edge + 110)[..., None]
                band = ((yy > edge) & (yy <= edge + 110))[..., None]
                img = np.where(new, end_img, np.where(band, np.array(C.ORANGE, np.float32), img))
            elif end_img is not None:
                img = end_img
            img = np.clip(img, 0, 255).astype(np.uint8)
            ov = self.ov.frame(t)
            frame = Image.fromarray(img, "RGB").convert("RGBA")
            frame.alpha_composite(ov)
            yield np.asarray(frame.convert("RGB"))
        if reader:
            reader.close()


def render(cfg, participant, out_base, args):
    tl, src = plan.build(cfg, participant)
    for w in tl["warnings"]:
        print("WARNING:", w)
    print(f"timeline: {tl['total']:.2f}s, hook {tl['hook_end']:.2f}s, story audio ends {tl['story_audio_end']:.2f}s, "
          f"end card at {tl['end_start']:.2f}s")
    write_edl(cfg, tl, out_base + "-edl.json")
    if args.cover_only:
        cover(cfg, tl, participant, out_base + "-cover.png")
        return
    wav = out_base + "-mix.wav"
    t0 = time.time()
    audio.mix(tl, cfg, wav)
    print(f"audio mixed in {time.time() - t0:.0f}s")
    comp = Compositor(cfg, tl, participant)
    mp4 = out_base + ".mp4"
    enc = subprocess.Popen([
        "ffmpeg", "-v", "error", "-y",
        "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{C.W}x{C.H}", "-r", str(tl["fps"]), "-i", "-",
        "-i", wav,
        "-map", "0:v", "-map", "1:a",
        "-c:v", "libx264", "-preset", "slow", "-crf", "18", "-maxrate", "12M", "-bufsize", "24M", "-profile:v", "high", "-level", "4.2",
        "-pix_fmt", "yuv420p", "-g", str(tl["fps"] * 2), "-bf", "2",
        "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709",
        "-c:a", "aac", "-b:a", "256k", "-ar", "48000", "-ac", "2",
        "-shortest", "-movflags", "+faststart", mp4], stdin=subprocess.PIPE)
    t0 = time.time()
    sheet = []
    for i, fr in enumerate(comp.frames()):
        enc.stdin.write(fr.tobytes())
        if i % tl["fps"] == 0:
            sheet.append(Image.fromarray(fr).resize((270, 480)))
        if i % 48 == 0:
            print(f"  frame {i}/{tl['total_f']}  {time.time() - t0:.0f}s", flush=True)
    enc.stdin.close()
    enc.wait()
    os.remove(wav.replace(".wav", "-pre.wav"))
    contact_sheet(sheet, out_base + "-sheet.jpg")
    cover(cfg, tl, participant, out_base + "-cover.png")
    print("wrote", mp4)


def contact_sheet(frames, p, cols=8):
    rows = (len(frames) + cols - 1) // cols
    sh = Image.new("RGB", (cols * 270, rows * 480), (30, 30, 30))
    for i, f in enumerate(frames):
        sh.paste(f, ((i % cols) * 270, (i // cols) * 480))
    sh.save(p, quality=85)


def cover(cfg, tl, participant, p):
    """Cover / thumbnail: a real frame of the speaker + the hook, no clutter."""
    cv = cfg.get("cover", {})
    seg = dict(tl["segments"][0])
    t_src = cv.get("source_time", seg["src_in"] + 0.5)
    seg["center"] = video.face_center(tl["source_file"], t_src, 0.4, samples=3)
    r = video.SegmentReader(tl["source_file"], t_src, 1)
    raw = r.read()
    r.close()
    base = video.crop_frame(raw, seg["center"], cv.get("zoom", 1.0))
    img = video.Grader()(base, 0).astype(np.float32)
    img *= 1 - np.maximum(vgrad(0, 980, 0.7, 0.0), 0)
    img *= 1 - np.maximum(vgrad(1050, 1920, 0.0, 0.7), 0)
    im = Image.fromarray(np.clip(img, 0, 255).astype(np.uint8)).convert("RGBA")
    ov = Overlay(cfg, tl, participant)
    canvas = Image.new("RGBA", (C.W, C.H), (0, 0, 0, 0))
    ov.hook(canvas, min(1.6, tl["hook_end"] - 0.4))
    # play glyph + "a real driver's story" under the speaker
    label = cfg["story_tag"]["text"]
    li = text_img(label, 30, 800, C.WHITE, tracking=0.1)
    place(canvas, with_shadow(li, 10, 0.7), C.W / 2, 1440)
    ring = pill(132, 132, C.ORANGE)
    place(canvas, with_shadow(ring, 20, 0.5), C.W / 2, 1300)
    tri = Image.new("RGBA", (132, 132), (0, 0, 0, 0))
    from PIL import ImageDraw
    ImageDraw.Draw(tri).polygon([(54, 40), (54, 92), (98, 66)], fill=(255, 255, 255, 255))
    place(canvas, tri, C.W / 2 + 2, 1300)
    place(canvas, with_shadow(wordmark(52), 8, 0.6), C.W / 2, 1530)
    im.alpha_composite(canvas)
    im.convert("RGB").save(p)


def write_edl(cfg, tl, p):
    fps = tl["fps"]
    rows = []
    for s in tl["segments"]:
        a, b = s["src_in"], s["src_in"] + s["frames"] / fps
        rows.append({
            "bite": s["bite"], "audio": s["audio"],
            "source_in": f"{int(a // 60)}:{a % 60:06.3f}", "source_out": f"{int(b // 60)}:{b % 60:06.3f}",
            "ad_in": round(s["start_f"] / fps, 3), "ad_out": round((s["start_f"] + s["frames"]) / fps, 3),
            "framing": s["framing"],
        })
    caps = [{"t": round(w["s"], 2), "w": w["w"]} for w in tl["words"]]
    json.dump({"ad": cfg["id"], "state": cfg.get("state"), "duration": round(tl["total"], 3),
               "segments": rows, "captions": caps}, open(p, "w"), indent=1)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("ad")
    ap.add_argument("--state")
    ap.add_argument("--states", help="comma-separated list: renders one ad per state")
    ap.add_argument("--out", default=C.path("output"))
    ap.add_argument("--cover-only", action="store_true")
    args = ap.parse_args()
    states = [s.strip() for s in args.states.split(",")] if args.states else [args.state]
    for st in states:
        cfg = C.load_ad(os.path.abspath(args.ad), {"state": st} if st else None)
        cfg.setdefault("state", "")
        participant = C.load_json(C.path("participants", cfg["participant"], cfg.get("participant_file", "participant.json")))
        os.makedirs(args.out, exist_ok=True)
        if cfg.get("engine") == 2:
            from . import compose
            name = cfg["id"] + (f"-{C.slug(cfg['state'])}" if cfg.get("state") else "")
            compose.render(cfg, participant, os.path.join(args.out, name), args)
        else:
            base = os.path.join(args.out, f"{cfg['id']}-{C.slug(cfg['state'])}")
            render(cfg, participant, base, args)


if __name__ == "__main__":
    sys.exit(main())
