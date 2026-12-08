// Draws a model from set cameras, and lays repainted pictures back onto its texture.
//   node repaint.mjs views <model.glb> <views.json> <dir> [--size 1024] [--clay] [--only view,view]
//       writes <dir>/<view>.png (the picture to repaint), <dir>/<view>.outline.png and <dir>/<view>.depth.png
//   node repaint.mjs bake <model.glb> <views.json> <dir> [--only view,view]
//       for every view with <dir>/<view>.paint.png and <dir>/<view>.mask.png,
//       writes <dir>/<view>.layer.png and <dir>/<view>.weight.png, plus <dir>/coverage.png
//       and, once, where each texel sits on the figure: <dir>/position.coarse.png, position.fine.png, position.json
// Build the page first: npm run repaint:build
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";
import fs from "node:fs";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const [mode, modelPath, viewsPath, dir, ...flags] = process.argv.slice(2);
if (!["views", "bake"].includes(mode) || !dir) {
  console.error("usage: node repaint.mjs views|bake <model.glb> <views.json> <dir> [--size 1024] [--clay] [--only view,view]");
  process.exit(2);
}
const flag = (name) => (flags.includes(name) ? (flags[flags.indexOf(name) + 1] ?? "") : null);
const only = flag("--only")?.split(",");
const pageDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../out/repaint");
if (!fs.existsSync(path.join(pageDir, "index.html"))) {
  console.error("repaint page not built: run `npm run repaint:build`");
  process.exit(2);
}
const views = JSON.parse(fs.readFileSync(viewsPath, "utf8")).filter((view) => !only || only.includes(view.name));
fs.mkdirSync(dir, { recursive: true });

const TYPES = { ".html": "text/html", ".js": "text/javascript" };
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const page = await browser.newPage();
page.on("pageerror", (error) => console.error("page error:", error.message));
page.on("console", (message) => message.type() === "error" && console.error("page:", message.text().slice(0, 300)));
await page.route("http://repaint.test/**", (route) => {
  const name = decodeURIComponent(new URL(route.request().url()).pathname);
  if (name === "/model.glb") return route.fulfill({ status: 200, contentType: "model/gltf-binary", body: fs.readFileSync(modelPath) });
  const file = path.normalize(path.join(pageDir, name));
  if (!file.startsWith(pageDir + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "not found" });
  return route.fulfill({ status: 200, contentType: TYPES[path.extname(file)] ?? "application/octet-stream", body: fs.readFileSync(file) });
});
await page.goto("http://repaint.test/index.html");
await page.waitForFunction("window.__repaint");

const save = (file, dataUrl) => fs.writeFileSync(path.join(dir, file), Buffer.from(dataUrl.split(",")[1], "base64"));
const dataUrl = (file) => "data:image/png;base64," + fs.readFileSync(path.join(dir, file)).toString("base64");

const info = await page.evaluate(() => window.__repaint.load("/model.glb"));
console.log(JSON.stringify(info));

if (mode === "views") {
  const size = Number(flag("--size") ?? 1024);
  for (const view of views) {
    const made = await page.evaluate(([v, s, clay]) => window.__repaint.view(v, s, { clay }), [view, size, flags.includes("--clay")]);
    save(`${view.name}.png`, made.colour);
    save(`${view.name}.outline.png`, made.outline);
    save(`${view.name}.depth.png`, made.depth);
    console.log("view", view.name);
  }
} else {
  const size = info.texture[0];
  for (const view of views) {
    if (!fs.existsSync(path.join(dir, `${view.name}.paint.png`))) continue;
    const made = await page.evaluate(([v, paint, mask, s]) => window.__repaint.bake(v, paint, mask, s, v.bake ?? {}), [view, dataUrl(`${view.name}.paint.png`), dataUrl(`${view.name}.mask.png`), size]);
    save(`${view.name}.layer.png`, made.layer);
    save(`${view.name}.weight.png`, made.weight);
    console.log("baked", view.name);
  }
  if (!fs.existsSync(path.join(dir, "position.json"))) {
    save("coverage.png", await page.evaluate((s) => window.__repaint.coverage(s), size));
    const where = await page.evaluate((s) => window.__repaint.positions(s), size / 2);
    save("position.coarse.png", where.coarse);
    save("position.fine.png", where.fine);
    fs.writeFileSync(path.join(dir, "position.json"), JSON.stringify({ offset: where.offset, range: where.range }));
  }
}
await browser.close();
