"""Drives the public TRELLIS.2 demo (look tests only; the studio pipeline will run the model itself). Usage:
  python3 trellis_demo.py api
  python3 trellis_demo.py pre <image> <out.png>
  python3 trellis_demo.py gen <preprocessed.png> <out.glb> [resolution] [seed] [triangles] [texture]
The colour stage's guidance and step count can be set with TEX_GUIDANCE and TEX_STEPS (demo defaults 1.0 and 12).
Raising them did not help in our tests: see docs/art-to-3d/README.md.
"""
import os
import shutil
import sys

from gradio_client import Client, handle_file

client = Client("microsoft/TRELLIS.2", verbose=False)
mode = sys.argv[1]
if mode == "api":
    print(client.view_api(return_format="str"))
elif mode == "pre":
    out = client.predict(handle_file(sys.argv[2]), api_name="/preprocess_image")
    path = out if isinstance(out, str) else out.get("path")
    shutil.copy(path, sys.argv[3])
    print("saved", sys.argv[3])
elif mode == "gen":
    image, out = sys.argv[2], sys.argv[3]
    resolution = sys.argv[4] if len(sys.argv) > 4 else "1024"
    seed = int(sys.argv[5]) if len(sys.argv) > 5 else 0
    triangles = int(sys.argv[6]) if len(sys.argv) > 6 else 300000
    texture = int(sys.argv[7]) if len(sys.argv) > 7 else 2048
    job = client.submit(
        handle_file(image), seed, resolution,
        7.5, 0.7, 12, 5.0,
        7.5, 0.5, 12, 3.0,
        float(os.environ.get("TEX_GUIDANCE", 1.0)), 0.0, int(os.environ.get("TEX_STEPS", 12)), 3.0,
        triangles, texture,
        api_name="/generate_glb",
    )
    result = job.result(timeout=900)
    print("result:", result)
    path = result if isinstance(result, str) else (result.get("value") or result.get("path"))
    if isinstance(path, dict):
        path = path.get("path")
    shutil.copy(path, out)
    print("saved", out)
