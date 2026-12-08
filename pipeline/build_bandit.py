"""
Builds the test figure: a rugged outlaw archer, our own design for a Thorn River Bandit.
Usage: blender -b -P pipeline/build_bandit.py -- <mpfb data dir> <out.glb>
"""
import math
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import minikit as mk  # noqa: E402
import bandit_clips  # noqa: E402

args = sys.argv[sys.argv.index("--") + 1:]
DATA, OUT = args[0], args[1]

P = {  # palette, as painted before the wash; the table lighting brightens everything, so these sit dark
    "skin": "#8d6a54", "stubble": "#2e2622", "brow": "#1c130e", "eye": "#b9b3a6", "iris": "#150e0a",
    "linen": "#6d6555", "wool": "#38342f", "hood": "#34362a", "cloak": "#2f2c26",
    "leather_dark": "#2e1f17", "leather": "#46301f", "leather_tan": "#665038", "leather_red": "#44261b",
    "boot": "#2a1d15", "sole": "#15100c", "belt": "#21170f", "thread": "#9c8763",
    "iron": "#6c6f74", "brass": "#8a6c30", "wood": "#4f3620", "string": "#b5aa8c", "fletching": "#6f2a1e",
}

mk.reset_scene()
base = mk.BaseData(DATA)
base.shape_macro(gender="male", age=0.64, muscle=0.9, weight=0.56)
# a hard, weathered face: heavy brow, broken nose, strong jaw, hollow cheeks, a scowl
for target, amount in {
    "head/head-square": 0.4, "head/head-age-incr": 0.5,
    "chin/chin-bones-incr": 0.5, "chin/chin-prominent-incr": 0.4, "chin/chin-width-incr": 0.3,
    "cheek/l-cheek-bones-incr": 0.6, "cheek/r-cheek-bones-incr": 0.6, "cheek/l-cheek-volume-decr": 0.5, "cheek/r-cheek-volume-decr": 0.5,
    "nose/nose-hump-incr": 0.7, "nose/nose-volume-incr": 0.4, "nose/nose-scale-horiz-incr": 0.3, "nose/nose-width2-incr": 0.3,
    "eyebrows/eyebrows-trans-forward": 0.8, "eyebrows/eyebrows-trans-down": 0.5,
    "expression/units/caucasian/eyebrows-left-down": 0.7, "expression/units/caucasian/eyebrows-right-down": 0.7,
    "mouth/mouth-angles-down": 0.6, "mouth/mouth-laugh-lines-in": 0.6, "eyes/l-eye-bag-incr": 0.6, "eyes/r-eye-bag-incr": 0.6,
}.items():
    base.apply_target(target + ".target.gz", amount)

objects, rig = mk.build_base(base, {"Body": ("body", "helper-l-eye", "helper-r-eye"), "Tights": ("helper-tights",), "SkirtForm": ("helper-skirt",)})
mk.heroic_proportions(rig, list(objects.values()))
body, tights, skirt_form = objects["Body"], objects["Tights"], objects["SkirtForm"]
BONE = {b.name: (np.array(b.head_local), np.array(b.tail_local)) for b in rig.data.bones}

Z_BELT = BONE["spine_01"][0][2] + 0.01
Z_KNEE = BONE["calf_l"][0][2]
Z_BOOT = Z_KNEE - 0.075
Z_CROTCH = BONE["thigh_l"][0][2] - 0.09
Z_HEM = Z_KNEE + 0.17
Y_AXIS = 0.02  # the trunk's vertical axis
TORSO_R = 0.17
parts = []


def side_of(co):
    return np.where(co[:, 0] > 0, "l", "r")


def arm_coordinate(co):
    """0 at the shoulder joint, 1 at the elbow, 2 at the wrist, for whichever arm the point is on."""
    out = np.zeros(len(co))
    for side, mask in (("l", co[:, 0] > 0), ("r", co[:, 0] <= 0)):
        upper = mk.along(co[mask], *BONE[f"upperarm_{side}"])
        fore = mk.along(co[mask], *BONE[f"lowerarm_{side}"])
        out[mask] = np.where(fore > 0, 1 + np.clip(fore, 0, 1.2), np.clip(upper, -0.5, 1))
    return out


def torso_coordinates(co):
    theta = np.arctan2(co[:, 0], -(co[:, 1] - Y_AXIS))
    return theta, theta * TORSO_R


def make_trousers():
    table, co = mk.weights(tights), mk.coords(tights)
    arms = mk.wsum(table, "upperarm", "lowerarm", "hand")
    obj = mk.extract(tights, mk.faces_where(tights, (co[:, 2] < Z_BELT + 0.07) & (co[:, 2] > Z_BOOT - 0.12) & (arms < 0.2), "any"), "Trousers")
    mk.subdivide(obj, 1)
    mk.smooth(obj, 3)
    co, no = mk.coords(obj), mk.normals(obj)
    z = co[:, 2]
    loose = mk.profile(z, [(Z_BOOT - 0.12, 0.003), (Z_BOOT - 0.03, 0.004), (Z_BOOT + 0.035, 0.030), (Z_BOOT + 0.10, 0.020), (Z_KNEE + 0.05, 0.015), (0.72, 0.020), (Z_CROTCH, 0.014), (Z_BELT, 0.010)])
    patchy = 0.35 + 0.65 * mk.smoothstep(-0.35, 0.35, mk.noise3(co, 10, 3.0))  # folds come and go instead of ringing the leg
    bunching = patchy * mk.ridges(z * (2 * math.pi / 0.045), co, 3.4, 12, 1.0) * mk.profile(z, [(Z_BOOT, 0.007), (Z_KNEE - 0.04, 0.006), (Z_KNEE + 0.07, 0.005), (0.68, 0.002), (1.0, 0.001)])
    slant = z + 0.55 * np.abs(co[:, 0]) + 0.3 * co[:, 1]
    hanging = mk.ridges(slant * (2 * math.pi / 0.075), co, 2.0, 7, 2.0) * mk.profile(z, [(Z_BOOT, 0.0), (Z_KNEE, 0.002), (0.66, 0.007), (Z_CROTCH, 0.006), (1.0, 0.002)])
    mk.set_coords(obj, co + no * (loose + bunching + hanging)[:, None])
    mk.smooth(obj, 1, 0.3)
    co = mk.coords(obj)
    mk.trim(obj, (co[:, 2] < Z_BELT + 0.04) & (co[:, 2] > Z_BOOT - 0.08))
    return mk.finish(obj, P["wool"], "cloth")


