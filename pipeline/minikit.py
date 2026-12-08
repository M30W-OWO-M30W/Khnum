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


def build_body(base, rig_name="game_engine", keep_groups=("body", "helper-l-eye", "helper-r-eye")):
    """Creates the skinned body and its armature. Returns (body_object, rig_object)."""
    positions = to_blender(base.verts)
    ground = positions[base.group_indices("joint-ground")][:, 2].mean()
    positions[:, 2] -= ground

    faces = [f for f, g in zip(base.faces, base.face_group) if g in keep_groups]
    mesh = bpy.data.meshes.new("Body")
    mesh.from_pydata([tuple(p) for p in positions], [], faces)
    mesh.update()
    body = bpy.data.objects.new("Body", mesh)
    bpy.context.collection.objects.link(body)
    for poly in mesh.polygons:
        poly.use_smooth = True

    with open(os.path.join(base.dir, "rigs", "standard", f"rig.{rig_name}.json")) as handle:
        rig_def = json.load(handle)
    with open(os.path.join(base.dir, "rigs", "standard", f"weights.{rig_name}.json")) as handle:
        weights = json.load(handle)["weights"]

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

    for bone_name, pairs in weights.items():
        group = body.vertex_groups.new(name=bone_name)
        for index, weight in pairs:
            group.add([index], weight, "REPLACE")
    # eyes follow the head
    head = body.vertex_groups["head"]
    for eye in ("helper-l-eye", "helper-r-eye"):
        head.add(base.group_indices(eye), 1.0, "REPLACE")

    # drop helper and joint-marker vertices that no kept face uses
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    bm.to_mesh(mesh)
    bm.free()

    skin(body, rig)
    return body, rig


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
        export_colors=True,
        export_normals=True,
        export_tangents=False,
        export_morph=False,
    )
    known = bpy.ops.export_scene.gltf.get_rna_type().properties.keys()
    bpy.ops.export_scene.gltf(**{k: v for k, v in options.items() if k in known})
    return os.path.getsize(path)


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    random.seed(7)
    np.random.seed(7)
