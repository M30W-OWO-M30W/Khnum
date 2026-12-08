#!/bin/bash
# One repaint step: draw the view from the model as painted so far, have it repainted, fit it, lay it on, write the new model.
# usage: repaint_step.sh <run dir> <original model.glb> <view> <seed> <prompt>
set -uo pipefail
R="$1"; ORIG="$2"; VIEW="$3"; SEED="$4"; PROMPT="$5"
K=/home/user/khnum/pipeline/art_to_3d
CUR="$R/model.glb"; [ -f "$CUR" ] || CUR="$ORIG"
if [ ! -f "$R/$VIEW.qwen.png" ]; then
  node "$K/repaint/repaint.mjs" views "$CUR" "$R/views.json" "$R" --only "$VIEW" | tail -1
  for attempt in 1 2 3; do
    timeout 600 python3 "$K/redraw_demo.py" edit "$R/$VIEW.png" "$R/$VIEW.qwen.png" "$SEED" "$PROMPT" 2>"$R/$VIEW.err.txt" | tail -1
    [ -f "$R/$VIEW.qwen.png" ] && break
    echo "attempt $attempt failed: $(grep -vE '^\s|Traceback' "$R/$VIEW.err.txt" | tail -1 | cut -c1-300)"; sleep $((attempt*20))
  done
fi
[ -f "$R/$VIEW.qwen.png" ] || { echo "STOP: no repaint for $VIEW"; exit 1; }
set -e
python3 "$K/repaint/fit.py" "$R" "$VIEW" "$R/$VIEW.qwen.png"
node "$K/repaint/repaint.mjs" bake "$ORIG" "$R/views.json" "$R" --only "$VIEW" | tail -1
python3 "$K/repaint/merge.py" "$ORIG" "$R/views.json" "$R" "$R/model.glb" | tail -2
