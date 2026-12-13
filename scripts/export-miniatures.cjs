/**
 * From the repository root, run node scripts/export-miniatures.cjs.
 * Requires the same esbuild and Playwright setup as the offline encounter.
 * Set KHNUM_BROWSER to use an existing Chromium executable.
 * No network assets. Validate every animation before replacing any output.
 */
const { chromium } = require("playwright");
const { build } = require("esbuild");
const { mkdir, readFile, writeFile } = require("node:fs/promises");
const { resolve } = require("node:path");

async function exportOne(role) {
  const { T, GLTFLoader, GLTFExporter, clone, dress, rig } = window.khnumExport;
  const scene = clone(rig.scene);
  dress(scene, role);
  const expected = ["Idle", "Walk", "Attack_Chop", "Shoot", "Hit", "Death"];
  const requireTrue = (ok, reason) => {
    if (!ok) throw new Error(role + " — " + reason);
  };
  const meshes = (object) => {
    const result = [];
    object.traverse((o) => {
      if (o.isMesh) result.push(o);
    });
    return result;
  };

  // Map colors are generated in linear space. glTF reads color PNGs as sRGB.
  // Roughness stays linear and shares its texture with constant metalness.
  const colorMaps = new Map(),
    surfaceMaps = new Map();
  function texture(source, surface) {
    const table = surface ? surfaceMaps : colorMaps;
    if (table.has(source)) return table.get(source);
    const { width, height, data } = source.image;
    const pixels = new Uint8Array(data);
    for (let i = 0; i < pixels.length; i += 4) {
      if (surface) {
        pixels[i] = pixels[i + 2] = 255;
      } else {
        for (let c = i; c < i + 3; c++) {
          const x = data[c] / 255;
          pixels[c] = Math.round(255 * (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055));
        }
      }
    }
    const result = new T.DataTexture(pixels, width, height);
    result.colorSpace = surface ? T.NoColorSpace : T.SRGBColorSpace;
    result.wrapS = result.wrapT = T.RepeatWrapping;
    result.magFilter = T.LinearFilter;
    result.minFilter = T.LinearMipmapLinearFilter;
    result.generateMipmaps = true;
    result.needsUpdate = true;
    table.set(source, result);
    return result;
  }

  let layer = 0;
  for (const mesh of meshes(scene)) {
    if (!mesh.userData.khnumSuit) {
      mesh.removeFromParent();
      continue;
    }
    const finish = ["plate", "trim", "cloth", "light"][layer++];
    mesh.name = role + "_" + finish;
    const material = (mesh.material = mesh.material.clone());
    material.name = finish;
    if (material.map) material.map = texture(material.map, false);
    if (material.roughnessMap) {
      material.metalnessMap = material.roughnessMap = texture(material.roughnessMap, true);
    }
    // Include only color values legal in glTF by clamping highlights.
    const color = mesh.geometry.getAttribute("color");
    for (let i = 0; i < color.array.length; i++) color.array[i] = Math.max(0, Math.min(1, color.array[i]));
  }
  requireTrue(layer === 4, "Expected four dressed surfaces");
  scene.updateMatrixWorld(true);
  // The original Bandit's framing clips the ranger's fall and the guard's reach.
  // At 50 degrees pitch, bound every possible yaw analytically at each key.
  // Keep four percent of the atlas cell free along all four sides.
  const box = new T.Box3().setFromObject(scene);
  const height = box.max.y - Math.min(0, box.min.y);
  const pitch = (50 * Math.PI) / 180,
    cos = Math.cos(pitch),
    sin = Math.sin(pitch);
  const position = new T.Vector3(),
    skin = meshes(scene);
  const motion = new T.AnimationMixer(scene);
  let lo = 0,
    hi = 0,
    wide = 0,
    sampleCount = 0;
  for (const clip of rig.animations) {
    motion.stopAllAction();
    const action = motion.clipAction(clip).reset().setLoop(T.LoopOnce, 1);
    action.clampWhenFinished = true;
    action.play();
    const times = [...new Set(clip.tracks.flatMap((track) => Array.from(track.times)))].sort((a, b) => a - b);
    for (const t of times) {
      motion.setTime(t);
      scene.updateMatrixWorld(true);
      for (const mesh of skin) {
        for (let i = 0; i < mesh.geometry.attributes.position.count; i++) {
          mesh.getVertexPosition(i, position).applyMatrix4(mesh.matrixWorld);
          const { x, y, z } = position;
          const radius = Math.sqrt(x * x + z * z);
          lo = Math.min(lo, cos * y - sin * radius);
          hi = Math.max(hi, cos * y + sin * radius);
          wide = Math.max(wide, radius);
        }
      }
      sampleCount++;
    }
  }
  motion.stopAllAction();
  motion.uncacheRoot(scene);
  scene.updateMatrixWorld(true);
  const safeScale = height * 2.6 * Math.min(0.32 / -lo, 0.6 / hi, 0.46 / wide);
  const heightSquares = Math.floor(Math.min(1.45, safeScale) * 100) / 100;
  requireTrue(Number.isFinite(heightSquares) && heightSquares >= 1.1, "Unexpected miniature bounds");
  scene.getObjectByName("Rig").userData.heightSquares = heightSquares;
  const binary = await new GLTFExporter().parseAsync(scene, {
    binary: true,
    animations: rig.animations,
    trs: true,
    onlyVisible: true,
  });
  const restored = await new GLTFLoader().parseAsync(binary, "");
  const surfaces = meshes(restored.scene);
  requireTrue(surfaces.length === 4, "Unexpected surface count");
  requireTrue(
    restored.scene.getObjectByName("Rig")?.userData.heightSquares === heightSquares,
    "Missing miniature scale",
  );
  const names = new Set();
  let triangles = 0;
  for (const m of surfaces) {
    requireTrue(m.isSkinnedMesh && m.skeleton.bones.length === 58, "Rig mismatch");
    requireTrue(m.name.startsWith(role + "_") && m.visible, "Wrong geometry");
    const a = m.geometry.attributes;
    requireTrue(a.uv && a.color && a.normal && a.skinIndex && a.skinWeight, "Missing vertex channel");
    if (m.material.name !== "light")
      requireTrue(m.material.map?.image?.width === 256, "Missing fabric or metal grain");
    names.add(m.material.name);
    triangles += m.geometry.index.count / 3;
  }
  requireTrue(names.size === 4, "Lost a material");
  requireTrue(restored.animations.length === expected.length, "Missing clips");
  // Compare skinned vertex samples at two times in each reloaded animation
  // against the procedural model, and prove each clip actually moves it.
  const mixers = [new T.AnimationMixer(scene), new T.AnimationMixer(restored.scene)];
  const a = new T.Vector3(),
    b = new T.Vector3();
  let maxError = 0;
  for (const name of expected) {
    const clips = [rig, restored].map((asset) => asset.animations.find((c) => c.name === name));
    requireTrue(
      clips.every(Boolean) && clips[0].tracks.length === clips[1].tracks.length,
      "Track loss in " + name,
    );
    mixers.forEach((m, i) => {
      m.stopAllAction();
      m.clipAction(clips[i]).reset().play();
    });
    const samples = [];
    let peak = 0;
    for (const phase of [0, 0.29, 0.64]) {
      for (const m of mixers) {
        m.setTime(phase * clips[0].duration);
        m.getRoot().updateMatrixWorld(true);
      }
      let k = 0;
      for (const mesh of surfaces) {
        const original = scene.getObjectByName(mesh.name);
        for (let i = 0; i < mesh.geometry.attributes.position.count; i += 31) {
          original.getVertexPosition(i, a);
          mesh.getVertexPosition(i, b);
          maxError = Math.max(maxError, a.distanceTo(b));
          if (phase === 0) samples.push(b.clone());
          else peak = Math.max(peak, b.distanceTo(samples[k]));
          k++;
        }
      }
    }
    requireTrue(peak > 1e-4, "Static or invalid clip " + name);
  }
  requireTrue(maxError < 1e-4, "Rig round-trip error " + maxError);
  const bytes = new Uint8Array(binary);
  let text = "";
  for (let i = 0; i < bytes.length; i += 16384) text += String.fromCharCode(...bytes.subarray(i, i + 16384));
  return {
    role,
    data: btoa(text),
    size: bytes.length,
    triangles,
    heightSquares,
    sampleCount,
    maxError,
    animations: expected.length,
  };
}

