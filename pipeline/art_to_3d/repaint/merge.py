"""Puts repainted layers onto a model's colour texture and writes the model out again.

  python3 merge.py <model.glb> <views.json> <dir> <out.glb> [matte]

<dir> holds what `repaint.mjs bake` wrote: a layer and a weight picture per view, coverage.png, and the
position pictures. Each view in views.json may carry "priority" (default 1): close-up views get more,
and 0 leaves a view out. A view with "replaces": "<other view>" takes that view's place once it has
been laid on: a second, tidier pass over the same camera.

Three things happen, in the texture's own layout:
  1. Where cameras painted the surface, the layers are blended, each texel leaning hard towards the
     view that saw it best.
  2. Where no camera could paint (hidden, edge-on, or the repaint was not trusted there), the texel
     takes the same change of colour that nearby texels of a similar original colour received.
     So purple hair behind an ear turns brown because the purple hair next to it did.
  3. Colours are spread a little past the edge of every patch, so no seams show between patches.

With `matte` the model's shine map is dropped for an even, matt finish, like a painted miniature.
"""
import io
import json
import os
import struct
import sys

import numpy as np
from PIL import Image
from scipy import ndimage
from scipy.spatial import cKDTree

Image.MAX_IMAGE_PIXELS = None

NEAR = 0.035  # figure heights: how close counts as "nearby" when borrowing a colour change
ALIKE = 0.12  # colour difference (0 to 1) that counts as "similar original colour"
REACH = 3.0  # give up borrowing beyond this many NEAR/ALIKE units
# How hard each texel leans towards the camera that saw it best. Low values average overlapping views,
# and two repaints never put an eye in quite the same place: the average is a ghost of both.
PICK = 12


def read_glb(path):
    with open(path, "rb") as file:
        magic, version, _ = struct.unpack("<4sII", file.read(12))
        assert magic == b"glTF" and version == 2, "not a binary glTF 2 file"
        length, kind = struct.unpack("<II", file.read(8))
        assert kind == 0x4E4F534A
        gltf = json.loads(file.read(length))
        length, kind = struct.unpack("<II", file.read(8))
        assert kind == 0x004E4942
        binary = file.read(length)
    chunks = [binary[v.get("byteOffset", 0) : v.get("byteOffset", 0) + v["byteLength"]] for v in gltf["bufferViews"]]
    return gltf, chunks


