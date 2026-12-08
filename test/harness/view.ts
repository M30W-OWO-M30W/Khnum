/**
 * Art review sheet for one figure: large views from four sides, a head-and-shoulders view,
 * and the figure at real token size from eight directions.
 * Query: ?model=Bandit.glb&clip=Idle&t=0.5&hide=Hood,Cloak
 * Also: ?clay for the bare sculpt without textures, ?strips=Idle,Walk for a contact sheet of clips, ?film to step through clips from a script.
 */
import * as THREE from "three";
import { Figure } from "../../src/figures/figure";
import { FigureLibrary } from "../../src/figures/library";
import { FigureSheet, type SheetOptions } from "../../src/figures/sheet";

declare const PIXI: any;

const query = new URLSearchParams(location.search);
const model = query.get("model") ?? "Bandit.glb";
const clip = query.get("clip") ?? "Idle";
const time = Number(query.get("t") ?? 0);
// ?clay shows the bare sculpt in one plain colour, with no textures: what is really modelled and what is only painted on.
const clay = query.has("clay") ? new THREE.MeshStandardMaterial({ color: 0xb9b3a8, roughness: 0.8, metalness: 0 }) : null;
const hidden = Object.fromEntries((query.get("hide") ?? "").split(",").filter(Boolean).map((name) => [name, false]));
const dpr = Math.min(2, window.devicePixelRatio || 1);
const GRID = 100;
const W = 1700;
const H = 1000;

const app = new PIXI.Application({ view: document.getElementById("board"), width: W, height: H, backgroundColor: 0x2a2622, antialias: true, autoStart: false, resolution: dpr, autoDensity: true });
const floor = new PIXI.Graphics();
for (let y = 0; y * GRID < 260; y++)
  for (let x = 0; x * GRID < W; x++) {
    const n = ((Math.sin(x * 127.1 + y * 311.7) * 43758.5453) % 1 + 1) % 1;
    const v = Math.round(96 + n * 14);
    floor.beginFill((v << 16) | ((v - 8) << 8) | (v - 20)).drawRect(x * GRID, H - 260 + y * GRID, GRID, GRID).endFill();
  }
app.stage.addChild(floor);
const label = (value: string, x: number, y: number) => {
  const t = new PIXI.Text(value, { fontFamily: "system-ui, sans-serif", fontSize: 14, fill: 0xd8d2c4 });
  t.anchor.set(0.5, 0);
  t.position.set(x, y);
  app.stage.addChild(t);
};

const library = new FigureLibrary();
const result: any = {};

/** One row per clip, eight moments of each: the quickest way to judge an animation without playing it. */
function strips(template: Awaited<ReturnType<FigureLibrary["load"]>>) {
  const wanted = (query.get("strips") ?? "").split(",").filter((name) => template.clips.has(name));
  const names = wanted.length ? wanted : [...template.clips.keys()];
  const frames = Number(query.get("frames") ?? 8);
  const cell = Math.floor(Math.min(W / frames, H / names.length));
  const sheet = new FigureSheet({ cols: frames, rows: names.length, cellPx: cell * dpr, pitchDeg: Number(query.get("pitch") ?? 22), cellSquares: Number(query.get("span") ?? 2.5), footY: 0.74 });
  const facing = Number(query.get("facing") ?? 0.6);
  names.forEach((name, row) => {
    const duration = template.clips.get(name)!.duration;
    for (let i = 0; i < frames; i++) {
      const figure = new Figure(`s${row}_${i}`, template, {});
      figure.snapFacing(facing);
      sheet.add(figure);
      figure.preview(name, (duration * i) / (frames - 1));
    }
    label(`${name}  (${duration.toFixed(2)} s)`, 110, 6 + row * cell);
  });
  sheet.update(0);
  const sprite = new PIXI.Sprite(new PIXI.Texture(PIXI.BaseTexture.from(sheet.canvas)));
  sprite.width = frames * cell;
  sprite.height = names.length * cell;
  app.stage.addChildAt(sprite, 1);
  floor.visible = false;
  app.renderer.render(app.stage);
}

/**
 * The figure held on screen from two cameras. `frame(clip, seconds)` poses it and redraws,
 * so a script can step through the clips and record them. Query: ?film
 */
