/** A character owns its mixer and skeleton, while the library owns shared mesh and material data. */
import * as THREE from "three";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import { Director, type DirectorInput, type PoseCommand } from "./director";
import { candidates, clipTableFor, type ClipTable } from "./clips";
import type { FigureTemplate } from "./library";

export interface FigureOptions {
  heightSquares?: number;
  /** Named parts of the model to show or hide, e.g. { "Hood": false }. */
  parts?: Record<string, boolean>;
  clipTable?: ClipTable;
  /** Varies the choice between equivalent clips. */
  seed?: number;
}

const TURN_SPEED = 12; // radians per second

export class Figure {
  readonly root = new THREE.Group();
  readonly director = new Director();
  /** Logical reservation only. Use sheet.rect(figure) to locate the current image. */
  cell = -1;
  pending = 0;
  needsDraw = true;

  private readonly clips: Map<string, THREE.AnimationClip>;
  private mixer: THREE.AnimationMixer;
  private table: ClipTable;
  private action: THREE.AnimationAction | null = null;
  private seed: number;
  private targetFacing = 0;
  private settled = false;
  private enabled = true;
  private finished = false;
  private blendUntil = 0;
  private readonly skeletons = new Set<THREE.Skeleton>();
  private readonly appearance: string;
  private initialIdle = true;
  private parts = new Map<string, boolean>();
  private partsKey = "";

  constructor(readonly id: string, template: FigureTemplate, options: FigureOptions = {}) {
    const model = cloneSkinned(template.scene);
    // SkeletonUtils clones once per mesh. Reunite meshes sharing a skin *within this clone*
    // so they update and upload only one bone texture. Never share bones between actors.
    const skins = new Map<THREE.Matrix4[], THREE.Skeleton>();
    model.traverse((node) => {
      const mesh = node as THREE.SkinnedMesh;
      if (!mesh.isSkinnedMesh) return;
      const skin = mesh.skeleton;
      const same = skins.get(skin.boneInverses);
      if (same && same.bones.length === skin.bones.length && same.bones.every((b, i) => b === skin.bones[i])) {
        mesh.skeleton = same;
      } else {
        skins.set(skin.boneInverses, skin);
        this.skeletons.add(skin);
      }
    });
    const scale = (options.heightSquares ?? template.heightSquares ?? 1.15) / template.height;
    model.scale.setScalar(scale);
    this.root.add(model);
    this.appearance = template.scene.uuid + ":" + scale;
    this.seed = options.seed ?? 0;
    this.clips = template.clips;
    this.table = options.clipTable ?? clipTableFor([...template.clips.keys()]);
    if (options.parts) this.setParts(options.parts);

    this.mixer = new THREE.AnimationMixer(model);
    this.mixer.addEventListener("finished", (event) => {
      // Consume after mixer.update so switching clips never mutates the active action list mid-step.
      if (event.action === this.action) this.finished = true;
    });
    this.play(this.director.current);
  }

  get active(): boolean { return this.enabled; }

  /** Suspend offscreen poses. On return, draw the current state without a catch-up burst. */
  set active(value: boolean) {
    if (value === this.enabled) return;
    this.enabled = value;
    this.pending = 0;
    if (value) this.needsDraw = true;
  }

  get busy(): boolean {
    return this.turning || (!this.settled && (this.director.busy || this.director.current.pose === "down"));
  }

  get still(): boolean {
    return this.settled && !this.turning;
  }

  /** Only exact matches may share a rendered cell. Previews and cross-fades are never shared. */
  get idleKey(): string | null {
    if (!this.active || this.director.current.pose !== "idle" || this.turning || this.blendUntil > this.mixer.time) return null;
    if (this.settled && this.action) return null;
    const pose = this.action ? this.action.getClip().uuid + ":" + this.action.time : "static";
    return this.appearance + ":" + this.root.rotation.y + ":" + pose + ":" + this.partsKey;
  }

  private get turning(): boolean {
    return Math.abs(shortestAngle(this.root.rotation.y, this.targetFacing)) > 0.01;
  }

  /** Zero faces down the screen. Positive turns towards screen-right. */
  set facing(radians: number) {
    if (this.still) this.pending = 0;
    this.targetFacing = radians;
  }

  snapFacing(radians: number): void {
    this.targetFacing = radians;
    this.root.rotation.y = radians;
    this.needsDraw = true;
  }

  setParts(parts: Record<string, boolean>): void {
    this.root.traverse((node) => {
      if (!Object.hasOwn(parts, node.name)) return;
      node.visible = parts[node.name];
      this.parts.set(node.name, node.visible);
    });
    this.partsKey = JSON.stringify([...this.parts].sort(([a], [b]) => a.localeCompare(b)));
    this.needsDraw = true;
  }

  input(input: DirectorInput): void {
    const next = this.director.handle(input);
    if (next) this.play(next);
  }

  /** Advance by dt seconds. Returns true if the picture changed. */
  update(dt: number, idleSampleTime?: number): boolean {
    if (!this.active || this.still) return false;
    // Tokens that arrived in different download batches may use the same idle sample.
    // Once an action has started preserve each actor's own motion and blend timing.
    if (this.initialIdle && this.action && idleSampleTime !== undefined && this.action.getClip().duration > 0) {
      this.action.time = idleSampleTime % this.action.getClip().duration;
      this.mixer.update(0);
    } else if (!this.settled) {
      this.mixer.update(dt);
    }
    if (this.finished) {
      this.finished = false;
      const next = this.director.finished();
      if (next) this.play(next);
      else this.settled = true;
    }
    if (this.turning) {
      const delta = shortestAngle(this.root.rotation.y, this.targetFacing);
      const step = Math.sign(delta) * Math.min(Math.abs(delta), TURN_SPEED * dt);
      this.root.rotation.y += step;
    }
    return true;
  }

  /** Freeze a clip for art review. */
  preview(clipName: string | null, seconds = 0): void {
    this.initialIdle = false;
    this.mixer.stopAllAction();
    this.action = null;
    const clip = clipName ? this.clips.get(clipName) : undefined;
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
    for (const skin of this.skeletons) skin.dispose();
    this.skeletons.clear();
  }

  private play(command: PoseCommand): void {
    // A missing one-shot completes synchronously. The director's queue is bounded.
    // A deferred completion might arrive after a down/revive and finish the wrong action.
    if (command.pose !== "idle") this.initialIdle = false;
    this.pending = 0;
    this.needsDraw = true;
    this.finished = false;
    const available = candidates(this.table, command.pose, command.kind).filter((name) => this.clips.has(name));
    const name = available.length ? available[(this.seed++ >>> 0) % available.length] : undefined;
    const clip = name ? this.clips.get(name) : undefined;
    // Repeating a zero-duration clip would divide by zero inside the mixer.
    if (!clip || !(clip.duration > 0) || (command.loop && !clip.tracks.length)) {
      const next = command.loop ? null : this.director.finished();
      if (next) return this.play(next);
      this.mixer.stopAllAction();
      this.action = null;
      this.settled = true;
      return;
    }
    this.settled = false;
    const next = this.mixer.clipAction(clip);
    next.reset();
    next.setLoop(command.loop ? THREE.LoopRepeat : THREE.LoopOnce, command.loop ? Infinity : 1);
    next.clampWhenFinished = !command.loop;
    const fade = command.fadeMs / 1000;
    if (this.action && this.action !== next) {
      next.crossFadeFrom(this.action, fade, false);
      this.blendUntil = Math.max(this.blendUntil, this.mixer.time + fade);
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
