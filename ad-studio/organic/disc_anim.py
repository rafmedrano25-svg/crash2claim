"""Herniated-disc explainer: a clean side-view (sagittal) diagram of a lumbar spine segment, drawn in code.

  frame(t, dur, under) -> RGBA 1080x1920    (under: the interview frame it sits over, for the fade in and out)

Anatomy shown (anterior on the left, posterior on the right): three vertebral bodies with intervertebral discs
(outer ring = annulus fibrosus, soft centre = nucleus pulposus), posterior elements (pedicle, lamina, spinous
process) and the spinal canal with the nerve. The middle disc's soft centre pushes out through a tear at the
back of the outer ring into the canal and presses on the nerve. On-screen copy states only that general
mechanism ("can press on nearby nerves"), no claims about outcomes or treatment.
"""
import math

from PIL import Image, ImageDraw, ImageFilter

from studio import common as C

W, H = 1080, 1920
S = 2                                  # supersampling factor
NAVY, CORAL, WHITE = C.NAVY, C.ORANGE, C.WHITE
BONE = (226, 232, 240)
BONE_EDGE = (160, 176, 196)
RING = (120, 150, 182)
NUC = CORAL
NERVE = (250, 214, 160)


def _ease(x):
    return C.ease_in_out_cubic(C.clamp(x))


def _out(x):
    return C.ease_out_cubic(C.clamp(x))


def _vertebra(d, y, h, dim=1.0):
    """Vertebral body (rounded block) plus posterior elements, top-left at body x 250..600, height h."""
    k = lambda c: tuple(int(v * dim + NAVY[i] * (1 - dim)) for i, v in enumerate(c))
    bx0, bx1 = 250, 600
    d.rounded_rectangle((bx0 * S, y * S, bx1 * S, (y + h) * S), 34 * S, fill=k(BONE) + (255,),
                        outline=k(BONE_EDGE) + (255,), width=4 * S)
    # pedicle -> lamina -> spinous process (posterior arch), leaving the canal between x 600 and 700
    cy = y + h * 0.45
    d.rounded_rectangle((585 * S, (cy - 26) * S, 715 * S, (cy + 26) * S), 24 * S, fill=k(BONE) + (255,))
    arch = [(700, cy - 46), (760, cy - 40), (900, cy + 40), (905, cy + 78), (880, cy + 86), (760, cy + 40), (700, cy + 44)]
    d.polygon([(x * S, yy * S) for x, yy in arch], fill=k(BONE) + (255,), outline=k(BONE_EDGE) + (255,))


def _disc(d, y, h, p_out=0.0, tear=0.0, dim=1.0):
    k = lambda c: tuple(int(v * dim + NAVY[i] * (1 - dim)) for i, v in enumerate(c))
    x0, x1 = 262, 600
    d.rounded_rectangle((x0 * S, y * S, x1 * S, (y + h) * S), int(h / 2) * S, fill=k(RING) + (255,))
    for j in range(1, 3):                                   # annulus lamellae
        inset = 14 * j
        d.rounded_rectangle(((x0 + inset) * S, (y + inset * 0.35) * S, (x1 - inset) * S, (y + h - inset * 0.35) * S),
                            int(h / 2) * S, outline=k((150, 178, 206)) + (255,), width=2 * S)
    cx, cy = 420 + 40 * p_out, y + h / 2                    # the soft centre shifts back as it herniates
    rx, ry = 92 * (1 - 0.15 * p_out), h * 0.30
    d.ellipse(((cx - rx) * S, (cy - ry) * S, (cx + rx) * S, (cy + ry) * S), fill=k(NUC) + (255,))
    if tear > 0:                                            # the back of the outer ring thins and tears
        g = 10 + 18 * tear
        d.rectangle(((x1 - 48) * S, (cy - g / 2) * S, (x1 + 2) * S, (cy + g / 2) * S), fill=k(NUC) + (int(255 * tear),))
    if p_out > 0:                                           # nucleus material bulges out past the disc into the canal
        reach = x1 + 46 * p_out
        tip = None
        n = 24
        for i in range(n + 1):                              # teardrop: a chain of overlapping circles
            u = i / n
            x = cx + (reach - cx) * u
            r = (ry * (1 - 0.25 * u) if u < 0.75 else ry * (0.75 + 0.6 * (u - 0.75))) * (0.9 + 0.25 * p_out * u)
            d.ellipse(((x - r) * S, (cy - r) * S, (x + r) * S, (cy + r) * S), fill=NUC + (255,))
            tip = (x + r, cy)
        return tip
    return None


def _label(d, text, x, y, lx, ly, a):
    if a <= 0:
        return
    f = C.font(30 * S, 700)
    col = WHITE + (int(255 * a),)
    d.line((lx * S, ly * S, x * S, y * S), fill=(200, 210, 222, int(200 * a)), width=2 * S)
    d.ellipse(((lx - 6) * S, (ly - 6) * S, (lx + 6) * S, (ly + 6) * S), fill=col)
    tw = f.getlength(text)
    tx = x * S + (12 * S if x > lx else -tw - 12 * S)
    d.text((tx, y * S - f.size * 0.62), text, font=f, fill=col)


