"""Turn a Zoom phone-camera recording (upright strip inside a 16:9 frame) into a
1920x1080 studio source for the 9:16 ad engine.

    python3 -m studio.strip_source IN.mp4 OUT.mp4 --strip 437,0,404,720

The strip is stabilized shot by shot (split at hard cuts, so the stabilizer never smooths
across an edit), scaled to full height and centred. Everything outside it stays black;
set the participant's "frame_bounds" to the strip so crops never reach the black.
Frame count and frame rate are unchanged, so the audio and transcript keep their timing.
"""
import argparse
import os
import subprocess
import tempfile

import numpy as np

OW, OH = 1920, 1080


def cut_points(src, strip, fps, min_gap=0.6):
    x, y, w, h = strip
    sw, sh = max(2, w // 4), max(2, h // 4)
    raw = subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-i", src, "-vf",
                          f"crop={w}:{h}:{x}:{y},scale={sw}:{sh}", "-f", "rawvideo", "-pix_fmt", "gray", "-"],
                         capture_output=True, check=True).stdout
    f = np.frombuffer(raw, np.uint8).reshape(-1, sh, sw).astype(np.float32)
    d = np.abs(np.diff(f, axis=0)).mean((1, 2))
    med = np.array([np.median(d[max(0, i - 12):i + 12]) for i in range(len(d))])
    cuts = [0]
    for i in range(len(d)):
        if d[i] > max(9, 4 * med[i]) and (i + 1 - cuts[-1]) >= min_gap * fps:
            cuts.append(i + 1)
    return cuts, len(f)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("src")
    ap.add_argument("out")
    ap.add_argument("--strip", default="437,0,404,720")
    ap.add_argument("--fps", type=int, default=25)
    a = ap.parse_args()
    strip = [int(v) for v in a.strip.split(",")]
    x, y, w, h = strip
    fw = round(w * OH / h / 2) * 2
    cuts, n = cut_points(a.src, strip, a.fps)
    bounds = list(zip(cuts, cuts[1:] + [n]))
    with tempfile.TemporaryDirectory() as tmp:
        parts = []
        for j, (f0, f1) in enumerate(bounds):
            trf, p = os.path.join(tmp, "t.trf"), os.path.join(tmp, f"p{j:03d}.mp4")
            src = ["-ss", f"{f0 / a.fps:.4f}", "-t", f"{(f1 - f0 + 2) / a.fps:.4f}", "-i", a.src]
            crop = f"crop={w}:{h}:{x}:{y},trim=end_frame={f1 - f0},setpts=PTS-STARTPTS"
            subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", *src, "-vf",
                            f"{crop},vidstabdetect=shakiness=5:accuracy=15:result={trf}", "-f", "null", "-"], check=True)
            subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", *src, "-vf",
                            f"{crop},vidstabtransform=input={trf}:smoothing=10:zoom=2:optzoom=0:interpol=bicubic,"
                            f"scale={fw}:{OH}:flags=lanczos,pad={OW}:{OH}:(ow-iw)/2:0:black,format=yuv420p",
                            "-frames:v", str(f1 - f0), "-r", str(a.fps), "-c:v", "libx264", "-preset", "medium",
                            "-crf", "12", "-an", p], check=True)
            parts.append(p)
        lst = os.path.join(tmp, "l.txt")
        open(lst, "w").write("".join(f"file '{p}'\n" for p in parts))
        subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", lst,
                        "-i", a.src, "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "copy", a.out], check=True)
    x0 = (OW - fw) // 2
    print(f"{a.out}: {n} frames, {len(bounds)} shots; frame_bounds [{x0}, {x0 + fw}]")


if __name__ == "__main__":
    main()
