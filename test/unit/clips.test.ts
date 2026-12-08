import { describe, expect, it } from "vitest";
import { KAYKIT_CLIPS, candidates, clipTableFor } from "../../src/figures/clips";

describe("clip tables", () => {
  it("uses the KayKit table when a model carries KayKit clip names", () => {
    expect(clipTableFor(["Idle", "Walking_A", "Death_A"])).toBe(KAYKIT_CLIPS);
  });

  it("finds every pose on our own figures from their clip names", () => {
    const table = clipTableFor(["Idle", "Walk", "Attack_Chop", "Shoot", "Hit", "Death"]);
    expect(candidates(table, "idle")).toEqual(["Idle"]);
    expect(candidates(table, "walk")).toEqual(["Walk"]);
    expect(candidates(table, "attack", "melee")).toEqual(["Attack_Chop"]);
    expect(candidates(table, "attack", "ranged")).toEqual(["Shoot"]);
    expect(candidates(table, "hit")).toEqual(["Hit"]);
    expect(candidates(table, "down")).toEqual(["Death"]);
  });

  it("falls back to a melee swing when a figure has no clip for the kind of attack", () => {
    const table = clipTableFor(["Idle", "Attack_Chop"]);
    expect(candidates(table, "attack", "spell")).toEqual(["Attack_Chop"]);
  });
});
