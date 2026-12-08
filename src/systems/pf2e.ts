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
  speaker?: { token?: string | null } | null;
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
  if (!uuid) return undefined;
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
export function readChatMessage(message: ChatMessageLike): GameEvent[] {
  const context = message.flags?.pf2e?.context;
  if (!context?.type) return [];
  const tokenId = context.token ?? message.speaker?.token ?? undefined;
  if (!tokenId) return [];

  if (context.type === "attack-roll") {
    const outcome = context.outcome && OUTCOMES.has(context.outcome) ? (context.outcome as Outcome) : undefined;
    return [
      {
        type: "attacked",
        tokenId,
        targetTokenId: tokenIdFromUuid(context.target?.token),
        kind: attackKind(context.options, context.domains),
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
