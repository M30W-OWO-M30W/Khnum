/**
 * The shared vocabulary of things that happen at the table, independent of game system.
 * A system adapter (see systems/pf2e.ts) turns system data into these; everything visual listens to these.
 */

export type Outcome = "criticalFailure" | "failure" | "success" | "criticalSuccess";
export type AttackKind = "melee" | "ranged" | "spell" | "unarmed";

export type GameEvent =
  | { type: "attacked"; tokenId: string; targetTokenId?: string; kind: AttackKind; outcome?: Outcome }
  | { type: "cast"; tokenId: string }
  | { type: "damaged"; tokenId: string; amount: number }
  | { type: "healed"; tokenId: string; amount: number }
  | { type: "downed"; tokenId: string }
  | { type: "revived"; tokenId: string }
  | { type: "moveStarted"; tokenId: string }
  | { type: "moveEnded"; tokenId: string };

type Listener = (event: GameEvent) => void;

/** Minimal synchronous event stream. Local to one browser: nothing here is ever written to the database. */
export class EventStream {
  private listeners = new Set<Listener>();

  on(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  emit(event: GameEvent): void {
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch (err) {
        console.error("[khnum] event listener failed", event, err);
      }
    }
  }
}
