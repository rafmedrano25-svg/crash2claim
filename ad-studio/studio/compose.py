"""v2 compositor and mix (ads with "engine": 2).

Independently configurable per ad:
  layout      {"type": "full"} | {"type": "inset", "w", "h", "cx", "cy", "radius", "bg"}
  grade       {"strength", "sat", "vignette", "grain", "shadow_tint"}
  brand       {"wordmark": null | "top_center" | "top_left", "color": "white" | "navy"}
  captions    {"enabled": false}            (v1 animated captions, off by default)
  geo_overlay {"enabled": false, "badge": "{STATE} RESIDENTS"}
  music       see studio/music.py (style, start, fade_in, level_db, duck_db)
  sfx         {"enabled", "transitions": {"whip": "whoosh", ...}, "punch": "tick", "end": true, "level_db"}
  voice       {"chain": "clean" | "natural"}
  end_card    see studio/endcards.py
  sequence    see studio/timeline.py (framing, punches, transitions, J/L cuts, holds)
"""
import json
import math
import os
import subprocess
import time

import cv2
import numpy as np
from PIL import Image, ImageDraw

from . import audio, common as C, music, timeline, video
from .endcards import EndCard, OFFWHITE, wordmark_c
from .overlay import Captions, Overlay, place, with_shadow

N_TR = {"whip_left": 3, "whip_right": 3, "zoom": 3, "dip": 4, "flash": 4, "push": 7}

VOICE_CHAINS = {
    "clean": ("highpass=f=80,afftdn=nf=-30:nr=8:tn=1,"
              "equalizer=f=250:t=q:w=1.2:g=-2,equalizer=f=3200:t=q:w=1.0:g=2.5,"
              "equalizer=f=9000:t=h:w=0.7:g=1.5,"
              "acompressor=threshold=-22dB:ratio=3:attack=6:release=90:makeup=3,alimiter=limit=0.89"),
    "natural": ("highpass=f=70,afftdn=nf=-35:nr=4:tn=1,equalizer=f=3000:t=q:w=1.2:g=1.2,"
                "acompressor=threshold=-24dB:ratio=2:attack=10:release=150:makeup=2,alimiter=limit=0.89"),
}


def _shift(img, dx, blur):
    M = np.float32([[1, 0, dx], [0, 1, 0]])
    out = cv2.warpAffine(img, M, (img.shape[1], img.shape[0]), borderMode=cv2.BORDER_REFLECT)
    k = int(blur) | 1
    return cv2.blur(out, (k, 1)) if k > 1 else out


def _scale(img, z, blur=0):
    h, w = img.shape[:2]
    M = cv2.getRotationMatrix2D((w / 2, h / 2), 0, z)
    out = cv2.warpAffine(img, M, (w, h), borderMode=cv2.BORDER_REFLECT)
    return cv2.GaussianBlur(out, (0, 0), blur) if blur > 0.3 else out


