# The Sunken Bell in Foundry

This is an optional, native Pathfinder Second Edition encounter. It targets **Foundry 14.371** and **PF2e 8.7.2**. The installer and visibility bridge have automated tests with simulated Foundry objects. Check them in a spare world with a GM and player before using this at the table.

## Set up the encounter

1. Enable Khnum and open the Token controls as GM. Choose the map icon to install The Sunken Bell. The GM can also run `await game.modules.get("khnum").api.installSunkenBell()` in the Foundry browser console.
2. Confirm creation. The installer creates a new inactive Scene with a 9 by 7 grid, four pillars, two stone blocks, one closed door, three lights, four imported NPC actors and five tokens. Running the installer again returns the original scene. It leaves your current encounter, user assignments, party and map untouched.
3. Open **Scenes** and view **The Sunken Bell**. The GM can run both heroes. To let players join, give them Owner permission on the corresponding actor in **Actors** and then activate the scene. Each hero needs an owner for that player to see through its eyes. No player receives ownership automatically.
4. Use Foundry for movement, targeting, initiative, attacks, hit points and conditions. Add the heroes and sentinels to combat. When Alden or Iria reaches the gold seal at the center, the GM opens the northern door with its native door control and brings the Warden into combat. Defeat the Warden to silence the bell. The GM adjudicates the objective, door and victory.
5. With the installed scene in view, use its live 3D control or `game.modules.get("khnum").api.openEncounter({live:true})`. Selecting an owned figure selects the native token. Return to Foundry to move or act. The separate standalone adventure has its own rules and never updates this scene.

## Which actors the installer uses

All four actors are copies from the installed PF2e system. The copies retain the NPC statistics and abilities, with Khnum artwork, names and alliances. Alden and Iria are allied NPCs with linked tokens, so they can be played without building characters. The two sentinels use independent, unlinked tokens.

| Figure | Installed source | Level |
|---|---|---|
| Alden | [Watch Officer](https://github.com/foundryvtt/pf2e/blob/pf2e-8.7.2/packs/pf2e/pathfinder-npc-core/official/watch-officer.json) | 3 |
| Iria | [Archer Sentry](https://github.com/foundryvtt/pf2e/blob/pf2e-8.7.2/packs/pf2e/pathfinder-npc-core/official/archer-sentry.json) | 2 |
| West and East sentinels | [Skeleton Guard](https://github.com/foundryvtt/pf2e/blob/pf2e-8.7.2/packs/pf2e/pathfinder-monster-core/skeleton-guard.json) | −1 |
| The Warden | [Skeletal Champion](https://github.com/foundryvtt/pf2e/blob/pf2e-8.7.2/packs/pf2e/pathfinder-monster-core/skeletal-champion.json) | 2 |

## Remove the installed encounter

While viewing the installed scene, copy its Scene ID with `canvas.scene.id` in the console. End its combat, activate and view another scene, then run the following in the Foundry console, replacing the quoted text with that ID.

```js
await game.modules.get("khnum").api.removeSunkenBell("REPLACE_WITH_SCENE_ID")
```

Review the GM confirmation. Removing the encounter deletes that scene and its original imported actors, including any edits. Actors referenced in other scenes, combats, parties or a user's assigned character are kept. Duplicate anything else you want to keep first. Remove the encounter before uninstalling Khnum to avoid broken artwork links.

## Acceptance checks

- Open the scene as a player with one assigned hero. Check that the pillars, northern door and native fog block vision. The live view samples current line of sight at tile centers. It can omit a partially visible square. It hides detection-only silhouettes. It shows only the original five roles, without encounter automation or free movement.
- Hide and reveal a token as GM. Walk the assigned hero around a pillar. Open and close the gate. Check both views, including after switching away and back, before relying on the live projection. A player with unavailable vision data should see an empty board.
- Make a PF2e Strike, apply damage to one sentinel and check that the other stays at full HP. Confirm native selection when returning from live view. The live view never receives raw actor records, combat rolls or secret HP.
- If the system packs cannot be read, the installer will stop before creating documents. If document creation fails later, it attempts to clean up that installation only. Check **Actors** and **Scenes** for residual imports after any error.

The live projection uses Foundry's [visibility tests](https://foundryvtt.com/api/v14/classes/foundry.canvas.groups.CanvasVisibility.html#testVisibility), [token visibility](https://foundryvtt.com/api/v14/classes/foundry.canvas.placeables.Token.html#isVisible) and [native door control](https://foundryvtt.com/api/v14/classes/foundry.canvas.containers.DoorControl.html#isVisible). The map uses a v14 [Scene](https://foundryvtt.com/api/v14/classes/foundry.documents.Scene.html) and its own [Level](https://foundryvtt.com/api/v14/classes/foundry.documents.Level.html).
