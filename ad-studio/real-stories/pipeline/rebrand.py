"""Replace only the end card of a finished edit. Nothing before the card is re-encoded.

    python3 -m pipeline.rebrand stories/ann.json

The original video packets up to the card and every audio packet are copied as
they are. Only the card is encoded, with settings whose stream headers equal the source's
(checked), so the join plays as one stream. The card's background, fade-in and length are kept.
"""
import json
import os
import subprocess
import sys

import av
import cv2
import numpy as np

from . import outro
from .uncaption import stream

STD = json.load(open(f"{outro.HERE}/standard.json"))
W, H = outro.W, outro.H


def clean_background(card):
    """The original card's own gradient, fitted from every pixel no artwork covers. Removes its banding too."""
    y, x = np.mgrid[0:H, 0:W].astype(np.float64)
    art = ((card[..., 0] > 50) | (card[..., 1] > 75)).astype(np.uint8)      # navy never gets this bright
    ok = cv2.dilate(art, np.ones((25, 25), np.uint8)) == 0
    ok[:22] = ok[-22:] = 0
    best = None
    for cy in range(840, 901, 10):
        r = np.hypot((x - W / 2) / 800, (y - cy) / 1200)
        A = np.stack([r[ok][::53] ** i for i in range(6)], 1)
        c = np.linalg.lstsq(A, card[ok][::53], rcond=None)[0]
        e = np.abs(A @ c - card[ok][::53]).mean()
        if best is None or e < best[0]:
            best = (e, r, c)
    e, r, c = best
    bg = np.stack([r ** i for i in range(6)], 2) @ c
    return bg + np.random.default_rng(1).uniform(-0.6, 0.6, (H, W, 1)), e


def rebrand(st, v):
    cfg, out = st["rebrand"], f"output/{v['output']}"
    cut = cfg["card_frame"]
    if os.path.exists(out):
        raise SystemExit(f"{out} exists; not overwriting")
    old = [f[..., ::-1].astype(np.float64) for n, f in enumerate(stream(v["source"])) if n >= cut]
    bg, err = clean_background(old[len(old) // 2])
    l = outro.layout(STD["outro"], st["end_card"])
    k = l[..., 3:] / 255
    card = bg * (1 - k) + l[..., :3] * k

    tmp, x = f"cache/{st['id']}-card.mp4", v["x264"]
    e = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", "24", "-i", "-",
                          "-vf", "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p,setsar=1", "-c:v", "libx264", "-preset", x["preset"],
                          "-crf", x["crf"], "-level", x["level"], "-profile:v", "high", "-colorspace", "bt709", "-color_range", "tv",
                          *(["-color_primaries", "bt709", "-color_trc", "bt709"] if x.get("primaries", True) else []), tmp], stdin=subprocess.PIPE)
    for i in range(len(old)):
        e.stdin.write(np.clip(card * min(1, (i + 1) / cfg["fade"]) + 0.5, 0, 255).astype(np.uint8).tobytes())
    e.stdin.close()
    assert e.wait() == 0

    src, new = av.open(v["source"]), av.open(tmp)
    sv, sa, nv = src.streams.video[0], src.streams.audio[0], new.streams.video[0]
    if nv.codec_context.extradata != sv.codec_context.extradata:
        raise SystemExit("card encoder settings do not match the source stream: " + nv.codec_context.extradata.hex())
    dst = av.open(out, "w", options={"movflags": "+faststart"})
    ov, oa = dst.add_stream_from_template(sv), dst.add_stream_from_template(sa)
    step = int(1 / (24 * sv.time_base))
    pk = [p for p in src.demux(sv, sa) if p.size]
    at = next(i for i, p in enumerate(pk) if p.stream is sv and p.pts == cut * step)
    assert all(p.pts < cut * step for p in pk[:at] if p.stream is sv), "a story frame depends on the old card"
    tail = [p for p in new.demux(nv) if p.size]
    scale = nv.time_base / sv.time_base
    for p in tail:
        p.pts, p.dts, p.duration = (int(q * scale) + o for q, o in ((p.pts, cut * step), (p.dts, cut * step), (p.duration, 0)))
        p.time_base = sv.time_base
    video = [p for p in pk[:at] if p.stream is sv] + tail
    audio = [p for p in pk if p.stream is sa]
    for p in sorted(video + audio, key=lambda p: float(p.dts * p.time_base)):
        p.stream = ov if p.stream.type == "video" else oa
        dst.mux(p)
    dst.close()
    print(f"{out}: {len(video) - len(tail)} video and {len(audio)} audio packets copied, {len(tail)} card frames new, background fit {err:.2f}/255")


if __name__ == "__main__":
    st = json.load(open(sys.argv[1]))
    os.makedirs("output", exist_ok=True)
    for v in st["rebrand"]["versions"]:
        rebrand(st, v)
