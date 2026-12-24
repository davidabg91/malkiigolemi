"""
The fir branches: with a bauble in the two top corners (public/xmas-corner-left.webp, xmas-corner-right.webp), and with
a cone under the categories (public/xmas-cone.webp; the smaller copy the page shows is made by scripts/small-logos.mjs).

A small 3D scene rendered with Blender's Cycles: every needle is a body of its own, the bauble is lacquered glass that
mirrors a room with a window, the lights are lamps that shine on the needles round them. Run by hand after changing it
(bpy is Blender as a Python package, 700 MB; it needs no graphics card, a corner takes a few minutes):

    pip install bpy pillow numpy
    python scripts/xmas-corners/make.py [left|right|cone] [scale] [samples] [folder]

Places are in units of a hundredth of the old picture's width: u to the right, v down from the top of the window.
"""
import math
import sys
from pathlib import Path

import bpy
import numpy as np
from PIL import Image, ImageFilter

HERE = Path(__file__).parent
PUBLIC = HERE.parent.parent / "public"
OUT_SCALE = 0.5  # of a hundred pixels per unit: 645 wide, more than the finest phone's screen shows

SCENES = {
    "left": {
        "size": (12.9, 6.72),
        "seed": 11,
        # root, tip, how far the middle sags, depth (nearer is smaller), length of the longest twigs, size of the needles
        "boughs": [
            ((3.4, -2.3), (12.35, 0.35), -0.45, 1.2, 2.5, 0.98),
            ((-1.2, -1.9), (8.7, 1.75), -0.5, 0.5, 2.9, 1.0),
            ((-1.5, -0.9), (3.0, 2.75), -0.35, -0.3, 2.0, 0.96),
        ],
        "bauble": (1.66, 4.93, 1.42),
        "hang": 1.75,
        "lights": [(3.75, 1.32), (0.55, 1.75), (6.25, 0.72), (7.55, 1.95), (10.1, 0.75), (2.1, 0.5)],
    },
    "right": {
        "size": (10.74, 6.48),
        "seed": 29,
        "boughs": [
            ((8.2, -2.4), (0.75, 0.75), -0.4, 1.2, 2.3, 0.98),
            ((11.8, -1.9), (3.9, 2.05), -0.5, 0.5, 2.7, 1.0),
            ((12.3, -0.6), (7.2, 2.95), -0.35, -0.3, 2.0, 0.96),
        ],
        "bauble": (9.2, 4.62, 1.33),
        "hang": 1.6,
        "lights": [(7.35, 1.2), (10.2, 1.6), (5.2, 1.1), (3.3, 1.0), (6.0, 2.5), (9.0, 0.45)],
    },
    # Under the categories, at the window's left edge.
    "cone": {
        "size": (13.68, 12.4),
        "seed": 47,
        "boughs": [
            ((-1.6, 9.6), (1.5, 1.35), 0.0, 1.0, 2.1, 0.98),
            ((-0.8, 7.6), (6.6, 2.0), -0.1, 0.7, 2.0, 0.98),
            ((-0.6, 6.4), (3.3, 10.75), 0.1, 0.9, 1.9, 0.98),
            ((-0.6, 6.2), (8.6, 10.1), -0.4, 0.5, 2.1, 0.98),
            ((-1.4, 7.4), (12.2, 4.85), -0.5, -0.1, 2.3, 1.0),
        ],
        "cone": (2.55, 6.75, 2.0),
        "lights": [(6.1, 5.35), (9.6, 5.05), (4.35, 3.55), (6.3, 8.75), (1.2, 3.1), (2.2, 9.75)],
    },
}
# The file each goes to.
FILES = {"left": "xmas-corner-left.webp", "right": "xmas-corner-right.webp", "cone": "xmas-cone.webp"}


def vec(u, v, d=0.0):
    """A place in the picture as Blender has it: x to the right, z up, y away from the camera."""
    return np.array([u, d, -v], float)


def unit(a):
    return a / np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-9)


# ── Meshes ──────────────────────────────────────────────────────────────────────────────────────────────────────


def mesh(name, verts, faces, material, colors=None, smooth=True):
    me = bpy.data.meshes.new(name)
    faces = np.asarray(faces, dtype=np.int32)
    me.vertices.add(len(verts))
    me.vertices.foreach_set("co", np.asarray(verts, dtype=np.float32).ravel())
    me.loops.add(faces.size)
    me.loops.foreach_set("vertex_index", faces.ravel())
    me.polygons.add(len(faces))
    me.polygons.foreach_set("loop_start", np.arange(0, faces.size, faces.shape[1], dtype=np.int32))
    me.update(calc_edges=True)
    if smooth:
        me.polygons.foreach_set("use_smooth", np.ones(len(faces), dtype=bool))
    if colors is not None:
        att = me.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
        att.data.foreach_set("color", np.asarray(colors, dtype=np.float32).ravel())
    me.materials.append(material)
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    return ob


