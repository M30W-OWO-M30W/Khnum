"""Cuts the main figure out of a picture. Usage: python3 cutout.py <in> <out.png> [model]"""
import sys

from PIL import Image
from rembg import new_session, remove

src, out = sys.argv[1], sys.argv[2]
model = sys.argv[3] if len(sys.argv) > 3 else "birefnet-general"
image = Image.open(src).convert("RGB")
result = remove(image, session=new_session(model), post_process_mask=True)
result.save(out)
print("saved", out, result.size, result.mode)
