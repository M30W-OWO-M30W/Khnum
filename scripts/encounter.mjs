// A single offline file, identical in the Foundry iframe and on a player's desktop.
import { build } from "esbuild";
import { mkdir, readFile, writeFile } from "node:fs/promises";
const text = (name) => readFile(name, "utf8");
const binary = async (name) => (await readFile(name)).toString("base64");
const font = async (name, weight) =>
  "@font-face{font-family:" +
  name +
  ";font-weight:" +
  weight +
  ";src:url(data:font/woff2;base64," +
  (await binary(
    "node_modules/@fontsource/" + name + "/files/" + name + "-latin-" + weight + "-normal.woff2",
  )) +
  ') format("woff2");font-display:swap}';
const [rig, body, css, labels, display, ...licenses] = await Promise.all([
  binary("assets/figures/Bandit.table.glb"),
  text("src/encounter/index.html"),
  text("src/encounter/style.css"),
  font("dm-sans", 500),
  font("cinzel", 600),
  text("node_modules/three/LICENSE"),
  text("node_modules/@fontsource/cinzel/LICENSE"),
  text("node_modules/@fontsource/dm-sans/LICENSE"),
]);
const heads = {};
for (const role of ["knight", "ranger"]) {
  try {
    heads[role] = "data:image/webp;base64," + (await binary("encounter/face-" + role + ".webp"));
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
  }
}
const table = {};
if (!process.argv.includes("--no-bakes")) {
  for (const name of ["closed", "open", "table"]) {
    try {
      table[name] = await binary("encounter/" + name + ".webp");
    } catch (e) {
      if (e.code !== "ENOENT") throw e;
    }
  }
}
if (Object.keys(table).length !== 3) {
  delete table.table;
  console.warn("Full 3D build only. Run npm run encounter:bake to include the fixed-view fallback.");
}
const { outputFiles } = await build({
  entryPoints: ["src/encounter/client.ts"],
  bundle: true,
  platform: "browser",
  target: "es2022",
  minify: true,
  write: false,
  format: "iife",
  define: {
    __KHNUM_FACES__: JSON.stringify(heads),
    __KHNUM_TABLE__: JSON.stringify(table.table ? table : {}),
    __KHNUM_RIG__: JSON.stringify(rig),
  },
});
const code = outputFiles[0].text.replace(/<\/script/gi, "<\\/script");
const page = body
  .replace("<!--css-->", () => "<style>" + labels + display + css + "</style>")
  .replace("<!--app-->", () => "<script>" + code + "</script>");
await mkdir("encounter", { recursive: true });
await writeFile(
  "encounter/index.html",
  page + "\n<!--\n" + licenses.join("\n").replaceAll("--", "- -") + "\n-->",
);
console.log("The Sunken Bell · encounter/index.html · " + Math.round(page.length / 1024) + " KiB");
