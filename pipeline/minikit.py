"""
minikit: builds miniature-style figures in Blender from code.

The human base is the CC0 MakeHuman base mesh with its CC0 shape targets, rig and weights
(read from a checkout of github.com/makehumancommunity/mpfb2, folder src/mpfb/data).
Everything else (proportions, gear, paint, animation) is generated here.

Run through Blender, e.g.  blender -b -P pipeline/build_bandit.py -- <mpfb data dir> <out.glb>
"""
import gzip
import json
import math
import os
import random

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector
from mathutils.bvhtree import BVHTree

SCALE = 0.1  # MakeHuman units are decimetres


# --------------------------------------------------------------------------- base body

class BaseData:
    """The raw base mesh plus lookups, in MakeHuman's own coordinates (Y up)."""

    def __init__(self, data_dir):
        self.dir = data_dir
        self.verts = []
        self.faces = []
        self.face_group = []
        group = None
        with open(os.path.join(data_dir, "3dobjs", "base.obj")) as handle:
            for line in handle:
                if line.startswith("v "):
                    self.verts.append([float(x) for x in line.split()[1:4]])
                elif line.startswith("g "):
                    group = line.split()[1]
                elif line.startswith("f "):
                    self.faces.append([int(t.split("/")[0]) - 1 for t in line.split()[1:]])
                    self.face_group.append(group)
        self.verts = np.array(self.verts, dtype=np.float64)
        with open(os.path.join(data_dir, "mesh_metadata", "basemesh_vertex_groups.json")) as handle:
            self.groups = json.load(handle)

    def group_indices(self, name):
        out = []
        for start, end in self.groups[name]:
            out.extend(range(start, end + 1))
        return out

    def apply_target(self, relative_path, weight):
        if weight == 0:
            return
        path = os.path.join(self.dir, "targets", relative_path)
        with gzip.open(path, "rt") as handle:
            for line in handle:
                parts = line.split()
                if len(parts) != 4 or parts[0].startswith("#"):
                    continue
                self.verts[int(parts[0])] += weight * np.array([float(parts[1]), float(parts[2]), float(parts[3])])

    def shape_macro(self, gender="male", age=0.6, muscle=0.85, weight=0.55, races=None):
        """MakeHuman's macro sliders: age 0.5 is a young adult, 1.0 is old; muscle and weight 0.5 are average."""
        races = races or {"caucasian": 1 / 3, "african": 1 / 3, "asian": 1 / 3}
        ages = {"young": (1 - age) / 0.5, "old": (age - 0.5) / 0.5} if age >= 0.5 else {"young": 1.0}

        def split(value, low, mid, high):
            if value >= 0.5:
                return {mid: (1 - value) / 0.5, high: (value - 0.5) / 0.5}
            return {low: (0.5 - value) / 0.5, mid: value / 0.5}

        muscles = split(muscle, "minmuscle", "averagemuscle", "maxmuscle")
        weights = split(weight, "minweight", "averageweight", "maxweight")
        for age_name, a in ages.items():
            for muscle_name, m in muscles.items():
                for weight_name, w in weights.items():
                    self.apply_target(f"macrodetails/universal-{gender}-{age_name}-{muscle_name}-{weight_name}.target.gz", a * m * w)
            for race, r in races.items():
                self.apply_target(f"macrodetails/{race}-{gender}-{age_name}.target.gz", a * r)


def to_blender(points):
    """MakeHuman (x, y up, z towards viewer) -> Blender (x, y back, z up), in metres."""
    points = np.asarray(points, dtype=np.float64)
    return np.stack([points[..., 0], -points[..., 2], points[..., 1]], axis=-1) * SCALE


def activate(obj, mode="OBJECT"):
    if bpy.context.view_layer.objects.active and bpy.context.object and bpy.context.object.mode != "OBJECT":
        bpy.ops.object.mode_set(mode="OBJECT")
    for other in bpy.context.view_layer.objects:
        other.select_set(False)
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    if mode != "OBJECT":
        bpy.ops.object.mode_set(mode=mode)


