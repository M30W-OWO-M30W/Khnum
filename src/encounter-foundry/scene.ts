/** Native Foundry v14 scene. All geometry is in the same 9 × 7 space as the WebGL board. */
import { MODULE_ID } from "../core/constants";
import { start, type Role } from "../encounter/rules";

export const SIZE = 200;
export const WIDTH = 9;
export const HEIGHT = 7;
export const TITLE = "The Sunken Bell";
const ART = `modules/${MODULE_ID}/encounter`;
export const CAST = start().units;
export const marker = (document: any) => document?.flags?.[MODULE_ID]?.sunkenBell;

export function isSunkenBellScene(scene: any = typeof canvas === "undefined" ? null : canvas?.scene): boolean {
  const stamp = marker(scene);
  return Boolean(scene?.id && stamp?.kind === "scene" && stamp.sceneId === scene.id);
}

// Stable IDs from the two system packs in PF2e 8.7.2. No third-party actor data or art is distributed.
const NPC = "pf2e.pathfinder-npc-core";
const MONSTER = "pf2e.pathfinder-monster-core";
const SOURCES = {
  knight: [NPC, "thDJ5N0wUvI1JOa6", "Watch Officer", "Alden"],
  ranger: [NPC, "fpwpA2JmpbwREa5a", "Archer Sentry", "Iria"],
  guard: [MONSTER, "trchDxbDR2TiPMxT", "Skeleton Guard", "Bell sentinel"],
  warden: [MONSTER, "FH58AcRBZIfrHKvv", "Skeletal Champion", "The Warden"],
} as const;
export const ROLES = Object.keys(SOURCES) as Role[];

export async function actorSource(role: Role, sceneId: string) {
  const [packId, id, sourceName, name] = SOURCES[role];
  const pack = game.packs.get(packId);
  if (!pack) throw new Error(`PF2e pack ${packId} is unavailable.`);
  const npc = await pack.getDocument(id);
  if (npc?.type !== "npc") throw new Error(`Could not load ${sourceName} from ${packId}. Check PF2e 8.7.2.`);
  // Use the system's import pipeline to keep embedded items and source provenance intact.
  const source = game.actors.fromCompendium(npc, { keepId: false, clearFolder: true, clearOwnership: true });
  delete source._id;
  const hero = role === "knight" || role === "ranger";
  const art = `${ART}/${role}.webp`;
  source.name = `${name} · Sunken Bell`;
  source.img = art;
  source.folder = null;
  source.ownership = { default: 0 };
  source.system.details.alliance = hero ? "party" : "opposition";
  source.flags = { ...source.flags, [MODULE_ID]: { sunkenBell: { kind: "actor", role, sceneId } } };
  source.prototypeToken = {
    ...source.prototypeToken,
    name, actorLink: hero, randomImg: false, texture: { src: art },
    ring: { enabled: false }, sight: { enabled: hero },
  };
  return source;
}

export function sceneSource(sceneId: string, levelId: string, actorIds: string[]) {
  return {
    _id: sceneId, name: TITLE, active: false, navigation: false, thumb: `${ART}/board.webp`,
    width: WIDTH * SIZE, height: HEIGHT * SIZE, padding: 0,
    grid: { type: 1, size: SIZE, distance: 5, units: "ft", color: "#cfebf4", alpha: 0.16 },
    tokenVision: true, initialLevel: levelId,
    levels: [{ _id: levelId, name: "Chapel", elevation: { bottom: 0, top: 30 },
      background: { src: `${ART}/board.webp` } }],
    environment: { darknessLevel: 0.3, darknessLock: true, globalLight: { enabled: true } },
    flags: { [MODULE_ID]: { sunkenBell: { kind: "scene", sceneId, actorIds, seal: [4, 3] } } },
  };
}

export function walls(levelId: string) {
  const segment = (x1: number, y1: number, x2: number, y2: number, gate = false) => ({
    c: [x1 * SIZE, y1 * SIZE, x2 * SIZE, y2 * SIZE],
    move: 20, light: 20, sight: 20, sound: 20, dir: 0, door: gate ? 1 : 0, ds: 0,
    levels: [levelId],
    ...(gate && { flags: { [MODULE_ID]: { sunkenBell: { kind: "gate" } } } }),
  });
  const square = (x: number, y: number) => [
    segment(x, y, x + 1, y), segment(x + 1, y, x + 1, y + 1),
    segment(x + 1, y + 1, x, y + 1), segment(x, y + 1, x, y),
  ];
  return [
    ...square(2, 2), ...square(6, 2), ...square(2, 4), ...square(6, 4),
    ...square(3, 1), ...square(5, 1), segment(4, 2, 5, 2, true),
  ];
}

export function lights(levelId: string) {
  const glow = (x: number, z: number, color: string, bright: number, dim: number) => ({
    x: SIZE * (x + 0.5), y: SIZE * (z + 0.5), elevation: 2, levels: [levelId],
    walls: true, vision: false, config: { bright, dim, color, alpha: 0.27, attenuation: 0.55 },
  });
  return [glow(4, 3, "#ffbb5b", 4, 13), glow(4, 0, "#74cbfb", 2, 11), glow(4, 6, "#ffd496", 3, 10)];
}

export async function tokenSources(scene: any, level: string, actors: any[]) {
  return Promise.all(CAST.map(async ({ role, id, x, z, name, team }) => {
    const actor = actors.find(a => marker(a)?.role === role);
    if (!actor) throw new Error(`Missing imported actor for ${role}.`);
    const hero = team === "party";
    const token = await actor.getTokenDocument({
      name, x: x * SIZE, y: z * SIZE, elevation: 0, level, actorLink: hero,
      texture: { src: `${ART}/${role}.webp` }, sight: { enabled: hero },
      disposition: hero ? 1 : -1, hidden: false,
      flags: { [MODULE_ID]: { model: `${ART}/${role}.glb`, sunkenBell: { kind: "token", key: id } } },
    }, { parent: scene });
    const data = token.toObject();
    delete data._id;
    return data;
  }));
}
