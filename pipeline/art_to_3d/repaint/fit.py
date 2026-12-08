"""Checks a repainted picture against the view it was made from and marks the parts that can be trusted.

  python3 fit.py <dir> <view> <repainted picture> [--force]

Reads <dir>/<view>.png, <view>.outline.png and <view>.depth.png (written by `repaint.mjs views`).
Writes <dir>/<view>.paint.png (the repaint at the view's size), <view>.mask.png (white where the paint
may be used) and <view>.fit.jpg (view, repaint, and what was thrown away, for a person to check).

An image model asked to repaint a picture mostly keeps things where they were, but not always: it may
draw a hat a little larger or thin out the hair. So paint is dropped
  - outside the figure, in either picture;
  - around any edge where one part of the model passes in front of a differently coloured part and
    the repaint has no edge to match, because there the repaint has moved the boundary;
  - on and beside thin parts that hang in front of something else, such as strands of hair over a face.
Colour boundaries with no step in depth (a strap lying on a shirt) are not checked: an old, smeared
paint job is full of false ones, and cleaning those away is the point of the repaint.

A repaint that strays too far is rejected whole (exit code 3, nothing written but the .fit.jpg): its
outline no longer matches the view's, or its broad colours do. That is what happens when the image
model invents things: shown the blurry back of a head, it once painted on a leather strap and a
waistcoat. `--force` keeps such a repaint anyway, for a pass that is meant to change the colours.
"""
import sys

import numpy as np
from PIL import Image
from rembg import new_session, remove
from scipy import ndimage

AGREE = 0.90  # the two outlines must overlap at least this much
DRIFT = 0.20  # most the broad colours may differ, on average (0 to about 1)
DEPTH_RANGE = 3.0  # figure heights between the camera's near and far limits; matches the repaint page
STEP = 0.012  # a jump in distance, in figure heights, that counts as one part passing in front of another
THIN = 9  # px in a 1024 px picture: a part narrower than twice this, in front of another, is "thin"


def edges(image):
    """Edge strength of a colour picture, about 1 for a hard black-to-white step."""
    smooth = ndimage.gaussian_filter(image, sigma=(1.0, 1.0, 0))
    across = ndimage.sobel(smooth, axis=1)
    down = ndimage.sobel(smooth, axis=0)
    return np.sqrt(across**2 + down**2).max(axis=2) / 4.0


def drift(render, painted, figure, px):
    """How far the repaint's broad colours are from the view's, ignoring brightness: red must stay red."""
    def colour(image):
        soft = ndimage.gaussian_filter(image, sigma=(12 * px, 12 * px, 0))
        return soft / (soft.sum(axis=2, keepdims=True) + 0.15)
    return float(np.abs(colour(render) - colour(painted)).sum(axis=2)[figure].mean())


def disc(radius):
    y, x = np.ogrid[-radius : radius + 1, -radius : radius + 1]
    return x * x + y * y <= radius * radius


def main():
    folder, name, repainted = sys.argv[1:4]
    force = "--force" in sys.argv[4:]
    view = Image.open(f"{folder}/{name}.png").convert("RGB")
    size = view.size
    px = size[0] / 1024  # distances below are given for a 1024 px picture
    paint = Image.open(repainted).convert("RGB").resize(size, Image.LANCZOS)
    render = np.asarray(view, np.float32) / 255
    painted = np.asarray(paint, np.float32) / 255
    figure = np.asarray(Image.open(f"{folder}/{name}.outline.png").convert("L"), np.float32) / 255 > 0.5
    packed = np.asarray(Image.open(f"{folder}/{name}.depth.png").convert("RGB"), np.float32)
    depth = (packed[..., 0] + packed[..., 1] / 255) / 255 * DEPTH_RANGE

    # The figure as the repaint shows it.
    cut = remove(paint, session=new_session("birefnet-general"), only_mask=True, post_process_mask=True)
    shown = np.asarray(cut.convert("L"), np.float32) / 255 > 0.5

    # Places where one part passes in front of another...
    jump = np.zeros(depth.shape, bool)
    for axis in (0, 1):
        step = np.abs(np.diff(depth, axis=axis)) > STEP
        pad = [(0, 0), (0, 0)]
        pad[axis] = (0, 1)
        jump |= np.pad(step, pad)
        pad[axis] = (1, 0)
        jump |= np.pad(step, pad)
    jump &= ndimage.binary_erosion(figure, disc(2))  # the figure's own outline is handled by `shown`
    # ...and the two parts differ in colour, so a moved boundary would put the wrong colour down.
    boundary = jump & ndimage.binary_dilation(edges(render) > 0.06, disc(round(2 * px)))
    kept = ndimage.binary_dilation(edges(painted) > 0.05, disc(round(5 * px)))
    moved = boundary & ~kept
    labels, count = ndimage.label(ndimage.binary_dilation(moved, disc(1)))
    if count:
        sizes = ndimage.sum(moved, labels, range(1, count + 1))
        moved &= np.isin(labels, 1 + np.flatnonzero(sizes >= 10 * px))
    untrusted = ndimage.binary_dilation(moved, disc(round(14 * px)))

    # Thin parts that hang in front of something else: a strand of hair across a cheek. A repaint almost
    # never keeps them where they were, so the paint meant for the cheek lands on the strand as well, and
    # from any other angle the model shows two faces, one behind the other. Nothing is painted on them
    # or right beside them; they are coloured later from the surface around them.
    behind = ndimage.grey_closing(np.where(figure, depth, depth.max()), footprint=disc(round(THIN * px)))
    thin = figure & (behind - depth > STEP)
    untrusted |= ndimage.binary_dilation(thin, disc(round(4 * px)))

    usable = ndimage.binary_erosion(figure & shown, disc(round(3 * px))) & ~untrusted
    soft = np.clip((ndimage.gaussian_filter(usable.astype(np.float32), 3 * px) - 0.5) * 2, 0, 1)

    both = (figure & shown).sum() / max(1, (figure | shown).sum())
    strayed = drift(render, painted, figure, px)
    rejected = (both < AGREE or strayed > DRIFT) and not force
    if not rejected:
        paint.save(f"{folder}/{name}.paint.png")
        Image.fromarray((soft * 255).astype(np.uint8)).save(f"{folder}/{name}.mask.png")

    dropped = painted.copy()
    lost = figure & (soft < 0.5)
    dropped[lost] = dropped[lost] * 0.35 + np.array([1.0, 0.0, 1.0], np.float32) * 0.65
    sheet = Image.new("RGB", (size[0] * 3, size[1]))
    for i, picture in enumerate((render, painted, dropped)):
        sheet.paste(Image.fromarray((picture * 255).astype(np.uint8)), (i * size[0], 0))
    sheet.save(f"{folder}/{name}.fit.jpg", quality=88)

    print(f"{name}: outlines agree {both:.0%}; colours strayed {strayed:.2f}; paint kept on "
          f"{(figure & (soft >= 0.5)).sum() / max(1, figure.sum()):.0%} of the figure; {moved.sum()} px of boundary moved; {thin.sum()} px of thin parts")
    if rejected:
        print(f"{name}: REJECTED, the repaint strays too far from the view (limits: outlines {AGREE:.0%}, colours {DRIFT:.2f})")
        sys.exit(3)


main()