def build_base(base, parts, rig_name="game_engine", markers=("helper-l-eye", "helper-r-eye")):
    """
    Creates the armature and one skinned object per entry of `parts` (name -> base mesh face groups).
    The MakeHuman base carries rigged helper shells besides the body ("helper-tights", "helper-skirt"):
    they are the starting forms for clothing. Returns (objects by name, rig).
    """
    positions = to_blender(base.verts)
    ground = positions[base.group_indices("joint-ground")][:, 2].mean()
    positions[:, 2] -= ground

    wanted = {g for groups in parts.values() for g in groups}
    kept = [(f, g) for f, g in zip(base.faces, base.face_group) if g in wanted]
    mesh = bpy.data.meshes.new("Full")
    mesh.from_pydata([tuple(p) for p in positions], [], [f for f, _ in kept])
    mesh.update()
    full = bpy.data.objects.new("Full", mesh)
    bpy.context.collection.objects.link(full)

    with open(os.path.join(base.dir, "rigs", "standard", f"rig.{rig_name}.json")) as handle:
        rig_def = json.load(handle)
    with open(os.path.join(base.dir, "rigs", "standard", f"weights.{rig_name}.json")) as handle:
        weights_def = json.load(handle)["weights"]

    def locate(spec):
        if spec.get("strategy") == "CUBE":
            return Vector(positions[base.group_indices(spec["cube_name"])].mean(axis=0))
        if spec.get("strategy") == "MEAN":
            return Vector(positions[spec["vertex_indices"]].mean(axis=0))
        raise ValueError(f"unknown joint strategy {spec.get('strategy')}")

    armature = bpy.data.armatures.new("Rig")
    rig = bpy.data.objects.new("Rig", armature)
    bpy.context.collection.objects.link(rig)
    activate(rig, "EDIT")
    for name, spec in rig_def.items():
        bone = armature.edit_bones.new(name)
        bone.head = locate(spec["head"])
        bone.tail = locate(spec["tail"])
        if (bone.tail - bone.head).length < 1e-4:
            bone.tail = bone.head + Vector((0, 0, 0.05))
        bone.roll = spec.get("roll", 0.0)
    for name, spec in rig_def.items():
        if spec.get("parent"):
            armature.edit_bones[name].parent = armature.edit_bones[spec["parent"]]
    bpy.ops.object.mode_set(mode="OBJECT")

    for bone_name, pairs in weights_def.items():
        group = full.vertex_groups.new(name=bone_name)
        for index, weight in pairs:
            group.add([index], weight, "REPLACE")
    head = full.vertex_groups["head"]
    for marker in markers:  # eyes follow the head, and stay findable after vertices are renumbered
        head.add(base.group_indices(marker), 1.0, "REPLACE")
        full.vertex_groups.new(name="mk:" + marker).add(base.group_indices(marker), 1.0, "REPLACE")

    objects = {}
    for name, groups in parts.items():
        objects[name] = extract(full, [g in groups for _, g in kept], name)
        skin(objects[name], rig)
    bpy.data.objects.remove(full)
    return objects, rig


def skin(obj, rig):
    obj.parent = rig
    modifier = obj.modifiers.get("Armature") or obj.modifiers.new("Armature", "ARMATURE")
    modifier.object = rig
    return modifier


def bake_pose_as_rest(rig, meshes):
    """Makes the current pose the new rest shape for the rig and every mesh bound to it."""
    for obj in meshes:
        activate(obj)
        for modifier in [m for m in obj.modifiers if m.type == "ARMATURE"]:
            bpy.ops.object.modifier_apply(modifier=modifier.name)
    activate(rig, "POSE")
    bpy.ops.pose.armature_apply(selected=False)
    bpy.ops.object.mode_set(mode="OBJECT")
    for obj in meshes:
        skin(obj, rig)


def heroic_proportions(rig, meshes, head=1.28, hands=1.38, feet=1.22, shoulders=0.018):
    """Miniature proportions: larger head, hands and feet and broader shoulders, so the figure reads when small."""
    pose = rig.pose.bones
    pose["head"].scale = (head, head, head)
    for side, sign in (("l", 1), ("r", -1)):
        pose[f"hand_{side}"].scale = (hands, hands, hands)
        pose[f"foot_{side}"].scale = (feet, feet, feet)
        clavicle = pose[f"clavicle_{side}"]
        # move the shoulder outwards along world X, expressed in the bone's own axes
        clavicle.location = clavicle.bone.matrix_local.to_3x3().inverted() @ Vector((sign * shoulders, 0, 0))
    bpy.context.view_layer.update()
    bake_pose_as_rest(rig, meshes)


# --------------------------------------------------------------------------- mesh helpers

def coords(obj):
    out = np.empty(len(obj.data.vertices) * 3)
    obj.data.vertices.foreach_get("co", out)
    return out.reshape(-1, 3)


def set_coords(obj, co):
    obj.data.vertices.foreach_set("co", np.ascontiguousarray(co, dtype=np.float64).ravel())
    obj.data.update()


def normals(obj):
    out = np.empty(len(obj.data.vertices) * 3)
    obj.data.vertices.foreach_get("normal", out)
    return out.reshape(-1, 3)


def edge_pairs(obj):
    out = np.empty(len(obj.data.edges) * 2, dtype=np.int32)
    obj.data.edges.foreach_get("vertices", out)
    return out.reshape(-1, 2)


def weights(obj):
    """Vertex group weights as {group name: array over vertices}."""
    names = [g.name for g in obj.vertex_groups]
    out = {name: np.zeros(len(obj.data.vertices)) for name in names}
    for vertex in obj.data.vertices:
        for element in vertex.groups:
            out[names[element.group]][vertex.index] = element.weight
    return out