def make_boots():
    co = mk.coords(tights)
    obj = mk.extract(tights, mk.faces_where(tights, co[:, 2] < Z_BOOT + 0.08, "any"), "Boots")
    mk.subdivide(obj, 1)
    mk.smooth(obj, 2)
    co, no = mk.coords(obj), mk.normals(obj)
    z = co[:, 2]
    thick = mk.profile(z, [(0.0, 0.010), (0.06, 0.013), (0.14, 0.014), (Z_BOOT - 0.08, 0.018), (Z_BOOT - 0.03, 0.031), (Z_BOOT + 0.08, 0.031)])
    wrinkles = mk.creases(co, (14, 14, 60), 3.0) * mk.profile(z, [(0.04, 0.0), (0.09, 0.006), (0.20, 0.005), (0.30, 0.002), (Z_BOOT, 0.0)])
    move = no * (thick + wrinkles)[:, None]
    move[:, 2] *= np.where(no[:, 2] < 0, 0.15, 1.0)  # soles stay on the ground
    co = co + move
    flat = no * np.array([1, 1, 0])
    flat /= np.maximum(np.linalg.norm(flat, axis=1, keepdims=True), 1e-6)
    co += flat * (0.006 * (1 - mk.smoothstep(0.018, 0.032, co[:, 2])))[:, None]  # welt around the sole
    mk.set_coords(obj, co)
    mk.trim(obj, co[:, 2] < Z_BOOT)
    mk.solidify(obj, 0.012)
    co = mk.coords(obj)
    colour = np.where((co[:, 2] < 0.03)[:, None], mk.srgb(P["sole"]), mk.srgb(P["boot"]))
    mk.set_colour(obj, colour)
    mk.finish(obj, None, "leather")
    tree = mk.bvh_of([obj])
    extras = []
    for side in "lr":
        head, tail = BONE[f"calf_{side}"]
        axis = (tail - head) / np.linalg.norm(tail - head)
        outer = np.array([1.0 if side == "l" else -1.0, 0, 0])
        for t in (0.42, 0.80):
            points, outward = mk.wrap_loop(tree, head + (tail - head) * t, axis, count=24, far=0.16, reference=outer)
            strap = mk.band(f"BootStrap_{side}", points, outward, axis, 0.026, 0.007)
            mk.assign_rigid(strap, f"calf_{side}")
            extras.append(mk.finish(strap, P["belt"], "leather"))
            buckle = mk.box("BootBuckle", (0.024, 0.009, 0.034), mk.frame_matrix(points[0] + outward[0] * 0.011, points[1] - points[-1], outward[0]))
            mk.assign_rigid(buckle, f"calf_{side}")
            extras.append(mk.finish(buckle, P["iron"], "metal"))
    return [obj] + extras


def make_sleeves():
    table = mk.weights(tights)
    arms = mk.wsum(table, "upperarm", "lowerarm", "hand")
    obj = mk.extract(tights, mk.faces_where(tights, arms > 0.08, "any"), "Sleeves")
    mk.subdivide(obj, 1)
    mk.smooth(obj, 2)
    co, no = mk.coords(obj), mk.normals(obj)
    a = arm_coordinate(co)
    loose = mk.profile(a, [(-0.5, 0.010), (0.0, 0.012), (0.8, 0.015), (1.0, 0.016), (1.22, 0.026), (1.34, 0.010), (2.2, 0.007)])
    patchy = 0.3 + 0.7 * mk.smoothstep(-0.35, 0.35, mk.noise3(co, 11, 5.0))
    folds = patchy * mk.ridges(a * 38, co, 3.6, 12, 4.0) * mk.profile(a, [(-0.5, 0.002), (0.2, 0.004), (0.85, 0.008), (1.0, 0.009), (1.25, 0.008), (1.33, 0.0), (2.2, 0.0)])
    mk.set_coords(obj, co + no * (loose + folds)[:, None])
    mk.smooth(obj, 1, 0.3)
    arms = mk.wsum(mk.weights(obj), "upperarm", "lowerarm", "hand")
    mk.trim(obj, arms > 0.2)
    return mk.finish(obj, P["linen"], "cloth")


