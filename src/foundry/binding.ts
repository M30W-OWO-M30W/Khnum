/**
 * Scene-local rendering, including native fallback. Never change the document,
 * Foundry hit area, visibility mask, depth sorting, shader or game state.
 */
import { FLAGS, MODULE_ID } from "../core/constants";
import type { EventStream, GameEvent } from "../core/events";
import { Figure } from "../figures/figure";
import { FigureLibrary } from "../figures/library";
import { FigureSheet } from "../figures/sheet";
import { readDownState, readHpChange } from "../systems/pf2e";
import { eligible, healthVisible, inView, modelPath, observable } from "./access";

interface Assignment {
  token: any;
  mesh: any;
  url: string;
  parts?: Record<string, boolean>;
  key: string;
}
interface Bound extends Assignment {
  figure: Figure;
  texture: any;
  original?: ReturnType<typeof snapshot>;
  x: number;
  y: number;
  moving: boolean;
  rotation: number;
  away: number;
  down: boolean;
}

function snapshot(mesh: any) {
  return { texture: mesh.texture, width: mesh.width, height: mesh.height,
    anchorX: mesh.anchor.x, anchorY: mesh.anchor.y, rotation: mesh.rotation };
}

export interface BindingOptions {
  fallbackModel?: string;
  idleRate?: number;
  quality?: "light" | "balanced" | "high";
  onFailure?: () => void;
}

const profiles = {
  light: { cellPx: 128, cols: 4, rows: 4 },
  balanced: { cellPx: 192, cols: 6, rows: 6 },
  high: { cellPx: 256, cols: 8, rows: 8 },
};

export class TokenBinding {
  readonly sheet: FigureSheet;
  private base: any;
  private library = new FigureLibrary();
  private bound = new Map<string, Bound>();
  private pending = new Map<string, Assignment>();
  private failed = new Map<string, number>();
  private unsubscribe: () => void;
  private disposed = false;
  private elapsed = 0;
  private scan = 0;
  private inFlight = 0;
  private scene = canvas.scene;

  constructor(private events: EventStream, private options: BindingOptions = {}) {
    this.sheet = new FigureSheet({ ...(profiles[options.quality ?? "balanced"] ?? profiles.balanced),
      idleRate: options.idleRate, shareIdle: true, growRows: true });
    try {
      this.base = PIXI.BaseTexture.from(this.sheet.canvas, { mipmap: PIXI.MIPMAP_MODES.OFF });
      this.sheet.onResize = () => this.base.resource.update();
      this.sheet.onCellChange = (figure: Figure) => {
        const b = this.bound.get(figure.id);
        if (b?.figure === figure) b.texture.frame = this.frame(figure);
      };
      this.sheet.canvas.addEventListener("webglcontextlost", this.contextLost);
      this.unsubscribe = events.on((event) => this.onEvent(event));
    } catch (err) {
      this.base?.destroy();
      this.sheet.dispose();
      throw err;
    }
  }

  private contextLost = () => {
    if (this.disposed) return;
    this.dispose();
    this.options.onFailure?.();
  };

  private frame(figure: Figure) {
    const rect = this.sheet.rect(figure);
    return new PIXI.Rectangle(rect.x, rect.y, rect.width, rect.height);
  }

  private assignment(token: any): Assignment | undefined {
    if (this.disposed || this.scene !== canvas.scene || !eligible(token)) return;
    const url = modelPath(token, this.options.fallbackModel);
    if (!url) return;
    const parts = token.document.getFlag(MODULE_ID, FLAGS.parts) ?? undefined;
    return { token, mesh: token.mesh, url, parts, key: JSON.stringify([url, parts]) };
  }

  /** Reconcile changing flags, clones, mesh replacement and delayed downloads by
   * object identity. Only the current reservation may commit a texture. */
  async attach(token: any, refresh = true): Promise<void> {
    if (this.disposed || token?.isPreview || !token?.id || canvas.tokens?.get(token.id) !== token) return;
    const id = token.id;
    const a = this.assignment(token);
    const current = this.bound.get(id) ?? this.pending.get(id);
    if (current && a && current.token === token && current.mesh === a.mesh && current.key === a.key) {
      const b = this.bound.get(id);
      if (refresh && b?.original && b.figure.active) this.apply(b);
      return;
    }
    if (current) this.detach(id);
    if (!a || this.inFlight >= 4 || !inView(token) ||
        this.bound.size + this.pending.size >= this.sheet.capacity ||
        (this.failed.get(a.url) ?? 0) > Date.now()) return;
    this.pending.set(id, a);
    this.inFlight++;
    let loaded = false;
    let added = false;
    let figure: Figure | undefined;
    let texture: any;
    try {
      const template = await this.library.load(a.url);
      loaded = true;
      if (this.disposed || this.pending.get(id) !== a || token.mesh !== a.mesh ||
          this.assignment(token)?.key !== a.key || !inView(token)) return;
      figure = new Figure(id, template, { parts: a.parts, seed: hash(id) });
      const rotation = token.document.rotation ?? 0;
      figure.snapFacing(-rotation * Math.PI / 180);
      added = this.sheet.add(figure);
      if (!added) return;
      texture = new PIXI.Texture(this.base, this.frame(figure));
      const b = { ...a, figure, texture, rotation, x: a.mesh.x, y: a.mesh.y, moving: false, away: 0, down: false };
      this.bound.set(id, b);
      this.failed.delete(a.url);
      this.reconcileHealth(token);
      // Keep the native image through the first completed render.
    } catch (err) {
      if (!this.disposed && this.pending.get(id) === a) {
        this.failed.set(a.url, Date.now() + 30_000);
        this.bound.delete(id);
        console.warn("[khnum] Falling back to the native token", err);
      }
    } finally {
      if (!this.bound.has(id) || this.bound.get(id)?.figure !== figure) {
        texture?.destroy(false);
        if (added) this.sheet.remove(id);
        else figure?.dispose();
        if (loaded) this.library.release(a.url);
      }
      if (this.pending.get(id) === a) this.pending.delete(id);
      this.inFlight--;
    }
  }

