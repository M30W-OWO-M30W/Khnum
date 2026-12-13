/**
 * Draws every figure into one image (a "sheet" of square cells) with three.js.
 * The 2D canvas then uses each cell as an ordinary token image.
 *
 * Cost control: only cells whose picture changed are redrawn, busy figures every frame and
 * resting figures together a few times per second. The caller re-uploads the sheet only when
 * `update` drew something, so a quiet scene costs `idleRate` uploads per second.
 */
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type { Figure } from "./figure";

export interface SheetOptions {
  /** Width and height of one cell in pixels. */
  cellPx?: number;
  cols?: number;
  rows?: number;
  /** Camera angle above the horizon, in degrees. 90 would be straight down. */
  pitchDeg?: number;
  /** How many grid squares one cell spans. Leaves room for weapon swings and tall figures. */
  cellSquares?: number;
  /** Where the feet sit inside a cell, measured from the top (0..1). */
  footY?: number;
  /** Redraws per second for figures that are resting. */
  idleRate?: number;
  /** Stand each figure on a round miniature base. The base marks the token's footprint. */
  base?: boolean;
  /** The host must update token texture frames through onCellChange when enabled. */
  shareIdle?: boolean;
  /** Pack visible poses and grow the canvas by rows as needed. Requires onResize and onCellChange. */
  growRows?: boolean;
}

export interface CellRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export class FigureSheet {
  readonly canvas: HTMLCanvasElement;
  readonly cellPx: number;
  readonly cols: number;
  readonly rows: number;
  readonly cellSquares: number;
  readonly footY: number;
  idleRate: number;
  /** Cells redrawn by the most recent `update`, for measuring. */
  lastDrawn = 0;

  onCellChange?: (figure: Figure) => void;
  onResize?: () => void;
  private readonly shareIdle: boolean;
  private readonly growRows: boolean;
  private allocatedRows: number;
  private readonly dirtyCells = new Set<Figure>();
  private readonly changedFrames = new Set<Figure>();
  private readonly aliases = new Map<Figure, number>();
  private readonly leaders = new Map<string, number>();
  private environment?: ReturnType<THREE.PMREMGenerator["fromScene"]>;
  private disposed = false;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private stage = new THREE.Group();
  private camera: THREE.OrthographicCamera;
  private figures = new Map<string, Figure>();
  private free: number[] = [];
  private idleClock = 0;
  private sampleTime = 0;

