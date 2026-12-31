"""16:9 long-form interview cut from a Zoom recording.

    python3 -m studio.longform participants/ann/longform.json

How it works:
  * the edit is a list of Ann-only audio ranges (seconds in the recording), placed back to
    back with the given pauses; the voice comes from the mixed track, which is the same
    clock as the video;
  * the picture is chosen frame by frame: each frame shows the clip's own picture when the
    speaker view is on the interviewee; when Zoom is late switching away from the
    interviewer, that frame shows the end of the previous shot instead (a short J-cut).
    The interviewer is never on screen;
  * a phone camera arrives as an upright strip in the middle of the 16:9 speaker view. It is
    stabilized shot by shot, scaled to full height and set over a soft, darkened, navy-tinted
    blur of the same shot;
  * graphics use the brand tokens: a title card after the cold open, a name lower-third,
    and an end card;
  * voice: high-pass, gentle compression, two-pass loudness to -14 LUFS / -1.5 dBTP.
"""
import json
import os
import subprocess
import sys
import tempfile

import numpy as np
from scipy.signal import fftconvolve
from PIL import Image, ImageDraw, ImageFilter

from . import common as C
from . import overlay as O
from .audio import SR, pad, piano, reverb_ir

OW, OH = 1920, 1080


def run(cmd):
    subprocess.run(cmd, check=True)


# ---- where the speaker view shows the interviewee ---------------------------------
def visible_mask(video, strip, fps, until):
    """True for frames where the speaker view is the pillarboxed interviewee strip."""
    w, h = 128, 72
    raw = subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-t", str(until), "-i", video,
                          "-vf", f"scale={w}:{h}", "-f", "rawvideo", "-pix_fmt", "gray", "-"],
                         capture_output=True, check=True).stdout
    f = np.frombuffer(raw, np.uint8).reshape(-1, h, w)
    x0, x1 = strip[0] * w // 1280 - 3, (strip[0] + strip[2]) * w // 1280 + 3
    side = (f[:, :, :x0].mean((1, 2)) * x0 + f[:, :, x1:].mean((1, 2)) * (w - x1)) / (w - x1 + x0)
    centre = f[:, :, x0 + 6:x1 - 6].mean((1, 2))
    return (side < 6) & (centre > 20)


# ---- timeline --------------------------------------------------------------------
def build(cfg, vis):
    """Everything on whole frames: in-points rounded down, out-points and pauses rounded up,
    so no word is clipped and picture and sound stay frame-locked."""
    fps = cfg["fps"]
    fl = lambda x: int(np.floor(x * fps + 1e-6))
    ce = lambda x: int(np.ceil(x * fps - 1e-6))
    seq, k = [], 0
    title = cfg.get("title")
    for i, c in enumerate(cfg["clips"]):
        k += ce(c["gap"])
        f0, f1 = fl(c["a"][0]), ce(c["a"][1])
        seq.append({"i": i, "f0": f0, "f1": f1, "k0": k, "k1": k + f1 - f0})
        k += f1 - f0
        if title and title["after_clip"] == i:
            n = ce(title["dur"])
            seq.append({"card": "title", "k0": k, "k1": k + n})
            k += n
        elif cfg.get("pause_after_cold_open") and i == 0:
            k += ce(cfg["pause_after_cold_open"])          # clean cut: a beat instead of the title card
    if cfg.get("end_card"):
        k += ce(cfg["end_card"].get("gap", 0.5))
        n = ce(cfg["end_card"]["dur"])
        seq.append({"card": "end", "k0": k, "k1": k + n})
        total_k = k + n
    else:
        total_k = k + ce(cfg.get("tail", 0.6))           # hold on the last shot, then end
    for s in seq:
        s["t0"], s["t1"] = s["k0"] / fps, s["k1"] / fps
        if "f0" in s:
            s["a0"], s["a1"] = s["f0"] / fps, s["f1"] / fps

    def ok(f):
        return 0 <= f < len(vis) and vis[f]

    clips = [s for s in seq if "f0" in s]
    frames = []
    for k in range(total_k):
        cur = next((s for s in seq if s["k0"] <= k < s["k1"]), None)
        if cur is not None and "card" in cur:
            frames.append(("card", cur["card"]))
            continue
        prev = [s for s in clips if s["k1"] <= (k if cur is None else cur["k0"])]
        prev = prev[-1] if prev else None
        cands = []
        if cur is None:                                     # a pause between clips
            nxt = next((s for s in seq if s["k0"] > k), {})
            if prev is not None:
                cands.append(prev["f1"] + k - prev["k1"])   # tail of the shot before
            if "f0" in nxt:
                cands.append(nxt["f0"] - (nxt["k0"] - k))   # head of the next shot
        else:
            cands.append(cur["f0"] + k - cur["k0"])
            card = next((s for s in seq if "card" in s and s["k1"] == cur["k0"]), None)
            if card is not None and not ok(cands[0]):
                frames.append(("card", card["card"]))       # voice comes in under the card
                continue
            if prev is not None:
                cands.append(prev["f1"] + k - prev["k1"])   # J-cut: previous shot runs on
        pick = next((c for c in cands if ok(c)), None)
        if pick is None and cur is not None and k - cur["k0"] < 5:
            pick = next((f for f in range(cur["f0"], cur["f0"] + 6) if ok(f)), None)  # hold first good frame
        if pick is None:
            raise SystemExit(f"no usable picture at {k / fps:.2f}s (candidates {[c / fps for c in cands]})")
        frames.append(("src", pick))
    return seq, frames, total_k / fps


