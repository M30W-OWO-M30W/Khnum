"""
The outlaw archer's stance and animation clips. Clip names are chosen so the engine's clip table
recognises them: Idle, Walk, Attack_Chop (melee), Shoot (ranged), Hit, Death.
"""
import math

import numpy as np
from mathutils import Quaternion, Vector

import minianim as ma
from minianim import X, Y, Z

IDLE = dict(
    pelvis=(0.0, 0.0, -0.035), pelvis_turn=(4, 5, 0),       # offset; (yaw, pitch, roll)
    spine=(-4, 9, 0), head=(0, 6, 0),                       # spine relative to hips; head absolute
    foot_l=(-0.03, -0.08, 0.0), foot_l_turn=(14, 0), foot_r=(0.02, 0.10, 0.0), foot_r_turn=(-26, 0),  # ankle offset from standing; (yaw, toes-down)
    knee_l=(0.2, -1, 0.1), knee_r=(-0.3, -1, 0.1),
    hand_l=(0.30, -0.24, 0.99), elbow_l=(0.7, 0.7, -0.2), grip_l=((0.12, -0.50, 0.86), (0.28, -0.80, -0.52)),  # wrist; elbow side; (across, forward)
    hand_r=(-0.31, -0.06, 0.90), elbow_r=(-0.5, 1.0, 0.0), grip_r=((0.1, -1.0, 0.1), (0.1, -0.2, -1.0)),
    curl_l=1.0, curl_r=0.35, shrug=(0, 0),
    hatchet=False, arrow=False, pull=0.0, draw_hand=False,
)


class BanditPoser(ma.Poser):
    def __init__(self, rig):
        super().__init__(rig)
        bones = {b.name: b for b in rig.data.bones}
        self.ankle = {s: bones[f"foot_{s}"].head_local.copy() for s in "lr"}
        self.grip_rest = {}
        self.palm = {}
        for s in "lr":
            wrist, index, middle, pinky = (bones[f"{n}_{s}"].head_local for n in ("hand", "index_01", "middle_01", "pinky_01"))
            across = (index - pinky).normalized()
            forward = middle - wrist
            forward = (forward - across * forward.dot(across)).normalized()
            palm = across.cross(forward)
            if palm.z > 0:
                palm = -palm
            self.grip_rest[s] = ma.frame_quaternion(across, forward)
            self.palm[s] = (palm, wrist.lerp(middle, 0.5) + palm * 0.03 + across * 0.02)

    def fingers(self, side, curl):
        palm, centre = self.palm[side]
        bones = self.rig.data.bones
        for finger in ("index", "middle", "ring", "pinky"):
            for joint, degrees in (("01", 62), ("02", 78), ("03", 50)):
                name = f"{finger}_{joint}_{side}"
                direction = (bones[name].tail_local - bones[name].head_local).normalized()
                self.bend(name, direction.cross(palm), degrees * curl)
        for joint, degrees in (("01", 22), ("02", 30), ("03", 34)):
            name = f"thumb_{joint}_{side}"
            direction = (bones[name].tail_local - bones[name].head_local).normalized()
            towards = (centre - bones[name].tail_local).normalized()
            self.bend(name, direction.cross(towards), degrees * curl)

    def apply(self, p):
        """Sets the whole figure from a pose description (see IDLE for the fields)."""
        self.reset()
        yaw, pitch, roll = p["pelvis_turn"]
        self.move("pelvis", p["pelvis"])
        self.bend("pelvis", X, pitch)
        self.bend("pelvis", Y, -roll)
        self.turn("pelvis", Z, yaw)
        yaw, pitch, roll = p["spine"]
        for name in ("spine_01", "spine_02", "spine_03"):
            self.bend(name, X, pitch / 3)
            self.bend(name, Z, yaw / 3)
            self.bend(name, Y, -roll / 3)
        self.orient("head", ma.yaw_pitch(*p["head"]))
        look = self.bone("head").rotation_quaternion.copy()
        self.bone("neck_01").rotation_quaternion = Quaternion().slerp(look, 0.4)
        self.orient("head", ma.yaw_pitch(*p["head"]))

        for s in "lr":
            target = self.ankle[s] + Vector(p[f"foot_{s}"])
            self.reach(f"thigh_{s}", f"calf_{s}", target, p[f"knee_{s}"])
            foot_yaw, toes_down = p[f"foot_{s}_turn"]
            self.orient(f"foot_{s}", Quaternion(Z, math.radians(foot_yaw)) @ Quaternion(X, math.radians(toes_down)))
            lift, forward = p["shrug"]
            self.bend(f"clavicle_{s}", Y, (-lift if s == "l" else lift))
            self.bend(f"clavicle_{s}", Z, (forward if s == "l" else -forward))

        self.show("prop_hand_r", p["hatchet"])
        self.show("prop_belt", not p["hatchet"])
        self.show("bow_arrow", p["arrow"])
        self.bone("bow_string").location = (0, p["pull"], 0)
        self.moving.add("bow_string")

        self.arm("l", p["hand_l"], p["elbow_l"], p["grip_l"], p["curl_l"])
        if p["draw_hand"]:
            # the string hand goes wherever the string is, just behind the nocking point
            nock, back = self.head("bow_string"), self.axis("bow_string")
            self.arm("r", nock + back * 0.075 - Z * 0.02, p["elbow_r"], (Z, -back), p["curl_r"])
        else:
            self.arm("r", p["hand_r"], p["elbow_r"], p["grip_r"], p["curl_r"])

    def arm(self, side, wrist, elbow, grip, curl):
        self.reach(f"upperarm_{side}", f"lowerarm_{side}", wrist, elbow)
        absolute = ma.frame_quaternion(*grip) @ self.grip_rest[side].inverted()
        self.orient(f"hand_{side}", absolute)
        self.share_twist(f"hand_{side}", f"lowerarm_{side}")
        self.orient(f"hand_{side}", absolute)
        self.fingers(side, curl)

    def clip(self, name, keys, base=IDLE):
        """keys: [(seconds, {fields that differ from the base pose}), ...]"""
        self.begin(name)
        for seconds, changes in keys:
            self.apply({**base, **changes})
            self.key(seconds)
        self.end()