def tube(points, radii, sides=10):
    """A round bar along `points`; returns its corners and faces."""
    p = np.asarray(points, float)
    t = unit(np.gradient(p, axis=0))
    ref = np.array([0.0, -1.0, 0.0]) if abs(t[0][1]) < 0.9 else np.array([1.0, 0, 0])
    a = unit(np.cross(t, ref))
    b = np.cross(t, a)
    ang = np.linspace(0, 2 * np.pi, sides, endpoint=False)
    ring = a[:, None] * np.cos(ang)[None, :, None] + b[:, None] * np.sin(ang)[None, :, None]
    verts = (p[:, None] + ring * np.asarray(radii, float)[:, None, None]).reshape(-1, 3)
    n = len(p)
    i, j = np.meshgrid(np.arange(n - 1), np.arange(sides), indexing="ij")
    k = (j + 1) % sides
    faces = np.stack([i * sides + j, i * sides + k, (i + 1) * sides + k, (i + 1) * sides + j], -1).reshape(-1, 4)
    return verts, faces


def lathe(profile, sides, wave=None):
    """A turned body: `profile` is [(radius, height)]; `wave(angle, row)` changes the radius for ribs."""
    ang = np.linspace(0, 2 * np.pi, sides, endpoint=False)
    rows = []
    for r_i, (r, h) in enumerate(profile):
        rr = r * (wave(ang, r_i) if wave else 1.0)
        rows.append(np.stack([rr * np.cos(ang), rr * np.sin(ang), np.full(sides, h)], -1))
    verts = np.concatenate(rows)
    i, j = np.meshgrid(np.arange(len(profile) - 1), np.arange(sides), indexing="ij")
    k = (j + 1) % sides
    faces = np.stack([i * sides + j, i * sides + k, (i + 1) * sides + k, (i + 1) * sides + j], -1).reshape(-1, 4)
    return verts, faces


# One needle: flat, blunt at the tip, a little hollow along its upper side. x across, y along (0..1), z up.
ROWS = np.array([0, 0.06, 0.2, 0.42, 0.64, 0.82, 0.93, 0.985])
WIDTH = np.array([0.42, 0.62, 0.92, 1.0, 0.98, 0.86, 0.62, 0.2])
CROSS = np.array([(-1, 0), (-0.5, 0.34), (0, 0.2), (0.5, 0.34), (1, 0), (0, -0.4)])


def needles(base, along, up, length, width, bend, color, tip_color):
    """All the needles of a scene as one mesh. Every argument has a row per needle."""
    n, r, c = len(base), len(ROWS), len(CROSS)
    side = unit(np.cross(along, up))
    up = np.cross(side, along)
    y = ROWS[None, :, None]
    x = WIDTH[None, :, None] * CROSS[None, None, :, 0] * width[:, None, None]
    z = WIDTH[None, :, None] * CROSS[None, None, :, 1] * width[:, None, None]
    lift = (bend[:, None, None] * y**2) * length[:, None, None]
    v = (
        base[:, None, None]
        + along[:, None, None] * (y * length[:, None, None])[..., None]
        + side[:, None, None] * x[..., None]
        + up[:, None, None] * (z + lift)[..., None]
    )
    verts = v.reshape(-1, 3)
    i, j = np.meshgrid(np.arange(r - 1), np.arange(c), indexing="ij")
    k = (j + 1) % c
    quad = np.stack([i * c + j, i * c + k, (i + 1) * c + k, (i + 1) * c + j], -1).reshape(-1, 4)
    faces = (quad[None] + (np.arange(n) * r * c)[:, None, None]).reshape(-1, 4)
    t = np.clip((ROWS - 0.05) / 0.95, 0, 1)[None, :, None, None] ** 1.3
    col = color[:, None, None] * (1 - t) + tip_color[:, None, None] * t
    # The hollow along the middle is a shade darker, the edges catch the light.
    col = np.repeat(col, c, 2) * np.array([1.12, 1.0, 0.74, 1.0, 1.12, 0.9])[None, None, :, None]
    col = np.concatenate([col, np.ones(col.shape[:-1] + (1,))], -1).reshape(-1, 4)
    return verts, faces, col


