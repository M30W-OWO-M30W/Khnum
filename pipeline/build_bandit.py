"""
Builds the test figure "rugged outlaw archer" (our own design for a Thorn River Bandit stand-in).
Usage: blender -b -P pipeline/build_bandit.py -- <mpfb data dir> <out.glb> [stage]
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import minikit as mk  # noqa: E402

args = sys.argv[sys.argv.index("--") + 1:]
DATA, OUT = args[0], args[1]
STAGE = args[2] if len(args) > 2 else "all"

mk.reset_scene()
base = mk.BaseData(DATA)
base.shape_macro(gender="male", age=0.62, muscle=0.9, weight=0.56)
body, rig = mk.build_body(base)
mk.heroic_proportions(rig, [body])

size = mk.export_glb(OUT, [rig, body])
print(f"MINIKIT wrote {OUT} ({size / 1e6:.2f} MB) | body verts {len(body.data.vertices)} faces {len(body.data.polygons)} | bones {len(rig.data.bones)}")
