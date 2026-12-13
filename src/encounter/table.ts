// A pre-rendered camera for machines running WebGL on the CPU. Each pose
// was shot from the actual rig. Rotation always returns to the live 3D view.
import type { Role, Pos } from "./rules";
declare const __KHNUM_TABLE__: Record<string, string>;
const source = __KHNUM_TABLE__;
export const available = !!source.table;
type Actor = {
  role: Role;
  angle: number;
  clip?: string;
  phase: number;
  scale: number;
  selected: boolean;
  x: number;
  z: number;
};
const firstRow: Record<Role, number> = { knight: 0, ranger: 4, guard: 8, warden: 12 };
const art = (s: string) => {
  const i = new Image();
  i.src = "data:image/webp;base64," + s;
  return i;
};
export class Table {
  private board = document.createElement("div");
  private view = document.createElement("canvas");
  private ctx = this.view.getContext("2d")!;
  private atlas = art(source.table);
  private ground = [art(source.closed), art(source.open)];
  private spacing = 100;
  private last = "";
  private tileKey = "";
  private figures: { image: HTMLCanvasElement; pose: string; loc: string }[] = [];
  private oldGate?: boolean;
  private relative = 1;
  private backdrop = document.createElement("div");
  private open = false;
  calls = 0;
  constructor() {
    this.board.id = "baked";
    this.board.hidden = true;
    this.board.append(this.backdrop, this.view);
    document.querySelector("#world")!.after(this.board);
  }
  async init() {
    await Promise.all([this.atlas, ...this.ground].map((i) => i.decode()));
  }
  set visible(ok: boolean) {
    this.board.hidden = !ok;
    if (!ok) this.last = "";
  }
  get visible() {
    return !this.board.hidden;
  }
  resize(height: number) {
    this.spacing = innerHeight / height;
    this.relative = Math.min(devicePixelRatio, Math.sqrt(1500000 / (innerWidth * innerHeight)));
    this.view.width = Math.round(innerWidth * this.relative);
    this.view.height = Math.round(innerHeight * this.relative);
    this.ctx.setTransform(this.relative, 0, 0, this.relative, 0, 0);
    this.ctx.imageSmoothingQuality = "medium";
    for (const i of this.ground) {
      i.width = Math.round(this.spacing * 20);
      i.height = Math.round(this.spacing * 11);
    }
    this.oldGate = undefined;
    this.tileKey = "";
    this.last = "";
  }
  draw(
    actors: Actor[],
    open: boolean,
    tiles: Pos[],
    hits: Pos[],
    hover: Pos | undefined,
    project: (p: Pos) => Pos,
    time: number,
  ) {
    this.open = open;
    if (this.oldGate !== this.open) {
      this.backdrop.replaceChildren(this.ground[+open]);
      this.oldGate = open;
    }
    const sprites = actors
      .sort((a, b) => a.z + 0.12 * a.x - b.z - 0.12 * b.x)
      .map((p) => {
        const { x, z } = project(p);
        const col = (Math.round(((p.angle - 0.12) * 4) / Math.PI) + 800) % 8;
        const row =
          firstRow[p.role] +
          (p.clip === "Death"
            ? 3
            : p.clip === "Walk"
              ? 1
              : p.clip === "Shoot" || p.clip === "Attack_Chop"
                ? 2
                : 0);
        const k = this.spacing * p.scale;
        const hit = p.clip === "Hit";
        return {
          x: Math.round(x),
          y: Math.round(z - (p.clip === "Walk" ? Math.abs(Math.sin(time * 9)) * k * 0.055 : 0)),
          k,
          col,
          row,
          hit,
          select: p.selected,
          color: p.selected ? "#ffda87" : p.role === "guard" || p.role === "warden" ? "#e87655" : "#68e1cc",
        };
      });
    const signature = JSON.stringify([sprites, open, tiles, hits, hover]);
    if (signature === this.last) return false;
    this.last = signature;
    const c = this.ctx;
    const nextKey = JSON.stringify([tiles, hits, hover, this.spacing]);
    if (this.tileKey !== nextKey) {
      this.tileKey = nextKey;
      c.clearRect(0, 0, innerWidth, innerHeight);
      this.calls = 0;
      const tile = (p: Pos, focus: boolean) => {
        const d = 0.47;
        c.beginPath();
        for (const [dx, dz] of [
          [-d, -d],
          [d, -d],
          [d, d],
          [-d, d],
        ]) {
          const a = project({ x: p.x + dx, z: p.z + dz });
          c.lineTo(a.x, a.z);
        }
        c.closePath();
        c.fillStyle = focus ? "#ffe5a352" : "#91fff118";
        c.fill();
        c.strokeStyle = focus ? "#ffdb8c" : "#71eee5a8";
        c.lineWidth = focus ? 2 : 1;
        c.stroke();
      };
      for (const p of tiles) tile(p, false);
      for (const p of hits) tile(p, true);
      if (hover) tile(hover, true);
    }
    this.calls = 0;
    while (this.figures.length > sprites.length) this.figures.pop()!.image.remove();
    // Keep each painted pose on its own small layer. An actor moving one pixel
    // should never require clearing or uploading a 1080p transparent surface.
    sprites.forEach(({ x, y, k, col, row, hit, select, color }, i) => {
      let cell = this.figures[i];
      if (!cell) {
        const image = document.createElement("canvas");
        image.width = image.height = 200;
        image.style.cssText = "width:200px;height:200px;position:absolute;left:0;top:0;transform-origin:0 0;";
        this.board.append(image);
        cell = { image, pose: "", loc: "" };
        this.figures.push(cell);
      }
      const pose = [row, col, color, hit].join("/");
      if (pose !== cell.pose) {
        const paint = cell.image.getContext("2d", { willReadFrequently: true })!;
        paint.clearRect(0, 0, 200, 200);
        paint.drawImage(this.atlas, col * 200, row * 200, 200, 200, 0, 0, 200, 200);
        if (row % 4 !== 3) {
          paint.beginPath();
          paint.ellipse(100, 128, 30.6, 23.8, 0, -0.1, Math.PI + 0.1);
          paint.strokeStyle = hit ? "#ffffff" : color;
          paint.lineWidth = select ? 2.4 : 1.6;
          paint.stroke();
        }
        cell.pose = pose;
      }
      const d = k * 2.8;
      const loc = "translate3d(" + (x - 0.5 * d) + "px," + (y - 0.64 * d) + "px,0) scale(" + d / 200 + ")";
      if (loc !== cell.loc) {
        cell.image.style.transform = loc;
        cell.loc = loc;
      }
      this.calls++;
    });
    return true;
  }
}
