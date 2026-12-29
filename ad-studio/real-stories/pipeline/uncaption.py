"""Remove a burned-in caption (static text over a static dark panel) from a reenactment.

Only for approved edits that arrive with text baked in; ask for a text-free export first.

1. The panel is one flat colour with a per-row opacity. Both are solved from the frame
   pairs where the caption pops on and off, then inverted: that part is exact recovery.
2. The letter strokes are filled with real pixels from other frames of the same shot. For
   every hidden pixel, candidate frames and motions are tried and the one whose visible
   surroundings match best wins. Spatial inpainting (LaMa, Apache-2.0, ONNX) is only the
   fallback where no other frame shows the pixel.

    python3 -m pipeline.uncaption stories/max.json
"""
import json
import os
import subprocess
import sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor

import cv2
import numpy as np
from scipy.signal import savgol_filter
from scipy.sparse import csc_matrix
from scipy.sparse.linalg import splu

LAMA = "https://huggingface.co/Carve/LaMa-ONNX/resolve/main/lama_fp32.onnx"
W, H = 1080, 1920


def stream(path, fps=24):
    """Frames on the true timeline (constant rate, honours start offsets), so picture stays in sync with sound."""
    p = subprocess.Popen(["ffmpeg", "-v", "quiet", "-i", path, "-an", "-fps_mode", "cfr", "-r", str(fps), "-f", "rawvideo", "-pix_fmt", "bgr24", "-"],
                         stdout=subprocess.PIPE)
    while True:
        b = p.stdout.read(W * H * 3)
        if len(b) < W * H * 3:
            break
        yield np.frombuffer(b, np.uint8).reshape(H, W, 3).copy()
    p.stdout.close()
    p.terminate()
    p.wait()


def read_frames(path, a, b):
    out = {}
    for n, f in enumerate(stream(path)):
        if n > b:
            break
        if n >= a:
            out[n] = f.astype(np.float32)
    return out


def find_letters(fr, on, off, rows):
    late = [fr[n] for n in range(on, off, 4)]
    y = np.arange(H)[:, None]
    white = (np.min([f.min(2) for f in late], 0) > 200) & (y > rows[0]) & (y < rows[1])
    bar = np.all([(f[..., 2] > 200) & (f[..., 0] < 110) & (f[..., 1] < 130) for f in late], 0) & (y > rows[0] - 120) & (y < rows[0] + 60)
    return (white | bar).astype(np.uint8)


def panel_alpha(fr, letters, pairs, colour, rows):
    hide = cv2.dilate(letters, np.ones((25, 25))) > 0
    est = []
    for shown, clean in pairs:
        a, b = (cv2.GaussianBlur(fr[k], (0, 0), 2) for k in (shown, clean))
        r = np.zeros(H)
        for y in range(rows[0], rows[1]):
            ok = ~hide[y - 3:y + 4]
            sl = []
            for ch in range(3):
                u, v = b[y - 3:y + 4, :, ch][ok], a[y - 3:y + 4, :, ch][ok]
                w = np.ones_like(u)
                for _ in range(8):
                    A = np.array([[(w * u * u).sum(), (w * u).sum()], [(w * u).sum(), w.sum()]]) + 1e-3 * np.eye(2)
                    g = np.linalg.solve(A, [(w * u * v).sum(), (w * v).sum()])
                    w = 1 / (1 + (np.abs(v - g[0] * u - g[1]) / 2) ** 2)
                sl.append(1 - g[0])
            r[y] = np.median(sl)
        est.append(r)
    a = est[0]
    a[rows[0]:rows[1]] = savgol_filter(a[rows[0]:rows[1]], 61, 3)
    return np.clip(a, 0, 1)


