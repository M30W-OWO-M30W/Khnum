# Repaint

Puts a better paint job on a generated sculpt, without touching its shape.

A generated model's sculpt is usually better than its colours: the generator paints from one small
picture, so a face a few dozen pixels wide comes back as a smear. This step draws the sculpt from set
camera angles, has an image model repaint those pictures, and lays the paint back onto the model
through the same cameras, so the colours land exactly where the picture showed them.

## Steps

```
npm run repaint:build                                   # once: builds the page repaint.mjs drives

node repaint.mjs views <model.glb> <views.json> <dir> --only head_front
#   <dir>/head_front.png          the picture to repaint
#   <dir>/head_front.outline.png  where the figure is
#   <dir>/head_front.depth.png    how far each pixel is from the camera

# ...an image model repaints head_front.png (see "Wording" below)...

python3 fit.py <dir> head_front <repainted picture>
#   <dir>/head_front.paint.png    the repaint, at the view's size
#   <dir>/head_front.mask.png     white where it may be used
#   <dir>/head_front.fit.jpg      view, repaint, and what was thrown away: look at this

node repaint.mjs bake <model.glb> <views.json> <dir> --only head_front
#   <dir>/head_front.layer.png    the paint, in the texture's own layout
#   <dir>/head_front.weight.png   how well the camera saw each texel

python3 merge.py <model.glb> <views.json> <dir> <out.glb> [matte]
```

Do the views one at a time, each drawn from the model **as painted so far** (`views` on the last
`out.glb`), but always `bake` and `merge` against the **original** model. Each repaint then starts
from what the earlier ones decided, which is what keeps a face the same face from every side.

Order matters. Finish the front of the face first, both passes of it, and only then do the sides of
the head. Side views painted against a face that later changes will not agree with it, and the
disagreement shows as seams across the nose and eyes.

`views.json` is a list of cameras. The figure stands on the ground, centred, one unit tall:

```json
{ "name": "head_front", "yaw": 0, "pitch": 0, "target": [0, 0.87, 0], "span": 0.3, "priority": 3 }
```

`yaw` 0 is the front and 90 the figure's left; `pitch` is degrees above the horizon; `span` is the
picture's height in figure heights. More fields:

- `priority` (default 1) - close-ups get more, so they win over whole-body views. Each texel takes
  its paint from whichever camera has the highest priority times how squarely it saw the texel; a
  priority several times its neighbours' makes one camera own everything it can see.
- `replaces` - names an earlier view over the same camera that this one takes the place of.
- `bake.window` - `[x, y, half width, half height]` in fractions of the picture from its top left:
  use only that oval of the repaint. For a pass that got the face right and redrew the collar.

Needs: Node with Playwright and Chromium, and `pip install numpy scipy pillow "rembg[cpu]"`.

## Wording

How the image model is asked matters more than anything else here.

- Asked to **repaint**, it redraws: it turned the head into a bust, enlarged the hat, and replaced a
  17th-century shirt with a buttoned one. Lovely pictures, useless as paint for this sculpt.
- Asked to **restore** ("this is a restoration, not a redesign: every outline, shape, fold, strap and
  edge must stay exactly where it is"), it keeps everything in place and only cleans and sharpens.

So: one repaint-style pass on the front of the head, where the big corrections are needed (real eyes,
the right hair colour), then restore-style passes for every other view, and a second restore pass on
the front to tidy what the first left.

The requests that worked on Qwen-Image-Edit (`../redraw_demo.py`), for the test figure:

- Front of the head, first pass:

  > Keep the composition of this image exactly as it is: same camera, same crop, same outline, every
  > shape in the same position at the same size, still cut off by the picture edges. Do not turn it
  > into a bust and do not add or remove anything. Only repaint the surface colours in sharp,
  > high-quality, realistic detail: a lifelike weathered face with clear brown eyes with irises and
  > whites, dark eyebrows, tanned skin and a dark brown moustache; long dark brown hair instead of
  > purple hair; the same purple hat, white shirt and red cloak with crisp fabric detail. Soft even
  > lighting, same plain light grey background.

- Every other view:

  > Restore and enhance this image to high quality. Sharpen it, add fine realistic surface detail,
  > and clean up the blurry, streaky and smeared patches so the skin, hair, hat and cloth look crisp
  > and natural. This is a restoration, not a redesign: every outline, shape, fold, strap and edge
  > must stay exactly where it is, at the same size, with the same colours, the same crop and the
  > same plain light grey background. Do not add, remove or redraw anything.

- Where a restore pass still changed a colour (the back view turned the hat black), add a line that
  names them: "Colours stay as they are: purple felt hat, dark brown hair, tanned skin, off-white
  linen shirt, red cloak, black breeches, brown leather straps and brown leather sandals."

`example-views.json` is the camera list the test figure was painted with.

## What each part does

- `page.ts`, `repaint.mjs` - the drawing and the laying-on, done with three.js in a headless browser
  so both use exactly the same camera. Paint is refused where the camera's view was blocked, edge-on,
  or within a few pixels of something nearer.
- `fit.py` - compares the repaint with the view it came from. Paint is dropped outside the figure and
  around any place where one part passes in front of another and the repaint has moved that edge.
  Nothing is painted on or beside thin parts that hang in front of something else (strands of hair
  over a face): the repaint never keeps them in place, and the paint meant for the cheek lands on them.
  A repaint whose outline or broad colours no longer match the view is rejected whole: shown the
  blurry back of a head, the image model once painted on a leather strap and a waistcoat.
- `merge.py` - blends the layers, each texel leaning hard towards the camera that saw it best. Texels
  no camera could paint take the same change of colour as nearby texels that used to look like them.
  Colours are then spread past the edge of every texture patch so no seams show.

## Known limits

- **Faces do not survive this yet.** The image model paints a different face in every view, and
  paints over the sculpt's shapes instead of onto them, so from the side the features are doubled.
  See `docs/art-to-3d/repaint-mismatch.jpg` and `repaint-face-angles.jpg`. No rule for laying the
  paint on fixes that; the painter has to be one that is given the shape.
- The image model is steered only by words. It usually keeps shapes in place when asked to restore,
  but nothing forces it to. A painter that is given the sculpt's depth as well as the picture would
  be held to the shapes; that is the one to use when this runs on our own machine.
- Whatever light the image model paints into its picture ends up in the colours.
- Detail is capped by the model's texture: on a generated model the head gets only a small share of it.