def segments(frames):
    """Group consecutive source frames into shots."""
    segs = []
    for k, (kind, v) in enumerate(frames):
        if segs and segs[-1]["kind"] == kind and (
                (kind == "src" and v in (segs[-1]["last"], segs[-1]["last"] + 1)) or (kind == "card" and v == segs[-1]["v"])):
            segs[-1]["last"] = v
            segs[-1]["n"] += 1
        else:
            segs.append({"kind": kind, "v": v, "first": v, "last": v, "n": 1, "k0": k})
    return segs


# ---- picture ---------------------------------------------------------------------
def render_shot(cfg, seg, out, tmp, vis):
    fps = cfg["fps"]
    x, y, w, h = cfg["strip"]
    # handles for the stabilizer, kept inside the interviewee's own run of frames
    pre = 0
    while pre < 12 and seg["first"] - pre - 1 >= 0 and vis[seg["first"] - pre - 1]:
        pre += 1
    post = 0
    while post < 12 and seg["last"] + post + 1 < len(vis) and vis[seg["last"] + post + 1]:
        post += 1
    f0 = seg["first"] - pre
    real = seg["last"] - seg["first"] + 1
    hold = seg["n"] - real                     # held first frame(s) at the very start of the cut
    nf = real + pre + post
    trf = os.path.join(tmp, "s.trf")
    src = ["-ss", f"{f0 / fps:.4f}", "-t", f"{(nf + 4) / fps:.4f}", "-i", cfg["video"]]
    crop = f"crop={w}:{h}:{x}:{y},trim=start_frame=0:end_frame={nf},setpts=PTS-STARTPTS"
    fw = round(w * OH / h / 2) * 2
    trim = (f"trim=start_frame={pre}:end_frame={pre + real},setpts=PTS-STARTPTS"
            + (f",tpad=start={hold}:start_mode=clone" if hold else ""))
    if cfg.get("stabilize", True):
        run(["ffmpeg", "-nostdin", "-v", "error", "-y", *src, "-vf",
             f"{crop},vidstabdetect=shakiness=5:accuracy=15:result={trf}", "-f", "null", "-"])
        fg = f"vidstabtransform=input={trf}:smoothing=10:zoom=2:optzoom=0:interpol=bicubic:crop=keep," + trim
    else:
        fg = trim
    fg += color_match(cfg, f0 + pre, real)
    bgc = cfg.get("bg", {})
    op = bgc.get("tint", 0.68 if cfg.get("tint", True) else 0)
    tint = (f"color=c=0x{bgc.get('color', '0F2540')}:s={OW}x{OH}:r={fps}[navy];"
            f"[bl][navy]blend=all_mode=normal:all_opacity={op}:shortest=1[bg];") if op else "[bl]null[bg];"
    graph = (f"[0:v]{crop},{fg},eq=contrast=1.03:saturation=1.04,split[a][b];"
             f"[a]scale={fw}:{OH}:flags=lanczos,unsharp=5:5:0.35[fg];"
             f"[b]scale={OW}:-2:flags=bilinear,crop={OW}:{OH},gblur=sigma={bgc.get('sigma', 60)},"
             f"eq=brightness={bgc.get('brightness', -0.16)}:saturation={bgc.get('saturation', 0.6)}[bl];"
             f"{tint}"
             f"[bg][fg]overlay=(W-w)/2:0:shortest=1,format=yuv420p[v]")
    run(["ffmpeg", "-nostdin", "-v", "error", "-y", *src, "-filter_complex", graph, "-map", "[v]",
         "-frames:v", str(seg["n"]), "-r", str(fps), "-c:v", "libx264", "-preset", "medium",
         "-crf", "10", "-pix_fmt", "yuv420p", out])


