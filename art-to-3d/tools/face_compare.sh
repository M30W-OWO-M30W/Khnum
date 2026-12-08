#!/bin/bash
# Face close-ups from five angles: rows = models given. usage: face_compare.sh <out.jpg> <label=model.glb> ...
set -euo pipefail
OUT="$1"; shift
S=/tmp/claude-0/s/567916004645/scratchpad; D=$S/a23d/rp/run1/diag
K=/home/user/khnum/pipeline/art_to_3d/repaint
ARGS=()
for pair in "$@"; do
  label="${pair%%=*}"; model="${pair#*=}"; dir="$D/fc_$(echo "$label" | tr -c 'a-zA-Z0-9' '_')"
  mkdir -p "$dir"; node "$K/repaint.mjs" views "$model" "$D/views.json" "$dir" --size 640 >/dev/null
  ARGS+=("$label" "$dir")
done
python3 - "$OUT" "${ARGS[@]}" <<'PY'
import sys
from PIL import Image, ImageDraw, ImageFont
out, rest = sys.argv[1], sys.argv[2:]
rows = list(zip(rest[::2], rest[1::2]))
names = ["ym60", "ym30", "yp00", "yp30", "yp60"]
font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 30)
bar = 48
sheet = Image.new("RGB", (640 * 5, (640 + bar) * len(rows)), (28, 27, 26))
draw = ImageDraw.Draw(sheet)
for r, (label, d) in enumerate(rows):
    y = r * (640 + bar)
    draw.text((14, y + 7), label, fill=(235, 230, 220), font=font)
    for c, n in enumerate(names):
        sheet.paste(Image.open(f"{d}/{n}.png").convert("RGB"), (c * 640, y + bar))
sheet.save(out, quality=90)
PY