def make_bracers():
    table = mk.weights(tights)
    obj = mk.extract(tights, mk.faces_where(tights, mk.wsum(table, "lowerarm", "hand") > 0.2, "any"), "Bracers")
    mk.subdivide(obj, 1)
    mk.smooth(obj, 1)
    co, no = mk.coords(obj), mk.normals(obj)
    mk.set_coords(obj, co + no * 0.021)
    a = arm_coordinate(mk.coords(obj))
    mk.trim(obj, (a > 1.36) & (a < 1.96))
    mk.solidify(obj, 0.010)
    mk.finish(obj, P["leather"], "leather")
    tree = mk.bvh_of([obj])
    extras = []
    for side in "lr":
        head, tail = BONE[f"lowerarm_{side}"]
        axis = (tail - head) / np.linalg.norm(tail - head)
        for t in (0.5, 0.82):
            points, outward = mk.wrap_loop(tree, head + (tail - head) * t, axis, count=20, far=0.14, reference=(0, 0, 1))
            strap = mk.band(f"BracerStrap_{side}", points, outward, axis, 0.024, 0.007)
            mk.assign_rigid(strap, f"lowerarm_{side}")
            extras.append(mk.finish(strap, P["belt"], "leather"))
            buckle = mk.box("BracerBuckle", (0.02, 0.008, 0.03), mk.frame_matrix(points[5] + outward[5] * 0.011, points[6] - points[4], outward[5]))
            mk.assign_rigid(buckle, f"lowerarm_{side}")
            extras.append(mk.finish(buckle, P["iron"], "metal"))
    return [obj] + extras


PANEL_PERIOD = 2 * math.pi * TORSO_R


def panel_seeds(seed=11):
    rng = np.random.default_rng(seed)
    seeds = []
    for row, z in enumerate(np.arange(Z_HEM + 0.02, 1.50, 0.19)):
        for column in range(6):
            seeds.append(((column + 0.5 * (row % 2) + rng.uniform(-0.28, 0.28)) / 6 * PANEL_PERIOD - PANEL_PERIOD / 2, z + rng.uniform(-0.06, 0.06)))
    return np.array(seeds)


def leather_panels(obj):
    """Irregular stitched patches for a patchwork jerkin. Stores the patch id and seam distance on the mesh."""
    co = mk.coords(obj)
    _theta, s = torso_coordinates(co)
    panel, seam, _other = mk.panel_field(s, co[:, 2], panel_seeds(), PANEL_PERIOD, stretch=0.62, blocky=True)
    mk.set_attr(obj, "panel", panel)
    mk.set_attr(obj, "seam", seam)


def panel_relief(obj):
    panel, seam = mk.get_attr(obj, "panel").astype(int), mk.get_attr(obj, "seam")
    height = np.random.default_rng(5).uniform(-0.001, 0.004, 200)[panel]
    return height - 0.004 * np.exp(-(seam / 0.004) ** 2)


def panel_colours(obj):
    panel, seam = mk.get_attr(obj, "panel").astype(int), mk.get_attr(obj, "seam")
    rng = np.random.default_rng(9)
    tones = np.array([mk.srgb(P[k]) for k in ("leather_dark", "leather", "leather", "leather_tan", "leather_red", "leather_dark", "leather")])
    choice = tones[rng.integers(0, len(tones), 200)] * rng.uniform(0.8, 1.2, (200, 1))
    dark = np.exp(-(seam / 0.004) ** 2)[:, None]
    mk.set_colour(obj, choice[panel] * (1 - 0.7 * dark))


def make_stitches(surfaces):
    """Chunky thread stitches across every seam of the patchwork, laid on the leather's surface."""
    tree = mk.bvh_of(surfaces)
    seeds = panel_seeds()
    step = 0.004
    s_axis = np.arange(-PANEL_PERIOD / 2, PANEL_PERIOD / 2, step)
    z_axis = np.arange(Z_HEM - 0.02, 1.36, step)
    grid_s, grid_z = np.meshgrid(s_axis, z_axis)
    _panel, seam, _other = mk.panel_field(grid_s.ravel(), grid_z.ravel(), seeds, PANEL_PERIOD, stretch=0.62, blocky=True)
    seam = seam.reshape(grid_s.shape)
    slope_z, slope_s = np.gradient(seam, step)
    taken, matrices = set(), []
    spacing = 0.021
    for i, j in zip(*np.where(seam < 0.0022)):
        s, z = grid_s[i, j], grid_z[i, j]
        key = (round(s / spacing), round(z / spacing))
        if key in taken or abs(z - Z_BELT) < 0.035:
            continue
        across = np.array([slope_s[i, j], slope_z[i, j]])
        if np.linalg.norm(across) < 1e-6:
            continue
        across /= np.linalg.norm(across)
        theta = s / TORSO_R
        outward = np.array([math.sin(theta), -math.cos(theta), 0.0])
        origin = np.array([0, Y_AXIS, z]) + outward * 0.5
        hit = tree.ray_cast(tuple(origin), tuple(-outward), 0.5)
        if hit[0] is None or np.dot(hit[1], outward) < 0.35:
            continue
        taken.add(key)
        normal = np.array(hit[1])
        direction = across[0] * np.array([math.cos(theta), math.sin(theta), 0.0]) + across[1] * np.array([0, 0, 1.0])
        direction -= normal * direction.dot(normal)
        direction /= np.linalg.norm(direction)
        matrices.append(mk.frame_matrix(np.array(hit[0]) + normal * 0.0012, direction, np.cross(normal, direction)))
    obj = mk.boxes("Stitches", matrices, (0.017, 0.0042, 0.0036))
    mk.transfer_weights(obj, tights)
    return mk.finish(obj, P["thread"], "cloth", wash=0.5, highlight=0.6)