def wsum(table, *prefixes):
    total = None
    for name, values in table.items():
        if name.startswith(prefixes):
            total = values.copy() if total is None else total + values
    if total is None:
        raise KeyError(prefixes)
    return total


def set_weights(obj, names, matrix, limit=4):
    """Replaces all vertex groups by `matrix` (vertices x names), keeping the strongest `limit` per vertex."""
    obj.vertex_groups.clear()
    matrix = np.asarray(matrix, dtype=np.float64)
    top = np.argsort(-matrix, axis=1)[:, :limit]
    values = np.take_along_axis(matrix, top, axis=1)
    values = values / np.maximum(values.sum(axis=1, keepdims=True), 1e-9)
    groups = {}
    for vertex in range(len(matrix)):
        for column, value in zip(top[vertex], values[vertex]):
            if value > 0.004:
                name = names[column]
                group = groups.get(name) or groups.setdefault(name, obj.vertex_groups.new(name=name))
                group.add([vertex], float(value), "REPLACE")


def assign_rigid(obj, bone):
    obj.vertex_groups.clear()
    obj.vertex_groups.new(name=bone).add(list(range(len(obj.data.vertices))), 1.0, "REPLACE")


def bvh_of(objects):
    points, polygons, offset = [], [], 0
    for obj in objects:
        co = coords(obj)
        points.extend(map(tuple, co))
        polygons.extend(tuple(i + offset for i in poly.vertices) for poly in obj.data.polygons)
        offset += len(co)
    return BVHTree.FromPolygons(points, polygons)


def transfer_weights(target, source):
    """Copies skin weights from the nearest point of `source` (interpolated inside the nearest face)."""
    source_co = coords(source)
    polygons = [tuple(poly.vertices) for poly in source.data.polygons]
    tree = BVHTree.FromPolygons(list(map(tuple, source_co)), polygons)
    table = weights(source)
    names = [n for n in table if not n.startswith("mk:")]
    matrix = np.stack([table[n] for n in names], axis=1)
    target_co = coords(target)
    out = np.zeros((len(target_co), len(names)))
    for i, point in enumerate(target_co):
        location, _normal, index, _distance = tree.find_nearest(tuple(point))
        corners = list(polygons[index])
        distance = np.linalg.norm(source_co[corners] - np.array(location), axis=1)
        share = 1.0 / (distance + 1e-4)
        out[i] = (matrix[corners] * (share / share.sum())[:, None]).sum(axis=0)
    set_weights(target, names, out)


def extract(source, face_mask, name):
    """A new object made of the chosen faces of `source`, keeping its vertex groups."""
    obj = source.copy()
    obj.data = source.data.copy()
    obj.name = obj.data.name = name
    obj.parent = None
    for modifier in list(obj.modifiers):
        obj.modifiers.remove(modifier)
    bpy.context.collection.objects.link(obj)
    keep_faces(obj, face_mask)
    return obj


def keep_faces(obj, face_mask):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.faces.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[f for f, keep in zip(bm.faces, face_mask) if not keep], context="FACES")
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()


def faces_where(obj, vertex_mask, mode="all"):
    test = all if mode == "all" else any
    return [test(vertex_mask[i] for i in poly.vertices) for poly in obj.data.polygons]


def trim(obj, vertex_mask, mode="all"):
    keep_faces(obj, faces_where(obj, vertex_mask, mode))


def apply_modifier(obj, modifier):
    activate(obj)
    bpy.ops.object.modifier_apply(modifier=modifier.name)


def subdivide(obj, levels=1):
    modifier = obj.modifiers.new("Subdivide", "SUBSURF")
    modifier.levels = levels
    apply_modifier(obj, modifier)


def solidify(obj, thickness, rim_only=True, offset=-1.0):
    modifier = obj.modifiers.new("Solidify", "SOLIDIFY")
    modifier.thickness = thickness
    modifier.offset = offset
    modifier.use_rim = True
    modifier.use_rim_only = rim_only
    modifier.use_even_offset = True
    apply_modifier(obj, modifier)


def smooth_values(values, edges, iterations=1, factor=0.5, pinned=None):
    """Laplacian smoothing of positions or of any per-vertex values."""
    values = np.array(values, dtype=np.float64)
    count = len(values)
    degree = np.zeros(count)
    np.add.at(degree, edges[:, 0], 1)
    np.add.at(degree, edges[:, 1], 1)
    degree = np.maximum(degree, 1)
    amount = factor if pinned is None else factor * (1 - np.asarray(pinned, dtype=np.float64))
    for _ in range(iterations):
        total = np.zeros_like(values)
        np.add.at(total, edges[:, 0], values[edges[:, 1]])
        np.add.at(total, edges[:, 1], values[edges[:, 0]])
        mean = total / (degree[:, None] if values.ndim == 2 else degree)
        step = mean - values
        values = values + (step * amount[:, None] if (values.ndim == 2 and np.ndim(amount)) else step * amount)
    return values


