"""Procedural hero background: dusk through a rain-speckled windshield.
Navy sky, the same low orange horizon as the left-hand highway photo,
soft out-of-focus street and car lights, beaded rain on the glass,
grain. No people, logos or vehicles; nothing photographic is copied.
"""
import sys
import numpy as np
from PIL import Image, ImageFilter

W, H = 1374, 1145
rng = np.random.default_rng(7)
yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
v = yy / H
u = xx / W


def lerp(a, b, t):
    return a + (b - a) * t[..., None]


def hexc(h):
    h = h.lstrip("#")
    return np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)], np.float32) / 255


# ---- sky: deep navy -> dusky blue -> warm horizon -> dark ground
img = np.zeros((H, W, 3), np.float32)
top, mid, low = hexc("#0a1730"), hexc("#18294a"), hexc("#3a3550")
t1 = np.clip(v / 0.45, 0, 1)
img[:] = lerp(top[None, None].repeat(H, 0).repeat(W, 1), mid, t1)
t2 = np.clip((v - 0.45) / 0.15, 0, 1)
img = lerp(img, low, t2)
HZ = 0.63  # horizon line, matching the left photo's glow
HG = HZ - 0.045
above = np.clip(HG - v, 0, None)
glow = np.where(v < HG, np.exp(-above / 0.085), np.exp(-((v - HG) / 0.05) ** 2)) * (0.45 + 0.55 * np.exp(-((u - 0.66) / 0.42) ** 2))
rose = np.where(v < HG, np.exp(-above / 0.2), 0) * np.exp(-((u - 0.6) / 0.6) ** 2)
img = img + rose[..., None] * (hexc("#6b3a52") - img) * 0.45
img = img + glow[..., None] * (hexc("#ff8a36") - img) * 0.95
core = np.where(v < HG, np.exp(-above / 0.03), np.exp(-((v - HG) / 0.03) ** 2)) * np.exp(-((u - 0.7) / 0.3) ** 2)
img = img + core[..., None] * (hexc("#ffb15c") - img) * 0.7
halo = np.exp(-((v - HZ) / 0.16) ** 2) * np.exp(-((u - 0.6) / 0.6) ** 2)
img = img + halo[..., None] * hexc("#7a3d3a") * 0.35
ground = np.clip((v - HZ - 0.02) / 0.1, 0, 1)
img = lerp(img, hexc("#0b1424"), ground * 0.9)