def make_jerkin():
    table, co = mk.weights(tights), mk.coords(tights)
    arms = mk.wsum(table, "upperarm", "lowerarm", "hand")
    obj = mk.extract(tights, mk.faces_where(tights, (arms < 0.6) & (co[:, 2] > Z_BELT - 0.10), "any"), "Jerkin")
    mk.subdivide(obj, 2)
    mk.smooth(obj, 4)
    leather_panels(obj)
    co, no = mk.coords(obj), mk.normals(obj)
    mk.set_coords(obj, co + no * (0.022 + panel_relief(obj))[:, None])
    arms = mk.wsum(mk.weights(obj), "upperarm", "lowerarm", "hand")
    mk.trim(obj, (arms < 0.3) & (co[:, 2] > Z_BELT - 0.045))
    mk.solidify(obj, 0.010)
    panel_colours(obj)
    return mk.finish(obj, None, "leather")


def make_skirt():
    """The jerkin's hanging thigh panels."""
    co = mk.coords(skirt_form)
    obj = mk.extract(skirt_form, mk.faces_where(skirt_form, co[:, 2] > Z_HEM - 0.08, "any"), "JerkinSkirt")
    mk.subdivide(obj, 2)
    leather_panels(obj)
    co, no = mk.coords(obj), mk.normals(obj)
    z = co[:, 2]
    theta, _s = torso_coordinates(co)
    flat = no * np.array([1, 1, 0])
    flat /= np.maximum(np.linalg.norm(flat, axis=1, keepdims=True), 1e-6)
    out = 0.030 + np.clip(Z_BELT - z, 0, 1) * 0.10 + panel_relief(obj) + 0.004 * mk.creases(co, (10, 10, 4), 6.0)
    mk.set_coords(obj, co + flat * out[:, None])
    hem = Z_HEM + 0.03 * mk.noise3(np.stack([theta * 2.2, theta * 0, theta * 0], axis=1), 1.0, 2.0) + 0.012 * mk.noise3(co, 40, 3.0)
    slit = np.zeros(len(co), dtype=bool)
    for centre in (0.0, math.pi, 1.75, -1.75):
        gap = np.abs((theta - centre + math.pi) % (2 * math.pi) - math.pi)
        slit |= (gap < 0.03 + np.clip(Z_BELT - 0.07 - z, 0, 1) * 0.22) & (z < Z_BELT - 0.07)
    mk.trim(obj, (z > hem) & ~slit)
    mk.solidify(obj, 0.009)
    panel_colours(obj)
    return mk.finish(obj, None, "leather")


def make_belt(around):
    tree = mk.bvh_of(around)
    normal = np.array([0.05, -0.06, 1.0])
    points, outward = mk.wrap_loop(tree, (0, Y_AXIS, Z_BELT + 0.005), normal, count=60, far=0.5)
    belt = mk.band("Belt", points, outward, normal / np.linalg.norm(normal), 0.052, 0.009)
    mk.transfer_weights(belt, tights)
    mk.finish(belt, P["belt"], "leather")
    # buckle: a chunky frame a little left of centre, with the strap's tail hanging from it
    i = 2
    tangent, up = points[i + 1] - points[i - 1], normal
    place = mk.frame_matrix(points[i] + outward[i] * 0.013, tangent, up)
    w, h = 0.034, 0.042
    ring = [(-w, -h), (w, -h), (w, h), (-w, h)]
    path = [place @ mk.Vector((x, y, 0)) for x, y in ring]
    buckle = mk.tube("Buckle", np.array(path), 0.0065, sides=6, closed=True, caps=False)
    mk.crisp(buckle, 50)
    prong = mk.box("BuckleProng", (0.066, 0.008, 0.008), place)
    tail_points = [points[i - 3] + outward[i - 3] * 0.014 + np.array([0, 0, -d]) + outward[i - 3] * (0.01 * d / 0.15) for d in np.linspace(0, 0.16, 6)]
    tail = mk.tube("BeltTail", np.array(tail_points), np.tile([0.004, 0.02], (6, 1)), sides=6, up=outward[i - 3])
    mk.crisp(tail, 40)
    for piece, colour, kind in ((buckle, P["brass"], "metal"), (prong, P["brass"], "metal"), (tail, P["belt"], "leather")):
        mk.assign_rigid(piece, "pelvis")
        mk.finish(piece, colour, kind)
    return [belt, buckle, prong, tail], (points, outward, normal / np.linalg.norm(normal))


def belt_frame(loop, index, out=0.012):
    """A placement on the belt: X along the belt, Y up, Z away from the body."""
    points, outward, normal = loop
    count = len(points)
    tangent = points[(index + 1) % count] - points[(index - 1) % count]
    return mk.frame_matrix(points[index % count] + outward[index % count] * out, tangent, normal)


