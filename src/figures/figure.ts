/** One animated character: its own copy of the model, its animation player and its pose logic. */
import * as THREE from "three";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import { Director, type DirectorInput, type PoseCommand } from "./director";
import { candidates, clipTableFor, type ClipTable } from "./clips";
import type { FigureTemplate } from "./library";

export interface FigureOptions {
  /** How tall the figure stands, in grid squares. Defaults to what the model asks for, else a little over one square. */
  heightSquares?: number;
  /** Named parts of the model to show or hide, e.g. { "2H_Sword": false }. Used for what is in hand. */
  parts?: Record<string, boolean>;
  clipTable?: ClipTable;
  /** Varies which attack or hit clip is picked, so identical figures do not move in lockstep. */
  seed?: number;
}

const TURN_SPEED = 12; // radians per second

export class Figure {
  readonly root = new THREE.Group();
  readonly director = new Director();
  /** Set by the sheet. */
  cell = -1;
  /** Time waiting to be applied at the next redraw. */
  pending = 0;
  needsDraw = true;

  private mixer: THREE.AnimationMixer;
  private table: ClipTable;
  private action: THREE.AnimationAction | null = null;
  private seed: number;
  private targetFacing = 0;
  private settled = false;

  constructor(readonly id: string, private template: FigureTemplate, options: FigureOptions = {}) {
    const model = cloneSkinned(template.scene);
    const scale = (options.heightSquares ?? template.heightSquares ?? 1.15) / template.height;
    model.scale.setScalar(scale);
    this.root.add(model);
    this.seed = options.seed ?? 0;
    this.table = options.clipTable ?? clipTableFor([...template.clips.keys()]);
    if (options.parts) this.setParts(options.parts);

    this.mixer = new THREE.AnimationMixer(model);
    this.mixer.addEventListener("finished", (event) => {
      // A clip that is still fading out can also reach its end; only the current one counts.
      if (event.action === this.action) this.clipEnded();
    });
    this.play(this.director.current);
  }

  /** True while the figure must be redrawn every frame (moving, attacking, turning). */
  get busy(): boolean {
    return this.director.busy || this.turning || (this.director.current.pose === "down" && !this.settled);
  }

  /** True when the picture cannot change until the next input (lying still). */
  get still(): boolean {
    return this.settled && !this.turning;
  }

  private get turning(): boolean {
    return Math.abs(shortestAngle(this.root.rotation.y, this.targetFacing)) > 0.01;
  }

  /** Direction the figure faces, in radians. 0 faces the viewer (down the screen); positive turns towards screen-right. */
  set facing(radians: number) {
    this.targetFacing = radians;
  }

  /** Face immediately, without the turning motion. */
  snapFacing(radians: number): void {
    this.targetFacing = radians;
    this.root.rotation.y = radians;
    this.needsDraw = true;
  }

  setParts(parts: Record<string, boolean>): void {
    this.root.traverse((node) => {
      if (node.name in parts) node.visible = parts[node.name];
    });
    this.needsDraw = true;
  }

  input(input: DirectorInput): void {
    const next = this.director.handle(input);
    if (next) this.play(next);
  }

  /** Advance by dt seconds. Returns true if the picture changed. */
  update(dt: number): boolean {
    if (this.still) return false;
    this.mixer.update(dt);
    if (this.turning) {
      const delta = shortestAngle(this.root.rotation.y, this.targetFacing);
      const step = Math.sign(delta) * Math.min(Math.abs(delta), TURN_SPEED * dt);
      this.root.rotation.y += step;
    }
    return true;
  }

  /** Freeze the figure at a moment of a named clip. For previews and art review, not for play. */
  preview(clipName: string | null, seconds = 0): void {
    this.mixer.stopAllAction();
    this.action = null;
    const clip = clipName ? this.template.clips.get(clipName) : undefined;
    if (clip) {
      const action = this.mixer.clipAction(clip);
      action.reset();
      action.play();
      action.paused = true;
      action.time = Math.min(seconds, clip.duration);
      this.action = action;
    }
    this.mixer.update(0);
    this.settled = true;
    this.needsDraw = true;
  }

  dispose(): void {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.mixer.getRoot());
  }

  private clipEnded(): void {
    const next = this.director.finished();
    if (next) this.play(next);
    else this.settled = true; // holding the last frame (down): nothing more to draw
  }

  private play(command: PoseCommand): void {
    const names = candidates(this.table, command.pose, command.kind);
    const available = names.filter((name) => this.template.clips.has(name));
    const name = available.length ? available[(this.seed++ >>> 0) % available.length] : undefined;
    const clip = name ? this.template.clips.get(name) : undefined;
    this.settled = false;
    this.needsDraw = true;
    if (!clip) {
      // No clip for this pose on this rig: finish at once so the figure never gets stuck.
      if (!command.loop) queueMicrotask(() => this.clipEnded());
      return;
    }
    const next = this.mixer.clipAction(clip);
    next.reset();
    next.setLoop(command.loop ? THREE.LoopRepeat : THREE.LoopOnce, command.loop ? Infinity : 1);
    next.clampWhenFinished = !command.loop;
    const fade = command.fadeMs / 1000;
    if (this.action && this.action !== next) {
      next.crossFadeFrom(this.action, fade, false);
    }
    next.play();
    this.action = next;
  }
}

function shortestAngle(from: number, to: number): number {
  let delta = (to - from) % (Math.PI * 2);
  if (delta > Math.PI) delta -= Math.PI * 2;
  if (delta < -Math.PI) delta += Math.PI * 2;
  return delta;
}