def frame(t, dur, under=None):
    p_in = _out(t / 0.28)
    p_fade_out = _ease((t - (dur - 0.26)) / 0.26)
    big = Image.new("RGBA", (W * S, H * S), NAVY + (255,))
    d = ImageDraw.Draw(big)
    # title
    f_t = C.font(84 * S, 900)
    title = "HERNIATED DISC"
    d.text((W * S / 2 - f_t.getlength(title) / 2, 300 * S), title, font=f_t, fill=WHITE + (255,))
    d.rounded_rectangle(((W / 2 - 40) * S, 410 * S, (W / 2 + 40) * S, 418 * S), 4 * S, fill=CORAL + (255,))
    # spine segment (centre of the frame), slow push-in
    oy = 560
    vh, dh = 190, 78
    hi = _ease((t - 0.35) / 0.4)                            # dim the neighbours to focus the middle disc
    dim = 1 - 0.35 * hi
    tear = _ease((t - 0.55) / 0.35)
    p_out = _ease((t - 0.8) / 1.0)
    # nerve (spinal canal), drawn first so the arch overlaps it at the edges
    contact = p_out > 0.82
    pulse = 0.5 + 0.5 * math.sin((t - 1.6) * 10) if contact else 0
    nerve_col = tuple(int(NERVE[i] + (CORAL[i] - NERVE[i]) * 0.55 * _ease((t - 1.6) / 0.3)) for i in range(3))
    for j in range(3):
        _vertebra(d, oy + j * (vh + dh), vh, dim=dim if j == 0 else 1.0)
    _disc(d, oy + vh, dh, dim=dim)
    yb = oy + 2 * vh + dh + dh / 2                          # level of the herniating disc
    push = 10 * _ease((t - 1.5) / 0.4)
    top, bot = oy - 40, oy + 3 * vh + 2 * dh + 40
    pts = []
    for i in range(41):                                     # nerve: a soft vertical band, bowed back at the bulge
        yy = top + (bot - top) * i / 40
        dx = push * math.exp(-((yy - yb) / 60) ** 2)
        pts.append((yy, 642 + dx, 686 + dx))
    poly = [(x0 * S, yy * S) for yy, x0, _ in pts] + [(x1 * S, yy * S) for yy, _, x1 in reversed(pts)]
    d.polygon(poly, fill=nerve_col + (255,))
    tip = _disc(d, oy + 2 * vh + dh, dh, p_out=p_out, tear=tear)
    if tip and contact:                                     # pressure on the nerve: soft coral pulse
        r = 40 + 26 * pulse
        glow = Image.new("RGBA", (W * S, H * S), (0, 0, 0, 0))
        ImageDraw.Draw(glow).ellipse(((tip[0] - r) * S, (tip[1] - r) * S, (tip[0] + r) * S, (tip[1] + r) * S),
                                     outline=CORAL + (int(170 * (1 - 0.5 * pulse)),), width=5 * S)
        big.alpha_composite(glow)
    # labels
    la = _out((t - 0.45) / 0.3)
    _label(d, "VERTEBRA", 236, oy - 30, 310, oy + 40, la)
    _label(d, "DISC", 200, oy + 2 * vh + dh + dh / 2 + 80, 330, oy + 2 * vh + dh + dh / 2, la)
    _label(d, "NERVE", 880, oy - 30, 664, oy + 20, la)
    # one-line explainer
    ea = _out((t - 1.1) / 0.35)
    if ea > 0:
        f_e = C.font(46 * S, 600)
        for i, ln in enumerate(["The disc's soft center pushes out", "and can press on nearby nerves."]):
            d.text((W * S / 2 - f_e.getlength(ln) / 2, (1395 + i * 62 + 18 * (1 - ea)) * S), ln, font=f_e,
                   fill=WHITE + (int(255 * ea),))
    im = big.resize((W, H), Image.LANCZOS)
    sc = 1.0 + 0.04 * C.clamp(t / dur)
    if sc > 1.001:
        w, h = int(W * sc), int(H * sc)
        im = im.resize((w, h), Image.BICUBIC).crop(((w - W) // 2, (h - H) // 2, (w - W) // 2 + W, (h - H) // 2 + H))
    a = p_in * (1 - p_fade_out)
    if under is None or a >= 1:
        return im
    out = under.convert("RGBA").copy()
    if p_fade_out == 0:                                     # in: the card scales up from 94% over the interview
        s2 = 0.94 + 0.06 * p_in
        w, h = int(W * s2), int(H * s2)
        card = im.resize((w, h), Image.BICUBIC)
        card.putalpha(int(255 * p_in))
        out.alpha_composite(card, ((W - w) // 2, (H - h) // 2))
    else:
        im.putalpha(int(255 * a))
        out.alpha_composite(im)
    return out