def make_pouch(loop, index, size=(0.085, 0.10, 0.05), colour="leather_tan"):
    w, h, d = size
    place = belt_frame(loop, index, 0.012 + d / 2) @ mk.Matrix.Translation((0, -h * 0.42, 0))
    bag = mk.rounded_box("Pouch", (w, h, d), 0.014, place)
    flap = mk.rounded_box("PouchFlap", (w * 1.08, h * 0.5, d * 1.12), 0.012, place @ mk.Matrix.Translation((0, h * 0.3, 0.002)))
    stud = mk.box("PouchStud", (0.014, 0.014, 0.01), place @ mk.Matrix.Translation((0, h * 0.1, d * 0.6)))
    loop_strap = mk.box("PouchLoop", (w * 0.4, 0.07, 0.008), belt_frame(loop, index, 0.014))
    out = []
    for piece, tone, kind in ((bag, P[colour], "leather"), (flap, P["leather"], "leather"), (stud, P["brass"], "metal"), (loop_strap, P["belt"], "leather")):
        mk.assign_rigid(piece, "pelvis")
        out.append(mk.finish(piece, tone, kind))
    return out


def make_quiver(loop, index):
    """A hip quiver hanging from the belt, raked back, with a handful of fletched arrows."""
    place = belt_frame(loop, index, 0.05) @ mk.Matrix.Rotation(math.radians(-24), 4, "Z") @ mk.Matrix.Rotation(math.radians(8), 4, "X")
    length = 0.44
    ys = np.linspace(0.07, 0.07 - length, 9)
    path = np.stack([np.zeros(9), ys, np.zeros(9)], axis=1)
    radius = np.interp(ys, [0.07 - length, 0.07], [0.040, 0.056])
    radius[-1] *= 0.8
    case = mk.tube("Quiver", path, radius, sides=12, up=(1, 0, 0))
    out = [(case, "leather_dark", "leather")]
    for y, r in ((0.055, 0.060), (-0.10, 0.053), (-0.30, 0.046)):
        ring_path = np.array([[0, y + 0.012, 0], [0, y - 0.012, 0]])
        out.append((mk.tube("QuiverBand", ring_path, r, sides=12, up=(1, 0, 0)), "leather_tan", "leather"))
    strap = mk.box("QuiverStrap", (0.03, 0.10, 0.01), mk.Matrix.Translation((0, 0.10, -0.04)))
    out.append((strap, "belt", "leather"))
    rng = np.random.default_rng(4)
    for k in range(5):
        lean = mk.Matrix.Rotation(rng.uniform(-0.12, 0.12), 4, "Z") @ mk.Matrix.Rotation(rng.uniform(-0.12, 0.12), 4, "X")
        base = mk.Matrix.Translation((rng.uniform(-0.022, 0.022), 0, rng.uniform(-0.022, 0.022))) @ lean
        top = 0.07 + rng.uniform(0.15, 0.21)
        shaft = mk.tube("ArrowShaft", np.array([[0, -0.2, 0], [0, top, 0]]), 0.0055, sides=6, up=(1, 0, 0))
        shaft.data.transform(base)
        out.append((shaft, "wood", "wood"))
        for fin in range(3):
            feather = mk.box("Fletching", (0.004, 0.085, 0.024), base @ mk.Matrix.Translation((0, top - 0.06, 0)) @ mk.Matrix.Rotation(fin * 2.094, 4, "Y") @ mk.Matrix.Translation((0, 0, 0.016)), taper=1.0)
            out.append((feather, "fletching", "cloth"))
    pieces = []
    for piece, tone, kind in out:
        piece.data.transform(place)
        mk.assign_rigid(piece, "pelvis")
        mk.crisp(piece, 45)
        pieces.append(mk.finish(piece, P[tone], kind))
    return pieces


def hatchet_pieces(prefix):
    """A bearded hatchet built around the grip: haft along Y, blade towards +Z."""
    ys = np.linspace(-0.11, 0.31, 9)
    path = np.stack([np.zeros(9), ys, 0.012 * np.sin((ys + 0.11) / 0.42 * math.pi)], axis=1)
    haft = mk.tube(prefix + "Haft", path, np.tile([0.012, 0.016], (9, 1)), sides=8, up=(1, 0, 0))
    outline = [(-0.036, 0.232), (-0.036, 0.300), (0.022, 0.306), (0.088, 0.334), (0.108, 0.282), (0.102, 0.212), (0.072, 0.206), (0.034, 0.250), (0.022, 0.236)]
    head = mk.prism(prefix + "Head", outline, 0.030, edge_scale=lambda p: float(np.clip(1 - p[0] / 0.108, 0.07, 1)) if p[0] > 0 else 1.0)
    head.data.transform(mk.Matrix(((0, 1, 0, 0), (0, 0, 1, 0), (1, 0, 0, 0), (0, 0, 0, 1))))  # outline's X -> forward (Z), its Z -> along the haft (Y)
    wrap = mk.tube(prefix + "Wrap", np.array([[0, -0.07, 0.004], [0, 0.05, 0.010]]), 0.019, sides=8, up=(1, 0, 0))
    return [(haft, "wood", "wood"), (head, "iron", "metal"), (wrap, "leather_dark", "leather")]


def place_rigid(pieces, matrix, bone):
    out = []
    for piece, tone, kind in pieces:
        piece.data.transform(matrix)
        mk.assign_rigid(piece, bone)
        mk.crisp(piece, 40)
        out.append(mk.finish(piece, P[tone], kind, highlight=1.6 if kind == "metal" else 1.0))
    return out


def grip_frame(side):
    """Where a held object sits: grip centre, the axis the fist closes around (little finger -> thumb), and forwards."""
    wrist, index, middle, pinky = (BONE[f"{name}_{side}"][0] for name in ("hand", "index_01", "middle_01", "pinky_01"))
    across = (index - pinky) / np.linalg.norm(index - pinky)
    forward = middle - wrist
    forward = forward - across * forward.dot(across)
    forward /= np.linalg.norm(forward)
    palm = np.cross(across, forward)
    if palm[2] > 0:  # in the rest pose the palms face down
        palm = -palm
    centre = (wrist + middle) / 2 + forward * 0.02 + palm * 0.03
    return centre, across, forward