def smooth(obj, iterations=2, factor=0.5, pinned=None):
    set_coords(obj, smooth_values(coords(obj), edge_pairs(obj), iterations, factor, pinned))


def boundary_mask(obj):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    mask = np.array([any(e.is_boundary for e in v.link_edges) for v in bm.verts])
    bm.free()
    return mask


def join(objects, name):
    objects = [o for o in objects if o is not None]
    activate(objects[0])
    for obj in objects:
        obj.select_set(True)
    if len(objects) > 1:
        bpy.ops.object.join()
    result = bpy.context.view_layer.objects.active
    result.name = result.data.name = name
    return result


def new_object(name, points, faces, smooth_shading=True):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([tuple(map(float, p)) for p in points], [], [tuple(int(i) for i in f) for f in faces])
    mesh.update()
    for poly in mesh.polygons:
        poly.use_smooth = smooth_shading
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return obj


def crisp(obj, angle=40):
    """Hard edges where faces meet at more than `angle` degrees (props, straps, buckles)."""
    obj.data.use_auto_smooth = True
    obj.data.auto_smooth_angle = math.radians(angle)


def profile(values, knots):
    """Piecewise-linear lookup: knots is [(position, value), ...]."""
    knots = sorted(knots)
    return np.interp(values, [k[0] for k in knots], [k[1] for k in knots])


def smoothstep(low, high, values):
    t = np.clip((np.asarray(values, dtype=np.float64) - low) / (high - low), 0, 1)
    return t * t * (3 - 2 * t)


def noise3(points, scale, seed=0.0):
    """Smooth noise in about [-1, 1] at each point; `scale` may differ per axis to stretch the pattern."""
    from mathutils import noise as mnoise

    sx, sy, sz = scale if np.ndim(scale) else (scale, scale, scale)
    out = np.empty(len(points))
    for i, p in enumerate(points):
        out[i] = mnoise.noise((p[0] * sx + seed * 13.1, p[1] * sy - seed * 7.7, p[2] * sz + seed * 3.3))
    return out


def creases(points, scale, seed=0.0):
    """Fold pattern: rounded ridges with sharp valleys, in about [-0.5, 0.5]."""
    return np.abs(noise3(points, scale, seed)) * 1.6 - 0.45


def set_attr(obj, name, values):
    layer = obj.data.attributes.get(name) or obj.data.attributes.new(name, "FLOAT", "POINT")
    layer.data.foreach_set("value", np.asarray(values, dtype=np.float64))


def get_attr(obj, name):
    out = np.empty(len(obj.data.vertices))
    obj.data.attributes[name].data.foreach_get("value", out)
    return out


def along(points, head, tail):
    """Position of each point along the line head -> tail (0 at head, 1 at tail)."""
    axis = np.asarray(tail) - np.asarray(head)
    return (points - np.asarray(head)) @ axis / axis.dot(axis)


def panel_field(s, z, seeds, period, stretch=1.0, blocky=False):
    """
    Splits a wrapped surface into irregular panels around seed points (s, z); s wraps with `period`.
    Returns (panel id, distance to the nearest seam, id of the panel across that seam).
    """
    seeds = np.asarray(seeds)
    count = len(seeds)
    tiled = np.concatenate([seeds + (shift, 0) for shift in (-period, 0, period)])
    ds, dz = np.abs(s[:, None] - tiled[None, :, 0]), np.abs(z[:, None] - tiled[None, :, 1]) * stretch
    distance = np.maximum(ds, dz) + 0.15 * np.minimum(ds, dz) if blocky else np.sqrt(ds ** 2 + dz ** 2)
    order = np.argsort(distance, axis=1)[:, :2]
    rows = np.arange(len(s))
    first, second = distance[rows, order[:, 0]], distance[rows, order[:, 1]]
    return order[:, 0] % count, (second - first) / 2, order[:, 1] % count


def ridges(phase, points=None, warp=2.2, warp_scale=11.0, seed=0.0, sharp=0.7):
    """Parallel folds: a wave over `phase`, bent by noise so no two folds match. About [-1, 1]."""
    if points is not None:
        phase = phase + warp * noise3(points, warp_scale, seed)
    wave = np.sin(phase)
    return np.sign(wave) * np.abs(wave) ** sharp


def rounded_box(name, size, radius, matrix=None, segments=2):
    obj = box(name, size)
    modifier = obj.modifiers.new("Bevel", "BEVEL")
    modifier.width = radius
    modifier.segments = segments
    apply_modifier(obj, modifier)
    for poly in obj.data.polygons:
        poly.use_smooth = True
    crisp(obj, 50)
    if matrix is not None:
        obj.data.transform(matrix)
    return obj


