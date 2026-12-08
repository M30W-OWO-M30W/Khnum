/**
 * Decides which pose a figure should be in. Pure logic with no rendering, so it can be unit tested.
 *
 * Rules:
 *  - The resting pose is "down" if the figure is downed, else "walk" while moving, else "idle".
 *  - attack, cast and hit are one-shots: they play once and then return to the resting pose.
 *  - A one-shot arriving while another plays is queued (at most two wait; extra ones are dropped).
 *  - Going down interrupts everything and empties the queue. A downed figure ignores all but "revived".
 */
import type { AttackKind } from "../core/events";

export type Pose = "idle" | "walk" | "attack" | "cast" | "hit" | "down";

export interface PoseCommand {
  pose: Pose;
  /** For attacks: which family of clip to use. */
  kind?: AttackKind;
  /** Loop until told otherwise (idle, walk), or play once. */
  loop: boolean;
  /** Stay on the last frame when a once-only clip ends (down). */
  hold: boolean;
  /** Cross-fade from the previous clip, in milliseconds. */
  fadeMs: number;
}

export type DirectorInput =
  | { type: "attacked"; kind: AttackKind }
  | { type: "cast" }
  | { type: "damaged" }
  | { type: "downed" }
  | { type: "revived" }
  | { type: "moveStarted" }
  | { type: "moveEnded" };

const MAX_QUEUED = 2;

function command(pose: Pose, kind?: AttackKind): PoseCommand {
  switch (pose) {
    case "idle":
      return { pose, loop: true, hold: false, fadeMs: 200 };
    case "walk":
      return { pose, loop: true, hold: false, fadeMs: 150 };
    case "down":
      return { pose, loop: false, hold: true, fadeMs: 100 };
    default:
      return { pose, kind, loop: false, hold: false, fadeMs: 80 };
  }
}

export class Director {
  private downed = false;
  private moving = false;
  private playingOneShot = false;
  private queue: PoseCommand[] = [];
  current: PoseCommand = command("idle");

  /** True while a once-only clip is playing; the caller redraws such figures every frame. */
  get busy(): boolean {
    return this.playingOneShot || this.current.pose === "walk";
  }

  /** Feed one input. Returns the pose to switch to now, or null if nothing changes yet. */
  handle(input: DirectorInput): PoseCommand | null {
    switch (input.type) {
      case "downed":
        if (this.downed) return null;
        this.downed = true;
        this.queue = [];
        this.playingOneShot = false;
        return this.set(command("down"));
      case "revived":
        if (!this.downed) return null;
        this.downed = false;
        return this.set(this.resting());
      case "moveStarted":
        this.moving = true;
        return this.downed || this.playingOneShot ? null : this.set(command("walk"));
      case "moveEnded":
        this.moving = false;
        return this.downed || this.playingOneShot ? null : this.set(command("idle"));
      case "attacked":
        return this.oneShot(command("attack", input.kind));
      case "cast":
        return this.oneShot(command("cast"));
      case "damaged":
        return this.oneShot(command("hit"));
    }
  }

  /** Call when a once-only clip reaches its end. Returns the next pose, or null to stay (down holds its last frame). */
  finished(): PoseCommand | null {
    if (this.downed) return null;
    if (!this.playingOneShot) return null;
    const next = this.queue.shift();
    if (next) return this.set(next);
    this.playingOneShot = false;
    return this.set(this.resting());
  }

  private oneShot(next: PoseCommand): PoseCommand | null {
    if (this.downed) return null;
    if (this.playingOneShot) {
      if (this.queue.length < MAX_QUEUED) this.queue.push(next);
      return null;
    }
    this.playingOneShot = true;
    return this.set(next);
  }

  private resting(): PoseCommand {
    return command(this.downed ? "down" : this.moving ? "walk" : "idle");
  }

  private set(next: PoseCommand): PoseCommand {
    this.current = next;
    return next;
  }
}
