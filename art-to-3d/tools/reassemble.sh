#!/bin/bash
# Re-check, lay on and merge repaints that already exist. usage: reassemble.sh <run dir> <assembly dir> <original glb>
set -uo pipefail
R="$1"; B="$2"; ORIG="$3"
K=/home/user/khnum/pipeline/art_to_3d/repaint
for v in head_front head_left head_right body_front body_back2 body_left body_right top_front; do
  for ext in png outline.png depth.png qwen.png; do cp -n "$R/$v.$ext" "$B/$v.$ext"; done
  python3 "$K/fit.py" "$B" "$v" "$B/$v.qwen.png" ${FORCE:-} 2>/dev/null | grep "$v:" || echo "fit failed for $v"
done
node "$K/repaint.mjs" bake "$ORIG" "$B/views.json" "$B" | grep -c baked
python3 "$K/merge.py" "$ORIG" "$B/views.json" "$B" "$B/model.glb" | tail -3
python3 "$K/merge.py" "$ORIG" "$B/views.json" "$B" "$B/model_matte.glb" matte | tail -1
echo "== reassembled"
