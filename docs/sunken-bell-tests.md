# The Sunken Bell • validation notes

Reviewed December 13, 2026. This is a playable preview with an experimental Foundry adapter. The offline HTML SHA-256 for the measurements below is `439bb072fbcd0cdfd532ff92c990fab6b3fc91ac1ec91c50620d6ddc34514a33`. The build uses Three.js r187, Pixi 7.4.3 in the host fixture and Node 24.24.0. Chromium 158.0.8127.0 reported ANGLE on SwiftShader, a CPU software renderer. No physical graphics device or licensed Foundry world was available in the test environment.

## What passed

- Type checking, production module build, standalone build and all 65 unit tests across eight files.
- All seven checks in the original 12-character skirmish. That script steps simulated time. It does not measure browser performance.
- Real pointer interactions in Chromium. The smoke run exercised blocked movement, attacks, enemy retaliation, healing, the seal, gate, victory in two rounds, replay, gallery controls and the three quality choices it exercised. Desktop, tablet and portrait control hit tests passed. A forced WebGL interruption restored the state in place, including actor positions and remaining actions. The separate offline HTML launched directly from disk, selected Iria and completed an enemy turn.
- The same game rules passed a loss test. No multiplayer or real PF2e combat result is implied by the standalone victory.
- A simulated Foundry host using actual Pixi and Three.js opened and closed both iframe modes. Eight Warden copies occupied a 1152 × 384 atlas. Native art remained on the hidden token and its secret asset was never fetched. Context cleanup, scene transitions, visibility filtering, path prefixes and return to the native canvas passed in this fixture.
- The four GLBs reloaded with four skinned surfaces, 58 bones and six clips each. The exporter sampled skinned vertices in every clip before and after round-trip, with zero measured position error at those samples. It checks 287 key times per figure, bounding all yaws at the 50° table camera. The 128 fixed-view images have a transparent perimeter of at least three pixels.

| Asset | Triangles | File bytes | Native height in squares |
|---|---:|---:|---:|
| Alden | 19,154 | 2,052,756 | 1.35 |
| Iria | 15,884 | 1,896,280 | 1.27 |
| Sentinel | 17,310 | 1,969,280 | 1.32 |
| Warden | 17,514 | 2,004,176 | 1.30 |

## Frame pacing

These are browser animation callback intervals. They do not directly measure GPU time or final display presentation. A lower interval is better. Static poses deliberately produce zero redraws until a change. Table mode uses one cached background and individually moved pose layers. Full 3D draws the actual environment and skinned figures.

| Released HTML test | Samples | Median | p95 | p99 |
|---|---:|---:|---:|---:|
| 1440 × 900, Auto selected Table, interactive sequence | 1,352 | 16.7 ms | 19.7 ms | 34.7 ms |
| 1280 × 800, 3D Low, five actors, rotating camera | 33 | 266.7 ms | 800 ms | 983.3 ms |
| 1280 × 800, 3D High, five actors, rotating camera | 26 | 350 ms | 650 ms | 700 ms |

The interactive run took 22.93 seconds including test operations and captures. Its worst interval was 83.1 ms. The 23 pointer releases took a median of 9.1 ms and p95 of 24.7 ms to reach the next callback. Those are scheduling times. In the ten-second 3D windows, Low used 48 calls and High used 49. Both submitted 134,328 triangles, at approximately 3.27 and 2.52 rendered frames per second on this CPU respectively. The 3D tails are weak estimates at these sample sizes. The software-rendered 3D view fails the 30 FPS target. The test runner's zero failures mean the checks executed correctly. No FPS gate was waived or declared passed.

## Crowd and resource tests

At 1920 × 1080 the final Table renderer ran five cycles of four scenarios, two measured seconds per scenario after warmup. The synthetic variants cycle four costumes with different scales, facing and timing. Every seventh actor uses its walking pose. They do not represent unique, individually downloaded models.

| Table workload | Total intervals | Median run p95 | Worst run p95 | Worst single interval |
|---|---:|---:|---:|---:|
| Party at rest | 593 | 16.7 ms | 16.8 ms | 133.4 ms |
| 30 | 604 | 16.8 ms | 16.8 ms | 33.4 ms |
| 65 | 575 | 16.8 ms | 33.4 ms | 133.4 ms |
| 100 | 593 | 16.8 ms | 16.8 ms | 100 ms |

The 20 short windows revealed no increasing resource count. Table did not allocate scene GPU geometry or textures in this isolated test. The heap counter was coarse and constant. This does not establish long-term memory stability. Earlier diagnostics compared a full transparent canvas redraw with individually positioned layers, then tested both 3D presets through 30 figures. Use the [browser runner](../test/encounter/README.md) for matched hardware measurements and a longer soak. The included device-check page offers a shorter local run and a JSON download.

## Remaining validation

1. Test Foundry 14.371 and PF2e 8.7.2 in a spare world. Check the installed packs, native scene and actor permissions with two player accounts and a GM. Verify fog, doors, entirely hidden tokens, partial detection, combat, return from the live projection and interaction with other modules.
2. Measure the same native scene with and without the renderer on integrated graphics and a dedicated GPU. For 30 FPS target p95 at or below 34 ms when the baseline permits, with no more than 10 percent extra frame time. Repeat on a 60 Hz display and record hardware traces. No claim of meeting these goals on physical hardware is made here.
3. Inspect cloth and equipment in extreme poses. The falling cape can intersect the floor during the final animation. The fixed view recenters the Warden's fallen pose and uses a single action image per facing. The live view supports full clips.
4. Full 3D uses a purpose-built scene. General automatic conversion of new battlemaps and arbitrary 2D character art remains outside this encounter.