# ── Materials and light ─────────────────────────────────────────────────────────────────────────────────────────


def principled(name, **values):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = m.node_tree.nodes["Principled BSDF"]
    for key, value in values.items():
        p.inputs[key.replace("_", " ")].default_value = value
    return m, p


def materials():
    needle, p = principled("needle", Roughness=0.36)
    p.inputs["Specular IOR Level"].default_value = 0.55
    col = needle.node_tree.nodes.new("ShaderNodeVertexColor")
    col.layer_name = "Col"
    needle.node_tree.links.new(col.outputs["Color"], p.inputs["Base Color"])
    # A little light comes through a needle from behind.
    thin = needle.node_tree.nodes.new("ShaderNodeBsdfTranslucent")
    mix = needle.node_tree.nodes.new("ShaderNodeMixShader")
    mix.inputs[0].default_value = 0.16
    needle.node_tree.links.new(col.outputs["Color"], thin.inputs["Color"])
    needle.node_tree.links.new(p.outputs[0], mix.inputs[1])
    needle.node_tree.links.new(thin.outputs[0], mix.inputs[2])
    needle.node_tree.links.new(mix.outputs[0], needle.node_tree.nodes["Material Output"].inputs["Surface"])

    wood, p = principled("wood", Roughness=0.62)
    col = wood.node_tree.nodes.new("ShaderNodeVertexColor")
    col.layer_name = "Col"
    wood.node_tree.links.new(col.outputs["Color"], p.inputs["Base Color"])
    grain = wood.node_tree.nodes.new("ShaderNodeTexNoise")
    grain.inputs["Scale"].default_value, grain.inputs["Detail"].default_value = 9, 6
    bump = wood.node_tree.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value, bump.inputs["Distance"].default_value = 0.35, 0.05
    wood.node_tree.links.new(grain.outputs[0], bump.inputs["Height"])
    wood.node_tree.links.new(bump.outputs["Normal"], p.inputs["Normal"])

    bark, _ = principled("bark", Base_Color=(0.2, 0.095, 0.04, 1), Roughness=0.75)
    glass, _ = principled("glass", Base_Color=(0.86, 0.012, 0.016, 1), Metallic=1.0, Roughness=0.11, Coat_Weight=1.0, Coat_Roughness=0.015)
    gold, _ = principled("gold", Base_Color=(1.0, 0.66, 0.24, 1), Metallic=1.0, Roughness=0.17)
    wire, _ = principled("wire", Base_Color=(0.55, 0.34, 0.12, 1), Metallic=1.0, Roughness=0.35)
    lamp, p = principled("lamp", Base_Color=(1, 0.9, 0.7, 1), Roughness=0.1)
    p.inputs["Emission Color"].default_value = (1.0, 0.62, 0.22, 1)
    p.inputs["Emission Strength"].default_value = 26
    return {"needle": needle, "wood": wood, "bark": bark, "glass": glass, "gold": gold, "wire": wire, "lamp": lamp}


def room():
    """What the bauble mirrors: a warm room with a tall window on the left, a lamp on the right and dark furniture."""
    h, w = 512, 1024
    v, u = np.mgrid[0:h, 0:w]
    el = 90 - (v + 0.5) / h * 180  # up is 90
    az = (u + 0.5) / w * 360 - 180  # 0 is behind the camera, where the bauble looks
    img = np.zeros((h, w, 3))
    # Up from the feet: a floor lit from above, the dark of the furniture, the wall, and the ceiling.
    stops = [-90, -62, -40, -24, -12, -3, 12, 34, 60, 90]
    tones = [(1.0, 0.72, 0.56), (0.92, 0.64, 0.48), (0.55, 0.36, 0.26), (0.2, 0.12, 0.085), (0.15, 0.09, 0.065), (0.42, 0.31, 0.25), (0.95, 0.77, 0.65), (1.15, 0.98, 0.86), (1.0, 0.82, 0.7), (0.8, 0.62, 0.52)]
    for ch in range(3):
        img[..., ch] = np.interp(el, stops, [tone[ch] for tone in tones])

    def box(a0, a1, e0, e1, color, soft=0.8):
        k = np.clip((az - a0) / soft, 0, 1) * np.clip((a1 - az) / soft, 0, 1) * np.clip((el - e0) / soft, 0, 1) * np.clip((e1 - el) / soft, 0, 1)
        img[:] = img * (1 - k[..., None]) + np.array(color) * k[..., None]

    sky = (23, 22.5, 22)
    for a0 in (28, 49):
        for e0, e1 in ((10, 33), (36, 62)):
            box(a0, a0 + 18.5, e0, e1, sky)
    # A soft light on the other side, and a dark doorway for contrast.
    box(-78, -50, -6, 44, (2.6, 1.9, 1.35), 10)
    box(100, 124, -30, 40, (0.12, 0.07, 0.05), 5)
    box(-134, -112, -30, 42, (0.12, 0.07, 0.05), 5)
    im = bpy.data.images.new("room", w, h, float_buffer=True)
    im.colorspace_settings.name = "Linear Rec.709"
    rgba = np.concatenate([img, np.ones((h, w, 1))], -1)[::-1]
    im.pixels.foreach_set(rgba.astype(np.float32).ravel())
    return im


