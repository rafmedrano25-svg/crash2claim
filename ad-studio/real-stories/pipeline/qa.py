"""QA for a finished Real Stories video.

    python3 -m pipeline.qa stories/max.json output/<file>.mp4 [--words]

Checks spec, loudness, voice dominance, black frames, and (--words, needs
faster-whisper) that every spoken word survived the mix. Writes a contact sheet.
"""
import json
import re
import subprocess
import sys

import numpy as np

from .finish import SR, STD, V, load, voice_activity


def sh(*a):
    p = subprocess.run(a, capture_output=True, text=True)
    return p.stdout + p.stderr


def words(path):
    from faster_whisper import WhisperModel
    a = load(path).mean(1)[::3].astype("f4")
    seg, _ = WhisperModel("small.en", device="cpu", compute_type="int8").transcribe(a, language="en", word_timestamps=True)
    return [re.sub(r"[^a-z']", "", w.word.lower()) for s in seg for w in s.words]


def main(story, out, *flags):
    st, res = json.load(open(story)), []

    def check(name, ok, info):
        res.append(ok)
        print(("PASS " if ok else "FAIL ") + name + ": " + info)
    want = (st["content_frames"] + STD["outro"]["frames"]) / V["fps"]
    j = json.loads(subprocess.run(["ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", out], capture_output=True, text=True).stdout)
    v = next(s for s in j["streams"] if s["codec_type"] == "video")
    a = next(s for s in j["streams"] if s["codec_type"] == "audio")
    check("video", (v["codec_name"], v["width"], v["height"], v["r_frame_rate"], v["pix_fmt"]) == ("h264", 1080, 1920, "24/1", "yuv420p"),
          f"{v['codec_name']} {v['width']}x{v['height']} {v['r_frame_rate']} {v['pix_fmt']} {int(v['bit_rate']) / 1e6:.1f} Mbps")
    check("audio", a["codec_name"] == "aac" and a["sample_rate"] == "48000", f"{a['codec_name']} {a['sample_rate']} Hz {int(a['bit_rate']) // 1000} kbps")
    check("length", abs(float(v["duration"]) - want) < 0.05, f"{float(v['duration']):.2f} s, outro {STD['outro']['frames'] / V['fps']:.2f} s")
    e = sh("ffmpeg", "-hide_banner", "-i", out, "-af", "ebur128=peak=true", "-vn", "-f", "null", "-")
    e = e[e.rindex("Summary"):]
    i, tp = float(re.search(r"I:\s+(-?[\d.]+)", e)[1]), float(re.search(r"Peak:\s+(-?[\d.]+)", e)[1])
    check("loudness", -1.5 <= i - STD["audio"]["lufs"] <= 0.5 and tp <= -1.0, f"{i} LUFS, {tp} dBTP")
    z = np.load(f"cache/render/{st['id']}-stems.npz")
    g, y, src = 10 ** (float(np.load(f"cache/render/{st['id']}-gain.npy")) / 20), load(out), load(st["source"])
    m = min(len(y), len(src), len(z["base"]))
    left = y[:m] / g - z["sfx"][:m] - z["logo"][:m] - src[:m]        # what remains after removing the added effects and the original mix
    r = 10 * np.log10((left ** 2).mean() / (src[:m] ** 2).mean())
    check("original mix intact", r < -30, f"start to {m / SR:.1f} s, difference {r:.0f} dB (encoding noise only)")
    va = voice_activity(load(st["source"])[: len(z["base"])])
    va = np.pad(va, (0, len(z["base"]) - len(va)))
    k = SR // 10
    r = lambda x: np.sqrt((x[: len(x) // k * k].reshape(-1, k, 2).astype(float) ** 2).mean((1, 2)))
    m = va[: len(va) // k * k].reshape(-1, k).mean(1) > 0.9
    d = 20 * np.log10(r(z["sfx"])[m].clip(1e-7) / r(z["base"])[m])
    check("voice dominant", np.percentile(d, 95) <= STD["audio"]["max_sfx_over_voice_db"], f"effects under speech: median {np.median(d):.0f} dB, loudest 5% {np.percentile(d, 95):.0f} dB")
    b = sh("ffmpeg", "-hide_banner", "-i", out, "-vf", "blackdetect=d=0.03:pix_th=0.03", "-an", "-f", "null", "-")
    check("no black frames", "black_start" not in b, "none" if "black_start" not in b else b[b.index("black_start"):][:60])
    if "--words" in flags:
        x, y = words(st["source"]), words(out)
        check("words intact", x == y, f"{len(y)} words" if x == y else f"source {x}\nfinal  {y}")
    sheet = out.replace(".mp4", "-sheet.jpg")
    sh("ffmpeg", "-v", "error", "-y", "-i", out, "-vf", "fps=2,scale=200:-1,tile=11x4", "-frames:v", "1", "-q:v", "3", sheet)
    print("sheet", sheet)
    sys.exit(0 if all(res) else 1)


if __name__ == "__main__":
    main(*sys.argv[1:])