def lerp(a, b, t):
    return tuple(np.asarray(a, dtype=float) * (1 - t) + np.asarray(b, dtype=float) * t)


def build_clips(rig):
    A = BanditPoser(rig)

    # Idle: weight settled, slow breathing, a wary look to each side.
    A.clip("Idle", [
        (0.0, {}),
        (1.0, {"spine": (-5, 10.5, 0), "pelvis": (0.004, 0, -0.04), "head": (9, 6, 0), "hand_r": (-0.31, -0.065, 0.895), "shrug": (2, 0)}),
        (2.0, {"spine": (-3, 9, 0), "head": (2, 7, 0)}),
        (3.0, {"spine": (-4, 10.5, 0), "pelvis": (-0.004, 0, -0.04), "head": (-8, 5, 0), "hand_r": (-0.31, -0.055, 0.895), "shrug": (2, 0)}),
        (4.0, {}),
    ])

    # Walk: two steps per second-long loop; the bow arm stays quiet, the free arm swings.
    keys = []
    steps = 8
    for i in range(steps + 1):
        phase = i / steps
        pose = {}
        for s, offset in (("l", 0.0), ("r", 0.5)):
            p = (phase + offset) % 1.0
            x = 0.11 if s == "l" else -0.11
            if p < 0.5:  # on the ground, sliding back under the body
                q = p / 0.5
                y, z = -0.20 + 0.42 * q, 0.0
                toes = -14 * (1 - q) ** 2 + 24 * max(0.0, q - 0.6) / 0.4
                z += 0.035 * max(0.0, q - 0.7) / 0.3
            else:        # swinging forward
                q = (p - 0.5) / 0.5
                y, z = 0.22 - 0.42 * q, 0.035 + 0.10 * math.sin(math.pi * q) - 0.035 * q
                toes = 24 * (1 - q) - 14 * q
            pose[f"foot_{s}"] = (x - (0.19 if s == "l" else -0.19), y + 0.01, z)
            pose[f"foot_{s}_turn"] = (6 if s == "l" else -6, toes)
            pose[f"knee_{s}"] = (0.1 if s == "l" else -0.1, -1, 0.1)
        swing = math.cos(2 * math.pi * phase)
        pose["pelvis"] = (0.012 * math.sin(2 * math.pi * phase), 0.0, -0.035 + 0.018 * math.cos(4 * math.pi * phase))
        pose["pelvis_turn"] = (6 * swing, 8, 0)
        pose["spine"] = (-11 * swing, 8, 0)
        pose["head"] = (0, 5, 0)
        pose["hand_r"] = (-0.30, -0.06 - 0.13 * swing, 0.91 + 0.02 * abs(swing))
        pose["hand_l"] = (0.30, -0.24 + 0.04 * swing, 0.99)
        keys.append((phase * 1.0, pose))
    A.clip("Walk", keys)

    # Attack_Chop: draw the hatchet across the body, wind up, step in and chop, put it back.
    at_belt = {"hand_r": (0.10, -0.22, 1.04), "elbow_r": (-0.7, 0.3, -0.4), "grip_r": ((0.2, 0.1, 1.0), (0.9, -0.3, -0.2)), "curl_r": 1.0, "spine": (14, 12, 0)}
    A.clip("Attack_Chop", [
        (0.00, {}),
        (0.16, at_belt),
        (0.20, {**at_belt, "hatchet": True}),
        (0.40, {"hatchet": True, "curl_r": 1.0, "hand_r": (-0.34, 0.10, 1.74), "elbow_r": (-1.0, 0.2, 0.2), "grip_r": ((0.0, 0.55, 0.85), (0.0, -0.85, 0.55)),
                "spine": (-24, -6, 0), "pelvis": (0.0, 0.04, -0.03), "pelvis_turn": (-10, 0, 0), "head": (0, 2, 0), "hand_l": (0.36, -0.10, 1.02), "shrug": (6, 0)}),
        (0.52, {"hatchet": True, "curl_r": 1.0, "hand_r": (-0.04, -0.56, 1.20), "elbow_r": (-0.8, 0.2, -0.6), "grip_r": ((0.0, -0.85, 0.5), (0.0, -0.5, -0.85)),
                "spine": (22, 24, 0), "pelvis": (0.02, -0.12, -0.10), "pelvis_turn": (12, 12, 0), "head": (0, 12, 0), "foot_l": (-0.03, -0.32, 0.0), "hand_l": (0.38, 0.02, 1.02), "foot_r_turn": (-24, 20)}),
        (0.62, {"hatchet": True, "curl_r": 1.0, "hand_r": (0.10, -0.44, 0.92), "elbow_r": (-0.8, 0.4, -0.3), "grip_r": ((0.2, -0.95, -0.2), (0.0, 0.2, -1.0)),
                "spine": (28, 30, 0), "pelvis": (0.02, -0.13, -0.13), "pelvis_turn": (14, 14, 0), "head": (0, 14, 0), "foot_l": (-0.03, -0.32, 0.0), "hand_l": (0.38, 0.04, 1.02), "foot_r_turn": (-24, 22)}),
        (0.86, {"hatchet": True, "curl_r": 1.0, "hand_r": (-0.24, -0.26, 1.02), "grip_r": ((0.0, -0.6, 0.8), (0.0, -0.8, -0.6)), "spine": (2, 12, 0), "foot_l": (-0.03, -0.18, 0.0)}),
        (1.04, {**at_belt, "hatchet": True}),
        (1.08, at_belt),
        (1.28, {}),
    ])

    # Shoot: turn side-on, raise the bow, draw to the jaw, loose, lower.
    side_on = {"pelvis_turn": (-52, 2, 0), "spine": (-16, 2, 0), "head": (0, 2, 0), "pelvis": (0.0, 0.0, -0.03),
               "foot_l": (-0.07, -0.18, 0.0), "foot_l_turn": (-20, 0), "foot_r": (0.05, 0.18, 0.0), "foot_r_turn": (-70, 0),
               "hand_l": (0.07, -0.60, 1.40), "elbow_l": (0.5, 0.2, -0.8), "grip_l": ((0.08, 0.0, 1.0), (0.0, -1.0, 0.0)), "shrug": (4, 0)}
    drawn = {**side_on, "draw_hand": True, "arrow": True, "curl_r": 0.8, "elbow_r": (-0.4, 0.6, 0.7)}
    A.clip("Shoot", [
        (0.00, {}),
        (0.14, {"hand_r": (-0.30, 0.10, 0.93), "curl_r": 0.8, "spine": (-10, 8, 0)}),                      # a hand to the quiver
        (0.36, {**drawn, "pull": 0.02}),
        (0.62, {**drawn, "pull": 0.36, "spine": (-18, 0, 0)}),
        (0.86, {**drawn, "pull": 0.38, "spine": (-18, -1, 0)}),
        (0.90, {**side_on, "pull": 0.0, "arrow": False, "curl_r": 0.1, "hand_r": (0.02, 0.10, 1.44), "elbow_r": (-0.4, 0.6, 0.7), "grip_r": ((0, 0, 1), (0, -1, 0))}),
        (1.10, {**side_on, "curl_r": 0.2, "hand_r": (-0.02, 0.16, 1.40), "elbow_r": (-0.4, 0.6, 0.7), "grip_r": ((0, 0, 1), (0, -1, 0)), "hand_l": (0.07, -0.60, 1.36)}),
        (1.50, {}),
    ])

    # Hit: knocked back on the heels, then recover.
    A.clip("Hit", [
        (0.00, {}),
        (0.09, {"spine": (-14, -16, 4), "pelvis": (0.01, 0.07, -0.07), "pelvis_turn": (-6, -6, 0), "head": (-12, -14, 6),
                "hand_r": (-0.42, -0.14, 1.06), "hand_l": (0.40, -0.22, 1.08), "shrug": (10, 0)}),
        (0.26, {"spine": (-8, 2, 2), "pelvis": (0.0, 0.04, -0.06), "head": (-4, 2, 0), "hand_r": (-0.36, -0.10, 0.96)}),
        (0.50, {}),
    ])

    # Death: staggers, knees give, falls onto the back. Feet stay where they stood so the knees fold up.
    ground = {"foot_l": (0.0, -0.10, 0.03), "foot_r": (-0.02, -0.02, 0.03), "knee_l": (0.3, -0.3, 1.0), "knee_r": (-0.5, -0.2, 1.0)}
    A.clip("Death", [
        (0.00, {}),
        (0.12, {"spine": (-10, -18, 0), "pelvis": (0.0, 0.08, -0.10), "pelvis_turn": (-4, -8, 0), "head": (-6, -18, 0), "hand_r": (-0.44, -0.16, 1.12), "hand_l": (0.42, -0.22, 1.12), "shrug": (10, 0)}),
        (0.38, {"spine": (-6, -10, 0), "pelvis": (0.0, 0.26, -0.36), "pelvis_turn": (-6, -38, 0), "head": (0, -30, 0), **ground,
                "hand_r": (-0.52, 0.10, 1.00), "hand_l": (0.52, 0.02, 1.02), "curl_r": 0.2, "foot_l_turn": (16, -20), "foot_r_turn": (-24, -20)}),
        (0.62, {"spine": (-4, -4, 0), "pelvis": (0.0, 0.50, -0.76), "pelvis_turn": (-8, -84, 0), "head": (6, -84, 0), **ground,
                "hand_r": (-0.56, 0.62, 0.20), "elbow_r": (-1, 0, -0.2), "grip_r": ((0, 1, 0.2), (-1, 0.3, 0)),
                "hand_l": (0.58, 0.50, 0.20), "elbow_l": (1, 0, -0.2), "grip_l": ((0.3, 0.9, 0.2), (0.9, -0.3, 0.1)), "curl_r": 0.15, "foot_l_turn": (16, -30), "foot_r_turn": (-24, -30)}),
        (0.74, {"spine": (-4, 2, 0), "pelvis": (0.0, 0.52, -0.80), "pelvis_turn": (-8, -90, 0), "head": (10, -80, 0), **ground,
                "hand_r": (-0.58, 0.66, 0.12), "elbow_r": (-1, 0, -0.3), "grip_r": ((0, 1, 0.2), (-1, 0.3, 0)),
                "hand_l": (0.60, 0.52, 0.12), "elbow_l": (1, 0, -0.3), "grip_l": ((0.3, 0.9, 0.2), (0.9, -0.3, 0.1)), "curl_r": 0.15, "foot_l_turn": (16, -34), "foot_r_turn": (-24, -34),
                "foot_l": (0.02, -0.16, 0.03), "foot_r": (-0.04, -0.20, 0.03)}),
        (1.10, {"spine": (-4, 2, 0), "pelvis": (0.0, 0.52, -0.80), "pelvis_turn": (-8, -90, 0), "head": (14, -82, 0),
                "knee_l": (0.3, -0.3, 1.0), "knee_r": (-0.5, -0.2, 1.0),
                "hand_r": (-0.58, 0.66, 0.11), "elbow_r": (-1, 0, -0.3), "grip_r": ((0, 1, 0.2), (-1, 0.3, 0)),
                "hand_l": (0.60, 0.52, 0.11), "elbow_l": (1, 0, -0.3), "grip_l": ((0.3, 0.9, 0.2), (0.9, -0.3, 0.1)), "curl_r": 0.15, "foot_l_turn": (16, -40), "foot_r_turn": (-24, -40),
                "foot_l": (0.04, -0.24, 0.02), "foot_r": (-0.06, -0.34, 0.02)}),
    ])
    return A.bake()
