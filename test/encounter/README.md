# The Sunken Bell browser checks

Run these from the repository root with Node 22+, the project dependencies and Playwright installed. The runner uses Playwright's Chromium unless `KHNUM_BROWSER` points to another Chromium executable.

```sh
npm ci
npx playwright install chromium
npm run release
node test/encounter/check.cjs --smoke --software --victory --out encounter-smoke
```

The runner serves a snapshot of the local build in memory, blocks external requests and loads the lab interface with `?lab=1`. It writes a JSON report and PNGs to the selected folder. Use a different folder per run to keep previous results. A nonzero exit signals a failed check. Run `node test/encounter/check.cjs --help` for all settings.

## Interactive coverage

A real mouse clicks CSS coordinates supplied by the scene camera. The checks cover a blocked move, a strike, retaliation, healing, the seal, restart, the miniature gallery, quality controls, portrait and tablet layout, and recovery through the visible WebGL loss dialog. The optional `--victory` path continues to a second-round win and presses Play again. Review the screenshots for lighting, readability and visual quality. DOM hit tests alone cannot establish art quality.

## Repeatable measurements

Use a foreground hardware session on each target machine. Record the model, browser, display refresh, power mode and driver with the report. Close unrelated GPU-heavy tasks. A candidate adapter string is only a first check. Confirm hardware acceleration independently in the browser. The software path is for regression testing and exercises a different rendering stack.

```sh
node test/encounter/check.cjs --matrix --headed --require-hardware --timings-only \
  --counts play,0,12,30,64 --variants shared,unique --modes low,high \
  --runs 3 --seconds 15 --warmup 3 --raw --out encounter-hardware
node test/encounter/check.cjs --soak --headed --require-hardware --timings-only \
  --counts play,0,30,64 --variants shared,unique --modes auto \
  --runs 10 --seconds 30 --orbit --out encounter-soak
```

- `play` resets the normal encounter. Integer counts request a stress scene. `shared` repeats the guard. `unique` cycles four roles on a shared rig, varying pose, scale and facing. Stress runs do not simulate downloading a distinct high-resolution model for each actor.
- Each measurement uses real animation callbacks. `p50ms`, `p95ms` and `p99ms` use nearest-rank rAF intervals. `renderP95ms` only advances when the application render counter changes. `renderHz` counts the reported scene renders per elapsed second. These observations do not establish GPU completion or compositor presentation. Windows with fewer than 100 intervals have weak tail estimates.
- `--max-p95` applies an optional budget to both callback and observed scene intervals. Choose the budget for the intended refresh rate. Table caches unchanged frames and can report zero redraws while idle. In Table mode the calls field counts presentation layers, not WebGL calls. The controller also records browser intervals during real gameplay, including UI operations and any captures.
- `summary` compares repeated workloads. Rising resource counts warrant investigation after warmup. Geometry and texture counts have no byte weighting, and the browser's optional JS heap estimate is coarse. Use a browser performance trace to diagnose a slowdown.
- Reported asset sizes describe the local build. Gzip is simulated per file. Startup time includes the test harness's in-memory transport and browser setup for the page, without real network latency.

All measurements apply to this standalone client. A Foundry release still needs a paired test on the same world with the module off and on, using representative GM and player sessions, active lighting, vision and other installed modules.
