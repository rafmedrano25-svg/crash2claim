"""Shared helpers: paths, config loading, brand tokens, fonts, easing."""
import copy
import json
import math
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REPO = os.path.dirname(ROOT)
CACHE = os.path.join(ROOT, "cache")
os.makedirs(CACHE, exist_ok=True)

# ---- Brand tokens (match styles-site.css) ---------------------------------
NAVY = (15, 37, 64)          # #0F2540
NAVY_2 = (22, 52, 90)        # lighter navy for gradients
ORANGE = (255, 90, 54)       # #FF5A36
WHITE = (255, 255, 255)
INK = (8, 18, 32)

W, H = 1080, 1920
# Meta placement-safe area for 9:16 (Reels is the strictest: ~14% top, ~35% bottom).
SAFE_TOP = 270
SAFE_BOTTOM = 1250
SAFE_X = 70


def path(*p):
    return os.path.join(ROOT, *p)


def load_json(p):
    with open(p) as f:
        return json.load(f)


def deep_merge(base, over):
    out = copy.deepcopy(base)
    for k, v in over.items():
        if isinstance(v, dict) and isinstance(out.get(k), dict):
            out[k] = deep_merge(out[k], v)
        else:
            out[k] = copy.deepcopy(v)
    return out


def load_ad(ad_path, overrides=None):
    """Load an ad config, following "extends" chains, then apply CLI overrides."""
    cfg = load_json(ad_path)
    if "extends" in cfg:
        parent = os.path.join(os.path.dirname(ad_path), cfg.pop("extends"))
        cfg = deep_merge(load_ad(parent), cfg)
    if overrides:
        cfg = deep_merge(cfg, overrides)
    return cfg


def slug(s):
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")


def fill(text, cfg):
    """Template variables usable in any on-screen string."""
    state = cfg.get("state", "")
    return (text.replace("{STATE}", state.upper())
                .replace("{State}", state)
                .replace("{STATE_ABBR}", cfg.get("state_abbr", "")))


# ---- Fonts -----------------------------------------------------------------
_font_cache = {}


def font_path():
    """Inter (OFL, bundled with the site). Converted from woff2 once."""
    ttf = os.path.join(CACHE, "Inter-var.ttf")
    if not os.path.exists(ttf):
        from fontTools.ttLib import TTFont
        f = TTFont(os.path.join(REPO, "fonts", "inter-latin-var.woff2"))
        f.flavor = None
        f.save(ttf)
    return ttf


def font(size, weight=700):
    from PIL import ImageFont
    key = (int(size), int(weight))
    if key not in _font_cache:
        f = ImageFont.truetype(font_path(), int(size))
        try:
            axes = f.get_variation_axes()
            vals = []
            for a in axes:
                name = a.get("name", b"")
                name = name.decode() if isinstance(name, bytes) else str(name)
                if "eight" in name or name.lower().startswith("wght"):
                    vals.append(max(a["minimum"], min(a["maximum"], weight)))
                else:
                    vals.append(a.get("default", a["minimum"]))
            f.set_variation_by_axes(vals)
        except Exception:
            pass
        _font_cache[key] = f
    return _font_cache[key]


# ---- Easing ----------------------------------------------------------------
def clamp(x, a=0.0, b=1.0):
    return a if x < a else b if x > b else x


def prog(t, start, dur):
    return clamp((t - start) / dur) if dur > 0 else (1.0 if t >= start else 0.0)


def ease_out_cubic(x):
    return 1 - (1 - x) ** 3


def ease_in_out_cubic(x):
    return 4 * x ** 3 if x < 0.5 else 1 - (-2 * x + 2) ** 3 / 2


def ease_out_back(x, s=1.6):
    x -= 1
    return 1 + (s + 1) * x ** 3 + s * x ** 2


def ease_out_expo(x):
    return 1.0 if x >= 1 else 1 - 2 ** (-10 * x)


def lerp(a, b, x):
    return a + (b - a) * x


def smoothstep(x):
    x = clamp(x)
    return x * x * (3 - 2 * x)


def pulse(t, period):
    return 0.5 - 0.5 * math.cos(2 * math.pi * t / period)
