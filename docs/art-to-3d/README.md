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

What the test showed:

- It works. The face went from a smear with red sockets to a weathered face with real eyes, the
  hair from purple to brown, the cloth from streaks to weave and folds, all on the same sculpt.
- Wording decides most of it. Asked to repaint, the image model redraws; asked to restore, it keeps
  shapes where they are (outlines agreed 96 to 100%).
- Views have to be done one after another, each drawn from the model as painted so far, with the
  front of the face finished first. Each spot on the model must take its paint from one camera;
  averaging two repaints gives ghosted eyes.
- Shown something blurry with little in it (the back of the head), the image model invents: a
  leather strap, a waistcoat. Such repaints are now rejected automatically.
- The result here uses 8 views; getting them took about a dozen repaints, counting the ones
  thrown away. Each took about 85 seconds on the hosted demo, and a day's allowance on a Hugging
  Face PRO account ran out after those plus two model generations.

Flaws still in the result:

- Dark streaks down the figure's right cheek. The sculpt has thin strands of hair hanging over the
  face, and the paint follows them.
- Faint seams where two cameras meet, on the cheeks and the shirt.
- The top of the hat is blotchy from above, and the back of the head is painted only from the
  whole-body view. The close views of both were rejected or never made before the allowance ran out.
- Light and shadow painted by the image model are baked into the colours.
- The face is still held to about 250 texels across by the generator's texture layout.
- The model is as generated: 380,000 triangles, 19 MB, no skeleton.

What to change when this runs on our own machine:

- Use a painter that is given the sculpt's depth along with the picture, so it is held to the
  shapes instead of asked in words to respect them. That removes most seams and rejections.
- Lay the texture out again before painting, so the head gets a fair share of it.
- Add a step that takes the painted light back out of the colours.
- No daily allowance: the remaining views of this figure are about ten minutes of work.
