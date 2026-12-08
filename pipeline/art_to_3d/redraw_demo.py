"""Redraws a picture with the hosted Qwen-Image-Edit demo. Usage:
  python3 redraw_demo.py api
  python3 redraw_demo.py edit <image> <out.png> <seed> <prompt>
"""
import shutil
import sys

from gradio_client import Client, handle_file

client = Client("Qwen/Qwen-Image-Edit", verbose=False)
if sys.argv[1] == "api":
    print(client.view_api(return_format="str"))
else:
    image, out, seed, prompt = sys.argv[2], sys.argv[3], int(sys.argv[4]), sys.argv[5]
    result = client.predict(handle_file(image), prompt, seed, False, 4.0, 50, False, api_name="/infer")
    picture = result[0]
    path = picture if isinstance(picture, str) else picture.get("path")
    shutil.copy(path, out)
    print("saved", out)
