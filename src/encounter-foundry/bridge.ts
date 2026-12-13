import { CAST, HEIGHT, isSunkenBellScene, marker, SIZE, WIDTH } from "./scene";

interface LiveToken {
  id: string;
  key: string;
  x: number;
  z: number;
  controlled: boolean;
  owned: boolean;
  defeated: boolean;
}

export interface SunkenBellState {
  type: "khnum:scene";
  sceneId: string | null;
  tokens: LiveToken[];
  visibleCells: string[];
  gateOpen?: boolean;
}

const blank = (): SunkenBellState => ({ type: "khnum:scene", sceneId: null, tokens: [], visibleCells: [] });
const keys = new Set(CAST.map(unit => unit.id));

/** Project only current native visibility. Never send documents, private actor values or fog history. */
export function readSunkenBellState(): SunkenBellState {
  const state = blank();
  try {
    if (!game.user || !canvas?.ready || !isSunkenBellScene()) return state;
    const scene = canvas.scene;
    const gm = game.user.isGM === true;
    if (scene.grid.size !== SIZE || scene.width !== WIDTH * SIZE || scene.height !== HEIGHT * SIZE || scene.padding !== 0) return state;
    state.sceneId = scene.id;
    if (!gm && (!scene.tokenVision || !canvas.visibility?.initialized || typeof canvas.visibility.testVisibility !== "function")) return state;

    for (let z = 0; z < HEIGHT; z++) {
      for (let x = 0; x < WIDTH; x++) {
        const center = { x: (x + 0.5) * SIZE, y: (z + 0.5) * SIZE, elevation: 0 };
        if (gm || canvas.visibility.testVisibility(center, { tolerance: 0 }) === true) state.visibleCells.push(`${x},${z}`);
      }
    }
    const door = scene.walls.find((wall: any) => marker(wall)?.kind === "gate");
    if (door && (gm || (state.visibleCells.length && door.object?.doorControl?.isVisible === true))) state.gateOpen = door.ds === 1;

    const seen = new Set<string>();
    for (const t of canvas.tokens.placeables) {
      const doc = t.document;
      const key = marker(doc)?.key;
      if (!keys.has(key) || seen.has(key) || !doc?.id || t.destroyed || t.isPreview || doc.parent?.id !== scene.id) continue;
      if (canvas.level?.id && doc.level && doc.level !== canvas.level.id) continue;
      // Use the current rendered center during movement, never an invisible destination.
      const x = Math.floor(t.center.x / SIZE);
      const z = Math.floor(t.center.y / SIZE);
      if (!state.visibleCells.includes(`${x},${z}`)) continue;
      if (!gm && (doc.hidden || doc.isSecret || t.visible !== true || t.isVisible !== true || t.detectionFilter || t.isFilteredOut)) continue;
      seen.add(key);
      const owned = gm || t.isOwner === true;
      state.tokens.push({
        id: doc.id, key, x, z, controlled: t.controlled === true, owned,
        defeated: t.combatant?.defeated === true || (owned && t.actor?.isDead === true),
      });
    }
    return state;
  } catch {
    // Permission, scene transition and API failures must clear previously visible data.
    return blank();
  }
}

/**
 * A local, read-only projection plus native selection. No movement, HP edits, socket
 * broadcasts or combat updates from the frame. Re-evaluate ownership immediately on click.
 */
export function registerSunkenBellBridge(frame: HTMLIFrameElement): () => void {
  const origin = window.location.origin;
  let previous = "";
  let transitioning = false;
  let disposed = false;
  function send(force = false) {
    if (disposed || !frame.contentWindow) return;
    const state = transitioning || document.hidden ? blank() : readSunkenBellState();
    const current = JSON.stringify(state);
    if (force || current !== previous) {
      frame.contentWindow.postMessage(state, origin);
      previous = current;
    }
  }
  function receive(event: MessageEvent) {
    if (disposed || !frame.contentWindow || event.source !== frame.contentWindow || event.origin !== origin) return;
    if (event.data?.type === "khnum:ready") return send(true);
    if (transitioning || document.hidden || event.data?.type !== "khnum:select") return;
    const state = readSunkenBellState();
    const token = state.tokens.find(t => t.id === event.data.id && t.owned);
    if (!token || !state.sceneId || state.sceneId !== canvas.scene?.id) return;
    const placeable = canvas.tokens.get(token.id);
    if (placeable?.isOwner || game.user.isGM) placeable?.control({ releaseOthers: true });
    send();
  }

  const reload = () => send(true);
  const leave = Hooks.on("canvasTearDown", () => { transitioning = true; reload(); });
  const enter = Hooks.on("canvasReady", () => { transitioning = false; reload(); });
  // A bounded poll picks up native perception refreshes and animated positions even
  // when no document changed. Only one such poll exists per open live board.
  const timer = window.setInterval(send, 200);
  window.addEventListener("message", receive);
  document.addEventListener("visibilitychange", reload);
  frame.addEventListener("load", reload);
  send(true);
  return () => {
    disposed = true;
    window.clearInterval(timer);
    window.removeEventListener("message", receive);
    document.removeEventListener("visibilitychange", reload);
    frame.removeEventListener("load", reload);
    Hooks.off("canvasTearDown", leave);
    Hooks.off("canvasReady", enter);
  };
}
