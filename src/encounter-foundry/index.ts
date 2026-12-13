import { actorSource, CAST, isSunkenBellScene, lights, marker, ROLES, sceneSource, TITLE, tokenSources, walls } from "./scene";

export { isSunkenBellScene } from "./scene";
export { readSunkenBellState, registerSunkenBellBridge } from "./bridge";

const confirm = (title: string, content: string) => foundry.applications.api.DialogV2.confirm({
  window: { title }, content, rejectClose: false, modal: true, no: { default: true },
});

function eligible() {
  if (!game.user?.isGM) {
    ui.notifications.warn("Only a GM can install or remove The Sunken Bell.");
    return false;
  }
  if (game.system?.id !== "pf2e" || Number(game.release?.generation) !== 14) {
    ui.notifications.warn("The Sunken Bell requires Foundry v14 and the Pathfinder Second Edition system.");
    return false;
  }
  return true;
}

const existing = () => game.scenes.find((s: any) => isSunkenBellScene(s));

function existingNotice(scene: any) {
  ui.notifications.info(`${TITLE} is already installed. Find it in Scenes.`);
  return scene;
}

async function embed(scene: any, kind: string, data: any[]) {
  const docs = await scene.createEmbeddedDocuments(kind, data);
  if (docs.length !== data.length) throw new Error(`Foundry did not create all ${kind} documents.`);
}

function inUse(actor: any) {
  const id = actor.id;
  if (actor.parties?.size || game.users?.some((u: any) => u.character?.id === id)) return true;
  return game.scenes.some((s: any) => s.tokens.some((t: any) => t.actorId === id)) ||
    game.combats?.some((c: any) => c.combatants.some((t: any) => t.actorId === id));
}

function ownActor(a: any, sceneId: string) {
  const tag = marker(a);
  return tag?.kind === "actor" && tag.sceneId === sceneId && ROLES.includes(tag.role);
}

// Remove only our original imports, only after the associated scene was removed.
// Anything reused in another scene or combat remains with its owner.
async function cleanActors(ids: string[], sceneId: string) {
  let kept = 0;
  for (const id of new Set(ids)) {
    const actor = game.actors.get(id);
    if (!actor) continue;
    if (!ownActor(actor, sceneId) || inUse(actor)) {
      kept++;
      continue;
    }
    try {
      if (!await actor.delete()) kept++;
    } catch (error) {
      console.warn("Khnum | Could not remove a Sunken Bell actor", error);
      kept++;
    }
  }
  return kept;
}

async function performInstall() {
  if (!eligible()) return null;
  const prior = existing();
  if (prior) return existingNotice(prior);
  const yes = await confirm(`Install ${TITLE}?`, [
    "<p>Create one inactive scene with five tokens, four new NPC actors copied from the PF2e system, walls, a door and three lights?</p>",
    "<p>The GM can run both heroes. To invite players, assign ownership of Alden and Iria and then activate the scene. Use the door control when a hero reaches the gold seal.</p>",
    "<p>No existing scene, party or player permission is changed.</p>",
  ].join(""));
  if (yes !== true || !eligible()) return null;
  const sceneId = foundry.utils.randomID();
  const levelId = foundry.utils.randomID();
  let scene: any;
  let actors: any[] = [];
  try {
    // Finish all compendium reads before the first world write.
    const sources = await Promise.all(ROLES.map(role => actorSource(role, sceneId)));
    const concurrent = existing();
    if (concurrent) return existingNotice(concurrent);
    actors = await game.actors.documentClass.createDocuments(sources, { keepEmbeddedIds: true });
    if (actors.length !== ROLES.length || !actors.every(a => ownActor(a, sceneId))) {
      throw new Error("The PF2e actor import was incomplete.");
    }
    scene = await game.scenes.documentClass.create(
      sceneSource(sceneId, levelId, actors.map(a => a.id)),
      { keepId: true, keepEmbeddedIds: true },
    );
    if (!isSunkenBellScene(scene) || !scene.levels.get(levelId)) {
      throw new Error("The scene or its chapel level could not be created.");
    }
    await embed(scene, "Wall", walls(levelId));
    await embed(scene, "AmbientLight", lights(levelId));
    await embed(scene, "Token", await tokenSources(scene, levelId, actors));
    if (scene.tokens.size !== CAST.length) throw new Error("Unexpected number of native tokens.");
    ui.notifications.info("Sunken Bell installed. Open Scenes to view it. Assign Alden and Iria before activating for players.");
    return scene;
  } catch (error) {
    console.error("Khnum | Sunken Bell install failed", error);
    // A failed create can still leave documents in the world. Identify this transaction by random scene ID.
    const partial = scene ?? game.scenes.get(sceneId);
    if (partial && marker(partial)?.sceneId === sceneId && !partial.active && !partial.isView) {
      try { await partial.delete(); } catch (e) { console.warn("Khnum | Partial scene retained", e); }
    }
    const created = game.actors.filter((a: any) => ownActor(a, sceneId)).map((a: any) => a.id);
    const kept = game.scenes.get(sceneId) ? 1 : await cleanActors(created, sceneId);
    ui.notifications.error(`Could not install The Sunken Bell. ${error instanceof Error ? error.message : "See the console."}${kept ? " Check Scenes and Actors for remaining imports." : ""}`);
    return null;
  }
}

let installing: Promise<any> | undefined;
export function installSunkenBell(): Promise<any> {
  return installing ??= performInstall().finally(() => { installing = undefined; });
}

export async function removeSunkenBell(sceneId: string): Promise<boolean> {
  if (!eligible() || installing || !sceneId) return false;
  const scene = game.scenes.get(sceneId);
  if (!scene || !isSunkenBellScene(scene)) return false;
  const busy = () => scene.active || scene.isView || game.combats?.some((c: any) => (c.scene?.id ?? c.scene) === sceneId);
  if (busy()) {
    ui.notifications.warn("End the encounter and switch to a different active and viewed scene before removal.");
    return false;
  }
  const yes = await confirm(`Remove ${TITLE}?`, [
    "<p>Delete the installed scene and its original imported actors, including edits to them? This cannot be undone.</p>",
    "<p>Actors still on another map, in combat, in a party or assigned as a user's character will stay. Duplicate anything else you want to keep first.</p>",
  ].join(""));
  if (yes !== true || !eligible() || busy() || game.scenes.get(sceneId) !== scene || !isSunkenBellScene(scene)) return false;
  const ids = marker(scene)?.actorIds;
  if (!Array.isArray(ids)) return false;
  try {
    if (!await scene.delete()) return false;
    const kept = await cleanActors(ids, sceneId);
    ui.notifications.info(`Sunken Bell removed.${kept ? " Some actors were retained. Check the Actors sidebar." : ""}`);
    return true;
  } catch (error) {
    console.error("Khnum | Could not complete Sunken Bell removal", error);
    ui.notifications.error("Removal incomplete. Check Scenes and Actors.");
    return false;
  }
}