class Composer:
    def __init__(self, cfg, tl, participant):
        self.cfg, self.tl, self.p = cfg, tl, participant
        L = cfg.get("layout", {"type": "full"})
        self.inset = L if L.get("type") == "inset" else None
        self.vw, self.vh = (L["w"], L["h"]) if self.inset else (C.W, C.H)
        g = cfg.get("grade", {})
        self.grade = video.Grader(strength=g.get("strength", 1.0), w=self.vw, h=self.vh,
                                  vignette=g.get("vignette", 0.30), grain=g.get("grain", 4.2),
                                  shadow_tint=tuple(g.get("shadow_tint", (0.010, 0.018, 0.040))),
                                  sat=g.get("sat", 1.07))
        self.end = EndCard(cfg, layout=self.inset)
        self.caps = Captions(tl["words"], cfg.get("caption_y", 1135)) if cfg.get("captions", {}).get("enabled") else None
        geo = cfg.get("geo_overlay", {})
        self.geo = None
        if geo.get("enabled"):
            c2 = dict(cfg)
            c2["hook"] = {**cfg.get("hook", {}), "badge": geo.get("badge", "{STATE} RESIDENTS"),
                          "lines": geo.get("lines", [])}
            self.geo = Overlay(c2, tl, participant)
        for s in tl["pic"]:
            s["center"] = video.face_center(tl["source_file"], s["src_in"], s["frames"] / tl["fps"])
        if self.inset:
            self.bg = np.empty((C.H, C.W, 3), np.float32)
            self.bg[:] = self.inset.get("bg", OFFWHITE)
            m = Image.new("L", (self.vw, self.vh), 0)
            ImageDraw.Draw(m).rounded_rectangle((0, 0, self.vw - 1, self.vh - 1), self.inset.get("radius", 40), fill=255)
            self.mask = (np.asarray(m, np.float32) / 255)[..., None]
            sh = Image.new("L", (C.W, C.H), 0)
            x0, y0 = int(self.inset["cx"] - self.vw / 2), int(self.inset["cy"] - self.vh / 2)
            ImageDraw.Draw(sh).rounded_rectangle((x0, y0 + 18, x0 + self.vw, y0 + self.vh + 18), 40, fill=90)
            sh = cv2.GaussianBlur(np.asarray(sh, np.float32) / 255, (0, 0), 28)
            self.bg = self.bg * (1 - sh[..., None] * 0.55)
            self.xy = (x0, y0)

    # zoom/face_x for a clip at local time
    def framing(self, seg, lt):
        fps = self.tl["fps"]
        fr = seg["frame"]
        z0, z1 = fr.get("zoom", [1.0, 1.03])
        dur = seg["frames"] / fps
        z = C.lerp(z0, z1, C.clamp(lt / max(dur, 1e-3)))
        fx = fr.get("face_x", 0.5)
        if fr.get("settle"):
            z *= 1 + 0.03 * (1 - C.ease_out_cubic(C.prog(lt, 0, 7 / fps)))
        t_abs = seg["start_f"] / fps + lt
        for p in seg.get("punches", []):
            tw = next((w["s"] for w in self.tl["words"] if w["bite"] == seg["bite"]
                       and w["w"].strip(".,!?").lower() == p["word"]), None)
            if tw is None or t_abs < tw:
                continue
            k = C.ease_out_expo(C.prog(t_abs, tw, p["ease"])) if p.get("ease") else 1.0
            z = C.lerp(z, p["zoom"] * (1 + 0.01 * (t_abs - tw)), k)
            fx = C.lerp(fx, p.get("face_x", fx), k)
        return z, fx

    def footage_frames(self):
        """Yield (f, footage image float32 at vw x vh) for every picture frame, with transitions."""
        tl, fps = self.tl, self.tl["fps"]
        pic = tl["pic"]
        prev_last = None
        for i, seg in enumerate(pic):
            r = video.SegmentReader(tl["source_file"], seg["src_in"], seg["frames"])
            nxt = pic[i + 1]["in"] if i + 1 < len(pic) else "cut"
            for k in range(seg["frames"]):
                raw = r.read()
                z, fx = self.framing(seg, k / fps)
                img = video.crop_frame(raw, seg["center"], z, face_x=fx, out_w=self.vw, out_h=self.vh,
                                       bounds=self.p.get("frame_bounds"))
                img = self.grade(img, seg["start_f"] + k).astype(np.float32)
                # transition into this shot
                tr = seg["in"] if i > 0 else "cut"
                n = N_TR.get(tr, 0)
                if k < n:
                    q = (k + 1) / (n + 1)
                    if tr.startswith("whip"):
                        d = 1 if tr == "whip_left" else -1
                        img = _shift(img, d * self.vw * 0.4 * (1 - q) ** 2, 110 * (1 - q))
                    elif tr == "zoom":
                        img = _scale(img, 1 + 0.3 * (1 - q) ** 2, 5 * (1 - q))
                    elif tr == "dip":
                        img = img * C.ease_out_cubic(q)
                    elif tr == "flash":
                        img = img + (255 - img) * 0.55 * (1 - q) ** 1.5
                    elif tr == "push" and prev_last is not None:
                        e = C.ease_in_out_cubic(q)
                        a = _shift(prev_last, -self.vw * e, 0)
                        b = _shift(img, self.vw * (1 - e), 0)
                        xs = np.arange(self.vw)[None, :, None]
                        img = np.where(xs < self.vw * (1 - e), a, b)
                # transition out of this shot
                n = N_TR.get(nxt, 0) if nxt != "push" else 0
                left = seg["frames"] - k
                if n and left <= n:
                    p = (n - left + 1) / (n + 1)
                    if nxt.startswith("whip"):
                        d = -1 if nxt == "whip_left" else 1
                        img = _shift(img, d * self.vw * 0.4 * p ** 2, 110 * p)
                    elif nxt == "zoom":
                        img = _scale(img, 1 + 0.3 * p ** 2, 5 * p)
                    elif nxt == "dip":
                        img = img * (1 - C.ease_in_out_cubic(p))
                yield seg["start_f"] + k, img
            prev_last = img
            r.close()

    def to_frame(self, img):
        if not self.inset:
            return img
        out = self.bg.copy()
        x0, y0 = self.xy
        region = out[y0:y0 + self.vh, x0:x0 + self.vw]
        out[y0:y0 + self.vh, x0:x0 + self.vw] = region * (1 - self.mask) + img * self.mask
        return out

    def brand_layer(self, canvas, t):
        b = self.cfg.get("brand", {})
        pos = b.get("wordmark")
        if not pos:
            return
        col = C.NAVY if b.get("color") == "navy" else C.WHITE
        wm = wordmark_c(b.get("size", 40), base=col)
        a = C.ease_out_cubic(C.prog(t, b.get("at", 0.0), 0.5))
        if pos == "top_center":
            place(canvas, wm, C.W / 2, b.get("y", 300), alpha=a)
        else:
            place(canvas, with_shadow(wm, 8, 0.5), C.SAFE_X + wm.width / 2, b.get("y", 300), alpha=a)

    def frames(self):
        tl, fps = self.tl, self.tl["fps"]
        last = None
        last_foot = None
        for f, foot in self.footage_frames():
            t = f / fps
            frame = self.to_frame(foot)
            last, last_foot = frame, foot
            yield self._finish(frame, t)
        end_f = round(tl["end_start"] * fps)
        for f in range(end_f, tl["total_f"]):
            t = f / fps
            te = t - tl["end_start"]
            under = last_foot if self.inset else last
            bg, cv = self.end.render(te, under, f)
            yield self._finish(bg, t, cv)

    def _finish(self, img, t, extra=None):
        im = Image.fromarray(np.clip(img, 0, 255).astype(np.uint8), "RGB").convert("RGBA")
        canvas = Image.new("RGBA", (C.W, C.H), (0, 0, 0, 0))
        if t < self.tl["end_start"]:
            self.brand_layer(canvas, t)
            if self.caps:
                self.caps.render(canvas, t)
            if self.geo and t < self.tl["hook_end"] + 0.4:
                self.geo.hook(canvas, t)
        if extra is not None:
            canvas.alpha_composite(extra)
        im.alpha_composite(canvas)
        return np.asarray(im.convert("RGB"))


