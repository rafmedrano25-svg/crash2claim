"""Crash2Claim Social Cover V1: branded 1080x1920 covers for TikTok / Instagram Shorts.

  python3 -m studio.cover participants/<p>/covers.json            # every cover in the list
  python3 -m studio.cover participants/<p>/covers.json --only <video-stem>
  python3 -m studio.cover participants/<p>/covers.json --grid      # also a simulated TikTok grid
  python3 -m studio.cover --zip                                     # zip output/thumbnails/social/

Design and every position live in templates/social-cover-v1/cover.json (approved; do not edit
without the user's approval). A covers list gives, per video: the headline lines, which lines are
orange, and the still (source video, time, optional clip). Output: one PNG per video at
output/thumbnails/social/<Name>/<video stem>.png, plus a check that every word sits inside the
TikTok / Instagram profile-grid safe area.

The still is a real frame of the interview (no retouching). The face is found with OpenCV and
placed with the eyes at `eye_y`. Give each participant one `scale` (their camera distance does
not change, so faces stay the approved size; first time: face_width / detected face width);
give `eye` too to fix the framing of one still by hand.
"""
import argparse
import glob
import json
import os
import subprocess
import sys
import tempfile
import zipfile

from PIL import Image, ImageDraw, ImageEnhance, ImageFilter

from . import common as C

TEMPLATE = "templates/social-cover-v1/cover.json"
OUT = "output/thumbnails/social"


def tpl():
    return C.load_json(C.path(TEMPLATE))


def _rgb(v):
    return tuple(v)


def _ink_top(size, weight, s="H"):
    return C.font(size, weight).getbbox(s)[1]


def grab(source, t, clip=None):
    """One frame of the source video at t seconds (lossless PNG), cropped to clip=[x0,y0,x1,y1]."""
    fd, png = tempfile.mkstemp(suffix=".png")
    os.close(fd)
    subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", "-ss", f"{t}", "-i", C.path(source),
                    "-frames:v", "1", png], check=True)
    im = Image.open(png).convert("RGB")
    os.remove(png)
    return im.crop(tuple(clip)) if clip else im


def find_face(im):
    """(eye_x, eye_y, face_w) of the largest face, or None."""
    import cv2
    import numpy as np
    g = cv2.cvtColor(np.asarray(im), cv2.COLOR_RGB2GRAY)
    cc = cv2.CascadeClassifier(cv2.data.haarcascades + "haarcascade_frontalface_default.xml")
    faces = cc.detectMultiScale(g, 1.1, 6, minSize=(120, 120))
    if not len(faces):
        return None
    x, y, w, h = max(faces, key=lambda f: f[2] * f[3])
    return x + w / 2, y + 0.42 * h, w


def photo(im, still, T):
    """The photo area: W x photo_bottom, navy where the frame does not reach, plus its alpha mask."""
    W, P = T["size"][0], T["photo"]
    navy = _rgb(T["colors"]["navy"])
    if "eye" in still:
        eye = still["eye"]
        if still.get("clip"):
            eye = (eye[0] - still["clip"][0], eye[1] - still["clip"][1])
    f = None if "eye" in still and "scale" in still else find_face(im)
    if f is None and not ("eye" in still and "scale" in still):
        raise SystemExit(f"no face found in {still['source']} @ {still['t']}s: give eye + scale by hand")
    if "eye" not in still:
        eye = (f[0], f[1])
    # one scale per participant (same camera distance in every frame) keeps faces the approved size;
    # face_width is only the fallback for a new participant without a scale yet
    scale = still["scale"] if "scale" in still else still.get("face_width", P["face_width"]) / f[2]
    ph = im.resize((round(im.width * scale), round(im.height * scale)), Image.LANCZOS)
    ph = ImageEnhance.Contrast(ph).enhance(P["contrast"])
    if still.get("sharpen"):
        ph = ph.filter(ImageFilter.UnsharpMask(radius=1.6, percent=still["sharpen"], threshold=2))
    bottom = P["bottom"]
    ox = round(W / 2 - eye[0] * scale)
    oy = min(0, round(P["eye_y"] - eye[1] * scale))
    layer = Image.new("RGB", (W, bottom), navy)
    if ph.width < W:      # narrow phone-portrait source: soft, dimmed extension of the same frame at the sides
        k = W / ph.width
        bg = ph.resize((W, round(ph.height * k)), Image.LANCZOS).filter(ImageFilter.GaussianBlur(P["side_blur"]))
        bg = Image.blend(bg, Image.new("RGB", bg.size, navy), P["side_dim"])
        layer.paste(bg, (0, round(oy * k)))
        sm = Image.new("L", ph.size, 255)
        sd = ImageDraw.Draw(sm)
        e = P["side_feather"]
        for x in range(e):
            sd.line([(x, 0), (x, ph.height)], fill=int(255 * x / e))
            sd.line([(ph.width - 1 - x, 0), (ph.width - 1 - x, ph.height)], fill=int(255 * x / e))
        layer.paste(ph, (ox, oy), sm)
        ox, ph = 0, bg
    else:
        layer.paste(ph, (ox, oy))
    m = Image.new("L", (W, bottom), 0)
    md = ImageDraw.Draw(m)
    top = max(0, oy)
    md.rectangle([max(0, ox), top, min(W, ox + ph.width) - 1, bottom], fill=255)
    fade = P["fade"]
    for y in range(fade):      # photo-to-navy transition
        md.line([(0, bottom - fade + y), (W, bottom - fade + y)], fill=int(255 * (1 - y / fade) ** 1.6))
    if top > 0:
        for y in range(60):
            md.line([(0, top + y), (W, top + y)], fill=int(255 * y / 60))
    return layer, m, scale