function film(template: Awaited<ReturnType<FigureLibrary["load"]>>) {
  floor.visible = false;
  const size = 820;
  const views = [
    { title: "eye level", facing: 0.6, options: { pitchDeg: 14, cellSquares: 2.5, footY: 0.8 } },
    { title: "table angle", facing: -0.5, options: { pitchDeg: 42, cellSquares: 2.5, footY: 0.7 } },
  ].map((view, i) => {
    const sheet = new FigureSheet({ cols: 1, rows: 1, cellPx: size * dpr, ...view.options });
    const figure = new Figure(`film${i}`, template, {});
    figure.snapFacing(view.facing);
    sheet.add(figure);
    const texture = PIXI.BaseTexture.from(sheet.canvas);
    const sprite = new PIXI.Sprite(new PIXI.Texture(texture));
    sprite.width = sprite.height = size;
    sprite.position.set(20 + i * (size + 20), 70);
    app.stage.addChild(sprite);
    label(view.title, 20 + i * (size + 20) + size / 2, 880);
    return { sheet, figure, texture };
  });
  const caption = new PIXI.Text("", { fontFamily: "system-ui, sans-serif", fontSize: 30, fill: 0xe8e0cf });
  caption.position.set(32, 20);
  app.stage.addChild(caption);
  result.frame = (name: string, seconds: number, text?: string) => {
    for (const view of views) {
      view.figure.preview(name, seconds);
      view.sheet.update(0);
      view.texture.update();
    }
    caption.text = text ?? name;
    app.renderer.render(app.stage);
  };
  result.frame(clip, time);
}

const ready = (async () => {
  const template = await library.load(`./models/${model}`);
  result.model = { file: model, triangles: template.triangles, bones: template.bones, clips: [...template.clips.keys()] };
  if (query.has("strips")) return strips(template);
  if (query.has("film")) return film(template);
  let count = 0;
  // Close views use one fixed size so their framing suits any figure; the token row uses the model's own.
  const shot = (options: SheetOptions, facing: number, x: number, y: number, sizePx: number, heightSquares: number | null = 1.15) => {
    const sheet = new FigureSheet({ cols: 1, rows: 1, ...options });
    const figure = new Figure(`v${count++}`, template, { parts: hidden, heightSquares: heightSquares ?? undefined });
    if (clay) figure.root.traverse((node: any) => { if (node.isMesh) node.material = clay; });
    figure.snapFacing(facing);
    sheet.add(figure);
    figure.preview(clip, time);
    sheet.update(0);
    // Copy the picture out and release the sheet: a page may only hold a few WebGL contexts.
    const copy = document.createElement("canvas");
    copy.width = sheet.canvas.width;
    copy.height = sheet.canvas.height;
    copy.getContext("2d")!.drawImage(sheet.canvas, 0, 0);
    sheet.dispose();
    const sprite = new PIXI.Sprite(new PIXI.Texture(PIXI.BaseTexture.from(copy)));
    sprite.anchor.set(0.5, 0);
    sprite.width = sprite.height = sizePx;
    sprite.position.set(x, y);
    app.stage.addChild(sprite);
  };

  // four large views, camera almost level, framed tightly on the whole figure
  const big = { cellPx: 1024, pitchDeg: 12, cellSquares: 1.75, footY: 0.86 };
  [["front", 0], ["three-quarter", 0.75], ["side", Math.PI / 2], ["back", Math.PI]].forEach(([name, facing], i) => {
    shot(big, facing as number, 190 + i * 340, 20, 440);
    label(name as string, 190 + i * 340, 470);
  });
  // head and shoulders
  shot({ cellPx: 1024, pitchDeg: 8, cellSquares: 0.62, footY: 2.0 }, 0.45, 1500, 20, 380);
  label("head and shoulders", 1500, 410);
  shot({ cellPx: 1024, pitchDeg: 6, cellSquares: 0.36, footY: 3.22 }, 0.3, 250, 500, 240);
  label("face", 250, 745);
  shot({ cellPx: 1024, pitchDeg: 10, cellSquares: 0.7, footY: 1.22 }, 0.5, 620, 500, 240);
  label("waist and gear", 620, 745);
  shot({ cellPx: 1024, pitchDeg: 14, cellSquares: 0.7, footY: 0.86 }, 0.5, 990, 500, 240);
  label("legs and boots", 990, 745);
  // from above, as on the table, larger than life
  shot({ cellPx: 1024, pitchDeg: 40, cellSquares: 1.9, footY: 0.8 }, -0.5, 1500, 440, 300);
  label("table angle, close", 1500, 722);
  // real token size, eight directions, 40 degree camera
  for (let i = 0; i < 8; i++) {
    shot({ cellPx: 256 * dpr, pitchDeg: 40 }, (i / 8) * Math.PI * 2, 130 + i * 150, H - 250, 2.6 * GRID, null);
  }
  label("real token size on a 100 px grid, eight directions", 660, H - 24);
  app.renderer.render(app.stage);
})();

(window as any).__view = { ready, result };
