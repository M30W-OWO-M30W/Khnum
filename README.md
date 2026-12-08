# Khnum (working name)

Animated 3D figures drawn into Foundry VTT's own 2D canvas. Foundry keeps doing lighting, fog,
vision and clicks; a bound token simply shows a live picture of its character instead of a still image.

The id `khnum` is a placeholder. It names the folder and the flag namespace, so rename it
(`src/core/constants.ts`, `module.json`) before anything is released.

## Status

| Part | State |
|---|---|
| Figure sheet, figures, pose logic (`src/figures`) | Working; exercised by the harness |
| Figure pipeline (`pipeline/`) | Working; one test figure built with it (the Thorn River Bandit) |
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

The KayKit characters (CC0, github.com/KayKit-Game-Assets) stand in for figures we have not made
yet. They are test art only and are not committed. They are deliberately not the target look: the
target is a gritty, detailed sculpt at heroic (miniature) proportions.

## Our own figures

`pipeline/` builds a figure from code in Blender, with no hand modelling: body, clothes, gear,
paint and animation. The first one is a Thorn River Bandit, our own design.

![The bandit from all sides](docs/preview/bandit-review-sheet.jpg)

`docs/preview/bandit-animations.mp4` plays its six clips; `docs/preview/skirmish.jpg` shows four of
them on a map beside the stand-in characters.

```bash
# needs Blender 4.x with numpy, and a checkout of github.com/makehumancommunity/mpfb2
scripts/build-figure.sh <mpfb2 checkout>/src/mpfb/data bandit
```

This writes two files to `assets/figures/`:

| File | For | Triangles | Size |
|---|---|---|---|
| `Bandit.glb` | close-ups, portraits, the dressing-room view | about 108,000 | 5.2 MB |
| `Bandit.table.glb` | tokens on the map (lighter mesh, brighter paint, no loose stitches) | about 24,000 | 1.6 MB |

Both carry the same 58-bone skeleton and the clips `Idle`, `Walk`, `Attack_Chop`, `Shoot`, `Hit`
and `Death`. The model states its own table height (1.45 squares: heroic scale, larger than life,
as a metal miniature is).

How it is made:

- `minikit.py` - the kit. Starts from the MakeHuman base body, shapes the face and build, cuts
  clothes out of the body's own skin-tight helper surfaces and gives them thickness, folds, seams
  and stitches, then paints the way a miniature is painted: base colours, a dark wash in the
  recesses, a light drybrush on the edges, grime near the ground.
- `minianim.py` - poses written as code (hand here, foot there, lean this much) and turned into clips.
- `build_bandit.py`, `bandit_clips.py` - the recipe and the clips for this one figure. A second
  figure is a second recipe on the same kit.

Licences: the MakeHuman base mesh, shape targets, skeleton and weights are CC0 and are the only
thing taken from mpfb2. The mpfb2 add-on's code is GPL and is not used or copied.

Looking at a figure (after `npm run harness:build`):

- `view.html?model=Bandit.glb` - review sheet: four sides, close-ups, and real token size from eight directions
- `view.html?model=Bandit.glb&strips=Shoot,Death&frames=6` - contact sheet of clips
- `view.html?film` - one figure from two cameras, stepped from a script to record a clip

What it is not yet: a hand-sculpted miniature. Colour is painted per vertex, so there is no fine
surface texture (leather grain, cloth weave, skin pores), cloth does not swing, and there is no
hair or cloak. Closing that gap means sculpted detail baked to normal maps and painted textures.

`test/harness/compare.html` renders cartoon, lifelike and heroic-scale figures at real token size
from four camera angles. It needs `Soldier.glb` from the three.js examples copied into
`test/harness/public/models/`; that model is for local testing only and must never be shipped.

## Layout

- `src/core` - constants and the shared event vocabulary (attacked, damaged, downed, ...)
- `src/figures` - `sheet.ts` draws all figures into one image; `figure.ts` is one character;
  `director.ts` decides poses; `clips.ts` maps poses to clip names; `library.ts` loads models
- `src/systems/pf2e.ts` - turns PF2e chat messages and hit point changes into events
- `src/foundry/binding.ts` - gives a token its figure's picture and reads movement from Foundry
- `pipeline` - Blender scripts that build our own figures; `assets/figures` holds what they build
- `test/harness` - PixiJS 7 standing in for Foundry's canvas, with a scripted fight

## Rules this code follows

- Nothing cosmetic is written to the database. Poses, facing and movement are derived on each
  player's machine from what Foundry already shows.
- A token without a figure, a full sheet or a failed download keeps its normal 2D image.
- When the PF2e reader is unsure, it emits nothing.

## First run inside Foundry (v14 + PF2e)

1. `npm run build`, then place this folder (with `module.json`, `dist/`, `lang/`) in `Data/modules/khnum`.
2. Keep `assets/figures/` in that folder too; it holds the bandit.
3. Enable the module, then in the browser console:
   `game.settings.set("khnum", "fallbackModel", "modules/khnum/assets/figures/Bandit.table.glb")` and reload.
4. Check, in this order (each is marked VERIFY in `binding.ts`):
   - the figure appears on every token and survives selecting, moving and editing the token;
   - fog and vision hide it like a normal token; overhead tiles and elevation sort correctly;
   - overlapping figures draw front-to-back by screen position;
   - a Strike makes the attacker swing; applying damage makes the target flinch; 0 HP drops it;
   - frame rate with 30 tokens on the weakest machine at the table.