  private apply(b: Bound): void {
    const mesh = b.mesh;
    if (!b.original || mesh.texture !== b.texture) b.original = snapshot(mesh);
    const doc = b.token.document;
    const width = (b.token.w || doc.width * canvas.grid.size) * Math.abs(doc.texture?.scaleX ?? 1);
    const height = (b.token.h || doc.height * canvas.grid.size) * Math.abs(doc.texture?.scaleY ?? 1);
    const size = this.sheet.cellSquares * Math.max(width, height);
    if (mesh.texture !== b.texture) mesh.texture = b.texture;
    mesh.width = size;
    mesh.height = size;
    mesh.anchor.set(0.5, this.sheet.footY);
    mesh.rotation = 0;
    if (doc.rotation !== undefined && doc.rotation !== b.rotation) {
      b.rotation = doc.rotation;
      b.original.rotation = b.rotation * Math.PI / 180;
      b.figure.facing = -b.original.rotation;
    }
  }

  private restore(b: Bound): void {
    const { mesh, original } = b;
    b.original = undefined;
    try {
      if (original && !mesh.destroyed && mesh.texture === b.texture) {
        mesh.texture = original.texture;
        mesh.width = original.width;
        mesh.height = original.height;
        mesh.anchor.set(original.anchorX, original.anchorY);
        mesh.rotation = original.rotation;
      }
    } catch (err) {
      console.warn("[khnum] Token mesh changed during teardown", err);
    }
  }

  detach(id: string, token?: any): void {
    if (!token || this.pending.get(id)?.token === token) this.pending.delete(id);
    const b = this.bound.get(id);
    if (!b || (token && b.token !== token)) return;
    this.bound.delete(id);
    this.restore(b);
    b.texture.destroy(false);
    this.sheet.remove(id);
    this.library.release(b.url);
  }

  tick(dt: number): void {
    if (this.disposed || this.scene !== canvas.scene) return;
    this.elapsed += dt;
    this.scan -= dt;
    if (this.scan <= 0) {
      // A long pan frees slots for new arrivals. This sweep also retries overflow
      // and catches flag edits not accompanied by a redraw.
      this.scan = 0.25;
      for (const token of canvas.tokens.placeables) {
        if (!this.bound.has(token.id) && !this.pending.has(token.id) &&
            (this.inFlight >= 4 || this.bound.size + this.pending.size >= this.sheet.capacity)) continue;
        void this.attach(token, false).catch(this.contextLost);
      }
    }
    for (const [id, b] of this.bound) {
      const {token, mesh, figure} = b;
      if (!eligible(token, true) || mesh !== token.mesh) {
        this.detach(id);
        continue;
      }
      figure.active = inView(token);
      if (!figure.active) {
        if (b.original) this.restore(b);
        b.away += dt;
        if (b.away > 2) this.detach(id);
        continue;
      }
      if (b.away) {
        b.away = 0;
        b.x = mesh.x;
        b.y = mesh.y;
        figure.needsDraw = true;
      }
      const dx = mesh.x - b.x;
      const dy = mesh.y - b.y;
      const moved = Math.abs(dx) + Math.abs(dy) > 0.01;
      if (moved) figure.facing = Math.atan2(dx, dy);
      if (moved !== b.moving) {
        b.moving = moved;
        this.events.emit({ type: moved ? "moveStarted" : "moveEnded", tokenId: id });
      }
      b.x = mesh.x;
      b.y = mesh.y;
    }
    // Let Foundry animate motion at full speed while limiting texture uploads.
    if (this.elapsed + 1e-6 < 1 / 30) return;
    const changed = this.sheet.update(Math.min(this.elapsed, 0.1));
    this.elapsed = 0;
    if (changed > 0) this.base.update();
    // A new idle token may reuse an already uploaded frame with no redraw.
    for (const b of this.bound.values()) {
      if (!b.original && b.figure.active && !b.figure.needsDraw) this.apply(b);
    }
  }

  reconcileHealth(token: any, damage?: number): void {
    const b = this.bound.get(token.id);
    if (!b || token !== b.token || !observable(token) || !healthVisible(token.actor)) return;
    const down = readDownState(token.actor, token.combatant?.isDefeated);
    for (const event of readHpChange(token.id, damage, down === undefined ? undefined : down ? 0 : 1, b.down)) {
      if (event.type === "downed" || event.type === "revived") b.down = event.type === "downed";
      this.events.emit(event);
    }
  }

  private onEvent(event: GameEvent): void {
    const b = this.bound.get(event.tokenId);
    if (!b || !eligible(b.token)) return;
    if (event.type === "attacked") {
      const target = event.targetTokenId && canvas.tokens.get(event.targetTokenId);
      if (observable(target)) b.figure.facing = Math.atan2(target.center.x - b.token.center.x, target.center.y - b.token.center.y);
      b.figure.input({ type: "attacked", kind: event.kind });
    } else if (event.type !== "healed") b.figure.input({ type: event.type });
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.sheet.canvas.removeEventListener("webglcontextlost", this.contextLost);
    this.unsubscribe();
    this.pending.clear();
    for (const id of this.bound.keys()) this.detach(id);
    this.library.dispose();
    this.base.destroy();
    this.sheet.dispose();
  }
}

function hash(text: string): number {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) | 0;
  return h >>> 0;
}
