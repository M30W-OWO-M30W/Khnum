# Art to 3D: test material

Working notes for the route that replaces the code-built sculpt: 2D character art in,
detailed textured 3D figure out, then our skeleton, animations and detail levels on top.

- `test-figure-cutout.png` - the test input. Howard Pyle, "The Buccaneer Was a Picturesque
  Fellow" (1905), public domain, from Wikimedia Commons (`File:Pyle pirate handsome.jpg`),
  with the figure cut out by `pipeline/art_to_3d/cutout.py`.

Scripts in `pipeline/art_to_3d/`:

- `cutout.py <picture> <out.png>` - cuts the main figure out of a picture
  (`pip install "rembg[cpu]"`; the model it downloads is MIT-licensed).
- `trellis_demo.py` - drives Microsoft's hosted TRELLIS.2 demo for look tests
  (`pip install gradio_client`). The demo needs a signed-in Hugging Face PRO account;
  the token is never stored in this repository.

Status: the cut-out step works. No generated figure yet.
