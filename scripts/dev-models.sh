#!/usr/bin/env bash
# Copies the CC0 KayKit test characters into the harness. They are test art only and are not committed.
# Usage: scripts/dev-models.sh <KayKit Adventurers checkout> <KayKit Skeletons checkout>
set -euo pipefail
dest="$(cd "$(dirname "$0")/.." && pwd)/test/harness/public/models"
mkdir -p "$dest"
find "$1" "$2" -path '*Characters/gltf/*.glb' -exec cp {} "$dest/" \;
cp "$(cd "$(dirname "$0")/.." && pwd)/node_modules/pixi.js/dist/pixi.min.js" "$dest/../pixi.min.js"
ls "$dest"