def render(entry, name, out, T=None, im=None):
    """Draw one cover. Returns a report dict (headline size, lowest text pixel, safe-area check)."""
    T = T or tpl()
    W, H = T["size"]
    col = {k: _rgb(v) for k, v in T["colors"].items()}
    L = T["margin_x"]
    still = entry["still"]
    img = Image.new("RGB", (W, H), col["navy"])
    if im is None:
        im = grab(still["source"], still["t"], still.get("clip"))
    layer, m, scale = photo(im, still, T)
    img.paste(layer, (0, 0), m)
    d = ImageDraw.Draw(img)
    lg = T["logo"]
    f = C.font(lg["size"], lg["weight"])
    x, y = L, lg["top"] - _ink_top(lg["size"], lg["weight"])
    for part, c in (("Crash", "white"), ("2", "orange"), ("Claim", "white")):
        d.text((x, y), part, font=f, fill=col[c])
        x += f.getlength(part)
    tg = T["tagline"]
    f = C.font(tg["size"], tg["weight"])
    x, y = L, tg["top"] - _ink_top(tg["size"], tg["weight"])
    for ch in tg["text"]:
        d.text((x, y), ch, font=f, fill=col["white"])
        x += f.getlength(ch) + tg["tracking"] * tg["size"]
    r = T["rule"]
    d.rectangle([L, r["top"], L + r["w"], r["top"] + r["h"]], fill=col["orange"])
    hd = T["headline"]
    lines, accent = entry["headline"], set(entry.get("accent", []))
    size, wt = hd["max_size"], hd["weight"]
    while max(C.font(size, wt).getlength(l) for l in lines) > W - 2 * L:
        size -= 2
    f = C.font(size, wt)
    lh = int(size * hd["line_height"])
    y = hd["top"]
    for l in lines:
        d.text((L, y - _ink_top(size, wt)), l, font=f, fill=col["orange"] if l in accent else col["white"])
        y += lh
    head_bottom = y - lh + f.getbbox("H")[3] - _ink_top(size, wt)
    nm = T["name"]
    fn = C.font(nm["size"], nm["weight"])
    ny = head_bottom + nm["gap"]
    d.text((L, ny - _ink_top(nm["size"], nm["weight"])), name, font=fn, fill=col["white"])
    name_bottom = ny + fn.getbbox(name)[3] - _ink_top(nm["size"], nm["weight"])
    os.makedirs(os.path.dirname(out), exist_ok=True)
    img.save(out, optimize=True)
    sa = T["safe_area"]
    words = len(" ".join(lines).split())
    rep = {"out": out, "scale": round(scale, 3), "headline_size": size, "name_bottom": int(name_bottom), "words": words,
           "safe": sa["top"] <= lg["top"] and name_bottom <= sa["text_bottom"],
           "words_ok": T["headline"]["words"][0] <= words <= T["headline"]["words"][1]}
    return rep