def write_glb(path, gltf, chunks):
    binary = bytearray()
    for view, chunk in zip(gltf["bufferViews"], chunks):
        view["byteOffset"] = len(binary)
        view["byteLength"] = len(chunk)
        binary += chunk + b"\0" * (-len(chunk) % 4)
    gltf["buffers"] = [{"byteLength": len(binary)}]
    text = json.dumps(gltf, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    with open(path, "wb") as file:
        file.write(struct.pack("<4sII", b"glTF", 2, 12 + 8 + len(text) + 8 + len(binary)))
        file.write(struct.pack("<II", len(text), 0x4E4F534A) + text)
        file.write(struct.pack("<II", len(binary), 0x004E4942) + binary)


def image_of(gltf, texture_index):
    texture = gltf["textures"][texture_index]
    return texture.get("extensions", {}).get("EXT_texture_webp", {}).get("source", texture.get("source"))


def picture(path, mode, size):
    image = Image.open(path).convert(mode)
    if image.size != size:
        image = image.resize(size, Image.BILINEAR)
    return np.asarray(image, np.float32) / 255


def halve(array):
    h, w = array.shape[0] // 2, array.shape[1] // 2
    return array.reshape(h, 2, w, 2, *array.shape[2:]).mean(axis=(1, 3))


def smoothstep(low, high, value):
    t = np.clip((value - low) / (high - low), 0, 1)
    return t * t * (3 - 2 * t)


def main():
    model, views_path, folder, out = sys.argv[1:5]
    matte = "matte" in sys.argv[5:]
    gltf, chunks = read_glb(model)
    material = gltf["materials"][0]["pbrMetallicRoughness"]
    colour_image = image_of(gltf, material["baseColorTexture"]["index"])
    colour_view = gltf["images"][colour_image]["bufferView"]
    original = Image.open(io.BytesIO(chunks[colour_view])).convert("RGB")
    size = original.size
    orig = np.asarray(original, np.float32) / 255

    # 1. Blend the painted layers.
    total = np.zeros_like(orig)
    pull = np.zeros(orig.shape[:2], np.float32)
    best = np.zeros(orig.shape[:2], np.float32)
    used = []
    views = json.load(open(views_path))
    # A later pass over the same camera takes the place of the earlier one, once it has been laid on.
    replaced = {view["replaces"] for view in views if "replaces" in view and os.path.exists(f"{folder}/{view['name']}.layer.png")}
    for view in views:
        if view["name"] in replaced or view.get("priority", 1.0) <= 0:
            continue
        try:
            layer = picture(f"{folder}/{view['name']}.layer.png", "RGB", size)
            weight = picture(f"{folder}/{view['name']}.weight.png", "L", size)
        except FileNotFoundError:
            continue
        strength = (weight * view.get("priority", 1.0)) ** PICK
        total += layer * strength[..., None]
        pull += strength
        np.maximum(best, weight, out=best)
        used.append(view["name"])
        del layer, weight, strength
    painted = total / np.maximum(pull, 1e-30)[..., None]
    # Paint counts only where some camera saw the surface fairly square-on; stretched paint is worse than none.
    alpha = smoothstep(0.25, 0.6, best)
    del total, pull, best

    # 2. Unpainted texels borrow the colour change of nearby, similar-looking painted texels.
    where = json.load(open(f"{folder}/position.json"))
    half = (size[0] // 2, size[1] // 2)
    coarse = np.asarray(Image.open(f"{folder}/position.coarse.png").convert("RGB"), np.float32)
    fine = np.asarray(Image.open(f"{folder}/position.fine.png").convert("RGB"), np.float32)
    assert coarse.shape[:2] == half[::-1], "position pictures must be half the texture's size"
    on_model = coarse.any(axis=2)
    position = (coarse + fine / 255) / 255 * where["range"] - np.array(where["offset"], np.float32)
    orig2, painted2, alpha2 = halve(orig), halve(painted), halve(alpha)
    feature = np.concatenate([position / NEAR, orig2 / ALIKE], axis=2)
    change = painted2 - orig2
    sure = on_model & (alpha2 > 0.95)
    need = on_model & (alpha2 <= 0.95)
    shift = np.zeros_like(orig2)
    trust = np.zeros(half[::-1], np.float32)
    shift[sure] = change[sure]
    trust[sure] = 1
    if sure.any() and need.any():
        distance, index = cKDTree(feature[sure]).query(feature[need], k=8, distance_upper_bound=REACH, workers=-1)
        found = np.isfinite(distance)
        share = np.where(found, np.exp(-(distance**2)), 0).astype(np.float32)
        donors = change[sure][np.where(found, index, 0)]
        shift[need] = (donors * share[..., None]).sum(axis=1) / np.maximum(share.sum(axis=1), 1e-8)[..., None]
        trust[need] = smoothstep(REACH, REACH / 2, distance[:, 0])
    # Carry the borrowed change up to full size, filling texels the half-size picture missed from their neighbours.
    _, (near_y, near_x) = ndimage.distance_transform_edt(~on_model, return_indices=True)
    shift, trust = shift[near_y, near_x], trust[near_y, near_x]
    shift = np.repeat(np.repeat(shift, 2, axis=0), 2, axis=1)
    trust = np.repeat(np.repeat(trust, 2, axis=0), 2, axis=1)
    borrowed = np.clip(orig + shift * trust[..., None], 0, 1)
    result = borrowed * (1 - alpha[..., None]) + painted * alpha[..., None]

    covered = picture(f"{folder}/coverage.png", "L", size) > 0.5
    count = max(1, covered.sum())
    print(f"views used: {', '.join(used) or 'none'}")
    print(f"texels painted by a camera {(covered & (alpha > 0.5)).sum() / count:.0%}, "
          f"recoloured from neighbours {(covered & (alpha <= 0.5) & (trust > 0.5)).sum() / count:.0%}, "
          f"left as they were {(covered & (alpha <= 0.5) & (trust <= 0.5)).sum() / count:.0%}")
    del borrowed, painted, shift, trust, alpha

    # 3. Spread colours past the edge of each patch.
    _, (near_y, near_x) = ndimage.distance_transform_edt(~covered, return_indices=True)
    result = result[near_y, near_x]

    packed = io.BytesIO()
    webp = gltf["images"][colour_image].get("mimeType") == "image/webp"
    Image.fromarray((result * 255 + 0.5).astype(np.uint8)).save(packed, "WEBP" if webp else "PNG", **({"quality": 95, "method": 4} if webp else {}))
    chunks[colour_view] = packed.getvalue()

    if matte:
        shine = material.pop("metallicRoughnessTexture", None)
        material["roughnessFactor"], material["metallicFactor"] = 0.82, 0.0
        if shine is not None:
            texture, image = shine["index"], image_of(gltf, shine["index"])
            view = gltf["images"][image]["bufferView"]
            # Take the unused picture out of the file when nothing else can be pointing past it.
            if texture == len(gltf["textures"]) - 1 and image == len(gltf["images"]) - 1 and view == len(gltf["bufferViews"]) - 1:
                gltf["textures"].pop(), gltf["images"].pop(), gltf["bufferViews"].pop(), chunks.pop()

    write_glb(out, gltf, chunks)
    print("saved", out)


main()
