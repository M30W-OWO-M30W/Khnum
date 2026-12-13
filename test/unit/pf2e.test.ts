import { describe, expect, it } from "vitest";
import { readChatMessage, readHpChange, tokenIdFromUuid } from "../../src/systems/pf2e";

// Shapes follow PF2e's chat-message flag definitions (src/module/chat-message/data.ts).
// These are hand-built; recorded messages from a live world should replace them.
const strike = (extra: Record<string, unknown> = {}) => ({
  speaker: { token: "tokA" },
  flags: {
    pf2e: {
      context: {
        type: "attack-roll",
        token: "tokA",
        outcome: "success",
        domains: ["attack", "attack-roll", "strike-attack-roll"],
        options: ["item:melee", "item:type:weapon"],
        target: { actor: "Scene.s1.Token.tokB.Actor.a2", token: "Scene.s1.Token.tokB" },
        ...extra,
      },
    },
  },
});

describe("PF2e chat reader", () => {
  it("reads a melee strike with its target and outcome", () => {
    expect(readChatMessage(strike())).toEqual([{ type: "attacked", tokenId: "tokA", targetTokenId: "tokB", kind: "melee", outcome: "success" }]);
  });

  it("tells ranged, unarmed and spell attacks apart", () => {
    expect(readChatMessage(strike({ options: ["item:ranged"] }))[0]).toMatchObject({ kind: "ranged" });
    expect(readChatMessage(strike({ options: ["item:melee", "item:category:unarmed"] }))[0]).toMatchObject({ kind: "unarmed" });
    expect(readChatMessage(strike({ domains: ["spell-attack-roll"], options: [] }))[0]).toMatchObject({ kind: "spell" });
  });

  it("keeps an attack with no target or unknown outcome, without inventing either", () => {
    const [event] = readChatMessage(strike({ target: null, outcome: "weird" }));
    expect(event).toEqual({ type: "attacked", tokenId: "tokA", targetTokenId: undefined, kind: "melee", outcome: undefined });
  });

  it("reads a spell being cast from the speaker", () => {
    expect(readChatMessage({ speaker: { token: "tokC" }, flags: { pf2e: { context: { type: "spell-cast" } } } })).toEqual([{ type: "cast", tokenId: "tokC" }]);
  });

  it("shows nothing for rolls that are not actions on the map", () => {
    for (const type of ["damage-roll", "saving-throw", "skill-check", "damage-taken", "self-effect"]) {
      expect(readChatMessage({ speaker: { token: "t" }, flags: { pf2e: { context: { type } } } })).toEqual([]);
    }
    expect(readChatMessage({})).toEqual([]);
    expect(readChatMessage({ flags: { pf2e: { context: { type: "attack-roll" } } } })).toEqual([]); // no token known
  });

  it("parses token ids out of uuids", () => {
    expect(tokenIdFromUuid("Scene.abc.Token.xyz")).toBe("xyz");
    expect(tokenIdFromUuid("Scene.abc.Token.xyz.Actor.q")).toBe("xyz");
    expect(tokenIdFromUuid("xyz")).toBe("xyz");
    expect(tokenIdFromUuid("Actor.abc")).toBeUndefined();
    expect(tokenIdFromUuid(null)).toBeUndefined();
  });
});

describe("PF2e hit point reader", () => {
  it("reports damage, and going down at zero", () => {
    expect(readHpChange("t", 7, 12, false)).toEqual([{ type: "damaged", tokenId: "t", amount: 7 }]);
    expect(readHpChange("t", 12, 0, false)).toEqual([
      { type: "damaged", tokenId: "t", amount: 12 },
      { type: "downed", tokenId: "t" },
    ]);
  });

  it("reports healing, and getting back up", () => {
    expect(readHpChange("t", -5, 5, true)).toEqual([
      { type: "healed", tokenId: "t", amount: 5 },
      { type: "revived", tokenId: "t" },
    ]);
  });

  it("does not repeat downed, and says nothing when nothing is known", () => {
    expect(readHpChange("t", 3, 0, true)).toEqual([{ type: "damaged", tokenId: "t", amount: 3 }]);
    expect(readHpChange("t", undefined, undefined, false)).toEqual([]);
  });
});

describe("PF2e visibility and scene isolation", () => {
  const local = { ...strike(), speaker: { token: "tokA", scene: "s1" } };
  it("ignores private, blind and rerolled messages", () => {
    expect(readChatMessage({ ...local, visible: false }, "s1")).toEqual([]);
    expect(readChatMessage({ ...local, isContentVisible: false }, "s1")).toEqual([]);
    expect(readChatMessage(strike({isReroll: true}))).toEqual([]);
  });
  it("checks scene before collapsing UUIDs and rejects mismatched speakers", () => {
    expect(readChatMessage(local, "other")).toEqual([]);
    expect(readChatMessage(strike(), "s1")).toEqual([]);
    expect(readChatMessage({ ...strike(), speaker: { token: "B" } })).toEqual([]);
    expect(readChatMessage({ ...local, speaker: { token: "tokA", scene: "s2" } }, "s2")[0])
      .toMatchObject({tokenId: "tokA", targetTokenId: undefined});
    expect(readChatMessage(local, "s1")[0]).toMatchObject({targetTokenId: "tokB"});
  });
  it("does not throw when context options are malformed", () => {
    expect(readChatMessage(strike({options: {foo: true}}))).toEqual([]);
    expect(readChatMessage(strike({domains: 9}))).toEqual([]);
  });
});
