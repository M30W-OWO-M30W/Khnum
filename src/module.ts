/**
 * Foundry entry point. STATUS: not yet run inside Foundry (see foundry/binding.ts).
 */
import { MODULE_ID } from "./core/constants";
import { EventStream } from "./core/events";
import { TokenBinding } from "./foundry/binding";
import { readChatMessage, readHpChange } from "./systems/pf2e";

const events = new EventStream();
let binding: TokenBinding | null = null;
const shownDown = new Set<string>();

Hooks.once("init", () => {
  game.settings.register(MODULE_ID, "enabled", {
    name: "KHNUM.Settings.Enabled.Name",
    hint: "KHNUM.Settings.Enabled.Hint",
    scope: "client",
    config: true,
    type: Boolean,
    default: true,
    requiresReload: true,
  });
  game.settings.register(MODULE_ID, "idleRate", {
    name: "KHNUM.Settings.IdleRate.Name",
    hint: "KHNUM.Settings.IdleRate.Hint",
    scope: "client",
    config: true,
    type: Number,
    default: 12,
    range: { min: 2, max: 30, step: 1 },
  });
  // Development aid: a model shown for every token that has none assigned.
  game.settings.register(MODULE_ID, "fallbackModel", { scope: "client", config: false, type: String, default: "" });
  game.modules.get(MODULE_ID).api = { events, get binding() { return binding; } };
});

function tick(): void {
  binding?.tick(canvas.app.ticker.deltaMS / 1000);
}

Hooks.on("canvasReady", () => {
  if (!game.settings.get(MODULE_ID, "enabled")) return;
  binding = new TokenBinding(events, {
    fallbackModel: game.settings.get(MODULE_ID, "fallbackModel") || undefined,
    idleRate: game.settings.get(MODULE_ID, "idleRate"),
  });
  for (const token of canvas.tokens.placeables) void binding.attach(token);
  canvas.app.ticker.add(tick);
});

Hooks.on("canvasTearDown", () => {
  canvas.app?.ticker.remove(tick);
  binding?.dispose();
  binding = null;
  shownDown.clear();
});

Hooks.on("drawToken", (token: any) => void binding?.attach(token));
Hooks.on("refreshToken", (token: any) => binding?.apply(token));
Hooks.on("destroyToken", (token: any) => binding?.detach(token.id));

Hooks.on("createChatMessage", (message: any) => {
  if (game.system.id !== "pf2e") return;
  for (const event of readChatMessage(message)) events.emit(event);
});

Hooks.on("updateActor", (actor: any, _changed: unknown, options: any) => {
  if (game.system.id !== "pf2e") return;
  const hp = actor.system?.attributes?.hp?.value;
  for (const token of actor.getActiveTokens?.() ?? []) {
    for (const event of readHpChange(token.id, options?.damageTaken, hp, shownDown.has(token.id))) {
      if (event.type === "downed") shownDown.add(token.id);
      if (event.type === "revived") shownDown.delete(token.id);
      events.emit(event);
    }
  }
});
