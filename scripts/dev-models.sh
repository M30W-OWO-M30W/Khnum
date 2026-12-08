#!/usr/bin/env bash
# Fills the harness with models: our own figures from assets/figures, plus the CC0 KayKit
# characters that stand in for figures we have not made yet (test art only, not committed).
# Usage: scripts/dev-models.sh <KayKit Adventurers checkout> <KayKit Skeletons checkout>
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
dest="$root/test/harness/public/models"
mkdir -p "$dest"
cp "$root"/assets/figures/*.glb "$dest/"
find "$1" "$2" -path '*Characters/gltf/*.glb' -exec cp {} "$dest/" \;
cp "$root/node_modules/pixi.js/dist/pixi.min.js" "$dest/../pixi.min.js"
ls "$dest"