# --------------------------------------------------------------------------- generated shapes

def grid_object(name, points, wrap=True, top=None, keep=None):
    """
    A sheet from a rows x columns array of points. Row 0 is the top; columns run anticlockwise seen from
    above when the sheet wraps around a figure, which makes the faces point outwards.
    """
    rows, cols = points.shape[:2]
    flat = [tuple(p) for p in points.reshape(-1, 3)]
    faces = []
    last = cols if wrap else cols - 1
    for i in range(rows - 1):
        for j in range(last):
            if keep is not None and not keep[i][j]:
                continue
            a, b = i * cols + j, i * cols + (j + 1) % cols
            d, c = (i + 1) * cols + j, (i + 1) * cols + (j + 1) % cols
            faces.append((a, d, c, b))
    if top is not None:
        flat.append(tuple(top))
        pole = len(flat) - 1
        for j in range(last):
            faces.append((pole, j, (j + 1) % cols))
    return new_object(name, flat, faces)


def tube(name, path, radii, sides=8, closed=False, caps=True, up=(0, 0, 1)):
    """Sweeps a round or oval section along a path. radii: one number, one per point, or (rx, ry) per point."""
    path = np.asarray(path, dtype=np.float64)
    count = len(path)
    radii = np.asarray(radii, dtype=np.float64)
    if radii.ndim == 0:
        radii = np.full(count, float(radii))
    if radii.ndim == 1:
        radii = np.stack([radii, radii], axis=1)
    tangents = np.gradient(path, axis=0)
    if closed:
        tangents = np.roll(path, -1, axis=0) - np.roll(path, 1, axis=0)
    tangents /= np.maximum(np.linalg.norm(tangents, axis=1, keepdims=True), 1e-9)
    normal = np.asarray(up, dtype=np.float64)
    normal = normal - tangents[0] * normal.dot(tangents[0])
    if np.linalg.norm(normal) < 1e-5:
        normal = np.cross(tangents[0], (1, 0, 0))
    normal /= np.linalg.norm(normal)
    points = []
    for i in range(count):
        normal = normal - tangents[i] * normal.dot(tangents[i])
        normal /= np.linalg.norm(normal)
        binormal = np.cross(tangents[i], normal)
        for k in range(sides):
            angle = 2 * math.pi * k / sides
            points.append(path[i] + normal * math.cos(angle) * radii[i, 0] + binormal * math.sin(angle) * radii[i, 1])
    faces = []
    for i in range(count if closed else count - 1):
        for k in range(sides):
            a, b = i * sides + k, i * sides + (k + 1) % sides
            c, d = ((i + 1) % count) * sides + (k + 1) % sides, ((i + 1) % count) * sides + k
            faces.append((a, b, c, d))
    if caps and not closed:
        faces.append(tuple(reversed(range(sides))))
        faces.append(tuple(range((count - 1) * sides, count * sides)))
    return new_object(name, points, faces)


def box(name, size, matrix=None, taper=1.0):
    """A box centred on the origin; `taper` narrows the +Z end."""
    sx, sy, sz = (v / 2 for v in size)
    points = [(x * (taper if z > 0 else 1), y * (taper if z > 0 else 1), z) for z in (-sz, sz) for y in (-sy, sy) for x in (-sx, sx)]
    faces = [(0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)]
    obj = new_object(name, points, faces, smooth_shading=False)
    if matrix is not None:
        obj.data.transform(matrix)
    return obj


def boxes(name, matrices, size):
    """Many identical small boxes as one object (stitches, rivets, studs)."""
    sx, sy, sz = (v / 2 for v in size)
    corners = [Vector((x, y, z)) for z in (-sz, sz) for y in (-sy, sy) for x in (-sx, sx)]
    quads = [(0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)]
    points, faces = [], []
    for matrix in matrices:
        start = len(points)
        points.extend(tuple(matrix @ c) for c in corners)
        faces.extend(tuple(start + i for i in quad) for quad in quads)
    return new_object(name, points, faces, smooth_shading=False)


def prism(name, outline, depth, edge_scale=None):
    """Extrudes a flat outline in the XZ plane along Y. edge_scale(point) thins the solid, e.g. towards a blade."""
    outline = [tuple(p) for p in outline]
    count = len(outline)
    points = []
    for side in (-1, 1):
        for x, z in outline:
            thin = edge_scale((x, z)) if edge_scale else 1.0
            points.append((x, side * depth / 2 * thin, z))
    faces = [tuple(range(count)), tuple(reversed(range(count, 2 * count)))]
    for i in range(count):
        j = (i + 1) % count
        faces.append((i, i + count, j + count, j))
    obj = new_object(name, points, faces, smooth_shading=False)
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(obj.data)
    bm.free()
    return obj


