# Art to 3D: test material

Working notes for the route that replaces the code-built sculpt: 2D character art in,
detailed textured 3D figure out, then our skeleton, animations and detail levels on top.

- `test-figure-cutout.png` - the test input. Howard Pyle, "The Buccaneer Was a Picturesque
  Fellow" (1905), public domain, from Wikimedia Commons (`File:Pyle pirate handsome.jpg`),
  with the figure cut out by `pipeline/art_to_3d/cutout.py`.

Scripts in `pipeline/art_to_3d/`:

- `cutout.py <picture> <out.png>` - cuts the main figure out of a picture
  (`pip install "rembg[cpu]"`; the model it downloads is MIT-licensed).
- `redraw_demo.py` - drives the hosted Qwen-Image-Edit demo: redraws a picture from a written request.
- `trellis_demo.py` - drives Microsoft's hosted TRELLIS.2 demo for look tests
  (`pip install gradio_client`). The demo needs a signed-in Hugging Face PRO account;
  the token is never stored in this repository.

## Findings so far (TRELLIS.2, hosted demo, 1024 setting)

| Input | Result |
|---|---|
| The painting, cut out (`test-figure-cutout.png`) | **Fails.** A card about 3 cm thick with the painting on it, on three seeds out of three. See `result-painting-direct.jpg`. |
| A 3D-looking picture (`control-input.png`, a render of our own bandit) | **Works.** A full figure in the round with an invented back, about 290,000 triangles and 2K textures, in under a minute. See `result-3d-looking-input.jpg`. |

| The painting, first redrawn by an image-editing model as a clean 3D-looking character in a neutral pose (`test-figure-redrawn.jpg`), then cut out | **Works.** A proper sculpt: face, hair, hat, cloak folds, belt and pistols, sandals, and a full back. About 286,000 triangles. See `result-with-redraw-step.jpg`. |

`sculpt-check.jpg` shows the first two results with their textures removed.

Flaws in the best result so far: the eyes came out as a dark band, the hair picked up the hat's
purple, the redraw made the man younger and cleaner than the painting (a matter of wording the
request), one arm is buried in the cloak, and lighting from the redraw is baked into the colours.

What this means:

- The model copies the picture it is given. It adds no detail the picture lacks, and fine detail
  (stitches, the face under the hood) comes back softer than it went in.
- Painted illustrations need a step in between: an image-editing model that redraws the character
  as a clean, three-dimensional-looking figure in a neutral pose on a plain background. The final
  quality will be decided mostly by that step.
- Candidates for that step with Apache-2.0 weights: Qwen-Image-Edit and FLUX.2 klein 4B.
- TRELLIS.2 code and weights are MIT.

`src/figures/library.ts` now stands models that have no skeleton on the ground and centres them,
so generated models can be looked at on the review sheet (`view.html?model=...`) as they come.
