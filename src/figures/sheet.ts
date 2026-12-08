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

  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private stage = new THREE.Group();
  private camera: THREE.OrthographicCamera;
  private figures = new Map<string, Figure>();
  private free: number[] = [];
  private idleClock = 0;

  constructor(options: SheetOptions = {}) {
    this.cellPx = options.cellPx ?? 192;
    this.cols = options.cols ?? 8;
    this.rows = options.rows ?? 8;
    this.cellSquares = options.cellSquares ?? 2.6;
    this.footY = options.footY ?? 0.74;
    this.idleRate = options.idleRate ?? 12;
    for (let i = this.cols * this.rows - 1; i >= 0; i--) this.free.push(i);

    this.renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(this.cols * this.cellPx, this.rows * this.cellPx, false);
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.autoClear = false;
    this.canvas = this.renderer.domElement;

    // Fixed three-quarter view from the bottom of the screen, like a miniature seen from a seat at the table.
    const span = this.cellSquares;
    this.camera = new THREE.OrthographicCamera(-span / 2, span / 2, span * this.footY, -span * (1 - this.footY), 0.1, 60);
    const pitch = THREE.MathUtils.degToRad(options.pitchDeg ?? 50);
    this.camera.position.set(0, Math.sin(pitch) * 20, Math.cos(pitch) * 20);
    this.camera.lookAt(0, 0, 0);

    // Lit like a painted miniature under a desk lamp: soft surroundings so leather and metal read
    // properly, a warm key light from the front-left and a cool rim light that picks out edges.
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.55;
    pmrem.dispose();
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
    if (this.figures.has(figure.id)) return true;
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
    this.clearCell(figure.cell);
    this.free.push(figure.cell);
    figure.dispose();
    this.figures.delete(id);
  }

  /** Where a figure's cell sits in the sheet image, in pixels from the top-left. */
  rect(figure: Figure): CellRect {
    const col = figure.cell % this.cols;
    const row = Math.floor(figure.cell / this.cols);
    return { x: col * this.cellPx, y: row * this.cellPx, width: this.cellPx, height: this.cellPx };
  }

  /** Advance all figures by dt seconds and redraw the cells that changed. Returns how many were redrawn. */
  update(dt: number): number {
    let drawn = 0;
    // Resting figures are all redrawn on the same frames. The whole sheet is re-uploaded whenever any
    // cell changes, so batching them keeps a quiet scene at `idleRate` uploads per second, not 60.
    this.idleClock += dt;
    const idleTick = this.idleClock >= 1 / this.idleRate;
    if (idleTick) this.idleClock = 0;
    for (const figure of this.figures.values()) {
      figure.pending += dt;
      if (!figure.needsDraw && !figure.busy && !idleTick) continue;
      const changed = figure.update(figure.pending);
      figure.pending = 0;
      if (changed || figure.needsDraw) {
        this.draw(figure);
        drawn++;
      }
    }
    this.lastDrawn = drawn;
    return drawn;
  }

  dispose(): void {
    for (const id of [...this.figures.keys()]) this.remove(id);
    this.renderer.dispose();
    // Browsers allow only a handful of WebGL contexts; give this one back straight away.
    this.renderer.forceContextLoss();
  }

  private viewport(cell: number): void {
    const col = cell % this.cols;
    const row = Math.floor(cell / this.cols);
    const x = col * this.cellPx;
    const y = (this.rows - 1 - row) * this.cellPx; // WebGL counts rows from the bottom
    this.renderer.setViewport(x, y, this.cellPx, this.cellPx);
    this.renderer.setScissor(x, y, this.cellPx, this.cellPx);
    this.renderer.setScissorTest(true);
  }

  private clearCell(cell: number): void {
    this.viewport(cell);
    this.renderer.clear(true, true, true);
  }

  private draw(figure: Figure): void {
    this.clearCell(figure.cell);
    this.stage.add(figure.root);
    this.renderer.render(this.scene, this.camera);
    this.stage.remove(figure.root);
    figure.needsDraw = false;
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
