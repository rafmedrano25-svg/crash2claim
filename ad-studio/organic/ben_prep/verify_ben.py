import sys, re, json, numpy as np
sys.path.insert(0, "/home/user/crash2claim/ad-studio"); sys.path.insert(0, "/home/user/crash2claim/ad-studio/organic")
from studio.transcribe import load_audio, text_of
SR = 16000
A = load_audio("media/ben/raw/ben_sep1.m4a")
norm = lambda s: re.sub(r"[^a-z0-9' ]", "", s.lower().replace("-", " ")).split()
def hear(a, b):
    x = A[int(a*SR):int(b*SR)].copy(); f = int(0.012*SR)
    x[:f] *= np.linspace(0,1,f); x[-f:] *= np.linspace(1,0,f)
    pad = np.zeros(SR//2, np.float32)
    return text_of(np.concatenate([pad, x, pad])).strip()
mode = sys.argv[1]
if mode == "shorts":
    import importlib.util
    src = open("organic/ben_shorts.py").read()
    start = src.index("SHORTS = {"); end = src.index("\n}\n", start) + 3
    ns = {}; exec(src[start:end], ns)
    for k, s in ns["SHORTS"].items():
        for a, b, text, *_ in s["bites"]:
            h = hear(a, b); ok = norm(h) == norm(text)
            print(("OK  " if ok else "DIFF"), k, a, b, "\n   WANT:", text, "\n   HEAR:", h)
else:
    c = json.load(open("participants/ben/youtube.json"))
    for cl in c["clips"]:
        a, b = cl["a"]; h = hear(a, b)
        print(a, b, "| start:", h[:70], "| end:", h[-60:])
