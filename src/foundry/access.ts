import { FLAGS, MODULE_ID } from "../core/constants";

/** Foundry v14 Token.isVisible is user-relative. Detection-only silhouettes,
 * preview clones and secret dispositions must keep Foundry's presentation.
 * https://foundryvtt.com/api/v14/classes/foundry.canvas.placeables.Token.html */
export function observable(token: any, renderedOnly = false): boolean {
  if (!token?.id || !token.document || token.destroyed || token.isPreview || token.detectionFilter) return false;
  if (!canvas?.ready || !canvas.scene?.id || canvas.tokens?.get(token.id) !== token) return false;
  if (token.visible === false || token.isFilteredOut || token.document.isSecret) return false;
  if (token.document.parent?.id !== canvas.scene.id) return false;
  if (token.document.hidden && !game.user?.isGM) return false;
  if (token.document.level && canvas.level && token.document.level !== canvas.level.id) return false;
  // isVisible can trigger a full perception query. Trust the native rendered flag
  // between refreshes, but check again before every new load and combat hint.
  if (renderedOnly && token.visible === true) return true;
  return token.isVisible === true && !token.detectionFilter;
}

export function eligible(token: any, renderedOnly = false): boolean {
  return observable(token, renderedOnly) && !!token.mesh && !token.mesh.destroyed && !token.hasDynamicRing && !token.isVideo;
}

export function healthVisible(actor: any): boolean {
  if (!actor || game.system.id !== "pf2e") return false;
  if (game.user?.isGM || actor.hasPlayerOwner) return true;
  // Fail closed on systems with an unknown secret-damage setting.
  try { return game.settings.get("pf2e", "metagame_secretDamage") === false; }
  catch { return false; }
}

/** Only same-world data paths are supported. Route prefixes matter for hosted games. */
export function modelPath(token: any, fallback?: string): string | undefined {
  const path = token.document.getFlag(MODULE_ID, FLAGS.model) ??
    token.actor?.getFlag(MODULE_ID, FLAGS.model) ?? fallback;
  if (typeof path !== "string" || !path || !/\.glb$/i.test(path) || /[:?#\\]/.test(path) || path.startsWith("//")) return;
  return foundry.utils.getRoute(path.replace(/^\//, ""));
}

/** Project the footprint through the canvas transform, allowing room for tall poses. */
export function inView(token: any): boolean {
  const screen = canvas.app?.screen;
  const m = canvas.stage?.worldTransform;
  const p = token.center;
  if (!screen || !m || !p) return true;
  const x = m.a * p.x + m.c * p.y + m.tx;
  const y = m.b * p.x + m.d * p.y + m.ty;
  const pad = Math.max(token.w || 0, token.h || 0, canvas.grid?.size || 0) * 3 * Math.hypot(m.a, m.b);
  return x >= -pad && y >= -pad && x <= screen.width + pad && y <= screen.height + pad;
}