def grid(pngs, out):
    """Simulated TikTok profile grid: 3 columns of centre 3:4 crops with a view-count overlay."""
    W = 1080
    tw = (W - 8) // 3
    th = tw * 4 // 3
    rows = (len(pngs) + 2) // 3
    img = Image.new("RGB", (W, 430 + rows * (th + 4) + 20), (255, 255, 255))
    d = ImageDraw.Draw(img)

    def ctr(t, y, s, w, c):
        f = C.font(s, w)
        d.text((W / 2 - f.getlength(t) / 2, y), t, font=f, fill=c)
    d.ellipse([W // 2 - 70, 50, W // 2 + 70, 190], fill=(15, 46, 67))
    ctr("C2C", 100, 30, 800, (255, 255, 255))
    ctr("@crash2claim", 210, 38, 700, (20, 20, 20))
    ctr("Simulated profile grid (preview only)", 262, 28, 400, (90, 90, 90))
    d.text((W / 6 - 50, 355), "Videos", font=C.font(30, 600), fill=(20, 20, 20))
    d.line([(0, 420), (W, 420)], fill=(225, 225, 225), width=2)
    d.rectangle([W / 6 - 60, 414, W / 6 + 60, 420], fill=(20, 20, 20))
    for i, p in enumerate(pngs):
        x, y = (i % 3) * (tw + 4), 430 + (i // 3) * (th + 4)
        t = Image.open(p).convert("RGB").crop((0, 240, 1080, 1680)).resize((tw, th), Image.LANCZOS)
        img.paste(t, (x, y))
        ty = y + th - 34
        d.polygon([(x + 14, ty), (x + 14, ty + 22), (x + 32, ty + 11)], outline=(255, 255, 255), width=3)
        d.text((x + 40, ty - 6), "1.2K", font=C.font(26, 700), fill=(255, 255, 255),
               stroke_width=2, stroke_fill=(0, 0, 0))
    img.save(out)
    return out


def run_list(path, only=None, make_grid=False):
    spec = C.load_json(path)
    T = tpl()
    name, folder = spec["on_screen_name"], spec.get("folder", spec["on_screen_name"])
    defaults = spec.get("still_defaults", {})
    reps, heads = [], {}
    for e in spec["covers"]:
        stem = os.path.splitext(os.path.basename(e["video"]))[0]
        if only and only != stem:
            continue
        e = dict(e, still=dict(defaults, **e["still"]))
        key = " ".join(e["headline"]).upper()
        if key in heads:
            raise SystemExit(f"headline reused: '{key}' ({heads[key]} and {stem})")
        heads[key] = stem
        rep = render(e, e.get("name", name), C.path(OUT, folder, stem + ".png"), T)
        reps.append(rep)
        flag = "PASS" if rep["safe"] and rep["words_ok"] else "FAIL"
        print(f"  {flag} {folder}/{stem}.png  headline {rep['headline_size']}px, {rep['words']} words, "
              f"name ends y={rep['name_bottom']} (limit {T['safe_area']['text_bottom']}), photo scale {rep['scale']}")
    if make_grid and reps:
        print("  grid:", grid([r["out"] for r in reps], C.path(OUT, folder, "_TikTok_Grid_Preview.png")))
    return all(r["safe"] and r["words_ok"] for r in reps)


def make_zip():
    root = C.path(OUT)
    out = C.path("output", "thumbnails", "Crash2Claim_Social_Covers.zip")
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        for p in sorted(glob.glob(os.path.join(root, "*", "*.png"))):
            if os.path.basename(p).startswith("_") or os.path.basename(os.path.dirname(p)).startswith("_"):
                continue
            z.write(p, os.path.relpath(p, root))
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("lists", nargs="*")
    ap.add_argument("--only")
    ap.add_argument("--grid", action="store_true")
    ap.add_argument("--zip", action="store_true")
    a = ap.parse_args()
    ok = True
    for p in a.lists:
        print(p)
        ok &= run_list(p, a.only, a.grid)
    if a.zip:
        print("zip:", make_zip())
    sys.exit(0 if ok else 1)


if __name__ == "__main__":
    main()