def mix(cfg, tl, out_wav):
    SR = audio.SR
    chain = VOICE_CHAINS[cfg.get("voice", {}).get("chain", "clean")]
    voice = audio.voice_track(tl, chain)
    n = len(voice)
    m = cfg.get("music", {"style": "none"})
    bed = music.place_bed(m, tl["total"], m.get("start", 6.0), m.get("fade_in", 1.5))[:n]
    bed = np.pad(bed, ((0, n - len(bed)), (0, 0)))
    # duck under the voice
    hop = int(0.01 * SR)
    e = np.sqrt(np.convolve(voice ** 2, np.ones(hop * 3) / (hop * 3), "same"))
    act = (20 * np.log10(e + 1e-9) > -38).astype(float)[::hop]
    g, s = np.zeros_like(act), 0.0
    for i, x in enumerate(act):
        s += (x - s) * (0.35 if x > s else 0.03)
        g[i] = s
    g = np.repeat(g, hop)[:n]
    g = np.pad(g, (0, n - len(g)), mode="edge")
    tt = np.arange(n) / SR
    endk = np.clip((tt - tl["end_start"]) / 0.6, 0, 1)
    gain_db = m.get("level_db", -2) + m.get("duck_db", -8) * g + m.get("end_lift_db", 3) * endk
    mus = bed * (10 ** (gain_db / 20))[:, None]
    # sound effects
    fx = np.zeros((n, 2))
    sx = cfg.get("sfx", {})
    if sx.get("enabled", False):
        rng = np.random.default_rng(9)
        trmap = sx.get("transitions", {})
        fps = tl["fps"]
        for seg in tl["pic"][1:]:
            kind = trmap.get(seg["in"].split("_")[0]) if seg.get("first_of_bite") else None
            if kind:
                audio.add(fx, music.sfx_sound(kind, rng), max(0, seg["start_f"] / fps - 0.12))
        if sx.get("punch"):
            for seg in tl["pic"]:
                for p in seg.get("punches", []):
                    tw = next((w["s"] for w in tl["words"] if w["bite"] == seg["bite"]
                               and w["w"].strip(".,").lower() == p["word"]), None)
                    if tw is not None and seg.get("first_of_bite"):
                        audio.add(fx, music.sfx_sound(sx["punch"], rng), tw)
        if sx.get("end", True):
            for dt, kind in EndCard(cfg).cues():
                audio.add(fx, music.sfx_sound(kind, rng), tl["end_start"] + dt)
    fx *= 10 ** (sx.get("level_db", 0) / 20)
    mixd = voice[:, None] + mus + fx
    f = int(0.004 * SR)
    mixd[:f] *= np.linspace(0, 1, f)[:, None]
    mixd[-int(0.25 * SR):] *= np.linspace(1, 0, int(0.25 * SR))[:, None]
    raw = out_wav.replace(".wav", "-pre.wav")
    audio._write_wav(raw, mixd)
    import re
    p1 = subprocess.run(["ffmpeg", "-hide_banner", "-i", raw, "-af", "loudnorm=I=-14:TP=-1.5:LRA=9:print_format=json",
                         "-f", "null", "-"], capture_output=True, text=True).stderr
    js = json.loads(re.search(r"\{[^{}]*\"input_i\"[^{}]*\}", p1, re.S).group(0))
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", raw, "-af",
                    f"loudnorm=I=-14:TP=-1.5:LRA=9:measured_I={js['input_i']}:measured_TP={js['input_tp']}:"
                    f"measured_LRA={js['input_lra']}:measured_thresh={js['input_thresh']}:offset={js['target_offset']}:linear=true",
                    "-ar", str(SR), out_wav], check=True)
    os.remove(raw)