def lama_fill(sess, f, mask, y0, s=600):
    acc, wt, out = np.zeros((s, W, 3)), np.zeros((s, W, 1)), f.copy()
    for x in (0, W - s):
        c = cv2.resize(f[y0:y0 + s, x:x + s], (512, 512), interpolation=cv2.INTER_AREA)
        k = cv2.dilate(cv2.resize(mask[y0:y0 + s, x:x + s], (512, 512), interpolation=cv2.INTER_NEAREST), np.ones((3, 3), np.uint8))
        o = sess.run(None, {"image": (c[..., ::-1] / 255).transpose(2, 0, 1)[None].astype(np.float32),
                            "mask": k[None, None].astype(np.float32)})[0][0].transpose(1, 2, 0)[..., ::-1]
        o = cv2.resize(o, (s, s), interpolation=cv2.INTER_CUBIC)
        w = np.clip(np.minimum(np.arange(s) + 1, s - np.arange(s)) / 120, 0, 1)
        w[slice(0, s // 2) if x == 0 else slice(s // 2, None)] = 1
        acc[:, x:x + s] += o * w[None, :, None]
        wt[:, x:x + s] += w[None, :, None]
    m = mask[y0:y0 + s] > 0
    out[y0:y0 + s][m] = (acc / wt)[m]
    return np.clip(out, 0, 255)


def poisson(mask):
    ys, xs = np.where(mask)
    idx = -np.ones(mask.shape, int)
    idx[ys, xs] = np.arange(len(ys))
    n = len(ys)
    r, c, v = [np.arange(n)], [np.arange(n)], [np.full(n, 4.0)]
    for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
        q = idx[ys + dy, xs + dx]
        k = q >= 0
        r.append(np.arange(n)[k]); c.append(q[k]); v.append(np.full(k.sum(), -1.0))
    lu = splu(csc_matrix((np.concatenate(v), (np.concatenate(r), np.concatenate(c))), shape=(n, n)))

    def solve(base, fill, src):
        res = base.copy()
        for ch in range(3):
            b = np.zeros(n)
            for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
                o = idx[ys + dy, xs + dx] < 0
                b += np.where(o, base[ys + dy, xs + dx, ch], np.where(src[ys, xs] == src[ys + dy, xs + dx], fill[ys, xs, ch] - fill[ys + dy, xs + dx, ch], 0))
            res[ys, xs, ch] = lu.solve(b)
        return res
    return solve


def run(story, only=()):
    cfg = story["uncaption"]
    f0, f1, f2, rows = cfg["on"], cfg["second_line"], cfg["off"], cfg["panel_rows"]
    lo, hi = max(0, f0 - 4), f2 + 5
    cache = f"cache/{story['id']}"
    os.makedirs(f"{cache}/lama", exist_ok=True)
    os.makedirs(f"{cache}/caption-free", exist_ok=True)
    fr = read_frames(story["source"], lo, hi)
    letters = find_letters(fr, f1, f2, cfg["text_rows"])
    alpha = panel_alpha(fr, letters, [(f0, f0 - 1)], cfg["panel_bgr"], rows)
    for n in range(f0, f2 + 1):
        fr[n] = np.clip((fr[n] - alpha[:, None, None] * np.array(cfg["panel_bgr"])) / (1 - alpha[:, None, None]), 0, 255).astype(np.float32)
    # strokes plus their hard drop shadow (an offset copy), with 2 px of margin for compression bleed
    full = cv2.dilate(letters, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5)))
    full |= cv2.warpAffine(full, np.float32([[1, 0, cfg["shadow"][0]], [0, 1, cfg["shadow"][1]]]), (W, H))
    cnt, lab, stat, _ = cv2.connectedComponentsWithStats(1 - full, connectivity=4)
    for q in range(1, cnt):                                       # letter counters: too small and smeared to trust
        if stat[q, cv2.CC_STAT_AREA] < 500:
            full[lab == q] = 1
    first = full.copy()
    first[cfg["first_line_bottom"]:] = 0
    mask = {n: (first if n < f1 else full) for n in range(f0, f2 + 1)}

    sess = None
    fills = {}
    for n in range(f0, f2 + 1):
        p = f"{cache}/lama/{n:04d}.png"
        if not os.path.exists(p):
            if sess is None:
                import onnxruntime as ort
                mp = "cache/lama_fp32.onnx"
                if not os.path.exists(mp):
                    urllib.request.urlretrieve(LAMA, mp)
                sess = ort.InferenceSession(mp, providers=["CPUExecutionProvider"])
            cv2.imwrite(p, lama_fill(sess, fr[n], mask[n], cfg["text_rows"][0] - 70).astype(np.uint8), [cv2.IMWRITE_PNG_COMPRESSION, 1])
        fills[n] = cv2.imread(p).astype(np.float32)

    y0, y1 = cfg["text_rows"][0] - 60, cfg["text_rows"][1] + 40
    h = y1 - y0
    roi = {n: f[y0:y1] for n, f in fr.items()}
    seen = {n: (mask[n] == 0 if n in mask else np.ones((H, W), bool)).astype(np.float32) for n in fr}
    donor = {n: cv2.erode(v, np.ones((7, 7), np.uint8)) if n in mask else v for n, v in seen.items()}
    cv2.setNumThreads(1)
    clean = [n for n in fr if n < f0][-1:] + [n for n in fr if n > f2][:3:2]
    sift = {}

    def features(n):
        g = cv2.cvtColor(fr[n].astype(np.uint8), cv2.COLOR_BGR2GRAY)
        ok = cv2.erode(seen[n].astype(np.uint8), np.ones((9, 9), np.uint8))
        return n, cv2.SIFT_create(4000).detectAndCompute(g, ok)
    with ThreadPoolExecutor(4) as ex:
        sift = dict(ex.map(features, fr))

    def rigid(n, k):
        """The two dominant rigid motions n -> k: background and stopped car."""
        (ka, da), (kb, db) = sift[n], sift[k]
        mt = [a for a, b in cv2.BFMatcher().knnMatch(da, db, k=2) if a.distance < 0.75 * b.distance]
        a, b = np.float32([ka[q.queryIdx].pt for q in mt]), np.float32([kb[q.trainIdx].pt for q in mt])
        out = []
        for _ in range(3):
            if len(a) < 12:
                break
            M, inl = cv2.findHomography(a, b, cv2.RANSAC, 2.0)
            if M is None or inl.sum() < 12:
                break
            out.append(M)
            a, b = a[inl[:, 0] == 0], b[inl[:, 0] == 0]
        return out
    sg = cfg.get("window_sigma", 9)
    gx, gy = np.meshgrid(np.arange(W, dtype=np.float32), np.arange(h, dtype=np.float32))

    def agreement(cur, vis, src, sv, sg=sg):
        """Mean colour difference around each pixel, over what is visible in both frames."""
        v = vis * sv
        d = cv2.GaussianBlur(np.abs(cur - src).mean(2) * v, (0, 0), sg)
        c = cv2.GaussianBlur(v, (0, 0), sg)
        e = d / np.maximum(c, 1e-3)
        thin = c <= 0.03                                          # deep inside a letter: judge from further out
        if thin.any():
            d, c2 = (cv2.GaussianBlur(q, (0, 0), 24) for q in (np.abs(cur - src).mean(2) * v, v))
            e = np.where(thin, d / np.maximum(c2, 1e-3), e)
            c = np.maximum(c, c2)
        return np.where((c > 0.01) & (sv > 0.98), e, 1e3).astype(np.float32)

    def finish(n):
        cur, vis = roi[n], seen[n][y0:y1]
        m = vis == 0
        best, fill = np.full((h, W), 1e3, np.float32), fills[n][y0:y1].copy()
        label = np.zeros((h, W), np.int32)                        # which frame each pixel came from

        def offer(src, sv, handicap, tag, sg=sg):
            e = agreement(cur, vis, src, sv, sg) + handicap
            z = m & (e < best)
            best[z], fill[z], label[z] = e[z], src[z], tag
        # 1. scenery and stopped car: straight from the caption-free frames
        half = [k for k in (f1 - 2, f1 - 10, f1 - 18) if k > f0] if n >= f1 else []   # second line not up yet
        for k in clean + half:
            for M in rigid(n, k):
                T = M @ np.array([[1, 0, 0], [0, 1, y0], [0, 0, 1.0]])
                near = (-2, 0, 2) if k in clean else (0,)
                for dx in near:
                    for dy in near:
                        Q = T @ np.array([[1, 0, dx * 0.6], [0, 1, dy * 0.6], [0, 0, 1.0]])
                        src = cv2.warpPerspective(fr[k], Q, (W, h), flags=cv2.INTER_CUBIC | cv2.WARP_INVERSE_MAP)
                        sv = cv2.warpPerspective(donor[k], Q, (W, h), flags=cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP)
                        offer(src, sv, 0.0, k + 1)
        # 2. moving people: nearby frames, searched at half size and then refined
        mv = cfg.get("movers")
        if mv and n >= mv["from"]:
            sub, ms = slice(mv["x"][0], mv["x"][1]), mv.get("window_sigma", 18)
            hs = lambda x: cv2.resize(x, None, fx=0.5, fy=0.5, interpolation=cv2.INTER_AREA)
            c2, v2 = hs(cur[:, sub]), hs(vis[:, sub])
            for dk in (-6, -4, -3, -2, -1, 1, 2, 3, 4, 6):
                k = n + dk
                if k not in fr:
                    continue
                s2, w2 = hs(roi[k][:, sub]), hs(donor[k][y0:y1][:, sub])
                hh, ww = v2.shape
                e2, ox, oy = np.full((hh, ww), 1e3, np.float32), np.zeros((hh, ww), np.float32), np.zeros((hh, ww), np.float32)
                lo_, hi_ = sorted((mv["dx"][0] * dk / 2, mv["dx"][1] * dk / 2))
                for dx in range(int(np.floor(lo_)), int(np.ceil(hi_)) + 1):
                    for dy in range(-2, 3):
                        A = np.float32([[1, 0, -dx], [0, 1, -dy]])
                        q, w = cv2.warpAffine(s2, A, (ww, hh)), cv2.warpAffine(w2, A, (ww, hh))
                        v = v2 * w
                        c = cv2.GaussianBlur(v, (0, 0), ms / 2)
                        e = np.where((c > 0.015) & (w > 0.5), cv2.GaussianBlur(np.abs(c2 - q).mean(2) * v, (0, 0), ms / 2) / np.maximum(c, 1e-3), 1e3)
                        z = e < e2
                        e2[z], ox[z], oy[z] = e[z], dx, dy
                up = lambda x: cv2.resize(x, (sub.stop - sub.start, h), interpolation=cv2.INTER_NEAREST)
                fx, fy = np.zeros((h, W), np.float32), np.zeros((h, W), np.float32)
                fx[:, sub], fy[:, sub] = up(ox) * 2, up(oy) * 2
                inside = np.zeros((h, W), np.float32)
                inside[:, sub] = up(e2) < 900
                for ax in (-1, 0, 1):
                    for ay in (-1, 0, 1):
                        X, Y = gx + fx + ax, gy + fy + ay
                        offer(cv2.remap(roi[k], X, Y, cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE),
                              cv2.remap(donor[k][y0:y1], X, Y, cv2.INTER_LINEAR, borderValue=0) * inside, mv.get("handicap", 6) + 0.3 * abs(dk), 1000 + k, 13)
        # 3. heads: each one moves as a single piece, so features never get assembled from mismatched parts
        for hd in cfg.get("heads", []):
            ks = sorted(int(k) for k in hd["path"])
            if not ks[0] <= n <= ks[-1]:
                continue
            at = lambda k: np.array([np.interp(k, ks, [hd["path"][str(q)][i] for q in ks]) for i in (0, 1)])
            cx, cy = at(n) - (0, y0)
            rx, ry = hd["radius"]
            xa, xb, ya, yb = int(max(0, cx - rx)), int(min(W, cx + rx)), int(max(0, cy - ry)), int(min(h, cy + ry))
            yy, xx = np.mgrid[ya:yb, xa:xb].astype(np.float32)
            c1, v1 = cur[ya:yb, xa:xb], vis[ya:yb, xa:xb]
            hb, hf, hl = np.full(c1.shape[:2], 1e3, np.float32), np.zeros_like(c1), np.zeros(c1.shape[:2], np.int32)
            for k in range(max(ks[0], n - 9), min(ks[-1], max(n + 9, f2 + 3)) + 1):
                if k == n or k not in fr:
                    continue
                g = at(k) - at(n)

                def pick(ox, oy, how=cv2.INTER_LINEAR, st=1):
                    X, Y = xx[::st, ::st] + np.float32(g[0] + ox), yy[::st, ::st] + np.float32(g[1] + oy)
                    return cv2.remap(roi[k], X, Y, how, borderMode=cv2.BORDER_REPLICATE), cv2.remap(donor[k][y0:y1], X, Y, cv2.INTER_LINEAR, borderValue=0)

                def cost(o):
                    q, w = pick(*o, st=2)
                    w = w * v1[::2, ::2]
                    return (np.abs(c1[::2, ::2] - q).mean(2) * w).sum() / w.sum() if w.sum() > 0.15 * w.size else 1e3
                o = min(((i, j) for i in range(-14, 15, 2) for j in range(-8, 9, 2)), key=cost)
                o = min(((o[0] + i / 2, o[1] + j / 2) for i in range(-3, 4) for j in range(-3, 4)), key=cost)
                q, w = pick(*o, cv2.INTER_CUBIC)
                v = w * v1
                e = cv2.GaussianBlur(np.abs(c1 - q).mean(2) * v, (0, 0), 16) / np.maximum(cv2.GaussianBlur(v, (0, 0), 16), 0.02) + 0.5 * cost(o) + 0.25 * abs(k - n)
                z = (w > 0.98) & (e < hb)
                hb[z], hf[z], hl[z] = e[z], q[z], 2000 + k
            r = np.hypot((xx - cx) / rx, (yy - cy) / ry)
            z = (v1 == 0) & (hb < 900) & (r < 1)
            fill[ya:yb, xa:xb][z], best[ya:yb, xa:xb][z], label[ya:yb, xa:xb][z] = hf[z], 0, hl[z]
        good = np.clip((cfg.get("reject", 60) - best) / 8, 0, 1)
        good = cv2.GaussianBlur(np.where(m, good, 1).astype(np.float32), (0, 0), 1.5)[..., None]
        fill = np.where(m[..., None], fill * good + fills[n][y0:y1] * (1 - good), cur).astype(np.float32)
        med = cv2.medianBlur(np.clip(fill, 0, 255).astype(np.uint8), 5).astype(np.float32)
        fill = np.where((np.abs(fill - med).max(2) > cfg.get("speck", 22))[..., None] & m[..., None], med, fill)
        out = fr[n].copy()
        out[y0:y1] = solver[id(mask[n])](cur, fill, label)
        cv2.imwrite(f"{cache}/caption-free/{n:04d}.png", np.clip(out, 0, 255).astype(np.uint8), [cv2.IMWRITE_PNG_COMPRESSION, 1])
        return float((best[m] < 900).mean()), float(np.median(best[m]))
    solver = {id(k): poisson(k[y0:y1] > 0) for k in (first, full)}
    todo = [n for n in range(f0, f2 + 1) if not only or n in only]
    with ThreadPoolExecutor(4) as ex:
        r = np.array(list(ex.map(finish, todo)))
    print(f"caption removed on {len(todo)} frames; {100 * r[:, 0].mean():.0f}% of hidden pixels recovered from real frames, median mismatch {r[:, 1].mean():.1f}/255")


if __name__ == "__main__":
    run(json.load(open(sys.argv[1])), [int(a) for a in sys.argv[2:]])
