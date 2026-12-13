// Render the exported GLBs so any discrepancies in the native files are visible.
const { chromium } = require("playwright");
const { build } = require("esbuild");
const fs = require("node:fs");
const path = require("node:path");
(async () => {
  const roles = ["knight", "ranger", "guard", "warden"];
  const bundle = await build({
    stdin: {
      resolveDir: process.cwd(),
      contents: `
   import * as THREE from 'three'
   import {RoomEnvironment} from 'three/examples/jsm/environments/RoomEnvironment.js'
   import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js'
   window.aux={THREE,RoomEnvironment,GLTFLoader}
 `,
    },
    bundle: true,
    write: false,
    format: "iife",
    platform: "browser",
  });
  const browser = await chromium.launch({
    executablePath: process.env.KHNUM_BROWSER || undefined,
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
  });
  try {
    const page = await browser.newPage();
    page.on("pageerror", console.error);
    await page.route("**/*", (r) => {
      const u = new URL(r.request().url());
      if (u.origin !== "http://minis.test") return r.abort();
      if (u.pathname === "/")
        return r.fulfill({ contentType: "text/html", body: '<!doctype html><meta charset="utf-8">' });
      if (!roles.some((name) => u.pathname === "/" + name + ".glb")) return r.abort();
      return r.fulfill({ contentType: "model/gltf-binary", body: fs.readFileSync("encounter" + u.pathname) });
    });
    await page.goto("http://minis.test/");
    await page.addScriptTag({ content: bundle.outputFiles[0].text });
    const data = await page.evaluate(async (roles) => {
      const { THREE: T, RoomEnvironment, GLTFLoader } = window.aux;
      const renderer = new T.WebGLRenderer({ antialias: true });
      renderer.setSize(2400, 930);
      renderer.toneMapping = T.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.04;
      const world = new T.Scene(),
        pm = new T.PMREMGenerator(renderer);
      const env = pm.fromScene(new RoomEnvironment(), 0.045, 0.1, 20, { size: 96 });
      world.environment = env.texture;
      world.environmentIntensity = 0.42;
      world.add(new T.HemisphereLight(0xc4e9ff, 0x967d53, 0.83));
      for (const [color, int, x, y, z] of [
        [0xffe4bd, 2.9, 4, 6, 5],
        [0x8ddcff, 4, -5, 2, -4],
        [0xff9d4d, 3, 5, 2, -4],
      ]) {
        const l = new T.DirectionalLight(color, int);
        l.position.set(x, y, z);
        world.add(l);
      }
      const canvas = document.createElement("canvas");
      canvas.width = 2400;
      canvas.height = 930;
      const ctx = canvas.getContext("2d");
      const back = ctx.createLinearGradient(0, 0, 0, 930);
      for (const [t, c] of [
        [0, "#09151c"],
        [0.47, "#243b41"],
        [0.73, "#13262d"],
        [0.83, "#2c4144"],
        [1, "#071013"],
      ])
        back.addColorStop(t, c);
      ctx.fillStyle = back;
      ctx.fillRect(0, 0, 2400, 930);
      for (let i = 0; i < 4; i++) {
        ctx.save();
        ctx.translate((i + 0.5) * 600, 805);
        ctx.scale(1, 0.2);
        const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 265);
        g.addColorStop(0, "#04080af5");
        g.addColorStop(0.64, "#0204089f");
        g.addColorStop(1, "#02040800");
        ctx.fillStyle = g;
        ctx.fillRect(-270, -270, 540, 540);
        ctx.restore();
      }
      const bg = new T.CanvasTexture(canvas);
      bg.colorSpace = T.SRGBColorSpace;
      world.background = bg;
      const assets = await Promise.all(roles.map((n) => new GLTFLoader().loadAsync(n + ".glb")));
      assets.forEach(({ scene, animations }, i) => {
        if (animations.length !== 6) throw Error("Missing action");
        const root = new T.Group();
        root.add(scene);
        const mixer = new T.AnimationMixer(scene);
        mixer.clipAction(animations.find((a) => a.name === "Idle")).play();
        mixer.update([1.4, 0.6, 1.6, 0][i]);
        root.position.x = (i - 1.5) * 1.88;
        root.rotation.y = [-0.68, 0.6, -0.56, -0.33][i];
        const base = new T.Mesh(
          new T.CylinderGeometry(0.54, 0.588, 0.104, 64),
          new T.MeshStandardMaterial({ color: 0x242329, metalness: 0.35, roughness: 0.45 }),
        );
        base.position.y = -0.048;
        const brass = new T.Mesh(
          new T.CylinderGeometry(0.579, 0.59, 0.015, 64),
          new T.MeshStandardMaterial({ color: 0xb88448, metalness: 0.62, roughness: 0.36 }),
        );
        brass.position.y = -0.084;
        root.add(base, brass);
        world.add(root);
      });
      const height = (7.52 * 930) / 2400;
      const camera = new T.OrthographicCamera(-3.76, 3.76, height * 0.5, -height * 0.5, 0.1, 60);
      camera.position.set(0, 3, 12);
      camera.lookAt(0, 1, 0);
      renderer.render(world, camera);
      return renderer.domElement.toDataURL("image/png");
    }, roles);
    fs.writeFileSync(
      path.resolve(process.argv[2] || "encounter/miniatures.png"),
      Buffer.from(data.split(",")[1], "base64"),
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