def make_bow():
    """A short recurve bow in the left hand. The string and a nocked arrow ride on their own bones so they can be drawn."""
    centre, across, forward = grip_frame("l")
    matrix = mk.add_bone(rig, "prop_hand_l", centre, centre + across * 0.1, "hand_l", z_towards=forward)
    t = np.linspace(-1, 1, 33)
    bend = -0.17 * np.abs(t) ** 1.7 + 0.05 * mk.smoothstep(0.72, 1.0, np.abs(t)) ** 2
    path = np.stack([np.zeros(33), t * 0.56, bend], axis=1)
    width = np.interp(np.abs(t), [0, 0.12, 0.2, 1], [0.017, 0.017, 0.029, 0.013])
    depth = np.interp(np.abs(t), [0, 0.12, 0.2, 1], [0.020, 0.020, 0.013, 0.008])
    stave = mk.tube("BowStave", path, np.stack([width, depth], axis=1), sides=8, up=(1, 0, 0))
    grip = mk.tube("BowGrip", path[14:19], 0.023, sides=10, up=(1, 0, 0))
    tip_y, tip_z = path[-1][1] - 0.012, path[-1][2]
    ys = np.linspace(tip_y, -tip_y, 13)
    string = mk.tube("BowString", np.stack([np.zeros(13), ys, np.full(13, tip_z)], axis=1), 0.0032, sides=5, up=(1, 0, 0))
    string_matrix = mk.add_bone(rig, "bow_string", matrix @ mk.Vector((0, 0, tip_z)), matrix @ mk.Vector((0, 0, tip_z - 0.08)), "prop_hand_l")
    mk.add_bone(rig, "bow_arrow", matrix @ mk.Vector((0, 0, tip_z)), matrix @ mk.Vector((0, 0, tip_z + 0.1)), "bow_string")
    shaft = mk.tube("NockedArrow", np.array([[0.012, 0.0, tip_z - 0.01], [0.012, 0.0, tip_z + 0.70]]), 0.0055, sides=6, up=(1, 0, 0))
    point = mk.box("NockedArrowHead", (0.022, 0.006, 0.06), mk.frame_matrix((0.012, 0, tip_z + 0.72), (1, 0, 0), (0, 1, 0)), taper=0.1)
    feathers = [mk.box("NockedFletching", (0.004, 0.024, 0.085), mk.Matrix.Translation((0.012, 0, tip_z + 0.07)) @ mk.Matrix.Rotation(k * 2.094, 4, "Z") @ mk.Matrix.Translation((0, 0.016, 0))) for k in range(3)]
    out = place_rigid([(stave, "wood", "wood"), (grip, "leather_dark", "leather")], matrix, "prop_hand_l")
    out += place_rigid([(shaft, "wood", "wood"), (point, "iron", "metal")] + [(f, "fletching", "cloth") for f in feathers], matrix, "bow_arrow")
    string.data.transform(matrix)
    pull = 1 - np.abs(np.array([v.co.y for v in string.data.vertices]) * 0 + (mk.coords(string) - np.array(matrix.translation)) @ across) / tip_y
    pull = np.clip(pull, 0, 1)
    mk.set_weights(string, ["bow_string", "prop_hand_l"], np.stack([pull, 1 - pull], axis=1))
    out.append(mk.finish(string, P["string"], "cloth", wash=0.3))
    return out


def make_hatchets(loop, index):
    """One hatchet hangs from the belt, its twin sits in the right hand; animation shows one or the other."""
    centre, across, forward = grip_frame("r")
    hand = mk.add_bone(rig, "prop_hand_r", centre, centre + across * 0.1, "hand_r", z_towards=forward)
    out = place_rigid(hatchet_pieces("Hand"), hand, "prop_hand_r")
    points, outward, normal = loop
    count = len(points)
    back = -(points[(index + 1) % count] - points[(index - 1) % count])
    origin = points[index % count] + outward[index % count] * 0.035 - normal * 0.245
    up = normal + outward[index % count] * 0.10
    hang = mk.frame_matrix(origin, np.cross(up, back), up)
    belt = mk.add_bone(rig, "prop_belt", origin, origin + up / np.linalg.norm(up) * 0.1, "pelvis", z_towards=back)
    out += place_rigid(hatchet_pieces("Belt"), belt, "prop_belt")
    ring = mk.box("HatchetLoop", (0.012, 0.06, 0.07), belt_frame(loop, index, 0.03))
    mk.assign_rigid(ring, "pelvis")
    out.append(mk.finish(ring, P["belt"], "leather"))
    return out


def head_landmarks():
    table, co = mk.weights(body), mk.coords(body)
    eyes = {side: co[table[f"mk:helper-{side}-eye"] > 0.5].mean(axis=0) for side in "lr"}
    skull = co[table["head"] > 0.95]
    return eyes, skull


