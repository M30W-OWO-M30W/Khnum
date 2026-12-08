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

The generated test models themselves are on the `test-assets` branch, to keep `main` small.

`src/figures/library.ts` now stands models that have no skeleton on the ground and centres them,
so generated models can be looked at on the review sheet (`view.html?model=...`) as they come.

## Repainting the sculpt

The generated figure's shape was good enough; its colours were not. With the textures removed it
looked almost better than with them, the face worst of all. Three causes:

- The generator paints from one picture of the whole figure, in which the face is about 70 pixels
  wide. It has nothing to paint eyes from.
- Turning its settings up (1536 instead of 1024, a 4096 texture, more steps, stronger guidance)
  sharpened the sculpt and made the colours worse: red eye sockets, a wet shine, hair still purple.
  Row 2 of `repaint-in-game-light.jpg`.
- Its texture is cut into thousands of small scraps, and the face gets about 250 by 280 texels of
  a 4096 by 4096 picture: under 1% of the part that is used at all.

So the colours are now done as a separate step, `pipeline/art_to_3d/repaint/` (see its README for
how to run it). The sculpt is drawn from set cameras, an image-editing model repaints each picture,
and the paint is laid back onto the model's own texture through the same cameras. The shape is not
touched.

| Picture | Shows |
|---|---|
| `repaint-before-after.jpg` | The same sculpt from the same five cameras in flat light, with the generator's colours and repainted. |
| `repaint-in-game-light.jpg` | The review sheet: the first generated model, the one regenerated at the highest settings, and that one repainted with a matt finish. |
| `repaint-wording.jpg` | One view, repainted on two wordings: "repaint" redraws the clothes, "restore" keeps every shape. |
| `repaint-checks.jpg` | What the checking step keeps and throws away, and a repaint it rejected whole. |
| `repaint-face-angles.jpg` | The face from five angles: bare sculpt, the generator's colours, repainted. |
| `repaint-mismatch.jpg` | The bare sculpt next to what the image model painted for the same camera, and one laid over the other. |

What the test showed:

- From straight ahead and at a distance the figure looks far better: a weathered face with real
  eyes instead of a smear with red sockets, brown hair instead of purple, cloth with weave and
  folds instead of streaks.
- Close up and from any other angle the face fails. Features are doubled: a second eye beside the
  first, face paint on the strands of hair that hang in front of the face, bands of painted hair
  down the cheeks. `repaint-face-angles.jpg`.
- The cause is the paint, not how it is laid on. `repaint-mismatch.jpg` shows it: the sculpt is a
  stylised head with eye slits, a heavy drooping moustache and a curtain of strands over one
  cheek; the image model painted a photograph-like man with open eyes, a short moustache and a
  goatee, no strands, and a larger hat. From the side it painted a different man again. The image
  model sees only a picture and a written request. It has no knowledge of the shape, so nothing
  makes it paint the same face twice, or put a painted moustache on the sculpted one.
- Stricter rules for laying the paint on were tried afterwards (the front camera owns the whole
  face; nothing is painted on thin hanging parts). They move the faults around and do not remove
  them.
- Wording still matters: asked to repaint, the image model redraws; asked to restore, it keeps
  outlines (they agreed 96 to 100%). Outlines agreeing is not features agreeing.
- Shown something blurry with little in it (the back of the head), the image model invents: a
  leather strap, a waistcoat. Such repaints are now rejected automatically.
- The result uses 8 views; getting them took about a dozen repaints, counting the ones thrown
  away. Each took about 85 seconds on the hosted demo, and a day's allowance on a Hugging Face PRO
  account ran out after those plus two model generations.

Other flaws in the result:

- The top of the hat is blotchy from above, and the back of the head is painted only from the
  whole-body view.
- Light and shadow painted by the image model are baked into the colours.
- The face is still held to about 250 texels across by the generator's texture layout.
- The sculpt's own face is crude, because the generator saw a face about 70 pixels wide.
- The model is as generated: 380,000 triangles, 19 MB, no skeleton.

## Which painter instead (looked up 8 December 2026, nothing run yet)

The repaint needs a painter that is given the shape. Read from each project's own repository,
model card, licence file or demo source; none of it has been tried here yet.

| Painter | How the paint is held to the shape | Licence | Where it can run |
|---|---|---|---|
| **TRELLIS.2 texturing** (`Trellis2TexturingPipeline`, `example_texturing.py`) | Paints in 3D: colour is generated in a grid of cells around the given mesh, from one reference picture. No cameras, so views cannot disagree. | MIT, code and weights. Three parts to swap before selling with it: the default background remover (RMBG-2.0, non-commercial), nvdiffrast (research and evaluation only), and DINOv3 (Meta's own licence, to be read). | "At least 24 GB" by its README. Microsoft's hosted demo does not offer it. A third-party demo does: `Upsampler/trellis-2`, endpoint `/texture_mesh(mesh_file, image, seed, resolution, texture_size)`. |
| **Hunyuan3D-Paint 2.1** | Draws six or more views together, each guided by the mesh's normals and positions, then lays them on. | Tencent community licence: not valid in the EU, the UK or South Korea, and it restricts what its output may be used for. Not for a product sold worldwide. | 21 GB. Third-party demo `Upsampler/hunyuan3d-paint`. A yardstick only. |
| **MV-Adapter** image-to-texture | Six views drawn together with geometry guidance (on SDXL). | Apache-2.0; SDXL is OpenRAIL++. Its own baker needs nvdiffrast, but our laying-on code can take its place. | About 16 GB. Its hosted demo is broken today. |
| **Qwen-Image-Edit-2509 / 2511** | Still one view at a time, but accepts a depth or edge picture as a guide and up to three input pictures (guide plus a reference of the character). Pins features to the sculpt; does not make views agree. | Apache-2.0. | Official hosted demos `Qwen/Qwen-Image-Edit-2509` and `-2511`. |

Others looked at and set aside: UniTEX (needs FLUX.1-dev, non-commercial), SeqTex (no licence),
Step1X-3D (demo paused, 27 GB and up), SUPRA-Tex (one part non-commercial), NaTex (not released).

One caution: TRELLIS.2's texturing uses the same colour model that painted the smeared face in the
first place. Run on the whole figure it would smear it again. The plan is to run it on the head
alone, so the head fills the whole grid, with one sharp close-up of the face as the reference.

Plan, in order:

1. One close-up picture of the face that fits the sculpt: Qwen-Image-Edit-2511 with a depth render
   of the head as its guide.
2. The head cut from the model and painted by TRELLIS.2 texturing from that one picture.
3. Body as now, through cameras; cloth has no features to double.
4. If the head-only pass works, the same two steps move to our own machine, with the three
   licence swaps above. If it does not, MV-Adapter with our own laying-on code is next.

Also still to do on our own machine: lay the texture out again so the head gets a fair share of
it, and take the painted light back out of the colours.
