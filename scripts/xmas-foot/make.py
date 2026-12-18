"""
The branch with the cone and the present under the category tiles (public/xmas-cone.webp, public/xmas-gift.webp).

branch.webp and present.webp, beside this script, are cut from the owner's picture and end at the bottom where it
ended: the cone without its lower scales, the box just under its lid. Here both are finished: the cone gets its lower
scales, the branch more sprigs under it, the box the full height of a real present, and both stand on a soft shadow.
At the sides they end with the window, as in the owner's picture.

    python scripts/xmas-foot/make.py
"""
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

HERE = Path(__file__).parent
PUBLIC = HERE.parent.parent / "public"
SHADOW = (92, 56, 38)


def load(name):
    return np.array(Image.open(HERE / f"{name}.webp").convert("RGBA")).astype(float)


def image(a):
    return Image.fromarray(a.clip(0, 255).astype("uint8"), "RGBA")


def smooth(t):
    t = np.clip(t, 0, 1)
    return t * t * (3 - 2 * t)


def ground(size, box, blur, alpha):
    """The shadow on the ground under a thing."""
    m = Image.new("L", size, 0)
    ImageDraw.Draw(m).ellipse(box, fill=alpha)
    out = Image.new("RGBA", size, SHADOW + (0,))
    out.putalpha(m.filter(ImageFilter.GaussianBlur(blur)))
    return out


