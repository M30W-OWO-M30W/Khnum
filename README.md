# Khnum (working name)

Animated 3D figures drawn into Foundry VTT's own 2D canvas. Foundry keeps doing lighting, fog,
vision and clicks; a bound token simply shows a live picture of its character instead of a still image.

The id `khnum` is a placeholder. It names the folder and the flag namespace, so rename it
(`src/core/constants.ts`, `module.json`) before anything is released.

## Status

| Part | State |
|---|---|
| Figure sheet, figures, pose logic (`src/figures`) | Working; exercised by the harness |
| PF2e reader (`src/systems/pf2e.ts`) | Unit tested against hand-built messages; needs recorded ones from a live world |
| Foundry connection (`src/foundry`, `src/module.ts`) | Written against v14's interfaces; **never run inside Foundry** |
| Speed on a real graphics card | Not measured |

## Commands

```bash
npm install
npm test                 # unit tests
npm run typecheck
npm run build            # dist/module.js for Foundry
scripts/dev-models.sh <KayKit Adventurers checkout> <KayKit Skeletons checkout>
npm run harness:build    # stand-alone test page in test/harness/dist
npm run harness:check    # scripted skirmish in headless Chromium (needs Playwright)
```

The test characters are the CC0 KayKit packs (github.com/KayKit-Game-Assets). They are test art
only and are not committed. They are deliberately not the target look: the target is a gritty,
detailed sculpt at heroic (miniature) proportions.

`test/harness/compare.html` renders cartoon, lifelike and heroic-scale figures at real token size
from four camera angles. It needs `Soldier.glb` from the three.js examples copied into
`test/harness/public/models/`; that model is for local testing only and must never be shipped.

## Layout

- `src/core` - constants and the shared event vocabulary (attacked, damaged, downed, ...)
- `src/figures` - `sheet.ts` draws all figures into one image; `figure.ts` is one character;
  `director.ts` decides poses; `clips.ts` maps poses to clip names; `library.ts` loads models
- `src/systems/pf2e.ts` - turns PF2e chat messages and hit point changes into events
- `src/foundry/binding.ts` - gives a token its figure's picture and reads movement from Foundry
- `test/harness` - PixiJS 7 standing in for Foundry's canvas, with a scripted fight

## Rules this code follows

- Nothing cosmetic is written to the database. Poses, facing and movement are derived on each
  player's machine from what Foundry already shows.
- A token without a figure, a full sheet or a failed download keeps its normal 2D image.
- When the PF2e reader is unsure, it emits nothing.

## First run inside Foundry (v14 + PF2e)

1. `npm run build`, then place this folder (with `module.json`, `dist/`, `lang/`) in `Data/modules/khnum`.
2. Put one test model at `Data/modules/khnum/assets/dev-models/Knight.glb`.
3. Enable the module, then in the browser console:
   `game.settings.set("khnum", "fallbackModel", "modules/khnum/assets/dev-models/Knight.glb")` and reload.
4. Check, in this order (each is marked VERIFY in `binding.ts`):
   - the figure appears on every token and survives selecting, moving and editing the token;
   - fog and vision hide it like a normal token; overhead tiles and elevation sort correctly;
   - overlapping figures draw front-to-back by screen position;
   - a Strike makes the attacker swing; applying damage makes the target flinch; 0 HP drops it;
   - frame rate with 30 tokens on the weakest machine at the table.