def light(size, seed):
    scene = bpy.context.scene
    world = bpy.data.worlds.new("room")
    scene.world = world
    world.use_nodes = True
    tree = world.node_tree
    env = tree.nodes.new("ShaderNodeTexEnvironment")
    env.image = room()
    turn = tree.nodes.new("ShaderNodeMapping")
    at = tree.nodes.new("ShaderNodeTexCoord")
    tree.links.new(at.outputs["Generated"], turn.inputs["Vector"])
    tree.links.new(turn.outputs["Vector"], env.inputs["Vector"])
    # The middle of the picture is what lies behind the camera (-y).
    turn.inputs["Rotation"].default_value = (0, 0, math.radians(90))
    tree.links.new(env.outputs["Color"], tree.nodes["Background"].inputs["Color"])
    tree.nodes["Background"].inputs["Strength"].default_value = 0.62

    def area(place, target, width, power, color):
        lamp = bpy.data.lights.new("area", "AREA")
        lamp.size, lamp.energy, lamp.color = width, power, color
        ob = bpy.data.objects.new("area", lamp)
        ob.location = place
        d = np.array(target) - np.array(place)
        ob.rotation_euler = __import__("mathutils").Vector(d).to_track_quat("-Z", "Y").to_euler()
        ob.visible_glossy = False
        bpy.context.collection.objects.link(ob)

    mid = vec(size[0] / 2, max(1.5, size[1] / 2 - 1.8))
    area(mid + np.array([-7, -9, 9]), mid, 4.5, 1950, (1.0, 0.95, 0.88))
    area(mid + np.array([9, -5, 3]), mid, 5, 520, (1.0, 0.84, 0.66))
    area(mid + np.array([1, 7, 5]), mid, 4, 900, (1.0, 0.93, 0.78))


# ── The fir ─────────────────────────────────────────────────────────────────────────────────────────────────────