def write_edl(cfg, tl, p):
    fps = tl["fps"]

    def ts(x):
        return f"{int(x // 60)}:{x % 60:06.3f}"
    pic = [{"bite": s["bite"], "source_in": ts(s["src_in"]), "source_out": ts(s["src_in"] + s["frames"] / fps),
            "ad_in": round(s["start_f"] / fps, 3), "ad_out": round((s["start_f"] + s["frames"]) / fps, 3),
            "transition_in": s["in"], "hold": bool(s.get("hold"))} for s in tl["pic"]]
    aud = [{"bite": a["bite"], "source_in": ts(a["src_in"]), "source_out": ts(a["src_in"] + a["a_dur"]),
            "ad_in": round(a["a_at"], 3), "ad_out": round(a["a_at"] + a["a_dur"], 3)} for a in tl["segments"]]
    json.dump({"ad": cfg["id"], "duration": round(tl["total"], 3), "end_card_at": round(tl["end_start"], 3),
               "picture": pic, "voice": aud,
               "spoken": " ".join(w["w"] for w in tl["words"])}, open(p, "w"), indent=1)


def render(cfg, participant, out_base, args=None):
    tl, _ = timeline.build(cfg, participant)
    for w in tl["warnings"]:
        print("WARNING:", w)
    print(f"[{cfg['id']}] {tl['total']:.2f}s, end card at {tl['end_start']:.2f}s, voice ends {tl['story_audio_end']:.2f}s")
    write_edl(cfg, tl, out_base + "-edl.json")
    wav = out_base + "-mix.wav"
    mix(cfg, tl, wav)
    comp = Composer(cfg, tl, participant)
    mp4 = out_base + ".mp4"
    enc = subprocess.Popen([
        "ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{C.W}x{C.H}",
        "-r", str(tl["fps"]), "-i", "-", "-i", wav, "-map", "0:v", "-map", "1:a",
        "-c:v", "libx264", "-preset", "slow", "-crf", "18", "-maxrate", "12M", "-bufsize", "24M",
        "-profile:v", "high", "-level", "4.2", "-pix_fmt", "yuv420p", "-g", str(tl["fps"] * 2),
        "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709",
        "-c:a", "aac", "-b:a", "256k", "-ar", "48000", "-ac", "2", "-shortest", "-movflags", "+faststart", mp4],
        stdin=subprocess.PIPE)
    sheet, cover_t = [], cfg.get("cover", {}).get("t", 0.5)
    t0 = time.time()
    for i, fr in enumerate(comp.frames()):
        enc.stdin.write(fr.tobytes())
        if i % (tl["fps"] // 2) == 0:
            sheet.append(Image.fromarray(fr).resize((216, 384)))
        if i == round(cover_t * tl["fps"]):
            Image.fromarray(fr).save(out_base + "-cover.png")
    enc.stdin.close()
    enc.wait()
    cols = 10
    rows = (len(sheet) + cols - 1) // cols
    sh = Image.new("RGB", (cols * 216, rows * 384), (30, 30, 30))
    for i, im in enumerate(sheet):
        sh.paste(im, ((i % cols) * 216, (i // cols) * 384))
    sh.save(out_base + "-sheet.jpg", quality=85)
    print(f"[{cfg['id']}] wrote {mp4} in {time.time() - t0:.0f}s")
