/**
 * How do figures of different proportions read at real token size, from different camera angles?
 * Rows: a cartoon figure, a lifelike figure, and the same lifelike figure pushed to "heroic scale"
 * (larger head, hands and feet, as tabletop miniatures are sculpted). Columns: camera angle.
 * The lifelike model is a test asset from the three.js examples and must not be shipped.
 */
import { Figure } from "../../src/figures/figure";
import { FigureLibrary } from "../../src/figures/library";
import { FigureSheet } from "../../src/figures/sheet";

declare const PIXI: any;

const dpr = Math.min(2, window.devicePixelRatio || 1);
const GRID = 100;
const PITCHES = [60, 45, 30, 20];
const ROWS = ["Cartoon stand-in", "Lifelike proportions", "Lifelike, heroic scale", "Heroic scale, 1.3× size"];
const LEFT = 250;
const TOP = 70;
const STEP_X = 200;
const STEP_Y = 210;
const ZOOM_X = LEFT + PITCHES.length * STEP_X + 40;
const W = ZOOM_X + 470;
const H = TOP + ROWS.length * STEP_Y + 30;

const app = new PIXI.Application({ view: document.getElementById("board"), width: W, height: H, backgroundColor: 0x1b1815, antialias: true, autoStart: false, resolution: dpr, autoDensity: true });

const floor = new PIXI.Graphics();
for (let y = 0; y * GRID < H; y++)
  for (let x = 0; x * GRID < W; x++) {
    const n = ((Math.sin(x * 127.1 + y * 311.7) * 43758.5453) % 1 + 1) % 1;
    const v = Math.round(92 + n * 16);
    floor.beginFill((v << 16) | ((v - 8) << 8) | (v - 20)).drawRect(x * GRID, y * GRID, GRID, GRID).endFill();
  }
floor.lineStyle(1, 0x000000, 0.2);
for (let x = 0; x * GRID <= W; x++) floor.moveTo(x * GRID, 0).lineTo(x * GRID, H);
for (let y = 0; y * GRID <= H; y++) floor.moveTo(0, y * GRID).lineTo(W, y * GRID);
app.stage.addChild(floor);

const text = (value: string, x: number, y: number, size = 16, anchorX = 0.5) => {
  const t = new PIXI.Text(value, { fontFamily: "system-ui, sans-serif", fontSize: size, fill: 0xffffff, stroke: 0x000000, strokeThickness: 4 });
  t.anchor.set(anchorX, 0.5);
  t.position.set(x, y);
  app.stage.addChild(t);
};

function heroic(figure: Figure): void {
  // Emulates how miniatures are sculpted: bigger head, hands and feet so they read from a distance.
  figure.root.traverse((node: any) => {
    if (!node.isBone) return;
    if (/Head$/.test(node.name)) node.scale.setScalar(1.45);
    if (/(Left|Right)Hand$/.test(node.name)) node.scale.setScalar(1.5);
    if (/(Left|Right)Foot$/.test(node.name)) node.scale.setScalar(1.3);
    if (/Spine2$/.test(node.name)) node.scale.set(1.15, 1, 1.15);
  });
}

const library = new FigureLibrary();
const result: any = { models: [] };

const ready = (async () => {
  const [cartoon, lifelike] = await Promise.all([library.load("./models/Rogue_Hooded.glb"), library.load("./models/Soldier.glb")]);
  result.models = [cartoon, lifelike].map((t) => ({ file: t.url.split("/").pop(), triangles: t.triangles, bones: t.bones }));
  // This test model animates bone sizes (all at 1). Drop those tracks so the heroic rows keep their proportions.
  for (const clip of lifelike.clips.values()) clip.tracks = clip.tracks.filter((t) => !t.name.endsWith(".scale"));

  const make = (id: string, row: number, sheet: FigureSheet) => {
    const template = row === 0 ? cartoon : lifelike;
    const figure = new Figure(id, template, row === 0 ? { parts: { Knife_Offhand: false, "1H_Crossbow": false, "2H_Crossbow": false, Throwable: false } } : { heightSquares: row === 3 ? 1.5 : 1.15 });
    if (row >= 2) heroic(figure);
    // The lifelike test model faces the other way along its forward axis; a character standard must fix one.
    figure.snapFacing(row === 0 ? -0.6 : Math.PI - 0.6);
    sheet.add(figure);
    return figure;
  };
  const place = (sheet: FigureSheet, figure: Figure, x: number, y: number, scale = 1) => {
    const base = PIXI.BaseTexture.from(sheet.canvas);
    const r = sheet.rect(figure);
    const sprite = new PIXI.Sprite(new PIXI.Texture(base, new PIXI.Rectangle(r.x, r.y, r.width, r.height)));
    sprite.anchor.set(0.5, sheet.footY);
    sprite.width = sprite.height = sheet.cellSquares * GRID * scale;
    sprite.position.set(x, y);
    app.stage.addChild(sprite);
  };

  PITCHES.forEach((pitch, column) => {
    const sheet = new FigureSheet({ cellPx: 256 * dpr, cols: 2, rows: 2, pitchDeg: pitch });
    const figures = ROWS.map((_, row) => make(`p${pitch}r${row}`, row, sheet));
    for (let i = 0; i < 30; i++) sheet.update(1 / 60);
    figures.forEach((figure, row) => place(sheet, figure, LEFT + column * STEP_X + 100, TOP + row * STEP_Y + 150));
    text(`${pitch}° camera`, LEFT + column * STEP_X + 100, 30);
  });
  ROWS.forEach((row, i) => text(row, 16, TOP + i * STEP_Y + 100, 16, 0));
  text("token size on a 100 px grid", LEFT + 400, H - 14, 13);

  // The same heroic figure seen close, as an "inspect" view would show it.
  const close = new FigureSheet({ cellPx: 1024, cols: 1, rows: 1, pitchDeg: 30 });
  const big = make("close", 3, close);
  for (let i = 0; i < 30; i++) close.update(1 / 60);
  place(close, big, ZOOM_X + 235, TOP + 620, 3.4);
  text("Bottom row, seen close (3.4×)", ZOOM_X + 235, 30);

  app.renderer.render(app.stage);
})();

(window as any).__compare = { ready, result };