def make_hood():
    eyes, skull = head_landmarks()
    eye_z = (eyes["l"][2] + eyes["r"][2]) / 2
    centre = np.array([0.0, (skull[:, 1].min() + skull[:, 1].max()) / 2, eye_z + 0.02])
    crown = skull[:, 2].max()
    neck_y, neck_z = BONE["neck_01"][0][1], BONE["neck_01"][0][2]
    bottom = neck_z - 0.045
    tree = mk.bvh_of([body, tights])
    cols = 44
    theta = np.arange(cols) * 2 * math.pi / cols
    flat = np.stack([np.sin(theta), -np.cos(theta), np.zeros(cols)], axis=1)
    far = 0.6
    rows = []  # (origin of the row, direction per column)
    for phi in np.radians(np.linspace(14, 90, 9)):
        rows.append((centre, flat * math.sin(phi) + np.array([0, 0, math.cos(phi)])))
    for z in np.arange(centre[2] - 0.02, bottom, -0.02):
        k = np.clip((centre[2] - z) / (centre[2] - neck_z), 0, 1)
        rows.append((np.array([0.0, centre[1] + (neck_y - centre[1]) * k, z]), flat))
    radius = np.zeros((len(rows), cols))
    for i, (origin, directions) in enumerate(rows):
        for j, direction in enumerate(directions):
            hit = tree.ray_cast(tuple(origin + direction * far), tuple(-direction), far)
            radius[i, j] = far - hit[3] if hit[0] is not None else (radius[i - 1, j] * 0.9 if i else 0.1)
    for _ in range(2):  # bridge the ears and the hollows of the face
        radius = np.maximum(radius, (np.roll(radius, 1, axis=1) + np.roll(radius, -1, axis=1)) / 2)
    radius = (np.roll(radius, 1, axis=1) + 2 * radius + np.roll(radius, -1, axis=1)) / 4
    for i in range(10, len(rows)):  # below the widest part of the head the cloth hangs instead of clinging
        radius[i] = np.maximum(radius[i], radius[i - 1] - 0.004)
    radius = (np.roll(radius, 1, axis=0) + 2 * radius + np.roll(radius, -1, axis=0))[1:-1] / 4 if False else radius
    radius[1:-1] = (radius[:-2] + 2 * radius[1:-1] + radius[2:]) / 4
    radius += 0.027
    points = np.array([origin + directions * radius[i][:, None] for i, (origin, directions) in enumerate(rows)])
    back_peak = np.array([0, 0.75, 0.66])
    for i in range(len(rows)):
        direction = points[i] - centre
        direction /= np.linalg.norm(direction, axis=1, keepdims=True)
        points[i] += direction * (0.05 * np.exp(-((1 - direction @ back_peak / np.linalg.norm(back_peak)) / 0.10)))[:, None]
    # the face opening: an oval from mid-forehead to under the chin
    top, low, half_width = eye_z + 0.06, eye_z - 0.17, math.radians(60)
    mid, half_height = (top + low) / 2, (top - low) / 2
    wrapped = (theta + math.pi) % (2 * math.pi) - math.pi
    oval = np.sqrt((wrapped[None, :] / half_width) ** 2 + ((points[:, :, 2] - mid) / half_height) ** 2)
    inside = oval < 1
    keep = [[not (inside[i, j] and inside[i, (j + 1) % cols] and inside[i + 1, j] and inside[i + 1, (j + 1) % cols]) for j in range(cols)] for i in range(len(rows) - 1)]
    near = np.where(oval < 1, 1.0, np.exp(-((oval - 1) / 0.4) ** 2))
    points[:, :, 1] -= 0.034 * near * (0.45 + 0.55 * np.clip((points[:, :, 2] - mid) / half_height, 0, 1))  # the rim juts forward, most at the brow
    obj = mk.grid_object("Hood", points, wrap=True, top=centre + np.array([0, 0, radius[0].mean() + 0.006]), keep=keep)
    mk.subdivide(obj, 1)
    mk.smooth(obj, 2, 0.5, pinned=mk.boundary_mask(obj))
    co, no = mk.coords(obj), mk.normals(obj)
    hang = 1 - mk.smoothstep(centre[2] - 0.08, centre[2] + 0.04, co[:, 2])
    around = np.arctan2(co[:, 0], -(co[:, 1] - centre[1]))
    mk.set_coords(obj, co + no * (0.008 * mk.ridges(around * 10, co, 2.4, 9, 7.0) * hang)[:, None])
    mk.solidify(obj, 0.011, rim_only=False)
    co = mk.coords(obj)
    up = mk.smoothstep(neck_z, neck_z + 0.09, co[:, 2])
    mk.set_weights(obj, ["head", "neck_01", "spine_03"], np.stack([up, (1 - up) * 0.5, (1 - up) * 0.5], axis=1))
    print(f"MINIKIT head: eyes z {eye_z:.3f}, crown {crown:.3f}, neck {neck_z:.3f}, centre {centre.round(3)}")
    return mk.finish(obj, P["hood"], "cloth")


