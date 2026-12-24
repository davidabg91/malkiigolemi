"""
The present under the category tiles (public/xmas-gift.webp). The branch beside it is made by scripts/xmas-corners.

present.webp, beside this script, is cut from the owner's picture and ends at the bottom where it ended: just under the
box's lid. Here the box is finished to the full height of a real present and stands on a soft shadow. At the side it
ends with the window, as in the owner's picture.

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


im = present()
im.save(PUBLIC / "xmas-gift.webp", quality=88, method=6)
print(im.size, im.getbbox())