class Fir:
    def __init__(self, rng):
        self.rng = rng
        self.rows = []
        self.bars = []

    def twig(self, root, tip, sag, thick, size, young, plane):
        """A twig from `root` to `tip` with its needles; `young` makes the end lighter. Returns its line."""
        rng = self.rng
        root, tip = np.asarray(root, float), np.asarray(tip, float)
        s = np.linspace(0, 1, 40)[:, None]
        line = root * (1 - s) + tip * s
        line[:, 2] -= sag * (4 * s * (1 - s))[:, 0] * 0.5
        # A living twig is never quite straight.
        span = np.linalg.norm(tip - root)
        wob = rng.normal(0, 0.022 * span, 3)
        line += np.sin(s * np.pi * rng.uniform(1.4, 2.4) + rng.uniform(0, 6)) * wob * s
        length = np.linalg.norm(np.diff(line, axis=0), axis=1).sum()
        self.bars.append((line, thick * (1 - 0.62 * s[:, 0])))

        n = int(length * 74 / size)
        at = (np.arange(n) + rng.uniform(0, 1, n)) / n
        at = np.clip(at * 1.0, 0.015, 0.998)
        pos = np.stack([np.interp(at, s[:, 0], line[:, k]) for k in range(3)], -1)
        tan = unit(np.gradient(line, axis=0))
        t = unit(np.stack([np.interp(at, s[:, 0], tan[:, k]) for k in range(3)], -1))
        nrm = unit(plane[None] - t * (t @ plane)[:, None])
        side = np.cross(t, nrm)

        # Three layers: long needles flat to both sides, shorter ones leaning forward over the twig.
        layer = rng.choice(3, n, p=[0.42, 0.34, 0.24])
        hand = np.where(rng.random(n) < 0.5, -1.0, 1.0)
        phi = np.radians(np.array([-6.0, 24.0, 58.0])[layer] + rng.normal(0, [8, 9, 14], (n, 3))[np.arange(n), layer])
        lean = np.radians(np.array([62.0, 55.0, 40.0])[layer] + rng.normal(0, 5.5, n))
        # Toward the end they close in, like the hairs of a brush.
        end = np.clip((at - 0.72) / 0.28, 0, 1)
        lean *= 1 - 0.62 * end**1.4
        radial = side * (np.cos(phi) * hand)[:, None] + nrm * np.sin(phi)[:, None]
        d = unit(t * np.cos(lean)[:, None] + radial * np.sin(lean)[:, None])
        ln = size * np.array([1.0, 0.92, 0.7])[layer] * rng.normal(1, 0.075, n)
        ln *= 1 - 0.3 * end
        ln *= 0.75 + 0.25 * np.clip(at / 0.12, 0, 1)
        up = unit(nrm * 0.9 + t * 0.35 + rng.normal(0, 0.16, (n, 3)))
        width = 0.047 * size * rng.normal(1, 0.08, n)
        bend = rng.normal(0.09, 0.05, n)

        fresh = np.clip(young * (0.25 + 0.75 * at) + rng.normal(0, 0.13, n), 0, 1)[:, None]
        old = np.array([0.018, 0.062, 0.017])
        new = np.array([0.075, 0.165, 0.028])
        base = old * (1 - fresh) + new * fresh
        base *= rng.normal(1, 0.14, (n, 1)).clip(0.6, 1.4)
        tips = base * np.array([2.15, 1.75, 1.45])
        # Here and there a needle has yellowed.
        dry = rng.random(n) < 0.018
        tips[dry] = [0.26, 0.19, 0.05]
        self.rows.append((pos, d, up, ln, width, bend, base, tips))
        return line

    def bough(self, root, tip, sag, depth, longest, size):
        rng = self.rng
        a, b = vec(*root, depth), vec(*tip, depth - 0.5)
        plane = unit(np.array([0.06, -1.0, 0.24]))
        line = self.twig(a, b, sag, 0.085, size, 0.95, plane)
        span = np.linalg.norm(b - a)
        steps = np.arange(0.5, span - 0.55, 0.78)
        for i, at in enumerate(steps):
            f = at / span
            p = np.array([np.interp(f, np.linspace(0, 1, 40), line[:, k]) for k in range(3)])
            t = unit(np.array([np.interp(f, np.linspace(0, 1, 40), np.gradient(line[:, k])) for k in range(3)]))
            across = np.cross(t, plane)
            hand = 1 if i % 2 else -1
            reach = longest * (1 - 0.62 * f) * rng.uniform(0.86, 1.1)
            ang = np.radians(rng.normal(46, 5))
            d = t * math.cos(ang) + across * hand * math.sin(ang)
            d = unit(d + np.array([0, rng.normal(0.02, 0.13), -0.1]))
            self.twig(p, p + d * reach, rng.uniform(-0.12, 0.05), 0.045, size * rng.uniform(0.88, 0.98), rng.uniform(0.35, 1.0), unit(plane + rng.normal(0, 0.16, 3)))
        return line

    def build(self, mats):
        cols = [np.concatenate([r[k] for r in self.rows]) for k in range(8)]
        v, f, c = needles(*cols)
        mesh("needles", v, f, mats["needle"], c)
        for line, r in self.bars:
            v, f = tube(line, r)
            mesh("twig", v, f, mats["bark"])
        return len(cols[0])


# ── The bauble and the lights ───────────────────────────────────────────────────────────────────────────────────