def frame_matrix(origin, x_axis, y_axis):
    """Places a shape built around the origin: its X and Y axes go to the given directions (Z follows)."""
    x = Vector(x_axis).normalized()
    y = Vector(y_axis)
    y = (y - x * y.dot(x)).normalized()
    z = x.cross(y)
    matrix = Matrix((x, y, z)).transposed().to_4x4()
    matrix.translation = Vector(origin)
    return matrix


def wrap_loop(tree, center, normal, count=48, far=0.5, reference=(0, -1, 0), bridge=2, fallback=0.05):
    """
    Finds the outline of whatever `tree` holds in the plane through `center` with the given normal,
    by shooting rays inwards from all around. Returns (points, outward directions), bridging hollows
    the way a pulled strap would.
    """
    center = np.asarray(center, dtype=np.float64)
    normal = np.asarray(normal, dtype=np.float64)
    normal /= np.linalg.norm(normal)
    e1 = np.asarray(reference, dtype=np.float64)
    e1 = e1 - normal * e1.dot(normal)
    e1 /= np.linalg.norm(e1)
    e2 = np.cross(normal, e1)
    directions, radius = [], []
    for i in range(count):
        angle = 2 * math.pi * i / count
        direction = e1 * math.cos(angle) + e2 * math.sin(angle)
        hit = tree.ray_cast(tuple(center + direction * far), tuple(-direction), far)
        directions.append(direction)
        radius.append(far - hit[3] if hit[0] is not None else np.nan)
    radius = np.array(radius)
    radius[np.isnan(radius)] = np.nanmin(radius) if np.any(~np.isnan(radius)) else fallback
    for _ in range(bridge):
        radius = np.maximum(radius, (np.roll(radius, 1) + np.roll(radius, -1)) / 2)
    radius = (np.roll(radius, 1) + 2 * radius + np.roll(radius, -1)) / 4
    directions = np.array(directions)
    return center + directions * radius[:, None], directions


def band(name, points, outward, axis, width, thickness, lift=0.002, closed=True, bevel=0.3):
    """A strap following a loop of points: `width` along `axis`, `thickness` away from the surface."""
    points = np.asarray(points, dtype=np.float64)
    outward = np.asarray(outward, dtype=np.float64)
    axis = np.asarray(axis, dtype=np.float64)
    if axis.ndim == 1:
        axis = np.tile(axis, (len(points), 1))
    half, edge = width / 2, width / 2 * (1 - bevel * thickness / width * 2)
    section = [(-0.004, -half), (thickness * 0.75, -half), (thickness, -edge), (thickness, edge), (thickness * 0.75, half), (-0.004, half)]
    verts = []
    for p, o, a in zip(points, outward, axis):
        for r, w in section:
            verts.append(p + o * (lift + r) + a * w)
    n = len(section)
    faces = []
    total = len(points)
    for i in range(total if closed else total - 1):
        for k in range(n - 1):
            a, b = i * n + k, i * n + k + 1
            c, d = ((i + 1) % total) * n + k + 1, ((i + 1) % total) * n + k
            faces.append((a, b, c, d))
    if not closed:
        faces.append(tuple(range(n)))
        faces.append(tuple(reversed(range((total - 1) * n, total * n))))
    obj = new_object(name, verts, faces)
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(obj.data)
    bm.free()
    crisp(obj, 35)
    return obj


def add_bone(rig, name, head, tail, parent, z_towards=None):
    activate(rig, "EDIT")
    bone = rig.data.edit_bones.new(name)
    bone.head, bone.tail = Vector(head), Vector(tail)
    bone.parent = rig.data.edit_bones[parent]
    if z_towards is not None:
        bone.align_roll(Vector(z_towards))
    bpy.ops.object.mode_set(mode="OBJECT")
    return rig.data.bones[name].matrix_local.copy()


# --------------------------------------------------------------------------- paint

def srgb(hex_colour):
    """'#rrggbb' as linear RGB, which is what vertex colours are stored in."""
    value = hex_colour.lstrip("#")
    channels = np.array([int(value[i:i + 2], 16) / 255 for i in (0, 2, 4)])
    return np.where(channels <= 0.04045, channels / 12.92, ((channels + 0.055) / 1.055) ** 2.4)


def _colour_layer(obj, name):
    layer = obj.data.color_attributes.get(name)
    if layer is None:
        layer = obj.data.color_attributes.new(name, "FLOAT_COLOR", "POINT")
    return layer


def get_colour(obj, name="base"):
    out = np.empty(len(obj.data.vertices) * 4)
    _colour_layer(obj, name).data.foreach_get("color", out)
    return out.reshape(-1, 4)[:, :3].copy()


def set_colour(obj, rgb, name="base"):
    rgb = np.asarray(rgb, dtype=np.float64)
    if rgb.ndim == 1:
        rgb = np.tile(rgb, (len(obj.data.vertices), 1))
    rgba = np.concatenate([rgb, np.ones((len(rgb), 1))], axis=1)
    _colour_layer(obj, name).data.foreach_set("color", rgba.ravel())


