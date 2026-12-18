"""Word-level transcript in the engine's format (Ann Standard step 2).

  python3 -m studio.transcribe media/<p>/edit/<p>_edit.mp4 participants/<p>/transcript_edit.json

faster-whisper medium.en, CPU int8, beam 5, word timestamps. Audio is decoded to
16 kHz float numpy first (passing the file directly hits a PyAV issue here).
Whisper word times on interview audio can be 0.3-0.6 s off: never cut on them
without `studio.bites verify`.
"""
import json
import subprocess
import sys

import numpy as np


def load_audio(path, sr=16000):
    raw = subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-i", path, "-ac", "1", "-ar", str(sr),
                          "-f", "f32le", "-"], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32)


_model = None


def model():
    global _model
    if _model is None:
        from faster_whisper import WhisperModel
        _model = WhisperModel("medium.en", device="cpu", compute_type="int8")
    return _model


def text_of(audio, sr=16000):
    segs, _ = model().transcribe(audio, beam_size=5, language="en", condition_on_previous_text=False)
    return " ".join(s.text.strip() for s in segs)


def main():
    src, out = sys.argv[1], sys.argv[2]
    segs, _ = model().transcribe(load_audio(src), beam_size=5, word_timestamps=True, language="en",
                                 condition_on_previous_text=False)
    res = [{"start": round(s.start, 2), "end": round(s.end, 2), "text": s.text,
            "words": [{"w": w.word, "s": round(w.start, 2), "e": round(w.end, 2)} for w in s.words]}
           for s in segs]
    json.dump(res, open(out, "w"), indent=0)
    for s in res:
        print(f"{s['start']:7.2f}-{s['end']:7.2f} {s['text'].strip()}")


if __name__ == "__main__":
    main()
