#!/usr/bin/env bash
# Builds a figure with Blender (headless) and puts both versions in assets/figures.
# Usage: scripts/build-figure.sh <MakeHuman data folder (mpfb2/src/mpfb/data)> [figure name, default bandit]
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
data="$1"
name="${2:-bandit}"
title="$(tr '[:lower:]' '[:upper:]' <<< "${name:0:1}")${name:1}"
mkdir -p "$root/pipeline/out" "$root/assets/figures"
blender -b -P "$root/pipeline/build_$name.py" -- "$data" "$root/pipeline/out/$name.glb" > "$root/pipeline/out/$name.log" 2>&1 \
  || { tail -30 "$root/pipeline/out/$name.log"; exit 1; }
grep MINIKIT "$root/pipeline/out/$name.log"
cp "$root/pipeline/out/$name.glb" "$root/assets/figures/$title.glb"
cp "$root/pipeline/out/$name.table.glb" "$root/assets/figures/$title.table.glb"