async function main() {
  const [rig, bundle] = await Promise.all([
    readFile("assets/figures/Bandit.table.glb"),
    build({
      stdin: {
        resolveDir: process.cwd(),
        contents: `
          import * as T from 'three'
          import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js'
          import {GLTFExporter} from 'three/examples/jsm/exporters/GLTFExporter.js'
          import {clone} from 'three/examples/jsm/utils/SkeletonUtils.js'
          import {dress} from './src/encounter/miniatures.ts'
          window.khnumExport={T,GLTFLoader,GLTFExporter,clone,dress}
        `,
      },
      platform: "browser",
      format: "iife",
      bundle: true,
      write: false,
    }),
  ]);
  const browser = await chromium.launch({ executablePath: process.env.KHNUM_BROWSER || undefined });
  try {
    const page = await browser.newPage();
    page.on("pageerror", console.error);
    page.on("console", (msg) => {
      if (msg.type() === "error") console.error(msg.text());
    });
    await page.addScriptTag({ content: bundle.outputFiles[0].text });
    await page.evaluate(async (base64) => {
      const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
      const api = window.khnumExport;
      api.rig = await new api.GLTFLoader().parseAsync(bytes.buffer, "");
    }, rig.toString("base64"));
    const files = [];
    for (const role of ["knight", "ranger", "guard", "warden"]) {
      const { data, ...stats } = await page.evaluate(exportOne, role);
      files.push({ role, bytes: Buffer.from(data, "base64") });
      console.log(JSON.stringify(stats));
    }
    await mkdir("encounter", { recursive: true });
    await Promise.all(files.map(({ role, bytes }) => writeFile(resolve("encounter", role + ".glb"), bytes)));
  } finally {
    await browser.close();
  }
}
main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
