"""Find phrase boundaries in Ben's word transcript and snap them to the quietest 20 ms point nearby."""
import json, re, sys, numpy as np
sys.path.insert(0, "/home/user/crash2claim/ad-studio")
from studio.transcribe import load_audio
SR = 16000
TR = json.load(open("/home/user/crash2claim/ad-studio/participants/ben/transcript_sep1.json"))
W = [w for s in TR for w in s["words"]]
AUD = None
def norm(s): return re.sub(r"[^a-z0-9']", "", s.lower())
def find(phrase, after=0.0):
    p = [norm(x) for x in phrase.split()]
    for i in range(len(W)):
        if W[i]["s"] < after: continue
        if all(i + k < len(W) and norm(W[i + k]["w"]) == p[k] for k in range(len(p))):
            return i
    raise KeyError(phrase)
def rms(a, b):
    x = AUD[int(a * SR):int(b * SR)]
    return 20 * np.log10(np.sqrt((x ** 2).mean()) + 1e-9)
def dip(lo, hi):
    best, bt = 1e9, lo
    t = lo
    while t <= hi:
        r = rms(t - 0.01, t + 0.01)
        if r < best: best, bt = r, t
        t += 0.01
    return round(bt, 2), round(best, 1)
def span(first, last, after=0.0):
    global AUD
    if AUD is None: AUD = load_audio("/home/user/crash2claim/ad-studio/media/ben/raw/ben_sep1.m4a")
    i = find(first, after); j = find(last, W[i]["s"]) + len(last.split()) - 1
    s, e = W[i]["s"], W[j]["e"]
    ps = W[i - 1]["e"] if i > 0 else s - 0.4
    ne = W[j + 1]["s"] if j + 1 < len(W) else e + 0.4
    a, ra = dip(max(ps, s - 0.35), s + 0.03)
    b, rb = dip(e - 0.03, min(ne, e + 0.35))
    text = "".join(w["w"] for w in W[i:j + 1]).strip()
    return a, b, text, ra, rb
if __name__ == "__main__":
    for line in sys.stdin:
        if "|" in line:
            parts = [x.strip() for x in line.split("|")]
            print(span(parts[0], parts[1], float(parts[2]) if len(parts) > 2 else 0.0))
