/**
 * Stand-alone test page. PixiJS 7 plays the part of Foundry's 2D canvas, and a scripted skirmish
 * feeds PF2e-shaped data through the same reader, event stream and figures the module uses.
 * Open normally to watch in real time, or with ?manual for stepped, repeatable runs (see check.mjs).
 */
import { EventStream, type GameEvent, type Outcome, type AttackKind } from "../../src/core/events";
import { KAYKIT_CLIPS } from "../../src/figures/clips";
import { Figure } from "../../src/figures/figure";
import { FigureLibrary } from "../../src/figures/library";
import { FigureSheet } from "../../src/figures/sheet";
import { readChatMessage, readHpChange } from "../../src/systems/pf2e";

declare const PIXI: any;

const manual = new URLSearchParams(location.search).has("manual");
const dpr = Math.min(2, window.devicePixelRatio || 1);
const GRID = 100;
const COLS = 16;
const ROWS = 9;
const SPEED = 6; // grid squares per second: Foundry's default token movement speed

const app = new PIXI.Application({
  view: document.getElementById("board"),
  width: COLS * GRID,
  height: ROWS * GRID,
  backgroundColor: 0x2c3320,
  antialias: true,
  autoStart: false,
  resolution: dpr,
  autoDensity: true,
});

// ---- a plain drawn battlemap: grass, a dirt yard, a palisade with a gate ----
function tint(x: number, y: number, a: number, b: number): number {
  const n = ((Math.sin(x * 127.1 + y * 311.7) * 43758.5453) % 1 + 1) % 1;
  const mix = (ca: number, cb: number) => Math.round(ca + (cb - ca) * n);
  return (mix(a >> 16, b >> 16) << 16) | (mix((a >> 8) & 255, (b >> 8) & 255) << 8) | mix(a & 255, b & 255);
}
const map = new PIXI.Graphics();
for (let y = 0; y < ROWS; y++)
  for (let x = 0; x < COLS; x++) {
    const yard = x >= 5 && x <= 13 && y >= 1 && y <= 7;
    map.beginFill(yard ? tint(x, y, 0x6b5a41, 0x7a684c) : tint(x, y, 0x3f5229, 0x4b5f31)).drawRect(x * GRID, y * GRID, GRID, GRID).endFill();
  }
map.lineStyle(1, 0x000000, 0.16);
for (let x = 0; x <= COLS; x++) map.moveTo(x * GRID, 0).lineTo(x * GRID, ROWS * GRID);
for (let y = 0; y <= ROWS; y++) map.moveTo(0, y * GRID).lineTo(COLS * GRID, y * GRID);
map.lineStyle(14, 0x3a2a1a, 1);
map.moveTo(5 * GRID, 1 * GRID).lineTo(14 * GRID, 1 * GRID).lineTo(14 * GRID, 8 * GRID).lineTo(5 * GRID, 8 * GRID).lineTo(5 * GRID, 5.6 * GRID);
map.moveTo(5 * GRID, 1 * GRID).lineTo(5 * GRID, 3.4 * GRID);
app.stage.addChild(map);

const tokenLayer = new PIXI.Container();
tokenLayer.sortableChildren = true;
app.stage.addChild(tokenLayer);

// ---- figures ----
const sheet = new FigureSheet({ cellPx: 256 * dpr, cols: 4, rows: 4, pitchDeg: 45 });
const base = PIXI.BaseTexture.from(sheet.canvas);
const library = new FigureLibrary();
const events = new EventStream();

interface Piece {
  id: string;
  name: string;
  figure: Figure;
  sprite: any;
  label: any;
  hp: number;
  down: boolean;
  path: { x: number; y: number }[];
  moving: boolean;
}
const pieces = new Map<string, Piece>();