def bauble(place, r, hang, mats, depth=-1.6):
    u, v = place
    c = vec(u, v, depth)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=192, ring_count=96, radius=r, location=c)
    ball = bpy.context.object
    bpy.ops.object.shade_smooth()
    ball.data.materials.append(mats["glass"])

    def put(name, verts, faces, m, at, tilt=0.0):
        ob = mesh(name, verts, faces, mats[m])
        ob.location = at
        ob.rotation_euler = (tilt, 0, 0)
        return ob

    # The cap: a collar with a pressed, wavy edge, a lid, and a wire ring.
    k = r / 1.42 * 0.86
    ribs = lambda a, row: 1 + (0.035 if row in (1, 2, 3) else 0.0) * np.cos(a * 22)
    prof = [(0.36, -0.06), (0.40, -0.03), (0.405, 0.03), (0.37, 0.09), (0.345, 0.12), (0.345, 0.34), (0.33, 0.385), (0.29, 0.41), (0.1, 0.43), (0.001, 0.432)]
    prof = [(a * k, b * k) for a, b in prof]
    vv, ff = lathe(prof, 176, ribs)
    top = c + np.array([0, 0, math.sqrt(r * r - (0.36 * k) ** 2)])
    put("cap", vv, ff, "gold", top)
    a = np.linspace(0, 2 * np.pi, 60)
    ring_r = 0.17 * k
    ring_at = top + np.array([0, 0, 0.43 * k + ring_r * 0.82])
    pts = np.stack([np.cos(a) * ring_r, np.sin(a) * ring_r * 0.35, np.sin(a) * ring_r], -1)
    vv, ff = tube(pts, np.full(60, 0.026 * k))
    put("ring", vv, ff, "gold", ring_at)

    # A twisted gold cord up into the branch.
    z = np.linspace(0, 1, 160)
    start = ring_at + np.array([0, 0, ring_r * 0.9])
    end = vec(u + 0.02, hang, depth + 1.1)
    line = start * (1 - z[:, None]) + end * z[:, None]
    n = np.linalg.norm(end - start)
    for phase in (0, np.pi):
        w = z * n * 2 * np.pi / 0.16 + phase
        strand = line + np.stack([np.cos(w), np.sin(w), np.zeros_like(w)], -1) * 0.018
        vv, ff = tube(strand, np.full(160, 0.019), 6)
        put("cord", vv, ff, "gold", (0, 0, 0))


def pine_cone(place, r, mats, rng, depth=-1.9):
    """An open cone with its tip towards the viewer: wooden scales in the spiral they grow in."""
    n = 74
    i = np.arange(n)
    f = (i + 0.5) / n  # 0 at the stalk, behind, 1 at the tip, in front
    ang = i * math.radians(137.508) + rng.normal(0, 0.035, n)
    # How far out the scale starts and ends, how far it leans to the front, how broad it is.
    long = r * (1.0 - 0.72 * f**1.15) * rng.normal(1, 0.035, n)
    lean = np.radians(4 + 66 * f**1.7 + rng.normal(0, 3, n))
    broad = r * (0.285 - 0.165 * f**1.4) * rng.normal(1, 0.06, n)
    height = r * 1.25 * f
    s = np.array([0.0, 0.25, 0.5, 0.7, 0.84, 0.93, 0.98, 1.0])
    wide = np.array([0.22, 0.4, 0.66, 0.9, 1.0, 0.9, 0.6, 0.1])
    thick = np.array([0.06, 0.07, 0.09, 0.14, 0.24, 0.29, 0.2, 0.05])
    q = np.linspace(-1, 1, 9)
    rows, cols = len(s), len(q)
    verts, tint = [], []
    for k in range(n):
        x = s[:, None] * long[k] * np.ones(cols)
        y = wide[:, None] * q[None] * broad[k]
        # Hollow like a spoon, its lip turned up.
        dip = 0.34 * broad[k] * (np.abs(q) ** 2.2)[None] * wide[:, None] + 0.17 * long[k] * s[:, None] ** 3.5
        body = thick[:, None] * broad[k] * np.sqrt(np.clip(1 - 0.82 * q[None] ** 2, 0, 1)) * 1.5
        for z in (dip + body * 0.6, dip - body * 0.7):
            px = x * math.cos(lean[k]) - z * math.sin(lean[k])
            pz = x * math.sin(lean[k]) + z * math.cos(lean[k]) + height[k]
            c, d = math.cos(ang[k]), math.sin(ang[k])
            verts.append(np.stack([px * c - y * d, px * d + y * c, pz], -1).reshape(-1, 3))
        # Dark inside, chestnut on the back of the scale, pale only along its lip.
        shade = np.interp(s, [0, 0.45, 0.75, 0.88, 0.96, 1], [0.0, 0.06, 0.2, 0.42, 1.0, 0.95])[:, None] * (1 - 0.25 * np.abs(q[None]) ** 3)
        shade = np.clip(shade * rng.normal(1, 0.1), 0, 1)[..., None]
        wood = np.array([0.028, 0.011, 0.006]) * (1 - shade) + np.array([0.43, 0.205, 0.088]) * rng.normal(1, 0.1) * shade
        for dark in (1.0, 0.55):
            tint.append(np.concatenate([wood * dark, np.ones((rows, cols, 1))], -1).reshape(-1, 4))
    a, b = np.meshgrid(np.arange(rows - 1), np.arange(cols - 1), indexing="ij")
    top = np.stack([a * cols + b, a * cols + b + 1, (a + 1) * cols + b + 1, (a + 1) * cols + b], -1).reshape(-1, 4)
    size = rows * cols
    # The upper and the lower side are sewn together round the edge.
    edge = [e * cols for e in range(rows)] + [(rows - 1) * cols + e for e in range(1, cols)] + [e * cols + cols - 1 for e in range(rows - 2, -1, -1)]
    rim = np.array([(m, o, o + size, m + size) for m, o in zip(edge, edge[1:])])
    one = np.concatenate([top, top[:, ::-1] + size, rim])
    faces = (one[None] + (np.arange(n) * 2 * size)[:, None, None]).reshape(-1, 4)
    ob = mesh("cone", np.concatenate(verts), faces, mats["wood"], np.concatenate(tint))
    ob.location = vec(place[0], place[1], depth + r * 0.55)
    # Its tip looks at the viewer, a little up and to the right.
    ob.rotation_euler = (math.radians(90 - 14), 0, math.radians(16))
    core, ff = lathe([(0.001, -0.1 * r), (0.22 * r, 0), (0.18 * r, 0.6 * r), (0.07 * r, 1.15 * r), (0.001, 1.25 * r)], 32)
    inner = mesh("core", core, ff, mats["bark"])
    inner.location, inner.rotation_euler = ob.location, ob.rotation_euler


