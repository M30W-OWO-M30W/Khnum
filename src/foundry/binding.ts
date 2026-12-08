/**
 * Connects figures to Foundry tokens: a bound token shows its figure's cell of the sheet as its image.
 *
 * STATUS: written against Foundry v14's published interfaces but NOT YET RUN INSIDE FOUNDRY.
 * Things to verify there first are marked VERIFY.
 *
 * Nothing in this file writes to the database. Movement, facing and poses are derived on each
 * player's own machine from what Foundry is already showing.
 */
import { FLAGS, MODULE_ID } from "../core/constants";
import type { EventStream, GameEvent } from "../core/events";
import { KAYKIT_CLIPS } from "../figures/clips";
import { Figure } from "../figures/figure";
import { FigureLibrary } from "../figures/library";
import { FigureSheet } from "../figures/sheet";

interface Bound {
  figure: Figure;
  texture: any;
  x: number;
  y: number;
  moving: boolean;
}

export interface BindingOptions {
  /** Model used for tokens that have none assigned. For development only. */
  fallbackModel?: string;
  idleRate?: number;
}

export class TokenBinding {
  readonly sheet: FigureSheet;
  private base: any;
  private library = new FigureLibrary();
  private bound = new Map<string, Bound>();
  private pending = new Set<string>();
  private unsubscribe: () => void;

  constructor(private events: EventStream, private options: BindingOptions = {}) {
    this.sheet = new FigureSheet({ cellPx: 256, idleRate: options.idleRate });
    this.base = PIXI.BaseTexture.from(this.sheet.canvas);
    this.unsubscribe = events.on((event) => this.onEvent(event));
  }

  /** Which model a token should show, if any. */
  private modelFor(token: any): string | undefined {
    return (
      token.document.getFlag(MODULE_ID, FLAGS.model) ??
      token.actor?.getFlag(MODULE_ID, FLAGS.model) ??
      this.options.fallbackModel ??
      undefined
    );
  }

  async attach(token: any): Promise<void> {
    const id: string = token.id;
    if (this.bound.has(id)) return this.apply(token);
    if (this.pending.has(id)) return;
    const url = this.modelFor(token);
    if (!url) return;
    this.pending.add(id);
    try {
      const template = await this.library.load(url);
      if (token.destroyed) return;
      const figure = new Figure(id, template, {
        clipTable: KAYKIT_CLIPS,
        parts: token.document.getFlag(MODULE_ID, FLAGS.parts) ?? undefined,
        seed: hash(id),
      });
      if (!this.sheet.add(figure)) {
        figure.dispose(); // sheet full: this token keeps its 2D image
        return;
      }
      const rect = this.sheet.rect(figure);
      const texture = new PIXI.Texture(this.base, new PIXI.Rectangle(rect.x, rect.y, rect.width, rect.height));
      this.bound.set(id, { figure, texture, x: token.document.x, y: token.document.y, moving: false });
      this.apply(token);
    } catch (err) {
      console.warn(`[${MODULE_ID}] could not load figure for token "${token.name}"; keeping its 2D image`, err);
    } finally {
      this.pending.delete(id);
    }
  }

  /** Re-assert our image on the token. Called after every Foundry refresh of the token. */
  apply(token: any): void {
    const bound = this.bound.get(token.id);
    const mesh = token.mesh;
    if (!bound || !mesh) return;
    // VERIFY: Foundry may assign its own texture again on some refreshes; this puts ours back.
    if (mesh.texture !== bound.texture) mesh.texture = bound.texture;
    // VERIFY: sizing and anchoring by hand after Foundry's own _refreshMesh.
    const squares = Math.max(1, token.document.width ?? 1) * (token.document.texture?.scaleX ?? 1);
    const size = this.sheet.cellSquares * canvas.grid.size * squares;
    mesh.width = size;
    mesh.height = size;
    mesh.anchor.set(0.5, this.sheet.footY);
    mesh.rotation = 0; // the figure turns itself
    // VERIFY: draw order of overlapping figures (Foundry sorts by elevation and sort, not by screen position).
  }

  detach(tokenId: string): void {
    const bound = this.bound.get(tokenId);
    if (!bound) return;
    bound.texture.destroy(false);
    this.sheet.remove(tokenId);
    this.bound.delete(tokenId);
  }

  /** Call once per rendered frame with the elapsed time in seconds. */
  tick(dt: number): void {
    for (const [id, bound] of this.bound) {
      const token = canvas.tokens?.get(id);
      const mesh = token?.mesh;
      if (!mesh) continue;
      // Movement is read from where Foundry is drawing the token this frame.
      const dx = mesh.x - bound.x;
      const dy = mesh.y - bound.y;
      const moved = Math.abs(dx) + Math.abs(dy) > 0.01;
      if (moved) bound.figure.facing = Math.atan2(dx, dy);
      if (moved !== bound.moving) {
        bound.moving = moved;
        this.events.emit({ type: moved ? "moveStarted" : "moveEnded", tokenId: id });
      }
      bound.x = mesh.x;
      bound.y = mesh.y;
    }
    if (this.sheet.update(dt) > 0) this.base.update();
  }

  private onEvent(event: GameEvent): void {
    const bound = this.bound.get(event.tokenId);
    if (!bound) return;
    switch (event.type) {
      case "attacked": {
        const target = event.targetTokenId ? canvas.tokens?.get(event.targetTokenId) : undefined;
        const self = canvas.tokens?.get(event.tokenId);
        if (target && self) bound.figure.facing = Math.atan2(target.center.x - self.center.x, target.center.y - self.center.y);
        bound.figure.input({ type: "attacked", kind: event.kind });
        break;
      }
      case "cast":
      case "damaged":
      case "downed":
      case "revived":
      case "moveStarted":
      case "moveEnded":
        bound.figure.input({ type: event.type });
        break;
      case "healed":
        break;
    }
  }

  dispose(): void {
    this.unsubscribe();
    for (const id of [...this.bound.keys()]) this.detach(id);
    this.sheet.dispose();
    this.base.destroy();
  }
}

function hash(text: string): number {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) | 0;
  return h >>> 0;
}
