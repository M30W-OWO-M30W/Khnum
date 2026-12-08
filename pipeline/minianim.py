"""
minianim: poses and animation clips written as code.

Poses are described the way an animator thinks about them (hand here, foot there, lean this much),
in the figure's own space: it faces -Y, its left is +X, up is +Z, metres. Each clip is a list of timed
poses; Blender fills in the frames between them and the clips are exported with the model.
"""
import math

import bpy
from mathutils import Matrix, Quaternion, Vector

X, Y, Z = Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))


def frame_quaternion(across, forward):
    """Orientation whose first axis is `across` and whose second is `forward` (made square to it)."""
    a = Vector(across).normalized()
    f = Vector(forward)
    f = (f - a * f.dot(a)).normalized()
    return Matrix((a, f, a.cross(f))).transposed().to_quaternion()


def yaw_pitch(yaw=0.0, pitch=0.0, roll=0.0):
    """Turn left (yaw), lean forward (pitch), tip towards the figure's left (roll); degrees."""
    return Quaternion(Z, math.radians(yaw)) @ Quaternion(X, math.radians(pitch)) @ Quaternion(Y, math.radians(-roll))


class Poser:
    def __init__(self, rig, fps=30):
        self.rig = rig
        self.fps = fps
        bpy.context.scene.render.fps = fps
        for bone in rig.pose.bones:
            bone.rotation_mode = "QUATERNION"
        self.rest = {b.name: b.matrix_local.copy() for b in rig.data.bones}
        self.moving = set()   # bones whose position is animated
        self.scaling = set()  # bones whose size is animated (used to show and hide held items)
        self.clips = []
        self.keys = None

    # ---- posing

    def bone(self, name):
        return self.rig.pose.bones[name]

    def reset(self):
        for bone in self.rig.pose.bones:
            bone.rotation_quaternion = (1, 0, 0, 0)
            bone.location = (0, 0, 0)
            bone.scale = (1, 1, 1)

    def update(self):
        bpy.context.view_layer.update()

    def carried(self, name):
        """Where the bone sits if it does not rotate itself, given how its parents are posed."""
        self.update()
        bone = self.bone(name)
        if bone.parent is None:
            return self.rest[name].copy()
        return bone.parent.matrix @ self.rest[bone.parent.name].inverted() @ self.rest[name]

    def bend(self, name, axis, degrees):
        """Rotate about an axis given in the figure's rest frame, carried along with the parents (a joint bending)."""
        rest = self.rest[name].to_quaternion()
        turn = Quaternion(Vector(axis).normalized(), math.radians(degrees))
        bone = self.bone(name)
        bone.rotation_quaternion = (rest.inverted() @ turn @ rest) @ bone.rotation_quaternion

    def turn(self, name, axis, degrees):
        """Rotate about a fixed axis of the scene, on top of the current pose."""
        carried = self.carried(name).to_quaternion()
        turn = Quaternion(Vector(axis).normalized(), math.radians(degrees))
        bone = self.bone(name)
        bone.rotation_quaternion = (carried.inverted() @ turn @ carried) @ bone.rotation_quaternion

    def aim(self, name, direction, twist=0.0):
        """Point the bone along a direction, taking the shortest way there."""
        carried = self.carried(name).to_quaternion()
        swing = (carried @ Y).rotation_difference(Vector(direction).normalized())
        self.bone(name).rotation_quaternion = (carried.inverted() @ swing @ carried) @ Quaternion(Y, math.radians(twist))

    def orient(self, name, absolute):
        """Give the bone its rest orientation turned by `absolute`, whatever its parents are doing."""
        carried = self.carried(name).to_quaternion()
        self.bone(name).rotation_quaternion = carried.inverted() @ absolute @ self.rest[name].to_quaternion()

    def move(self, name, offset):
        carried = self.carried(name).to_3x3()
        self.bone(name).location = carried.inverted() @ Vector(offset)
        self.moving.add(name)

    def show(self, name, visible):
        size = 1.0 if visible else 0.001
        self.bone(name).scale = (size, size, size)
        self.scaling.add(name)

    def head(self, name):
        self.update()
        return self.bone(name).head.copy()

    def axis(self, name, local=Y):
        self.update()
        return (self.bone(name).matrix.to_3x3() @ Vector(local)).normalized()

    def reach(self, upper, lower, target, pole):
        """Two-bone limb: put the end of `lower` on the target, bending towards `pole`."""
        start = self.head(upper)
        l1, l2 = self.rig.data.bones[upper].length, self.rig.data.bones[lower].length
        to = Vector(target) - start
        distance = min(max(to.length, 1e-4), (l1 + l2) * 0.999)
        along = to.normalized()
        a = (l1 * l1 - l2 * l2 + distance * distance) / (2 * distance)
        h = math.sqrt(max(l1 * l1 - a * a, 0.0))
        side = Vector(pole)
        side = side - along * side.dot(along)
        side = side.normalized() if side.length > 1e-6 else Z.copy()
        joint = start + along * a + side * h
        self.aim(upper, joint - start)
        self.aim(lower, start + along * distance - joint)

    def share_twist(self, child, parent, share=0.7):
        """Moves part of a hand's twist up into the forearm so the wrist does not wring like a rag."""
        q = self.bone(child).rotation_quaternion
        angle = 2 * math.atan2(q.y, q.w)
        if angle > math.pi:
            angle -= 2 * math.pi
        if angle < -math.pi:
            angle += 2 * math.pi
        bone = self.bone(parent)
        bone.rotation_quaternion = bone.rotation_quaternion @ Quaternion(Y, angle * share)

    # ---- clips

    def begin(self, name):
        self.keys = {"name": name, "frames": []}

    def key(self, seconds):
        self.update()
        snapshot = {}
        for bone in self.rig.pose.bones:
            snapshot[bone.name] = (bone.rotation_quaternion.copy(), bone.location.copy(), bone.scale.copy())
        self.keys["frames"].append((round(seconds * self.fps), snapshot))

    def end(self):
        self.clips.append(self.keys)
        self.keys = None
        self.reset()

    def bake(self):
        """Turns the recorded poses into one animation track per clip."""
        self.rig.animation_data_create()
        for clip in self.clips:
            action = bpy.data.actions.new(clip["name"])
            action.use_fake_user = True
            previous = {}
            curves = {}

            def curve(bone, path, index):
                key = (bone, path, index)
                if key not in curves:
                    curves[key] = action.fcurves.new(f'pose.bones["{bone}"].{path}', index=index, action_group=bone)
                return curves[key]

            for frame, snapshot in clip["frames"]:
                for bone, (rotation, location, scale) in snapshot.items():
                    if bone in previous and previous[bone].dot(rotation) < 0:
                        rotation = -rotation
                    previous[bone] = rotation
                    for i in range(4):
                        curve(bone, "rotation_quaternion", i).keyframe_points.insert(frame, rotation[i])
                    if bone in self.moving:
                        for i in range(3):
                            curve(bone, "location", i).keyframe_points.insert(frame, location[i])
                    if bone in self.scaling:
                        for i in range(3):
                            point = curve(bone, "scale", i).keyframe_points.insert(frame, scale[i])
                            point.interpolation = "CONSTANT"
            for fcurve in action.fcurves:
                fcurve.update()
            track = self.rig.animation_data.nla_tracks.new()
            track.name = clip["name"]
            track.strips.new(clip["name"], 0, action)
        self.rig.animation_data.action = None
        self.reset()
        return [c["name"] for c in self.clips]
