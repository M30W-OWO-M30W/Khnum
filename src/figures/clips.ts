/**
 * Maps poses to animation clip names. Until our own character standard fixes one set of names,
 * each rig family gets a table; unknown rigs fall back to guessing from the clip names.
 */
import type { AttackKind } from "../core/events";
import type { Pose } from "./director";

export interface ClipTable {
  idle: string[];
  walk: string[];
  attack: Record<AttackKind, string[]>;
  cast: string[];
  hit: string[];
  down: string[];
}

/** Clip names used by the CC0 KayKit character packs (test art only). */
export const KAYKIT_CLIPS: ClipTable = {
  idle: ["Idle"],
  walk: ["Walking_A", "Walking_B"],
  attack: {
    melee: ["1H_Melee_Attack_Slice_Diagonal", "1H_Melee_Attack_Chop", "1H_Melee_Attack_Slice_Horizontal", "1H_Melee_Attack_Stab"],
    ranged: ["1H_Ranged_Shoot", "2H_Ranged_Shoot", "Throw"],
    spell: ["Spellcast_Shoot", "Spellcast_Raise"],
    unarmed: ["Unarmed_Melee_Attack_Punch_A", "Unarmed_Melee_Attack_Kick"],
  },
  cast: ["Spellcast_Raise", "Spellcast_Long"],
  hit: ["Hit_A", "Hit_B"],
  down: ["Death_A", "Death_B"],
};

const GUESS: Record<Exclude<Pose, "attack">, RegExp> = {
  idle: /^idle|idle$|stand/i,
  walk: /walk/i,
  cast: /cast|spell/i,
  hit: /^hit|hurt|damage|flinch/i,
  down: /death|die|dying|defeat/i,
};

/** Best-effort table for a rig we have no table for. */
export function guessClipTable(clipNames: string[]): ClipTable {
  const find = (re: RegExp) => clipNames.filter((n) => re.test(n));
  const melee = find(/attack|slash|chop|stab|swing|strike/i).filter((n) => !/ranged|shoot|bow/i.test(n));
  const ranged = find(/shoot|ranged|bow|throw/i).filter((n) => !/aim|reload/i.test(n));
  const cast = find(GUESS.cast);
  return {
    idle: find(GUESS.idle),
    walk: find(GUESS.walk),
    attack: { melee, ranged: ranged.length ? ranged : melee, spell: cast.length ? cast : melee, unarmed: find(/punch|kick|unarmed/i).concat(melee) },
    cast,
    hit: find(GUESS.hit),
    down: find(GUESS.down),
  };
}

/** The table for a model: a known rig family when its clip names are present, otherwise a best guess. */
export function clipTableFor(clipNames: string[]): ClipTable {
  const has = new Set(clipNames);
  if (KAYKIT_CLIPS.walk.some((name) => has.has(name))) return KAYKIT_CLIPS;
  return guessClipTable(clipNames);
}

/** Candidate clip names for a pose, most preferred first. */
export function candidates(table: ClipTable, pose: Pose, kind: AttackKind = "melee"): string[] {
  if (pose === "attack") return table.attack[kind].length ? table.attack[kind] : table.attack.melee;
  return table[pose];
}
