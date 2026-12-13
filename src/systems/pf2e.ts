/**
 * Pathfinder 2e adapter: turns PF2e's own data into the shared event vocabulary.
 * Pure functions over plain objects, so they can be tested against recorded messages
 * and re-checked whenever the PF2e system updates.
 *
 * Rule: when unsure, return nothing. A missing animation is better than a wrong one.
 */
import type { AttackKind, GameEvent, Outcome } from "../core/events";

/** The parts of a PF2e chat message this adapter reads. */
export interface ChatMessageLike {
  visible?: boolean;
  isContentVisible?: boolean;
  speaker?: { scene?: string | null; token?: string | null } | null;
  flags?: {
    pf2e?: {
      context?: {
        type?: string;
        token?: string | null;
        outcome?: string | null;
        options?: string[];
        domains?: string[];
        target?: { actor?: string; token?: string } | null;
        isReroll?: boolean;
      } | null;
    };
  };
}

const OUTCOMES = new Set<string>(["criticalFailure", "failure", "success", "criticalSuccess"]);

/** "Scene.abc.Token.xyz" -> "xyz". Plain ids pass through. */
export function tokenIdFromUuid(uuid: string | null | undefined): string | undefined {
  if (!uuid || typeof uuid !== "string") return undefined;
  const parts = uuid.split(".");
  const at = parts.lastIndexOf("Token");
  if (at >= 0) return parts[at + 1] || undefined;
  return parts.length === 1 ? uuid : undefined;
}

function attackKind(options: string[] = [], domains: string[] = []): AttackKind {
  if (domains.includes("spell-attack-roll") || options.includes("item:type:spell")) return "spell";
  if (options.includes("item:ranged")) return "ranged";
  if (options.includes("item:category:unarmed")) return "unarmed";
  return "melee";
}

/** Events to show for a newly created chat message. */
export function readChatMessage(message: ChatMessageLike, sceneId?: string): GameEvent[] {
  if (message.visible === false || message.isContentVisible === false) return [];
  if (sceneId && message.speaker?.scene !== sceneId) return [];
  const context = message.flags?.pf2e?.context;
  if (!context?.type || context.isReroll) return [];
  if (context.options != null && !Array.isArray(context.options)) return [];
  if (context.domains != null && !Array.isArray(context.domains)) return [];
  const tokenId = context.token ?? message.speaker?.token ?? undefined;
  if (!tokenId || typeof tokenId !== "string" || tokenId.includes(".")) return [];
  if (message.speaker?.token && message.speaker.token !== tokenId) return [];

  if (context.type === "attack-roll") {
    const target = context.target?.token;
    const targetInScene = typeof target === "string" && (!sceneId || !target.includes(".") ||
      target.startsWith("Scene." + sceneId + ".Token."));
    const outcome = context.outcome && OUTCOMES.has(context.outcome) ? (context.outcome as Outcome) : undefined;
    return [
      {
        type: "attacked",
        tokenId,
        targetTokenId: targetInScene ? tokenIdFromUuid(target) : undefined,
        kind: attackKind(context.options ?? [], context.domains ?? []),
        outcome,
      },
    ];
  }
  if (context.type === "spell-cast") return [{ type: "cast", tokenId }];
  return [];
}

/**
 * Events for an actor's hit points changing.
 * PF2e passes `damageTaken` in the update options: positive is damage, negative is healing.
 * `hpNow` is the actor's hit points after the update; `wasDown` is what we showed before it.
 */
export function readHpChange(tokenId: string, damageTaken: number | undefined, hpNow: number | undefined, wasDown: boolean): GameEvent[] {
  const events: GameEvent[] = [];
  if (typeof damageTaken === "number" && damageTaken > 0) events.push({ type: "damaged", tokenId, amount: damageTaken });
  if (typeof damageTaken === "number" && damageTaken < 0) events.push({ type: "healed", tokenId, amount: -damageTaken });
  if (typeof hpNow === "number") {
    if (hpNow <= 0 && !wasDown) events.push({ type: "downed", tokenId });
    if (hpNow > 0 && wasDown) events.push({ type: "revived", tokenId });
  }
  return events;
}

/** No critical health hints when PF2e hides damage. Zero-max actors (e.g. eidolons)
 * cannot be assumed dead. A down pose also covers dying or unconscious creatures.
 * See foundryvtt/pf2e pf2e-8.7.2, actor/base.ts and actor/creature/document.ts. */
export function readDownState(actor: any, defeated = false): boolean | undefined {
  if (!actor) return undefined;
  if (defeated || actor.isDead || actor.hasCondition?.("dying", "unconscious")) return true;
  const hp = actor.system?.attributes?.hp;
  if (!Number.isFinite(hp?.value) || hp.max === 0) return undefined;
  return hp.value <= 0;
}