const off = (...names: string[]) => Object.fromEntries(names.map((n) => [n, false]));
const CAST: { id: string; name: string; model: string; parts: Record<string, boolean>; at: [number, number]; face: number; hp: number }[] = [
  { id: "fighter", name: "Fighter", model: "Knight", parts: off("1H_Sword_Offhand", "Badge_Shield", "Rectangle_Shield", "Spike_Shield", "2H_Sword"), at: [2, 4], face: Math.PI / 2, hp: 24 },
  { id: "barbarian", name: "Barbarian", model: "Barbarian", parts: off("1H_Axe_Offhand", "Barbarian_Round_Shield", "1H_Axe", "Mug"), at: [2, 5], face: Math.PI / 2, hp: 28 },
  { id: "rogue", name: "Rogue", model: "Rogue", parts: off("1H_Crossbow", "2H_Crossbow", "Throwable"), at: [1, 3], face: Math.PI / 2, hp: 18 },
  { id: "wizard", name: "Wizard", model: "Mage", parts: off("Spellbook", "Spellbook_open", "1H_Wand"), at: [1, 6], face: Math.PI / 2, hp: 14 },
  { id: "kressle", name: "Kressle", model: "Barbarian", parts: off("2H_Axe", "Barbarian_Round_Shield", "Mug", "Barbarian_Hat"), at: [10, 4], face: -Math.PI / 2, hp: 20 },
  { id: "happs", name: "Happs Bydon", model: "Rogue", parts: off("Knife", "Knife_Offhand", "1H_Crossbow", "Throwable"), at: [12, 2], face: -Math.PI / 2, hp: 15 },
  { id: "bandit1", name: "Thorn River Bandit", model: "Rogue_Hooded", parts: off("Knife_Offhand", "1H_Crossbow", "2H_Crossbow", "Throwable"), at: [7, 4], face: -Math.PI / 2, hp: 8 },
  { id: "bandit2", name: "Thorn River Bandit", model: "Rogue_Hooded", parts: off("Knife_Offhand", "1H_Crossbow", "2H_Crossbow", "Throwable"), at: [8, 6], face: -Math.PI / 2, hp: 8 },
  { id: "bandit3", name: "Thorn River Bandit", model: "Rogue_Hooded", parts: off("Knife_Offhand", "Knife", "2H_Crossbow", "Throwable"), at: [11, 6], face: -Math.PI / 2, hp: 8 },
  { id: "bandit4", name: "Thorn River Bandit", model: "Rogue_Hooded", parts: off("Knife_Offhand", "1H_Crossbow", "2H_Crossbow", "Throwable"), at: [9, 2], face: -Math.PI / 2, hp: 8 },
  { id: "skeleton1", name: "Skeletal Guard", model: "Skeleton_Warrior", parts: {}, at: [12, 5], face: -Math.PI / 2, hp: 12 },
  { id: "skeleton2", name: "Skeletal Mage", model: "Skeleton_Mage", parts: {}, at: [13, 7], face: -Math.PI / 2, hp: 10 },
];

const centre = (sx: number, sy: number) => ({ x: (sx + 0.5) * GRID, y: (sy + 0.5) * GRID });

async function build(): Promise<void> {
  const templates = await Promise.all(CAST.map((c) => library.load(`./models/${c.model}.glb`)));
  CAST.forEach((c, i) => {
    const figure = new Figure(c.id, templates[i], { clipTable: KAYKIT_CLIPS, parts: c.parts, seed: i * 7 });
    figure.snapFacing(c.face);
    if (!sheet.add(figure)) throw new Error("sheet full");
    const r = sheet.rect(figure);
    const sprite = new PIXI.Sprite(new PIXI.Texture(base, new PIXI.Rectangle(r.x, r.y, r.width, r.height)));
    sprite.anchor.set(0.5, sheet.footY);
    sprite.width = sprite.height = sheet.cellSquares * GRID;
    const p = centre(...c.at);
    sprite.position.set(p.x, p.y);
    sprite.zIndex = p.y;
    const label = new PIXI.Text(c.name, { fontFamily: "system-ui, sans-serif", fontSize: 15, fill: 0xffffff, stroke: 0x000000, strokeThickness: 4 });
    label.anchor.set(0.5, 0);
    label.position.set(p.x, p.y + 30);
    label.zIndex = 100000;
    tokenLayer.addChild(sprite, label);
    pieces.set(c.id, { id: c.id, name: c.name, figure, sprite, label, hp: c.hp, down: false, path: [], moving: false });
  });
  stats.models = [...new Set(templates)].map((t) => ({ file: t.url.split("/").pop(), triangles: t.triangles, bones: t.bones, clips: t.clips.size }));
}

// ---- the same wiring the Foundry binding uses: events in, poses and facing out ----
events.on((event: GameEvent) => {
  const piece = pieces.get(event.tokenId);
  if (!piece) return;
  if (event.type === "attacked") {
    const target = event.targetTokenId ? pieces.get(event.targetTokenId) : undefined;
    if (target) piece.figure.facing = Math.atan2(target.sprite.x - piece.sprite.x, target.sprite.y - piece.sprite.y);
    piece.figure.input({ type: "attacked", kind: event.kind });
  } else if (event.type !== "healed") {
    piece.figure.input({ type: event.type });
  }
  stats.events[event.type] = (stats.events[event.type] ?? 0) + 1;
});

// ---- scripted table actions, expressed as the data PF2e would produce ----
function strike(attacker: string, target: string, outcome: Outcome, kind: AttackKind, damage = 0): void {
  const options = kind === "ranged" ? ["item:ranged"] : kind === "unarmed" ? ["item:melee", "item:category:unarmed"] : ["item:melee"];
  const domains = kind === "spell" ? ["spell-attack-roll"] : ["attack-roll", "strike-attack-roll"];
  const message = { speaker: { token: attacker }, flags: { pf2e: { context: { type: "attack-roll", token: attacker, outcome, options, domains, target: { token: `Scene.harness.Token.${target}` } } } } };
  for (const event of readChatMessage(message)) events.emit(event);
  if (damage > 0) after(0.45, () => hurt(target, damage));
}
function hurt(target: string, damage: number): void {
  const piece = pieces.get(target)!;
  piece.hp = Math.max(0, piece.hp - damage);
  for (const event of readHpChange(target, damage, piece.hp, piece.down)) {
    if (event.type === "downed") piece.down = true;
    events.emit(event);
  }
}
function castSpell(caster: string): void {
  for (const event of readChatMessage({ speaker: { token: caster }, flags: { pf2e: { context: { type: "spell-cast" } } } })) events.emit(event);
}
function move(id: string, ...squares: [number, number][]): void {
  pieces.get(id)!.path.push(...squares.map((s) => centre(...s)));
}