# out-of-focus treeline along the horizon, like the left photo
prof = smooth_noise_1d = None
r1 = np.random.default_rng(11)
cols = np.cumsum(r1.normal(0, 1, W)); cols = (cols - cols.min()) / (np.ptp(cols) + 1e-6)
cols = np.convolve(cols, np.ones(60) / 60, mode="same")
treetop = (HZ - 0.015 - 0.07 * cols * np.clip((u[0] - 0.05) * 1.6, 0.25, 1) - 0.05 * np.exp(-((u[0] - 0.95) / 0.12) ** 2))
tree = (v > treetop[None, :]).astype(np.float32)
tree_img = Image.fromarray((tree * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(9))
tree = np.asarray(tree_img, np.float32) / 255
img = lerp(img, hexc("#0a1322"), tree * 0.92)

# soft cloud bands in the sky (low-frequency noise)
def smooth_noise(scale, seed):
    r = np.random.default_rng(seed)
    small = r.random((max(2, H // scale), max(2, W // scale))).astype(np.float32)
    im = Image.fromarray((small * 255).astype(np.uint8)).resize((W, H), Image.BICUBIC)
    return np.asarray(im.filter(ImageFilter.GaussianBlur(scale / 2)), np.float32) / 255

clouds = smooth_noise(90, 3) * 0.6 + smooth_noise(40, 4) * 0.4
band = np.exp(-((v - 0.5) / 0.12) ** 2)
img = img + ((clouds - 0.5) * band)[..., None] * np.array([0.10, 0.07, 0.09]) * 1.6

# ---- bokeh: out-of-focus lights, mostly low and to the right; the
# headline corner (top-left) stays calm
bokeh = np.zeros((H, W, 3), np.float32)
warm = [hexc(c) for c in ("#ffb25a", "#ff9447", "#ffc884", "#ff7b3a")]
cool = [hexc(c) for c in ("#a9c4ff", "#d6e2ff")]
for i in range(34):
    x = rng.uniform(0.4, 1.1) * W
    y = (HZ + rng.normal(0.06, 0.07)) * H
    if x < 0.45 * W and y < 0.55 * H:
        continue
    r = rng.uniform(28, 105)
    col = cool[rng.integers(2)] if rng.random() < 0.18 else warm[rng.integers(4)]
    a = rng.uniform(0.05, 0.2)
    d = np.sqrt((xx - x) ** 2 + (yy - y) ** 2) / r
    disc = np.clip((1.0 - d) / 0.12, 0, 1)
    bokeh += (disc * (0.85 + 0.15 * d))[..., None] * col * a
bimg = Image.fromarray((np.clip(bokeh, 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(2.5))
bokeh = np.asarray(bimg, np.float32) / 255
img = 1 - (1 - img) * (1 - bokeh)
# a few small sharp-ish lights near the horizon (distant traffic)
for i in range(26):
    x = rng.uniform(0.35, 1.0) * W
    y = (HZ + rng.uniform(-0.005, 0.03)) * H
    r = rng.uniform(2.5, 6)
    d2 = ((xx - x) ** 2 + (yy - y) ** 2) / r ** 2
    img += np.exp(-d2)[..., None] * (hexc("#ffd29a") if rng.random() < 0.7 else hexc("#ff5a3a")) * 0.9

img_pil = Image.fromarray((np.clip(img, 0, 1) * 255).astype(np.uint8))
img_pil = img_pil.filter(ImageFilter.GaussianBlur(1.2))
img = np.asarray(img_pil, np.float32) / 255

# ---- rain on the glass: beaded drops refracting the scene (each drop
# shows a blurred, flipped sample of what's behind it, a dark rim and a
# small highlight). Denser low and right.
blurred = np.asarray(img_pil.filter(ImageFilter.GaussianBlur(10)), np.float32) / 255
out = img.copy()
n = 2200
for i in range(n):
    x = rng.uniform(0, W)
    y = rng.uniform(0, H)
    dens = 0.25 + 0.75 * (0.5 * (x / W) + 0.5 * (y / H))
    dens *= 0.3 + 0.7 * (y / H)
    if x < 0.62 * W and y < 0.74 * H:
        dens *= 0.12  # keep the headline and supporting copy clear
    if rng.random() > dens:
        continue
    r = rng.choice([rng.uniform(2.5, 6), rng.uniform(6, 15)], p=[0.8, 0.2])
    rx, ry = r, r * rng.uniform(1.0, 1.35)
    x0, x1 = int(max(0, x - rx - 2)), int(min(W, x + rx + 3))
    y0, y1 = int(max(0, y - ry - 2)), int(min(H, y + ry + 3))
    if x1 <= x0 or y1 <= y0:
        continue
    sx, sy = np.mgrid[y0:y1, x0:x1]
    d = np.sqrt(((sx - y) / ry) ** 2 + ((sy - x) / rx) ** 2)
    inside = d < 1
    if not inside.any():
        continue
    # refraction: sample the blurred scene from above the drop, flipped
    ry_src = np.clip((y - (sx - y) * 2.2 - 25).astype(int), 0, H - 1)
    rx_src = np.clip((x - (sy - x) * 2.2).astype(int), 0, W - 1)
    refr = blurred[ry_src, rx_src] * 1.25 + 0.02
    patch = out[y0:y1, x0:x1]
    edge = np.clip((d - 0.7) / 0.3, 0, 1)
    body = np.where(inside[..., None], refr * (1 - 0.55 * edge[..., None]) + patch * 0.0, patch)
    hl = np.exp(-(((sx - (y - ry * 0.45)) / (ry * 0.22)) ** 2 + ((sy - (x - rx * 0.3)) / (rx * 0.22)) ** 2))
    body = body + (hl * inside)[..., None] * 0.55
    shade = np.exp(-(((sx - (y + ry * 1.05)) / (ry * 0.35)) ** 2 + ((sy - x) / (rx * 0.8)) ** 2))
    out[y0:y1, x0:x1] *= (1 - 0.25 * shade * (d >= 1))[..., None]
    patch = out[y0:y1, x0:x1]
    alpha = np.clip((1.0 - d) / 0.15, 0, 1)[..., None] * 0.95
    out[y0:y1, x0:x1] = patch * (1 - alpha) + body * alpha

# ---- grade: keep the headline corner dark, vignette, grain
corner = np.exp(-(((u - 0.0) / 0.75) ** 2 + ((v - 0.0) / 0.6) ** 2))
out = out * (1 - 0.35 * corner[..., None])
vig = 1 - 0.35 * (((u - 0.55) / 0.75) ** 2 + ((v - 0.55) / 0.8) ** 2)
out = out * np.clip(vig, 0.55, 1)[..., None]
out = out + rng.normal(0, 0.012, out.shape).astype(np.float32)
final = Image.fromarray((np.clip(out, 0, 1) * 255).astype(np.uint8))
dst = sys.argv[1]
final.save(dst + ".png")
for w in (1374, 960, 640):
    final.resize((w, round(H * w / W)), Image.LANCZOS).save(f"{dst}{'' if w == 1374 else '-' + str(w)}.webp", quality=82, method=6)
print("ok")