  constructor(options: SheetOptions = {}) {
    this.cellPx = options.cellPx ?? 192;
    this.cols = options.cols ?? 8;
    this.rows = options.rows ?? 8;
    this.cellSquares = options.cellSquares ?? 2.6;
    // At the table camera's 50° pitch the bandit's fall reaches below the feet.
    // Anchor the token at the same world point while giving its body room in all directions.
    this.footY = options.footY ?? 0.64;
    this.shareIdle = options.shareIdle ?? false;
    this.growRows = options.growRows ?? false;
    this.allocatedRows = this.growRows ? 1 : this.rows;
    this.idleRate = options.idleRate ?? 12;
    for (let i = this.cols * this.rows - 1; i >= 0; i--) this.free.push(i);

    // A partially redrawn atlas depends on old pixels. autoClear=false alone cannot
    // preserve a default drawing buffer across browser presentations.
    this.renderer = new THREE.WebGLRenderer({
      alpha: true, antialias: true, premultipliedAlpha: true, preserveDrawingBuffer: true,
    });
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(this.cols * this.cellPx, this.allocatedRows * this.cellPx, false);
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.autoClear = false;
    this.canvas = this.renderer.domElement;
    this.canvas.addEventListener("webglcontextrestored", this.restore);

    // Fixed three-quarter view from the bottom of the screen, like a miniature seen from a seat at the table.
    const span = this.cellSquares;
    this.camera = new THREE.OrthographicCamera(-span / 2, span / 2, span * this.footY, -span * (1 - this.footY), 0.1, 60);
    const pitch = THREE.MathUtils.degToRad(options.pitchDeg ?? 50);
    this.camera.position.set(0, Math.sin(pitch) * 20, Math.cos(pitch) * 20);
    this.camera.lookAt(0, 0, 0);

    // Lit like a painted miniature under a desk lamp: soft surroundings so leather and metal read
    // properly, a warm key light from the front-left and a cool rim light that picks out edges.
    // Build the environment on the first visible draw. Empty scenes need no lighting pass.
    this.scene.environmentIntensity = 0.55;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x4a4238, 0.55));
    const key = new THREE.DirectionalLight(0xfff0dc, 2.4);
    key.position.set(-2.5, 5, 3.5);
    const rim = new THREE.DirectionalLight(0xcfe0ff, 1.6);
    rim.position.set(3, 3.5, -4);
    this.scene.add(key, rim);

    // A soft shadow ties the figure to the map; the optional base makes it read as a miniature.
    const baseHeight = options.base === false ? 0 : 0.07;
    const shadow = new THREE.Mesh(new THREE.CircleGeometry(baseHeight ? 0.62 : 0.42, 32), new THREE.MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false }));
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.005 - baseHeight;
    this.scene.add(shadow, this.stage);
    if (baseHeight) {
      const base = new THREE.Mesh(
        new THREE.CylinderGeometry(0.4, 0.44, baseHeight, 40),
        [new THREE.MeshStandardMaterial({ color: 0x16130f, roughness: 0.55 }), new THREE.MeshStandardMaterial({ color: 0x3b3327, roughness: 0.95 }), new THREE.MeshStandardMaterial({ color: 0x16130f })],
      );
      base.position.y = -baseHeight / 2;
      this.scene.add(base);
    }
  }

  get capacity(): number {
    return this.cols * this.rows;
  }

  get size(): number {
    return this.figures.size;
  }

  get(id: string): Figure | undefined {
    return this.figures.get(id);
  }

  /** Give a figure a cell. Returns false when the sheet is full (the caller keeps the 2D image). */
  add(figure: Figure): boolean {
    if (this.disposed) return false;
    if (this.figures.has(figure.id)) return this.figures.get(figure.id) === figure;
    const cell = this.free.pop();
    if (cell === undefined) return false;
    figure.cell = cell;
    figure.pending = 0;
    figure.needsDraw = true;
    this.figures.set(figure.id, figure);
    return true;
  }

  remove(id: string): void {
    const figure = this.figures.get(id);
    if (!figure) return;
    // A cell always clears before reuse. Do not render again just to remove a token.
    this.aliases.delete(figure);
    this.free.push(figure.cell);
    figure.dispose();
    this.figures.delete(id);
  }

  /** Where a figure's cell sits in the sheet image, in pixels from the top-left. */
  rect(figure: Figure): CellRect {
    // Before the first render use a valid placeholder. The host retains native token
    // art until the cell has actually been drawn and its final UVs are available.
    const cell = this.aliases.get(figure) ?? (this.growRows ? 0 : figure.cell);
    const col = cell % this.cols;
    const row = Math.floor(cell / this.cols);
    return { x: col * this.cellPx, y: row * this.cellPx, width: this.cellPx, height: this.cellPx };
  }

  /** Advance all figures by dt seconds and redraw the cells that changed. Returns how many were redrawn. */
  update(dt: number): number {
    let unique = 0;
    this.idleClock += dt;
    const period = 1 / this.idleRate;
    const idleTick = this.idleRate > 0 && this.idleClock >= period;
    if (idleTick) {
      const remainder = this.idleClock % period;
      this.sampleTime += this.idleClock - remainder;
      this.idleClock = remainder;
    }
    this.leaders.clear();
    this.dirtyCells.clear();
    this.changedFrames.clear();
    for (const figure of this.figures.values()) {
      if (!figure.active) continue;
      let dirty = figure.needsDraw;
      if (!figure.still) {
        figure.pending += dt;
        if (dirty || figure.busy || idleTick) {
          const changed = figure.update(figure.pending, this.shareIdle ? this.sampleTime : undefined);
          figure.pending = 0;
          dirty = changed || figure.needsDraw;
        }
      }
      // Pose owners use a single draw. Followers retain independent mixers and
      // can become owners on the same frame as a turn, gear swap or movement.
      const key = this.shareIdle ? figure.idleKey : null;
      const owner = key === null ? undefined : this.leaders.get(key);
      const cell = owner ?? (this.growRows ? unique++ : figure.cell);
      if (this.shareIdle || this.growRows) {
        const previous = this.aliases.get(figure) ?? (this.growRows ? 0 : figure.cell);
        if (cell !== previous) {
          this.changedFrames.add(figure);
          dirty = true;
        }
        this.aliases.set(figure, cell);
      }
      if (owner !== undefined) {
        figure.needsDraw = false;
        continue;
      }
      if (key !== null) this.leaders.set(key, cell);
      if (dirty) this.dirtyCells.add(figure);
    }

    if (unique > this.cols * this.allocatedRows) {
      // Resize once, before rendering. Growing invalidates all pixels and UVs.
      // Keep the high-water mark until scene teardown to avoid churn on camera pans.
      while (unique > this.cols * this.allocatedRows) this.allocatedRows = Math.min(this.rows, 2 * this.allocatedRows);
      this.renderer.setSize(this.cols * this.cellPx, this.allocatedRows * this.cellPx, false);
      this.onResize?.();
      const seen = new Set<number>();
      for (const figure of this.figures.values()) {
        this.changedFrames.add(figure);
        if (!figure.active) continue;
        const cell = this.aliases.get(figure)!;
        if (!seen.has(cell)) this.dirtyCells.add(figure);
        seen.add(cell);
      }
    }
    for (const figure of this.changedFrames) this.onCellChange?.(figure);
    for (const figure of this.dirtyCells) this.draw(figure);
    this.lastDrawn = this.dirtyCells.size;
    this.dirtyCells.clear();
    this.changedFrames.clear();
    return this.lastDrawn;
  }

  private readonly restore = (): void => {
    this.environment?.dispose();
    this.environment = undefined;
    this.scene.environment = null;
    for (const figure of this.figures.values()) figure.needsDraw = true;
  };

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.canvas.removeEventListener("webglcontextrestored", this.restore);
    this.onCellChange = undefined;
    this.onResize = undefined;
    this.dirtyCells.clear();
    this.changedFrames.clear();
    for (const id of [...this.figures.keys()]) this.remove(id);
    this.leaders.clear();
    this.environment?.dispose();
    // The stage is empty. Only this sheet's base and shadow remain.
    this.scene.traverse((node) => {
      const mesh = node as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.geometry.dispose();
      for (const mat of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
        (mat as THREE.MeshBasicMaterial).map?.dispose();
        mat.dispose();
      }
    });
    this.renderer.dispose();
    // This WebGL context is private to the sheet. Never do this to Foundry's own context.
    this.renderer.forceContextLoss();
  }

  private viewport(cell: number): void {
    const col = cell % this.cols;
    const row = Math.floor(cell / this.cols);
    const x = col * this.cellPx;
    const y = (this.allocatedRows - 1 - row) * this.cellPx; // WebGL counts rows from the bottom
    this.renderer.setViewport(x, y, this.cellPx, this.cellPx);
    this.renderer.setScissor(x, y, this.cellPx, this.cellPx);
    this.renderer.setScissorTest(true);
  }

  private clearCell(cell: number): void {
    this.viewport(cell);
    this.renderer.clear(true, true, true);
  }

  private draw(figure: Figure): void {
    if (!this.environment) {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      const room = new RoomEnvironment();
      try {
        this.environment = pmrem.fromScene(room, 0.04, 0.1, 100, { size: this.growRows ? 128 : 256 });
        this.scene.environment = this.environment.texture;
      } finally {
        room.dispose();
        pmrem.dispose();
      }
    }
    this.clearCell(this.aliases.get(figure) ?? figure.cell);
    this.stage.add(figure.root);
    try {
      this.renderer.render(this.scene, this.camera);
      figure.needsDraw = false;
    } finally {
      this.stage.remove(figure.root);
    }
  }
}

function shadowTexture(): THREE.Texture {
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const context = canvas.getContext("2d")!;
  const gradient = context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, "rgba(0,0,0,0.5)");
  gradient.addColorStop(0.6, "rgba(0,0,0,0.3)");
  gradient.addColorStop(1, "rgba(0,0,0,0)");
  context.fillStyle = gradient;
  context.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(canvas);
}
