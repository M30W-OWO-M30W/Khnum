/** Foundry 14.371, PF2e 8.7.2. Integration requires a live-world smoke test.
 * https://foundryvtt.com/api/v14/modules/hookEvents.html */
import { MODULE_ID } from "./core/constants";
import { EventStream } from "./core/events";
import { TokenBinding } from "./foundry/binding";
import { eligible, inView, modelPath, observable } from "./foundry/access";
import { EncounterLauncher } from "./foundry/encounter";
import { installSunkenBell, removeSunkenBell, readSunkenBellState } from "./encounter-foundry";
import { readChatMessage } from "./systems/pf2e";

const events = new EventStream();
let binding: TokenBinding | null = null;
let ticker: any;
let failed = false;
let activeScene = false;
let otherRenderer = false;
const launcher = new EncounterLauncher(stop, start);
const settings = (name: string) => game.settings.get(MODULE_ID, name);

Hooks.once("init", () => {
  game.settings.register(MODULE_ID, "enabled", {
    name: "KHNUM.Settings.Enabled.Name", hint: "KHNUM.Settings.Enabled.Hint",
    scope: "client", config: true, type: Boolean, default: true, onChange: restart,
  });
  game.settings.register(MODULE_ID, "idleRate", {
    name: "KHNUM.Settings.IdleRate.Name", hint: "KHNUM.Settings.IdleRate.Hint",
    scope: "client", config: true, type: Number, default: 8, range: { min: 2, max: 15, step: 1 },
    onChange: (value: number) => { if (binding) binding.sheet.idleRate = value; },
  });
  game.settings.register(MODULE_ID, "quality", {
    name: "KHNUM.Settings.Quality.Name", hint: "KHNUM.Settings.Quality.Hint",
    scope: "client", config: true, type: String, default: "balanced",
    choices: { light: "KHNUM.Settings.Economy", balanced: "KHNUM.Settings.Balanced", high: "KHNUM.Settings.High" },
    onChange: restart,
  });
  game.settings.register(MODULE_ID, "fallbackModel", {
    scope: "client", config: false, type: String, default: "", onChange: restart,
  });
  game.modules.get(MODULE_ID).api = {
    events,
    get binding() { return binding; },
    openEncounter: launcher.openEncounter.bind(launcher),
    closeEncounter: () => launcher.closeEncounter(),
    installSunkenBell, removeSunkenBell, readSunkenBellState,
  };
});

function stop(): void {
  ticker?.remove(tick);
  ticker = null;
  const old = binding;
  binding = null;
  old?.dispose();
}

function fail(error?: unknown): void {
  if (failed) return;
  failed = true;
  stop();
  console.warn("[khnum] Animated figures unavailable. Using native tokens.", error);
  ui.notifications?.warn("Khnum restored native tokens. Toggle animated miniatures to retry.");
}

function tick(): void {
  if (document.hidden || !canvas?.ready) return;
  try { binding?.tick(ticker.deltaMS / 1000); }
  catch (error) { fail(error); }
}

function canRender(): boolean {
  return activeScene && !failed && !launcher.open && !otherRenderer && !game.Levels3DPreview?._active &&
    canvas?.ready && !!canvas.app?.ticker && settings("enabled");
}

function start(): void {
  if (!canRender() || binding) return;
  try {
    const fallbackModel = settings("fallbackModel") || undefined;
    const tokens = canvas.tokens.placeables;
    // No extra WebGL context for worlds with no eligible models.
    if (!tokens.some((t: any) => eligible(t) && inView(t) && modelPath(t, fallbackModel))) return;
    binding = new TokenBinding(events, {
      fallbackModel, idleRate: settings("idleRate"), quality: settings("quality"), onFailure: fail,
    });
    ticker = canvas.app.ticker;
    ticker.add(tick);
    for (const token of tokens) refresh(token);
  } catch (error) { fail(error); }
}

function restart(): void {
  stop();
  failed = false;
  start();
}

function refresh(token: any): void {
  if (!binding) {
    if (canRender() && eligible(token) && inView(token) && modelPath(token, settings("fallbackModel"))) start();
    return;
  }
  void binding.attach(token).catch(fail);
}

Hooks.on("getSceneControlButtons", (controls: any) => launcher.controls(controls));
Hooks.on("canvasReady", () => {
  activeScene = true;
  otherRenderer = !!game.Levels3DPreview?._active;
  restart();
});
Hooks.on("canvasTearDown", () => {
  activeScene = false;
  launcher.closeEncounter(false);
  stop();
});
Hooks.on("3DCanvasToggleMode", (on: boolean) => {
  otherRenderer = on;
  if (on) { launcher.closeEncounter(false); stop(); }
  else queueMicrotask(start);
});
Hooks.on("canvasPan", () => { if (!binding) start(); });
Hooks.on("drawToken", refresh);
Hooks.on("refreshToken", refresh);
Hooks.on("destroyToken", (token: any) => binding?.detach(token.id, token));
Hooks.on("updateToken", (doc: any) => {
  if (!doc.object) return;
  refresh(doc.object);
  binding?.reconcileHealth(doc.object);
});

Hooks.on("createChatMessage", (message: any) => {
  if (!binding || game.system.id !== "pf2e" || !canvas?.ready ||
      !message.visible || !message.isContentVisible || !canvas.scene?.id) return;
  for (const event of readChatMessage(message, canvas.scene.id)) {
    if (!observable(canvas.tokens.get(event.tokenId))) continue;
    if (event.type === "attacked" && event.targetTokenId && !observable(canvas.tokens.get(event.targetTokenId))) {
      event.targetTokenId = undefined;
    }
    events.emit(event);
  }
});

function refreshActor(actor: any, damage?: number): void {
  if (!activeScene || game.system.id !== "pf2e") return;
  for (const token of actor?.getActiveTokens?.() ?? []) {
    refresh(token);
    binding?.reconcileHealth(token, damage);
  }
}
Hooks.on("updateActor", (actor: any, _changed: unknown, options: any) =>
  refreshActor(actor, options?.damageUndo ? undefined : options?.damageTaken));
for (const hook of ["createItem", "deleteItem", "updateItem"]) {
  Hooks.on(hook, (item: any) => { if (item.type === "condition") refreshActor(item.actor); });
}
Hooks.on("updateCombatant", (combatant: any) => refreshActor(combatant.actor));
