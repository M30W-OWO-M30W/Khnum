// Runs the built harness in headless Chromium, steps the scripted skirmish and checks the redraw budget.
// Needs Playwright available to Node. Usage: node test/harness/check.mjs [output folder for screenshots]
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";
import fs from "node:fs";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "dist");
const out = process.argv[2] ? path.resolve(process.argv[2]) : null;
if (out) fs.mkdirSync(out, { recursive: true });
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".glb": "model/gltf-binary", ".css": "text/css" };

const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: out ? 2 : 1 });
const problems = [];
page.on("pageerror", (e) => problems.push("pageerror: " + e.message));
page.on("console", (m) => { if (m.type() === "error") problems.push("console: " + m.text().slice(0, 200)); });
await page.route("http://harness.test/**", (route) => {
  const file = path.normalize(path.join(root, decodeURIComponent(new URL(route.request().url()).pathname)));
  if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "not found" });
  return route.fulfill({ status: 200, contentType: TYPES[path.extname(file)] ?? "application/octet-stream", body: fs.readFileSync(file) });
});
await page.goto("http://harness.test/index.html?manual");
await page.evaluate(() => window.__harness.ready);

const shot = async (name) => { if (out) await page.screenshot({ path: path.join(out, name + ".png"), timeout: 240000 }); };
const advance = (seconds, label) => page.evaluate(([s, l]) => window.__harness.advance(s, l), [seconds, label]);

const restingBefore = await advance(0.5, "resting, first half second");
await advance(0.35); await shot("1-walking");
await advance(0.9); await shot("2-first-blows");
await advance(1.6); await shot("3-spell");
await advance(3.0); await shot("4-melee");
await advance(4.0); await shot("5-aftermath");
const restingAfter = await advance(1.0, "resting, last second");
const stats = await page.evaluate(() => window.__harness.stats());
await browser.close();

const upright = stats.figures - stats.down.length;
const rate = stats.sheet.idleRate;
const checks = {
  "no page errors": problems.length === 0,
  "all figures loaded": stats.figures === 12,
  // first half second: one full first draw, then about rate/2 batched redraws
  "resting figures redraw at the idle rate, not every frame": restingBefore.drawn <= stats.figures * (rate / 2 + 2),
  "a quiet scene uploads the sheet at the idle rate, not 60 times a second": restingAfter.uploads <= rate + 1,
  "downed figures stop being redrawn": restingAfter.drawn <= upright * (rate + 1) && restingAfter.drawn >= upright * (rate - 2),
  "over the whole fight, under half of all cells are redrawn per frame": stats.cellsDrawn / (stats.frames * stats.figures) < 0.5,
  "someone went down": stats.down.length >= 1,
};
console.log(JSON.stringify({ checks, restingBefore, restingAfter, upright, problems, stats }, null, 1));
process.exit(Object.values(checks).every(Boolean) ? 0 : 1);
