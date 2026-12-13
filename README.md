# Khnum • The Sunken Bell

An original, playable miniature encounter in a flooded chapel. Two heroes must open the seal and defeat the Warden. There are five figures, four unique animated models and a nine-by-seven board. The armor, cloth, masonry and stained glass are generated from the project's own geometry and materials. Each figure uses the existing Bandit skeleton and six motion clips.

![Four exported figures rendered from their GLBs](docs/preview/sunken-bell.jpg)

## Play

Open **The-Sunken-Bell.html** in a desktop browser with WebGL 2. Everything needed for the encounter is inside that one file. No server, accounts or hosted model calls are required. Select a hero and click a highlighted stone to move. Click an enemy in reach to strike. Each action costs one of the three diamonds. Stop on the center seal to open the gate. Select **Miniatures** or press **I** to inspect the models. Drag to turn, scroll to zoom and use **Show action** to preview a clip.

In the main view, drag to orbit, right-drag to pan, scroll or pinch to zoom and press **C** to recenter. Arrow keys and Enter select tiles. **Auto** starts on a fixed view for recognized software adapters. **High** and **Low** use live 3D. **Table** uses 128 pre-rendered poses and directions from the same assets at a fixed angle. Rotating from Table switches back to live 3D. The gallery always renders live models.

## Foundry

Target versions are Foundry 14.371 and Pathfinder 2e 8.7.2. Extract **Khnum-Foundry.zip** into the Foundry user data folder under `Data/modules` so the manifest is `Data/modules/khnum/module.json`. Restart Foundry, enable Khnum in a test world and open the Token controls.

- **Bell** opens the standalone encounter. Its custom rules and party state stay local to the viewer.
- **Map pin** offers the GM an installer for an inactive native scene using four NPC actors copied from the installed PF2e system. Use native movement, rolls, combat and door controls here. Each token has its own model assignment and a static fallback.
- **Cube** opens a 3D projection of that installed scene. It mirrors the original cast, visible cells and gate. Select an owned figure, then return to the canvas for native actions. The projection does not submit moves or rolls.

The full setup, ownership, sight and removal checks are in [the GM guide](src/encounter-foundry/README.md). The installer requires the specified PF2e packs. This release has automated Chromium and simulated Foundry tests. A licensed Foundry session, multiplayer visibility and physical GPU performance remain unverified.

## Build from source

Use Node 22 or newer. The release command creates the GLBs, reproduces the two floor views and 128-pose sheet, generates the native art, embeds the standalone assets and checks the ZIP. Generated files stay outside source control.

```sh
npm ci
npx playwright install chromium
npm run release
npm run encounter:lineup
npm run device-check
```

On a machine with Chromium already installed, set `KHNUM_BROWSER` to its executable path for the build scripts. The standard Playwright browser install is also needed by the legacy skirmish runner. A fast `npm run encounter:build` on a clean tree produces a 3D-only adventure without the optional baked Table assets. Re-run the release after changing a model or map to regenerate all views.

- `release/The-Sunken-Bell.html` is the offline adventure.
- `release/Khnum-Foundry.zip` is the module. The four GLBs are in `khnum/encounter/`.
- `release/Khnum-Device-Check.html` is a separate local browser test. Start it in the foreground and use **Save results** to keep the JSON on your computer.

See [measured performance and limits](docs/sunken-bell-tests.md) and [the test harness](test/encounter/README.md). The scene is hand-authored. Turning arbitrary portraits and battlemaps into equivalent scenes automatically is still research. The [art experiments](docs/art-to-3d/README.md) remain separate.

## Original figure pipeline and skirmish harness

These development commands exercise the original Bandit workflow. The Bandit close-up and the KayKit stand-ins are unnecessary for The Sunken Bell.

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

- The renderer never writes cosmetic animation state to the database. The GM installer creates new scene documents only after confirmation. Poses, facing and movement are derived on each
  player's machine from what Foundry already shows.
- A token without a figure, a full sheet or a failed download keeps its normal 2D image.
- When the PF2e reader is unsure, it emits nothing.

## Optional legacy Bandit smoke test (Foundry v14 + PF2e)

1. Install the release archive in a disposable world as described above.
2. Keep `assets/figures/` in that folder too; it holds the bandit.
3. Enable the module, then in the browser console:
   `game.settings.set("khnum", "fallbackModel", "modules/khnum/assets/figures/Bandit.table.glb")` and reload.
4. Check, in this order (each is marked VERIFY in `binding.ts`):
   - the figure appears on every token and survives selecting, moving and editing the token;
   - fog and vision hide it like a normal token; overhead tiles and elevation sort correctly;
   - overlapping figures draw front-to-back by screen position;
   - a Strike makes the attacker swing; applying damage makes the target flinch; 0 HP drops it;
   - frame rate with 30 tokens on the weakest machine at the table.
