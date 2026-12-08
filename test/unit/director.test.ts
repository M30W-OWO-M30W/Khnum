import { describe, expect, it } from "vitest";
import { Director } from "../../src/figures/director";

describe("Director", () => {
  it("rests in idle and walks while moving", () => {
    const d = new Director();
    expect(d.current.pose).toBe("idle");
    expect(d.handle({ type: "moveStarted" })?.pose).toBe("walk");
    expect(d.busy).toBe(true);
    expect(d.handle({ type: "moveEnded" })?.pose).toBe("idle");
    expect(d.busy).toBe(false);
  });

  it("plays an attack once and returns to idle", () => {
    const d = new Director();
    const attack = d.handle({ type: "attacked", kind: "ranged" });
    expect(attack).toMatchObject({ pose: "attack", kind: "ranged", loop: false });
    expect(d.finished()?.pose).toBe("idle");
  });

  it("queues a hit that lands during an attack, then returns to rest", () => {
    const d = new Director();
    d.handle({ type: "attacked", kind: "melee" });
    expect(d.handle({ type: "damaged" })).toBeNull();
    expect(d.finished()?.pose).toBe("hit");
    expect(d.finished()?.pose).toBe("idle");
  });

  it("drops one-shots beyond the queue limit", () => {
    const d = new Director();
    d.handle({ type: "attacked", kind: "melee" });
    for (let i = 0; i < 5; i++) d.handle({ type: "damaged" });
    expect(d.finished()?.pose).toBe("hit");
    expect(d.finished()?.pose).toBe("hit");
    expect(d.finished()?.pose).toBe("idle");
  });

  it("returns to walking if movement started during an attack", () => {
    const d = new Director();
    d.handle({ type: "attacked", kind: "melee" });
    expect(d.handle({ type: "moveStarted" })).toBeNull();
    expect(d.finished()?.pose).toBe("walk");
  });

  it("going down interrupts an attack, clears the queue and holds", () => {
    const d = new Director();
    d.handle({ type: "attacked", kind: "melee" });
    d.handle({ type: "damaged" });
    expect(d.handle({ type: "downed" })).toMatchObject({ pose: "down", hold: true });
    expect(d.finished()).toBeNull();
    expect(d.handle({ type: "attacked", kind: "melee" })).toBeNull();
    expect(d.handle({ type: "damaged" })).toBeNull();
    expect(d.handle({ type: "moveStarted" })).toBeNull();
    expect(d.current.pose).toBe("down");
  });

  it("revives to the right resting pose", () => {
    const d = new Director();
    d.handle({ type: "downed" });
    expect(d.handle({ type: "revived" })?.pose).toBe("idle");
    d.handle({ type: "downed" });
    d.handle({ type: "moveStarted" });
    expect(d.handle({ type: "revived" })?.pose).toBe("walk");
  });

  it("ignores repeated downed and stray revived", () => {
    const d = new Director();
    expect(d.handle({ type: "revived" })).toBeNull();
    d.handle({ type: "downed" });
    expect(d.handle({ type: "downed" })).toBeNull();
  });
});