_materials = {}


def material(kind):
    """A few shared surface types; the colour itself comes from the paint."""
    presets = {"cloth": (0.95, 0.0), "leather": (0.62, 0.0), "skin": (0.6, 0.0), "wood": (0.7, 0.0), "metal": (0.38, 0.85), "eye": (0.25, 0.0)}
    if kind not in _materials:
        mat = bpy.data.materials.new(kind)
        mat.use_nodes = True
        shader = mat.node_tree.nodes["Principled BSDF"]
        shader.inputs["Base Color"].default_value = (1, 1, 1, 1)
        shader.inputs["Roughness"].default_value = presets[kind][0]
        shader.inputs["Metallic"].default_value = presets[kind][1]
        attribute = mat.node_tree.nodes.new("ShaderNodeVertexColor")
        attribute.layer_name = "Col"
        mat.node_tree.links.new(attribute.outputs["Color"], shader.inputs["Base Color"])
        _materials[kind] = mat
    return _materials[kind]


def finish(obj, colour, kind, wash=1.0, highlight=1.0):
    """Gives a part its base colour, surface type and how strongly the wash and highlights take on it."""
    for poly in obj.data.polygons:
        poly.use_smooth = True
    if "base" not in obj.data.color_attributes:
        set_colour(obj, colour if not isinstance(colour, str) else srgb(colour))
    obj.data.materials.clear()
    obj.data.materials.append(material(kind))
    for name, value in (("wash", wash), ("highlight", highlight)):
        layer = obj.data.attributes.get(name) or obj.data.attributes.new(name, "FLOAT", "POINT")
        layer.data.foreach_set("value", np.full(len(obj.data.vertices), float(value)))
    return obj


def _hemisphere(count, seed=3):
    rng = np.random.default_rng(seed)
    u, v = rng.random(count), rng.random(count)
    r, phi = np.sqrt(u), 2 * np.pi * v
    return np.stack([r * np.cos(phi), r * np.sin(phi), np.sqrt(1 - u)], axis=1)


def occlusion(objects, rays=20, reach=0.16):
    """How open each vertex is to its surroundings (1 open, 0 buried), per object."""
    tree = bvh_of(objects)
    samples = _hemisphere(rays)
    results = []
    for obj in objects:
        co, no = coords(obj), normals(obj)
        helper = np.where(np.abs(no[:, [2]]) < 0.9, np.array([[0, 0, 1.0]]), np.array([[1.0, 0, 0]]))
        tangent = np.cross(helper, no)
        tangent /= np.maximum(np.linalg.norm(tangent, axis=1, keepdims=True), 1e-9)
        bitangent = np.cross(no, tangent)
        openness = np.ones(len(co))
        for i in range(len(co)):
            origin = co[i] + no[i] * 0.002
            blocked = 0.0
            for s in samples:
                direction = tangent[i] * s[0] + bitangent[i] * s[1] + no[i] * s[2]
                hit = tree.ray_cast((origin[0], origin[1], origin[2]), (direction[0], direction[1], direction[2]), reach)
                if hit[0] is not None:
                    blocked += 1.0 - 0.5 * hit[3] / reach
            openness[i] = 1 - blocked / rays
        results.append(openness)
    return results


def convexity(obj):
    """Positive on ridges and edges, negative in creases."""
    co, no, edges = coords(obj), normals(obj), edge_pairs(obj)
    out, degree = np.zeros(len(co)), np.zeros(len(co))
    delta = co[edges[:, 0]] - co[edges[:, 1]]
    length = np.maximum(np.linalg.norm(delta, axis=1), 1e-6)
    np.add.at(out, edges[:, 0], (no[edges[:, 0]] * delta).sum(axis=1) / length)
    np.add.at(out, edges[:, 1], -(no[edges[:, 1]] * delta).sum(axis=1) / length)
    np.add.at(degree, edges[:, 0], 1)
    np.add.at(degree, edges[:, 1], 1)
    return out / np.maximum(degree, 1)