def cast(layer, dx, dy, blur, alpha):
    """The shadow a layer throws on what is behind it."""
    m = Image.new("L", layer.size, 0)
    m.paste(layer.getchannel("A").point(lambda v: v * alpha // 255), (dx, dy))
    out = Image.new("RGBA", layer.size, SHADOW + (0,))
    out.putalpha(m.filter(ImageFilter.GaussianBlur(blur)))
    return out


def branch():
    src = load("branch")
    h, w = src.shape[:2]
    H = 540
    ys, xs = np.mgrid[0:h, 0:w]

    # The picture as it is, without the haze at its bottom.
    top = src.copy()
    top[..., 3] *= smooth((384 - ys) / 16)

    # The long sprig alone, once more: turned down, it hangs under the first with whole needles to their ends.
    sprig = src.copy()
    sprig[..., 3] *= smooth((xs - 222) / 10) * smooth((384 - ys) / 12)
    light = (src[..., 0] > 190) & (src[..., 1] > 150) & (xs < 360)
    sprig[..., 3] = np.where(light, 0, sprig[..., 3])
    sprig[..., :3] *= 0.8  # below, so darker

    def turned(scale, angle, x, y, flip=False):
        """The sprig with its thick end at x, y, turned about it; `flip` points it to the left."""
        im = image(sprig[:, ::-1] if flip else sprig)
        root = w - 222 if flip else 222
        # With room all round, so that turning cuts nothing off.
        pad = 500
        layer = Image.new("RGBA", (w + 2 * pad, H + 2 * pad), (0, 0, 0, 0))
        im = im.resize((round(w * scale), round(h * scale)), Image.LANCZOS)
        layer.paste(im, (round(pad + x - root * scale), round(pad + y - 362 * scale)))
        return layer.rotate(angle, Image.BICUBIC, center=(pad + x, pad + y)).crop((pad, pad, pad + w, pad + H))

    # The cone: seen from the front it is round, so its lower scales are its upper ones turned about its middle.
    cx, cy, rx, ry = 104, 334, 112, 98
    cone = np.zeros((H, w, 4))
    cone[:h] = src
    Y, X = np.mgrid[0:H, 0:w]
    sx, sy = (2 * cx - X).clip(0, w - 1), (2 * cy - Y).clip(0, h - 1)
    # At the left edge the turned half has nothing to take from: it repeats what is beside it.
    back = src[sy, np.where(X < 0, 0, sx)]
    t = smooth((Y - 352) / 22)[..., None]
    cone = cone * (1 - t) + back * t
    cone[..., :3] *= 1 - 0.38 * smooth((Y - 350) / 80)[..., None]  # the side away from the light
    d = np.hypot((X - cx) / rx, (Y - cy) / ry)
    edge = smooth((1.0 - d) / 0.03)
    brown = cone[..., 0] > cone[..., 1] * 1.12  # scales, not the needles between them
    cone[..., 3] *= edge * np.where(Y > 352, brown, 1)
    cone[..., 3] *= smooth((Y - 340) / 14)  # the upper half stays the picture's own
    cone = image(cone)

    out = Image.new("RGBA", (w, H), (0, 0, 0, 0))
    out.alpha_composite(ground((w, H), (-200, 420, 400, 470), 18, 60))
    greens = Image.new("RGBA", (w, H), (0, 0, 0, 0))
    greens.alpha_composite(turned(0.5, 34, 96, 376, flip=True))
    greens.alpha_composite(turned(0.42, 62, 70, 384, flip=True))
    greens.alpha_composite(turned(0.5, -46, 96, 376))
    greens.alpha_composite(turned(0.74, -27, 120, 372))
    greens.alpha_composite(turned(0.86, -14, 190, 366))
    out.alpha_composite(cast(greens, 0, 8, 7, 60))
    out.alpha_composite(greens)
    first = Image.new("RGBA", (w, H), (0, 0, 0, 0))
    first.paste(image(top), (0, 0))
    # The bulb shines: it throws no shadow.
    solid = top.copy()
    solid[..., 3] *= smooth((np.hypot(xs - 303, ys - 296) - 62) / 20)
    body = Image.new("RGBA", (w, H), (0, 0, 0, 0))
    body.paste(image(solid), (0, 0))
    out.alpha_composite(cast(body, 0, 6, 5, 70))
    out.alpha_composite(first)
    out.alpha_composite(cast(cone, 3, 6, 6, 120))
    out.alpha_composite(cone)
    return out


def present():
    src = load("present")
    h, w = src.shape[:2]
    MORE = 190  # how much taller than in the owner's picture
    H = 580 + MORE
    # Right of the ribbon the cut-out has a hole where the box should be: the left side, mirrored, in the shade.
    shade = np.array([0.84, 0.75, 0.64])
    rows = np.arange(h)
    for x in range(586, w):
        sx = 734 - x  # the ribbon's outer edges mirror each other
        col = src[:, sx].copy()
        lid = 200 + (sx - 25) * 32 / 122  # where the lid's top turns into its side
        col[:, :3] *= 1 - smooth((rows - lid + 3) / 7)[:, None] * (1 - shade)
        mix = np.where(src[:, x, 3] > 250, min(1, (x - 586) / 5), 1.0)
        mix[:240] = 0  # the bow and the lid's top are whole
        src[:, x] = src[:, x] * (1 - mix[:, None]) + col * mix[:, None]
    # A faint line across the box, where the picture was joined once.
    for y in range(396, 407):
        t = (y - 395) / 12
        src[y, :, :3] = src[395, :, :3] * (1 - t) + src[407, :, :3] * t

    box = np.zeros((H, w, 4))
    box[:396] = src[:396]
    for x in range(w):
        if src[430, x, 3] < 200 or not 33 <= x:
            box[:, x, 3] = np.where((np.arange(H) > 330) & (box[:, x, 3] < 250), 0, box[:, x, 3])
            continue
        # The lower edge runs as steeply as the lid's, to the corner in front.
        end = 455 + MORE + (min(x, 760 - x) - 33) * 0.205
        ys = np.arange(396, min(H, int(end) + 2))
        at = 396 + (ys - 396) * (446 - 396) / (end - 396)  # the same faces, drawn out to their full height
        lo = np.floor(at).astype(int).clip(0, h - 2)
        f = (at - lo)[:, None]
        col = src[lo, x] * (1 - f) + src[lo + 1, x] * f
        # The lid's shadow on the two front faces fades downwards; beside the ribbon a narrow one stays.
        for a, b, plain in ((246, 378, (330, 366)), (382, 497, (392, 430))):
            if a <= x <= b:
                clear = src[425:440, plain[0] : plain[1], :3].mean(axis=(0, 1))
                near = min(abs(x - 246), abs(x - 497))
                k = smooth((ys - 400) / 120) * smooth((near - 2) / 16) * 0.92
                col[:, :3] = col[:, :3] * (1 - k[:, None]) + clear * k[:, None]
        col[:, :3] *= 1 - 0.16 * smooth((ys - 400) / (end - 400))[:, None]
        col[:, 3] = 255 * np.clip(end - ys, 0, 1)
        box[ys, x] = col
    box = image(box)

    out = Image.new("RGBA", (w, H), (0, 0, 0, 0))
    out.alpha_composite(ground((w, H), (52, 440 + MORE, 860, 542 + MORE), 12, 140))
    out.alpha_composite(box)
    return out


for name, im in (("cone", branch()), ("gift", present())):
    im.save(PUBLIC / f"xmas-{name}.webp", quality=88, method=6)
    print(name, im.size, im.getbbox())
