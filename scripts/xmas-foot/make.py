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


def grow(a, solid, steps):
    """Colours spread from the `solid` pixels over their neighbours, `steps` pixels out."""
    rgb, known = a[..., :3].copy(), solid.copy()
    for _ in range(steps):
        total, n = np.zeros_like(rgb), np.zeros(known.shape)
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0), (1, 1), (-1, -1), (1, -1), (-1, 1)):
            k = np.roll(known, (dy, dx), (0, 1))
            total += np.roll(rgb, (dy, dx), (0, 1)) * k[..., None]
            n += k
        new = ~known & (n > 0)
        rgb[new] = total[new] / n[new][:, None]
        known |= new
    return rgb


def branch():
    src = load("branch")
    h, w = src.shape[:2]
    H = 620
    ys, xs = np.mgrid[0:h, 0:w]
    bulb = np.hypot(xs - 303, ys - 296)

    # The cut-out keeps a pale rim of the old background round every needle: the needles' own colour goes there.
    hi, lo = src[..., :3].max(axis=2), src[..., :3].min(axis=2)
    pale = (lo > 120) & (hi - lo < 75) & (bulb > 46)
    cone_at = np.hypot((xs - 104) / 112, (ys - 334) / 98) < 1
    pale &= ~cone_at
    clean = src.copy()
    clean[..., 3] = np.where(pale, 0, clean[..., 3])
    solid = Image.fromarray(np.where((src[..., 3] > 235) & ~pale, 255, 0).astype("uint8"))
    inner = np.array(solid.filter(ImageFilter.MinFilter(3))) > 0
    keep = (cone_at | (bulb < 46))[..., None]
    clean[..., :3] = np.where(keep, src[..., :3], grow(src, inner, 7))
    soft = np.array(Image.fromarray(clean[..., 3].astype("uint8")).filter(ImageFilter.GaussianBlur(0.7))).astype(float)
    clean[..., 3] = np.where(keep[..., 0], clean[..., 3], soft)
    clean[..., 3] = np.where(bulb < 31, 255, clean[..., 3])

    # The picture as it is, without the haze at its bottom.
    top = clean.copy()
    top[..., 3] *= smooth((368 - ys) / 22)

    def sprig(root, tip, length, half):
        """The picture's sprig from `root` on, lying to the right with its thick end at 0."""
        along = np.array(tip, float) - root
        size = np.hypot(*along)
        along /= size
        across = np.array([-along[1], along[0]])
        v, u = np.mgrid[-half : half + 1, 0:length].astype(float)
        px = root[0] + u * along[0] + v * across[0]
        py = root[1] + u * along[1] + v * across[1]
        x0, y0 = np.floor(px).astype(int), np.floor(py).astype(int)
        fx, fy = (px - x0)[..., None], (py - y0)[..., None]
        pre = clean.copy()
        pre[..., :3] *= pre[..., 3:] / 255
        pre[cone_at] = 0

        def at(x, y):
            ok = (x >= 0) & (y >= 0) & (x < w) & (y < h)
            return pre[y.clip(0, h - 1), x.clip(0, w - 1)] * ok[..., None]

        a = (at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx) * (1 - fy) + (at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx) * fy
        a[..., :3] = a[..., :3] / np.maximum(a[..., 3:], 1) * 255
        # Cut along the needles, not across them: those that grow from before the thick end are left out whole.
        a[..., 3] *= smooth((u - np.where(v > 0, 1.15 * v, -0.8 * v) + 12) / 8)
        return a

    LONG = sprig((372, 317), (640, 238), 312, 84)
    TIP = sprig((452, 293), (640, 238), 228, 84)
    UNDER = LONG.copy()  # the needles on its lower side alone, and not those near the tip
    UNDER[:86, :, 3] = 0
    v, u = np.mgrid[-84:85, 0:312]
    UNDER[..., 3] *= smooth((186 + 1.3 * v.clip(0) - u) / 12)

    def laid(a, angle, x, y, scale=1.0, dim=1.0, flip=False):
        """A sprig with its thick end at x, y, pointing `angle` degrees below the right."""
        a = (a[::-1] if flip else a).copy()
        a[..., :3] *= dim
        im = image(a)
        im = im.resize((round(im.width * scale), round(im.height * scale)), Image.LANCZOS)
        pad = 420
        layer = Image.new("RGBA", (w + 2 * pad, H + 2 * pad), (0, 0, 0, 0))
        layer.paste(im, (round(pad + x), round(pad + y - im.height / 2)))
        return layer.rotate(-angle, Image.BICUBIC, center=(pad + x, pad + y)).crop((pad, pad, pad + w, pad + H))

    # The cone: seen from the front it is round, so its lower scales are its upper ones turned about its middle.
    cx, cy, rx, ry = 104, 334, 112, 98
    cone = np.zeros((H, w, 4))
    cone[:h] = src
    Y, X = np.mgrid[0:H, 0:w]
    back = src[(2 * cy - Y).clip(0, h - 1), (2 * cx - X).clip(0, w - 1)]
    t = smooth((Y - 352) / 22)[..., None]
    cone = cone * (1 - t) + back * t
    cone[..., :3] *= 1 - 0.38 * smooth((Y - 350) / 80)[..., None]  # the side away from the light
    d = np.hypot((X - cx) / rx, (Y - cy) / ry)
    brown = np.where(cone[..., 0] > cone[..., 1] * 1.12, 255, 0).astype("uint8")  # scales, not the needles between
    brown = np.array(Image.fromarray(brown).filter(ImageFilter.MedianFilter(9)).filter(ImageFilter.GaussianBlur(0.8))) / 255.0
    cone[..., 3] *= smooth((1.0 - d) / 0.03) * np.where(Y > 352, brown, 1)
    cone[..., 3] *= smooth((Y - 340) / 14)  # the upper half stays the picture's own
    cone = image(cone)

    out = Image.new("RGBA", (w, H), (0, 0, 0, 0))
    # Below, the sprigs open like a fan, as far from one another as those above.
    for layer in (
        laid(TIP, 141, 56, 376, 1.0, 0.82, flip=True),
        laid(TIP, 67, 126, 380, 0.98, 0.86),
        laid(TIP, 104, 92, 386, 1.0, 0.92, flip=True),
        laid(LONG, 31, 164, 376, 1.0, 0.94, flip=True),
        # The needles under the picture's own sprig, which end there with the picture.
        laid(UNDER, -16, 218, 366, 1.0, 0.97),
    ):
        out.alpha_composite(cast(layer, 0, 6, 6, 80))
        out.alpha_composite(layer)
    first = Image.new("RGBA", (w, H), (0, 0, 0, 0))
    first.paste(image(top), (0, 0))
    # The bulb shines: it throws no shadow.
    solid = top.copy()
    solid[..., 3] *= smooth((bulb - 62) / 20)
    body = Image.new("RGBA", (w, H), (0, 0, 0, 0))
    body.paste(image(solid), (0, 0))
    out.alpha_composite(cast(body, 0, 6, 5, 70))
    out.alpha_composite(first)
    out.alpha_composite(cast(cone, 3, 6, 6, 130))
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