def lamps(places, mats, rng, wired=True):
    """Little warm lights on a thin wire among the needles."""
    pts = sorted(places)
    spots = []
    for u, v in pts:
        c = vec(u, v, -1.15)
        tilt = rng.uniform(-0.5, 0.5)
        prof = [(0.001, -0.17), (0.04, -0.16), (0.075, -0.11), (0.088, -0.03), (0.082, 0.05), (0.06, 0.11), (0.05, 0.13)]
        vv, ff = lathe(prof, 32)
        ob = mesh("lamp", vv, ff, mats["lamp"])
        ob.location, ob.rotation_euler = c, (0, tilt, 0)
        vv, ff = lathe([(0.055, 0.115), (0.062, 0.13), (0.062, 0.24), (0.045, 0.27), (0.001, 0.275)], 24)
        ob = mesh("socket", vv, ff, mats["wire"])
        ob.location, ob.rotation_euler = c, (0, tilt, 0)
        spots.append((u, v))
        glow = bpy.data.lights.new("glow", "POINT")
        glow.energy, glow.color, glow.shadow_soft_size = 14, (1.0, 0.6, 0.24), 0.1
        g = bpy.data.objects.new("glow", glow)
        g.location = c + np.array([0, -0.25, 0])
        g.visible_glossy = False
        bpy.context.collection.objects.link(g)
    # The wire dips in and out of the branches between them.
    if not wired:
        return spots
    for (u0, v0), (u1, v1) in zip(pts, pts[1:]):
        s = np.linspace(0, 1, 50)[:, None]
        a, b = vec(u0, v0 - 0.26, -1.1), vec(u1, v1 - 0.26, -1.1)
        line = a * (1 - s) + b * s
        line[:, 1] += np.sin(s[:, 0] * np.pi) * 1.5
        line[:, 2] += np.sin(s[:, 0] * np.pi * 2) * rng.uniform(0.1, 0.25)
        vv, ff = tube(line, np.full(50, 0.016), 6)
        mesh("wire", vv, ff, mats["wire"])
    return spots


# ── The picture ─────────────────────────────────────────────────────────────────────────────────────────────────


def render(side, scale, samples, folder):
    spec = SCENES[side]
    w, h = spec["size"]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    rng = np.random.default_rng(spec["seed"])
    mats = materials()
    fir = Fir(rng)
    for b in spec["boughs"]:
        fir.bough(*b)
    count = fir.build(mats)
    if "bauble" in spec:
        u, v, r = spec["bauble"]
        bauble((u, v), r, spec["hang"], mats)
    if "cone" in spec:
        u, v, r = spec["cone"]
        pine_cone((u, v), r, mats, rng)
    spots = lamps(spec["lights"], mats, rng, "cone" not in spec)
    light((w, h), spec["seed"])

    cam = bpy.data.cameras.new("cam")
    cam.type, cam.ortho_scale = "ORTHO", max(w, h)
    ob = bpy.data.objects.new("cam", cam)
    ob.location = vec(w / 2, h / 2, -30)
    ob.rotation_euler = (math.radians(90), 0, 0)
    cam.clip_end = 100
    bpy.context.collection.objects.link(ob)
    scene.camera = ob

    scene.render.engine = "CYCLES"
    c = scene.cycles
    c.samples, c.use_adaptive_sampling, c.adaptive_threshold = samples, True, 0.012
    c.use_denoising, c.denoiser = True, "OPENIMAGEDENOISE"
    c.max_bounces, c.diffuse_bounces, c.glossy_bounces, c.sample_clamp_indirect = 6, 3, 4, 6
    scene.render.film_transparent = True
    scene.render.resolution_x, scene.render.resolution_y = round(w * 100 * scale), round(h * 100 * scale)
    scene.render.resolution_percentage = 100
    scene.view_settings.view_transform = "Standard"
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.image_settings.color_depth = "16"
    raw = Path(folder) / f"raw-{side}.png"
    scene.render.filepath = str(raw)
    bpy.ops.render.render(write_still=True)
    print(side, count, "needles", flush=True)
    finish(side, raw, spots, folder)