def paint(objects, wash_colour="#120c08", wash_strength=1.0, highlight_strength=1.0, grime="#3d3224", grime_height=0.34):
    """
    Paints the way a miniature is painted: flat base colours broken up by wear, a dark wash that settles
    in the recesses, a lighter drybrush that catches raised edges, and dust creeping up from the ground.
    """
    wash_rgb, grime_rgb = srgb(wash_colour), srgb(grime)
    dry = np.array([1.0, 0.94, 0.82])
    for obj, openness in zip(objects, occlusion(objects)):
        base = get_colour(obj, "base")
        co, edges = coords(obj), edge_pairs(obj)
        local = {name: get_attr(obj, name) for name in ("wash", "highlight")}
        wear = 1 + (0.13 * noise3(co, 95, 1.0) + 0.10 * noise3(co, 27, 2.0)) * np.minimum(local["wash"], 1)
        base = base * wear[:, None]
        openness = smooth_values(openness, edges, 1, 0.5)
        curve = smooth_values(convexity(obj), edges, 1, 0.35)
        shade = (np.clip(1 - openness, 0, 1) ** 0.7 * 0.85 + np.clip(-curve * 4.0, 0, 0.55)) * wash_strength * local["wash"]
        shade = np.clip(shade, 0, 0.94)[:, None]
        colour = base * (1 - shade) + wash_rgb * shade
        lift = (np.clip(curve * 5.0 - 0.06, 0, 1) * highlight_strength * local["highlight"] * (0.35 + 0.65 * openness))[:, None]
        colour = colour * (1 - lift) + (colour * 1.7 + 0.05 * dry) * lift
        dust = (1 - smoothstep(0.0, grime_height, co[:, 2])) * 0.6 * (0.6 + 0.4 * noise3(co, 22, 5.0)) * np.minimum(local["wash"], 1)
        colour = colour * (1 - dust[:, None]) + grime_rgb * dust[:, None]
        set_colour(obj, np.clip(colour, 0, 1), "Col")


def reduced_copy(obj, ratio):
    """A lighter copy of a part for figures seen small; colours and skin weights come along."""
    copy = obj.copy()
    copy.data = obj.data.copy()
    bpy.context.collection.objects.link(copy)
    if ratio < 1:
        modifier = copy.modifiers.new("Decimate", "DECIMATE")
        modifier.ratio = ratio
        apply_modifier(copy, modifier)
    return copy


def lift_paint(obj, gamma=0.9, gain=1.6, saturation=1.3):
    """
    Table paint: brighter mid-tones and stronger colour. A figure 80 pixels tall on a busy map needs
    more contrast than the same figure filling the screen, exactly as with real miniatures.
    """
    colour = get_colour(obj, "Col")
    colour = np.power(np.clip(colour, 0, 1), gamma) * gain
    grey = colour @ np.array([0.2126, 0.7152, 0.0722])
    set_colour(obj, np.clip(grey[:, None] + (colour - grey[:, None]) * saturation, 0, 1), "Col")


def join_by_surface(objects, prefix):
    """Merges parts that share a surface type, so a figure costs a handful of draw calls instead of dozens."""
    groups = {}
    for obj in objects:
        groups.setdefault(obj.data.materials[0].name, []).append(obj)
    merged = []
    for kind, members in groups.items():
        obj = join(members, f"{prefix}_{kind}")
        crisp(obj, 50)
        merged.append(obj)
    return merged


def triangle_count(objects):
    return sum(len(poly.vertices) - 2 for obj in objects for poly in obj.data.polygons)


def prepare_export(objects, rig):
    """Skins every part, keeps four bone influences per vertex and leaves one colour layer."""
    bones = {b.name for b in rig.data.bones}
    for obj in objects:
        table = weights(obj)
        names = [n for n in table if n in bones]
        matrix = np.stack([table[n] for n in names], axis=1)
        loose = int((matrix.sum(axis=1) < 1e-6).sum())
        if loose:
            raise RuntimeError(f"{obj.name}: {loose} vertices have no bone")
        set_weights(obj, names, matrix)
        for layer in [l for l in obj.data.color_attributes if l.name != "Col"]:
            obj.data.color_attributes.remove(layer)
        obj.data.color_attributes.active_color = obj.data.color_attributes["Col"]
        obj.data.color_attributes.render_color_index = 0
        for name in ("wash", "highlight"):
            if name in obj.data.attributes:
                obj.data.attributes.remove(obj.data.attributes[name])
        skin(obj, rig)


# --------------------------------------------------------------------------- export

def export_glb(path, objects):
    import addon_utils

    addon_utils.enable("io_scene_gltf2", default_set=False)
    for obj in bpy.context.view_layer.objects:
        obj.select_set(obj in objects)
    bpy.context.view_layer.objects.active = objects[0]
    options = dict(
        filepath=path,
        export_format="GLB",
        use_selection=True,
        export_apply=False,
        export_yup=True,
        export_skins=True,
        export_animations=True,
        export_animation_mode="NLA_TRACKS",
        export_force_sampling=True,
        export_optimize_animation_size=True,
        export_optimize_animation_keep_anim_armature=True,
        export_anim_slide_to_zero=True,
        export_colors=True,
        export_normals=True,
        export_tangents=False,
        export_morph=False,
        export_extras=True,
    )
    known = bpy.ops.export_scene.gltf.get_rna_type().properties.keys()
    bpy.ops.export_scene.gltf(**{k: v for k, v in options.items() if k in known})
    return os.path.getsize(path)


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    random.seed(7)
    np.random.seed(7)