def color_match(cfg, f0, n):
    """Natural colour: pull this shot's skin balance part of the way toward a neutral target
    (gains only, clamped to +-10%; nothing local, no change to features)."""
    cm = cfg.get("color_match")
    if not cm:
        return ""
    fps = cfg["fps"]
    x, y, w, h = cm["region"]
    raw = subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-ss", f"{f0 / fps:.3f}", "-t", f"{n / fps:.3f}",
                          "-i", cfg["video"], "-vf", f"crop={w}:{h}:{x}:{y},fps=4,scale=32:32", "-f", "rawvideo",
                          "-pix_fmt", "rgb24", "-"], capture_output=True, check=True).stdout
    m = np.frombuffer(raw, np.uint8).reshape(-1, 3).astype(float).mean(0)
    k = cm.get("strength", 0.6)
    gr = np.clip((cm["r_g"] / (m[0] / m[1])) ** k, 0.9, 1.1)
    gb = np.clip((cm["b_g"] / (m[2] / m[1])) ** k, 0.9, 1.1)
    norm = 1 / (0.299 * gr + 0.587 + 0.114 * gb)                  # keep brightness
    return f",colorchannelmixer=rr={gr * norm:.4f}:gg={norm:.4f}:bb={gb * norm:.4f}"


# ---- Max-style YouTube graphics (matched to the approved Max video) --------------------
YT = {"navy": (16, 47, 66), "orange": (237, 144, 83), "state": (195, 212, 232), "tag": (167, 196, 212)}


def _fit(text, weight, ink_w, fill, tracking=0.0):
    """Inter text whose ink width equals ink_w (sizes matched to the reference frames)."""
    size = 60
    for _ in range(4):
        im = O.text_img(text, size, weight, fill=fill, tracking=tracking)
        bb = im.getbbox()
        size = size * ink_w / (bb[2] - bb[0])
    im = O.text_img(text, round(size), weight, fill=fill, tracking=tracking)
    return im.crop(im.getbbox()), round(size)


def _logo(ink_w):
    full, size = _fit("Crash2Claim", 700, ink_w, (255, 255, 255))
    parts = [O.text_img(t, size, 700, fill=c) for t, c in
             (("Crash", (255, 255, 255)), ("2", YT["orange"]), ("Claim", (255, 255, 255)))]
    f = C.font(size, 700)
    w = int(f.getlength("Crash2Claim")) + 8
    im = Image.new("RGBA", (w, parts[0].height), (0, 0, 0, 0))
    xx = 0
    for p, t in zip(parts, ("Crash", "2", "Claim")):
        im.alpha_composite(p, (int(xx), 0))
        xx += f.getlength(t)
    return im.crop(im.getbbox())


def _wrap(words, weight, size, max_w):
    lines, cur = [], ""
    for wd in words.split():
        t = (cur + " " + wd).strip()
        if cur and C.font(size, weight).getlength(t) > max_w:
            lines.append(cur)
            cur = wd
        else:
            cur = t
    return lines + [cur]