def make_mantle():
    """The hood's shoulder cape, its edge cut into ragged points."""
    table, co = mk.weights(tights), mk.coords(tights)
    obj = mk.extract(tights, mk.faces_where(tights, (co[:, 2] > 1.17) & (mk.wsum(table, "lowerarm", "hand") < 0.1), "any"), "Mantle")
    mk.subdivide(obj, 2)
    mk.smooth(obj, 6)
    co, no = mk.coords(obj), mk.normals(obj)
    theta, _s = torso_coordinates(co)
    turn = theta * 6 / (2 * math.pi) + 0.25 * mk.noise3(np.stack([np.sin(theta), np.cos(theta), theta * 0], axis=1), 1.3, 4.0)
    dag = np.abs(turn % 1 - 0.5) * 2
    ragged = 0.05 * dag + 0.014 * mk.noise3(co, 45, 6.0)
    line = 1.255 + ragged
    a = arm_coordinate(co)
    on_arm = mk.wsum(mk.weights(obj), "upperarm") > 0.5
    keep = np.where(on_arm, a < 0.40 + 2.2 * ragged, co[:, 2] > line)
    edge = 1 - mk.smoothstep(0.0, 0.09, np.where(on_arm, (0.40 - a) * 0.3, co[:, 2] - line))
    mk.set_coords(obj, co + no * (0.037 + 0.014 * edge + 0.007 * (0.35 + 0.65 * edge) * mk.ridges(theta * 15, co, 2.4, 9, 9.0))[:, None])
    mk.trim(obj, keep)
    mk.smooth(obj, 2, 0.5, pinned=~mk.boundary_mask(obj))  # round off the stair-steps the cut leaves
    mk.solidify(obj, 0.009)
    return mk.finish(obj, P["hood"], "cloth")


def trim_body():
    table = mk.weights(body)
    head = mk.wsum(table, "head", "neck_01")
    hands = mk.wsum(table, "hand", "index", "middle", "ring", "pinky", "thumb")
    mk.trim(body, (head > 0.25) | (hands > 0.35), "any")
    table, co, no = mk.weights(body), mk.coords(body), mk.normals(body)
    colour = np.tile(mk.srgb(P["skin"]), (len(co), 1)) * (0.94 + 0.08 * mk.noise3(co, 60, 1.0))[:, None]
    eyes, _skull = head_landmarks()
    eye_z = (eyes["l"][2] + eyes["r"][2]) / 2
    front = np.clip(-no[:, 1], 0, 1)
    is_head = table["head"] > 0.6
    # stubble over jaw, chin and upper lip
    jaw = is_head & (co[:, 2] < eye_z - 0.065) & (co[:, 1] < eyes["l"][1] + 0.075)
    amount = jaw * (0.72 + 0.15 * mk.noise3(co, 150, 2.0)) * (1 - mk.smoothstep(eye_z - 0.085, eye_z - 0.060, co[:, 2]))
    colour = colour * (1 - amount[:, None]) + mk.srgb(P["stubble"]) * amount[:, None]
    for side in "lr":
        eye = eyes[side]
        # heavy brows
        dx, dz = (co[:, 0] - eye[0]) / 0.036, (co[:, 2] - (eye[2] + 0.021)) / 0.008
        brow = is_head * np.exp(-(dx ** 4 + dz ** 2)) * (front > 0.2)
        colour = colour * (1 - 0.85 * brow[:, None]) + mk.srgb(P["brow"]) * 0.85 * brow[:, None]
        ball = table[f"mk:helper-{side}-eye"] > 0.5
        direction = co[ball] - eye
        direction /= np.linalg.norm(direction, axis=1, keepdims=True)
        colour[ball] = np.where((direction[:, 1] < -0.90)[:, None], mk.srgb(P["iris"]), mk.srgb(P["eye"]))
    mk.set_colour(body, colour)
    mk.finish(body, None, "skin", wash=0.7, highlight=0.8)
    return body


trousers = make_trousers()
boots = make_boots()
sleeves = make_sleeves()
bracers = make_bracers()
jerkin = make_jerkin()
skirt = make_skirt()
belt_parts, belt_loop = make_belt([jerkin, skirt, trousers])
stitches = make_stitches([jerkin, skirt])
hood = make_hood()
mantle = make_mantle()
gear = make_pouch(belt_loop, 9) + make_pouch(belt_loop, 51, (0.07, 0.085, 0.045), "leather_red") + make_quiver(belt_loop, 41) + make_hatchets(belt_loop, 16) + make_bow()
trim_body()
parts = [body, trousers, *boots, sleeves, *bracers, jerkin, skirt, stitches, *belt_parts, hood, mantle, *gear]

mk.paint(parts)
for helper in (tights, skirt_form):
    mk.bpy.data.objects.remove(helper)
clips = bandit_clips.build_clips(rig)
print("MINIKIT clips: " + ", ".join(clips))
print("MINIKIT triangles by part: " + ", ".join(f"{o.name} {mk.triangle_count([o])}" for o in sorted(parts, key=lambda o: -mk.triangle_count([o]))[:12]))

# Two versions: every stitch for the close-up view, and a light one for the table where a figure is 80 pixels tall.
KEEP = {"Jerkin": 0.12, "JerkinSkirt": 0.14, "Mantle": 0.12, "Body": 0.35, "Hood": 0.16, "Boots": 0.25, "Trousers": 0.28, "Sleeves": 0.3}
light = [mk.reduced_copy(o, KEEP.get(o.name, 1.0)) for o in parts if o.name != "Stitches"]
for piece in light:
    mk.lift_paint(piece)
rig["heightSquares"] = 1.45  # heroic table scale: lifelike figures stand about 1.3x true size so they read on a map
for label, members, path in (("close-up", parts, OUT), ("table", light, OUT.replace(".glb", ".table.glb"))):
    merged = mk.join_by_surface(members, "Bandit" if label == "close-up" else "BanditTable")
    mk.prepare_export(merged, rig)
    size = mk.export_glb(path, [rig] + merged)
    print(f"MINIKIT wrote {path} ({size / 1e6:.2f} MB) | {label} | meshes {len(merged)} | triangles {mk.triangle_count(merged)} | bones {len(rig.data.bones)}")