let clock = 0;
const timeline: { at: number; run: () => void }[] = [];
const at = (seconds: number, run: () => void) => timeline.push({ at: seconds, run });
const after = (seconds: number, run: () => void) => timeline.push({ at: clock + seconds, run });

at(0.6, () => move("fighter", [3, 4], [6, 4]));
at(0.7, () => move("barbarian", [3, 5], [7, 5], [7, 6]));
at(1.6, () => strike("fighter", "bandit1", "success", "melee", 5));
at(1.9, () => strike("barbarian", "bandit2", "criticalSuccess", "melee", 11));
at(2.6, () => strike("bandit1", "fighter", "failure", "melee"));
at(3.0, () => castSpell("wizard"));
at(3.9, () => strike("wizard", "kressle", "success", "spell", 7));
at(4.3, () => strike("happs", "rogue", "success", "ranged", 6));
at(4.9, () => move("kressle", [8, 4], [7, 3]));
at(5.0, () => move("rogue", [3, 3], [6, 3]));
at(5.9, () => strike("kressle", "fighter", "success", "melee", 8));
at(6.2, () => strike("fighter", "bandit1", "criticalSuccess", "melee", 9));
at(6.6, () => strike("rogue", "kressle", "success", "melee", 6));
at(7.0, () => strike("skeleton2", "wizard", "failure", "spell"));
at(7.4, () => move("skeleton1", [9, 5], [8, 5]));
at(8.2, () => strike("skeleton1", "barbarian", "success", "melee", 4));

// ---- frame loop ----
const stats: any = { frames: 0, cellsDrawn: 0, maxCellsInAFrame: 0, uploads: 0, events: {}, windows: {} as Record<string, unknown>, models: [] };

function step(dt: number, present = true): void {
  clock += dt;
  timeline.sort((a, b) => a.at - b.at);
  while (timeline.length && timeline[0].at <= clock) timeline.shift()!.run();

  for (const piece of pieces.values()) {
    const next = piece.path[0];
    let moved = false;
    if (next) {
      const dx = next.x - piece.sprite.x;
      const dy = next.y - piece.sprite.y;
      const distance = Math.hypot(dx, dy);
      const travel = SPEED * GRID * dt;
      if (distance <= travel) {
        piece.sprite.position.set(next.x, next.y);
        piece.path.shift();
      } else {
        piece.sprite.position.set(piece.sprite.x + (dx / distance) * travel, piece.sprite.y + (dy / distance) * travel);
      }
      if (distance > 0.01) piece.figure.facing = Math.atan2(dx, dy);
      moved = true;
      piece.sprite.zIndex = piece.sprite.y;
      piece.label.position.set(piece.sprite.x, piece.sprite.y + 30);
    }
    if (moved !== piece.moving) {
      piece.moving = moved;
      events.emit({ type: moved ? "moveStarted" : "moveEnded", tokenId: piece.id });
    }
  }

  const drawn = sheet.update(dt);
  if (drawn > 0) {
    base.update();
    stats.uploads++;
  }
  stats.frames++;
  stats.cellsDrawn += drawn;
  stats.maxCellsInAFrame = Math.max(stats.maxCellsInAFrame, drawn);
  // Stepped runs only put the last frame on screen: without a graphics card every upload is slow.
  if (present) app.renderer.render(app.stage);
}

const ready = build().then(() => {
  step(0);
  if (!manual) {
    let last = performance.now();
    const hud = document.getElementById("hud")!;
    const loop = (now: number) => {
      step(Math.min(0.1, (now - last) / 1000));
      last = now;
      hud.textContent = `${pieces.size} figures | cells redrawn this frame: ${sheet.lastDrawn} | t=${clock.toFixed(1)}s`;
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }
});

(window as any).__harness = {
  ready,
  /** Run forward in fixed 60 fps steps. Returns cells redrawn and sheet uploads during this window. */
  advance(seconds: number, label?: string): { drawn: number; uploads: number; frames: number } {
    const before = { drawn: stats.cellsDrawn, uploads: stats.uploads };
    const steps = Math.round(seconds * 60);
    for (let i = 0; i < steps; i++) step(1 / 60, i === steps - 1);
    const result = { drawn: stats.cellsDrawn - before.drawn, uploads: stats.uploads - before.uploads, frames: steps };
    if (label) stats.windows[label] = result;
    return result;
  },
  stats: () => ({ ...stats, clock, figures: pieces.size, sheet: { width: sheet.canvas.width, height: sheet.canvas.height, cellPx: sheet.cellPx, idleRate: sheet.idleRate }, down: [...pieces.values()].filter((p) => p.down).map((p) => p.id) }),
};