def intro_panel_frames(cfg, n, fps):
    """Left navy panel of the split-screen opening (960x1080, the right half stays transparent).
    Layout measured from the Max video: 74 px margin; logo, tagline, orange rule, headline,
    name and state on the same baselines and sizes."""
    it = cfg["intro"]
    L = 74
    head_size = _fit("Rear-Ended at", 700, 608, (255, 255, 255))[1]
    name_size = _fit("Max, 34", 700, 247, (255, 255, 255))[1]
    state_size = _fit("Massachusetts", 600, 354, YT["state"])[1]
    items = [(_logo(423), L, 67, 0.0),
             (_fit("REAL ACCIDENT STORIES", 600, 525, (255, 255, 255), tracking=0.14)[0], L, 164, 0.1)]
    bar = Image.new("RGBA", (112, 12), YT["orange"] + (255,))
    items.append((bar, L - 5, 318, 0.2))
    for j, line in enumerate(it.get("headline_lines") or _wrap(it["headline"], 700, head_size, 812)):
        im = O.text_img(line, head_size, 700)
        items.append((im.crop((0, 0, im.width, im.height)), L, 385 + j * 107, 0.3 + 0.08 * j, "head"))
    name = it["name"] + (f", {it['age']}" if it.get("age") else "")
    nm = O.text_img(name, name_size, 700)
    items.append((nm, L, 741, 0.5, "name"))
    if it.get("state"):
        items.append((O.text_img(it["state"], state_size, 600, fill=YT["state"]), L, 827, 0.6, "name"))
    dur = n / fps
    for k in range(n):
        t = k / fps
        im = Image.new("RGBA", (OW, OH), (0, 0, 0, 0))
        im.paste(YT["navy"] + (255,), (0, 0, OW // 2, OH))
        for it_ in items:
            layer, x, y, start = it_[:4]
            if len(it_) == 4:                                      # ink-cropped: y is the ink top
                yy = y
            else:                                                  # text line: y is the ink top too
                yy = y - layer.getbbox()[1]
            a = C.ease_out_cubic(C.prog(t, start, 0.5))
            lay = layer.copy()
            lay.putalpha(lay.getchannel("A").point(lambda v, a=a: int(v * a)))
            im.alpha_composite(lay, (int(x), int(yy + (1 - a) * 14)))
        yield im


def outro_frames(cfg, n, fps):
    """The Max closing card, centred, measured from the reference frame."""
    bg = Image.new("RGB", (OW, OH), YT["navy"])
    e = cfg.get("end_card") or {}
    items = [(_logo(352), 348),
             (_fit("REAL ACCIDENT STORIES", 400, 501, YT["tag"], tracking=0.28)[0], 438),
             (Image.new("RGBA", (100, 12), YT["orange"] + (255,)), 491),
             (_fit("Every accident has a story.", 600, 608, (255, 255, 255))[0], 566),
             (_fit(e.get("cta", "Subscribe for more real stories."), e.get("cta_weight", 400), e.get("cta_w", 561), (255, 255, 255))[0], 659),
             (_fit(e.get("url", "crash2claim.com"), 400, e.get("url_w", 309), YT["orange"])[0], 755)]
    fade_in, fade_out = 0.5, 0.8
    for k in range(n):
        t = k / fps
        im = bg.copy().convert("RGBA")
        for layer, cy in items:
            im.alpha_composite(layer, (OW // 2 - layer.width // 2, int(cy - layer.height / 2)))
        a = min(1.0, t / fade_in, max(0.0, (n / fps - t) / fade_out))
        if a < 1:
            im = Image.blend(Image.new("RGBA", im.size, (0, 0, 0, 255)), im, a)
        yield im.convert("RGB")


def card_frames(kind, cfg, n, fps):
    """Branded cards, drawn with Pillow (simple fades; no motion gimmicks)."""
    bg = Image.new("RGB", (OW, OH), C.NAVY)
    g = Image.new("L", (OW, OH))
    gd = ImageDraw.Draw(g)
    for r in range(0, 900, 6):                                    # soft radial lift
        gd.ellipse([OW / 2 - 1.6 * r, OH / 2 - r, OW / 2 + 1.6 * r, OH / 2 + r], fill=int(40 * (1 - r / 900)))
    g = g.filter(ImageFilter.GaussianBlur(60))
    lift = Image.new("RGB", (OW, OH), C.NAVY_2)
    bg = Image.composite(lift, bg, g)
    layers = []
    if kind == "title":
        t = cfg["title"]["text"]
        layers.append((O.text_img(t, 112, 800), OW / 2, OH / 2 - 30, 0.0))
        bar = O.pill(120, 8, C.ORANGE)
        layers.append((bar, OW / 2, OH / 2 + 62, 0.15))
        layers.append((O.wordmark(44), OW / 2, OH / 2 + 130, 0.3))
    else:
        e = cfg["end_card"]
        layers.append((O.wordmark(120), OW / 2, OH / 2 - 120, 0.0))
        layers.append((O.text_img(e["line"], 56, 600), OW / 2, OH / 2 + 10, 0.35))
        layers.append((O.pill(120, 8, C.ORANGE), OW / 2, OH / 2 + 85, 0.5))
        layers.append((O.text_img(e["url"], 52, 800), OW / 2, OH / 2 + 160, 0.6))
        legal = O.wrap(e["legal"], 24, 500, 1300)
        for j, ln in enumerate(legal):
            layers.append((O.text_img(ln, 24, 500, fill=(190, 200, 214)), OW / 2, OH - 120 + j * 34, 0.8))
    fade_out = 0.45 if kind == "title" else 0.8
    for k in range(n):
        t = k / fps
        im = bg.copy().convert("RGBA")
        for layer, cx, cy, start in layers:
            a = C.ease_out_cubic(C.prog(t, start, 0.5))
            dy = (1 - a) * 18
            O.place(im, layer, cx, cy + dy, alpha=a)
        out = (n / fps) - t
        if out < fade_out:                                          # fade to black at the very end
            dim = max(0.0, out / fade_out) if kind == "end" else 1.0
            if dim < 1:
                im = Image.blend(Image.new("RGBA", im.size, (0, 0, 0, 255)), im, dim)
        yield im.convert("RGB")


def render_card(kind, cfg, n, out):
    fps = cfg["fps"]
    gen = outro_frames(cfg, n, fps) if (kind == "end" and cfg["end_card"].get("style") == "max") \
        else card_frames(kind, cfg, n, fps)
    p = subprocess.Popen(["ffmpeg", "-nostdin", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24",
                          "-s", f"{OW}x{OH}", "-r", str(fps), "-i", "-", "-c:v", "libx264", "-preset", "medium",
                          "-crf", "10", "-pix_fmt", "yuv420p", out], stdin=subprocess.PIPE)
    for im in gen:
        p.stdin.write(im.tobytes())
    p.stdin.close()
    p.wait()


def lower_third(cfg, path):
    lt = cfg["lower_third"]
    im = Image.new("RGBA", (OW, OH), (0, 0, 0, 0))
    name = O.text_img(lt["name"], 64, 800)
    line = O.text_img(lt["line"], 30, 600, fill=(225, 232, 242))
    w = max(name.width, line.width) + 110
    panel = O.pill(w, 160, C.NAVY, radius=14).copy()
    panel.putalpha(panel.getchannel("A").point(lambda v: int(v * 0.88)))
    x0, y0 = 150, OH - 300
    sh = Image.new("RGBA", (OW, OH), (0, 0, 0, 0))
    sh.alpha_composite(O.pill(w, 160, C.INK, radius=14), (x0, y0 + 6))
    sh.putalpha(sh.getchannel("A").point(lambda v: int(v * 0.35)))
    im.alpha_composite(sh.filter(ImageFilter.GaussianBlur(14)))
    im.alpha_composite(panel, (x0, y0))
    bb_n, bb_l = name.getbbox(), line.getbbox()
    gap = 10
    block = (bb_n[3] - bb_n[1]) + gap + (bb_l[3] - bb_l[1])
    top = y0 + (160 - block) // 2
    im.alpha_composite(O.pill(8, block + 8, C.ORANGE, radius=4), (x0 + 28, top - 4))
    im.alpha_composite(name, (x0 + 56, top - bb_n[1]))
    im.alpha_composite(line, (x0 + 58, top + (bb_n[3] - bb_n[1]) + gap - bb_l[1]))
    im.save(path)


# ---- sound -------------------------------------------------------------------------
def read_audio(path):
    raw = subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-i", path, "-ac", "1", "-ar", str(SR),
                          "-f", "f32le", "-"], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).astype(np.float64)


def card_music(dur, rng, level):
    """A few soft piano notes on a pad: under the title and end cards only."""
    n = int(dur * SR)
    x = np.zeros(n)
    chord = [57, 60, 64]                                         # A minor, low and quiet
    p = pad([440 * 2 ** ((m - 69) / 12) for m in chord], dur, rng, cutoff=900) * 0.25
    x[:len(p)] += p[:n]
    for j, m in enumerate([69, 72, 76]):
        s = piano(440 * 2 ** ((m - 69) / 12), min(3.0, dur), vel=0.35, rng=rng)
        i = int((0.15 + 0.45 * j) * SR)
        x[i:i + len(s)] += s[: max(0, n - i)]
    ir = reverb_ir(2.4, rng)[:, 0]
    wet = fftconvolve(x, ir)[:n] * 0.25
    x = x + wet
    fade = np.ones(n)
    fi, fo = int(0.25 * SR), int(min(1.2, dur / 2) * SR)
    fade[:fi] = np.linspace(0, 1, fi)
    fade[-fo:] = np.linspace(1, 0, fo)
    x *= fade
    return x / (np.abs(x).max() + 1e-9) * level


def build_audio(cfg, seq, total, out_wav, tmp):
    src = read_audio(cfg["audio"])
    voice = np.zeros(int(total * SR) + SR)
    for s in seq:
        if "a0" not in s:
            continue
        a = src[int(s["a0"] * SR):int(s["a1"] * SR)].copy()
        f = int(0.012 * SR)
        a[:f] *= np.linspace(0, 1, f)
        a[-f:] *= np.linspace(1, 0, f)
        i = int(round(s["t0"] * SR))
        voice[i:i + len(a)] += a
    vpath = os.path.join(tmp, "voice.f32")
    voice.astype(np.float32).tofile(vpath)
    vproc = os.path.join(tmp, "voice.wav")
    run(["ffmpeg", "-nostdin", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "1", "-i", vpath,
         "-af", "highpass=f=75,acompressor=threshold=-22dB:ratio=2.5:attack=8:release=160:makeup=2",
         "-c:a", "pcm_f32le", vproc])
    v = read_audio(vproc)
    rng = np.random.default_rng(3)
    music = np.zeros_like(v)
    vr = np.sqrt(np.mean(v[np.abs(v) > 1e-4] ** 2))
    for s in seq:
        if s.get("card") and cfg.get("card_music", True):
            m = card_music(s["t1"] - s["t0"] + (0.6 if s["card"] == "title" else 0.0), rng, vr * 1.4)
            i = int(s["t0"] * SR)
            music[i:i + len(m)] += m[: len(music) - i]
    bc = cfg.get("bed")
    if bc:                                           # optional quiet bed under the whole interview (off by default)
        from . import music as M
        end_t = next((s["t0"] for s in seq if s.get("card") == "end"), total)
        b = M.bed(bc.get("style", "keys"), end_t + 2, {"bpm": bc.get("bpm", 84), "seed": bc.get("seed", 3)}).mean(1)
        b = b[: len(v)] if len(b) >= len(v) else np.pad(b, (0, len(v) - len(b)))
        b *= vr * 10 ** (bc.get("rel_db", -24) / 20) / (np.sqrt(np.mean(b[: int(end_t * SR)] ** 2)) + 1e-9)
        hop = int(0.05 * SR)                         # dip a little more while he talks
        e = np.sqrt(np.convolve(v ** 2, np.ones(hop * 4) / (hop * 4), "same"))
        duck = np.where(e > vr * 0.25, 10 ** (bc.get("duck_db", -3) / 20), 1.0)
        duck = np.convolve(duck, np.ones(hop * 8) / (hop * 8), "same")
        env = np.ones(len(v))
        fi, fo = int(2.0 * SR), int(2.5 * SR)
        env[:fi] = np.linspace(0, 1, fi)
        k = int(end_t * SR)
        env[max(0, k - fo):k] = np.linspace(1, 0, min(fo, k))
        env[k:] = 0
        music += b * duck * env
    mix = (v + music)[: int(total * SR)]
    pre = os.path.join(tmp, "mix.f32")
    mix.astype(np.float32).tofile(pre)
    ln = "loudnorm=I=-14:TP=-1.5:LRA=11"
    stats = subprocess.run(["ffmpeg", "-nostdin", "-hide_banner", "-f", "f32le", "-ar", str(SR), "-ac", "1",
                            "-i", pre, "-af", ln + ":print_format=json", "-f", "null", "-"],
                           capture_output=True, text=True).stderr
    j = json.loads(stats[stats.rindex("{"):])
    ln2 = (f"{ln}:measured_I={j['input_i']}:measured_TP={j['input_tp']}:measured_LRA={j['input_lra']}"
           f":measured_thresh={j['input_thresh']}:offset={j['target_offset']}:linear=true")
    run(["ffmpeg", "-nostdin", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "1", "-i", pre,
         "-af", f"{ln2},aresample={SR}", "-ac", "2", "-c:a", "pcm_s24le", out_wav + ".pre.wav"])
    m = subprocess.run(["ffmpeg", "-nostdin", "-hide_banner", "-i", out_wav + ".pre.wav", "-af", "ebur128=peak=true",
                        "-f", "null", "-"], capture_output=True, text=True).stderr
    i_now = float(m[m.rindex("I:"):].split()[1])
    tp_now = float(m[m.rindex("Peak:"):].split()[1])
    gain = min(-14.0 - i_now, -1.5 - tp_now)                    # reach -14 LUFS without passing -1.5 dBTP
    run(["ffmpeg", "-nostdin", "-v", "error", "-y", "-i", out_wav + ".pre.wav", "-af", f"volume={gain:.2f}dB",
         "-c:a", "pcm_s24le", out_wav])


# ---- main ------------------------------------------------------------------------
CLEAN = {"title": None, "lower_third": None, "end_card": None, "tint": False}


def render(cfg_path, clean=False):
    """clean=True: the same edit with no title card, lower third, end card, music or brand tint."""
    cfg = C.load_json(cfg_path)
    if clean:
        cfg.update(CLEAN)
        cfg["pause_after_cold_open"] = cfg.get("clean_pause_after_cold_open", 0.6)
        cfg["out"] = cfg["clean_out"]
    os.chdir(C.ROOT)
    fps = cfg["fps"]
    last = max(c["a"][1] for c in cfg["clips"]) + 5
    if cfg.get("edit_source"):                       # an approved edit: every frame is the participant
        vis = np.ones(int(last * fps) + fps, bool)
    else:
        vis = visible_mask(cfg["video"], cfg["strip"], fps, last)
    seq, frames, total = build(cfg, vis)
    segs = segments(frames)
    out = cfg["out"]
    os.makedirs(os.path.dirname(out), exist_ok=True)
    stem = out[:-4]
    edl = {"total": round(total, 3), "fps": fps,
           "sequence": [{**{k: (round(v, 3) if isinstance(v, float) else v) for k, v in s.items()},
                         **({"say": cfg["clips"][s["i"]]["say"]} if "i" in s else {})} for s in seq],
           "shots": [{"at": round(s["k0"] / fps, 3), "frames": s["n"],
                      **({"src": round(s["first"] / fps, 3)} if s["kind"] == "src" else {"card": s["v"]})}
                     for s in segs]}
    json.dump(edl, open(stem + "-edl.json", "w"), indent=1)
    with tempfile.TemporaryDirectory() as tmp:
        parts = []
        for j, s in enumerate(segs):
            p = os.path.join(tmp, f"s{j:03d}.mp4")
            if s["kind"] == "card":
                render_card(s["v"], cfg, s["n"], p)
            else:
                render_shot(cfg, s, p, tmp, vis)
            parts.append(p)
            print(f"shot {j + 1}/{len(segs)}", flush=True)
        lst = os.path.join(tmp, "list.txt")
        open(lst, "w").write("".join(f"file '{p}'\n" for p in parts))
        wav = os.path.join(tmp, "mix.wav")
        build_audio(cfg, seq, total, wav, tmp)
        extra, chains, n_in = [], [], 1
        last = "0:v"
        lt = cfg.get("lower_third")
        if lt:
            ltp = os.path.join(tmp, "lt.png")
            lower_third(cfg, ltp)
            lt0 = next(s["t0"] for s in seq if s.get("i") == lt["clip"]) + 0.4
            d = lt["dur"]
            extra += ["-loop", "1", "-framerate", str(fps), "-t", str(d), "-i", ltp]
            chains.append(f"[{n_in}:v]format=rgba,fade=in:st=0:d=0.35:alpha=1,fade=out:st={d - 0.35}:d=0.35:alpha=1,"
                          f"setpts=PTS+{lt0}/TB[lt];[{last}][lt]overlay=0:0:eof_action=pass[v1]")
            last, n_in = "v1", n_in + 1
        intro = cfg.get("intro")
        if intro:                                    # Max split-screen opening over the cold open
            X = intro.get("dissolve", 0.6)
            if intro.get("persist"):                 # panel stays on screen until the outro begins
                D, X = next(s["t0"] for s in seq if s.get("card") == "end"), 0.0
            else:
                D = intro["dur"]
            nI = int(round(D * fps))
            mov = os.path.join(tmp, "intro.mov")
            p = subprocess.Popen(["ffmpeg", "-nostdin", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgba",
                                  "-s", f"{OW}x{OH}", "-r", str(fps), "-i", "-", "-c:v", "qtrle", mov],
                                 stdin=subprocess.PIPE)
            for im in intro_panel_frames(cfg, nI, fps):
                p.stdin.write(im.tobytes())
            p.stdin.close()
            p.wait()
            extra += ["-i", mov]
            fo = f",fade=out:st={D - X}:d={X}:alpha=1" if X else ""   # X=0: hard cut to full frame (on a pause)
            chains.append(f"[{last}]split[im][ic];[ic]trim=end={D},crop={OW // 2}:{OH}:{OW // 4}:0,format=rgba"
                          f"{fo}[ir];[im][ir]overlay={OW // 2}:0:eof_action=pass[i2];"
                          f"[{n_in}:v]format=rgba{fo}[ip];"
                          f"[i2][ip]overlay=0:0:eof_action=pass[v2]")
            last, n_in = "v2", n_in + 1
        graph = ";".join(chains + [f"[{last}]format=yuv420p[v]"])
        run(["ffmpeg", "-nostdin", "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", lst,
             *extra, "-i", wav,
             "-filter_complex", graph, "-map", "[v]", "-map", f"{n_in}:a",
             "-c:v", "libx264", "-preset", "slow", "-crf", "16", "-profile:v", "high", "-level", "4.2",
             "-pix_fmt", "yuv420p", "-r", str(fps), "-g", str(fps * 2),
             "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv",
             "-c:a", "aac", "-b:a", "320k", "-ar", str(SR), "-t", f"{len(frames) / fps:.3f}",
             "-movflags", "+faststart", out])
    print(f"{out}: {total:.2f}s, {len(segs)} shots")


def preview(cfg_path, out_dir):
    """Stills of the intro panel and outro card for a side-by-side check with the reference."""
    cfg = C.load_json(cfg_path)
    fps = cfg["fps"]
    if cfg.get("intro"):
        im = list(intro_panel_frames(cfg, int(fps * 2), fps))[-1]
        im.save(os.path.join(out_dir, "intro_panel.png"))
    im = list(outro_frames(cfg, int(fps * 4), fps))[2 * fps]
    im.save(os.path.join(out_dir, "outro.png"))


if __name__ == "__main__":
    if "--preview" in sys.argv:
        preview(sys.argv[1], sys.argv[sys.argv.index("--preview") + 1])
    else:
        render(sys.argv[1], clean="--clean" in sys.argv[2:])