def finish(side, raw, spots, folder):
    """The lights' glow and the soft shadow on the wall behind, both see-through, and the file for the shop."""
    w, h = SCENES[side]["size"]
    im = Image.open(raw).convert("RGBA")
    size = (round(w * 100 * OUT_SCALE), round(h * 100 * OUT_SCALE))
    pre = np.array(im, float) / 255
    pre[..., :3] *= pre[..., 3:]
    small = np.stack([np.array(Image.fromarray(pre[..., k].astype(np.float32)).resize(size, Image.LANCZOS)) for k in range(4)], -1).clip(0, 1)
    k = size[0] / w
    # So small on the screen the colours look duller than they are: a little lighter and fuller.
    own = small[..., :3] / np.maximum(small[..., 3:], 1e-4)
    grey = own @ np.array([0.3, 0.59, 0.11])
    own = np.clip(grey[..., None] + (own - grey[..., None]) * 1.2, 0, 1) ** 0.88
    small[..., :3] = own * small[..., 3:]

    alpha = Image.fromarray((small[..., 3] * 255).astype("uint8"))
    moved = Image.new("L", size, 0)
    moved.paste(alpha, (round(0.07 * k), round(0.16 * k)))
    # Mirrored past the edges before blurring, so the shadow does not thin out along the window's own edge.
    pad = round(0.8 * k)
    wide = np.pad(np.array(moved), pad, mode="edge")
    soft = np.array(Image.fromarray(wide).filter(ImageFilter.GaussianBlur(0.13 * k)), float)[pad:-pad, pad:-pad] / 255
    yy, xx = np.mgrid[0 : size[1], 0 : size[0]]
    inner = xx if side == "right" else size[0] - 1 - xx
    fade = np.clip((size[1] - 1 - yy) / (0.3 * k), 0, 1) * np.clip(inner / (0.3 * k), 0, 1)
    shade = soft * 0.24 * fade
    out = np.zeros_like(small)
    out[..., :3] = np.array([92, 52, 34]) / 255 * shade[..., None]
    out[..., 3] = shade
    out = small + out * (1 - small[..., 3:])

    for u, v in spots:
        d = np.hypot(xx - u * k, yy - (v + 0.02) * k) / k
        halo = 0.5 * np.exp(-((d / 0.34) ** 2)) + 0.16 * np.exp(-((d / 0.8) ** 2))
        core = np.exp(-((d / 0.13) ** 2))
        for amount, color in ((halo, (1.0, 0.76, 0.36)), (core, (1.0, 0.97, 0.86))):
            out[..., :3] = out[..., :3] * (1 - amount[..., None]) + np.array(color) * amount[..., None]
            out[..., 3] = out[..., 3] * (1 - amount) + amount
    a = out[..., 3:]
    out[..., :3] = np.where(a > 1e-4, out[..., :3] / np.maximum(a, 1e-4), 0)
    pic = Image.fromarray((out.clip(0, 1) * 255 + 0.5).astype("uint8"), "RGBA")
    pic.save(Path(folder) / FILES[side], quality=86, alpha_quality=95, method=6)
    print(side, pic.size, flush=True)


if __name__ == "__main__":
    args = sys.argv[1:]
    which = [a for a in args if a in SCENES] or list(SCENES)
    rest = [a for a in args if a not in SCENES]
    scale = float(rest[0]) if rest else 1.0
    samples = int(rest[1]) if len(rest) > 1 else 256
    folder = rest[2] if len(rest) > 2 else str(PUBLIC)
    for name in which:
        render(name, scale, samples, folder)
