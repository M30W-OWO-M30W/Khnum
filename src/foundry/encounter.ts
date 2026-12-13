import { MODULE_ID } from "../core/constants";
import { installSunkenBell, isSunkenBellScene, registerSunkenBellBridge } from "../encounter-foundry";

interface OpenOptions { live?: boolean }
interface Overlay { live: boolean; close: () => void; focus: () => void }

/** The encounter gets its own browsing context, with Foundry inert while open.
 * The native game keeps running. Only our auxiliary figure renderer is suspended. */
export class EncounterLauncher {
  private overlay?: Overlay;
  constructor(private suspend: () => void, private resume: () => void) {}
  get open() { return !!this.overlay; }

  openEncounter({live = false}: OpenOptions = {}): void {
    if (this.overlay?.live === live) return this.overlay.focus();
    if (live && !isSunkenBellScene()) {
      ui.notifications.warn("View the installed Sunken Bell scene to open its live view.");
      return;
    }
    if (game.Levels3DPreview?._active) {
      ui.notifications.warn("Switch off 3D Canvas before opening The Sunken Bell.");
      return;
    }
    if (this.overlay) this.closeEncounter(false);
    this.suspend();
    const dialog = document.createElement("dialog");
    const frame = document.createElement("iframe");
    const close = document.createElement("button");
    const title = live ? "The Sunken Bell · live scene" : "The Sunken Bell · standalone";
    const previous = document.activeElement;
    dialog.setAttribute("aria-label", title);
    dialog.style.cssText = "position:fixed;inset:0;margin:0;width:100vw;height:100dvh;max-width:none;max-height:none;padding:0;border:0;background:#090f12;overflow:hidden;";
    // Reserve the top strip so the close control never hides the game's controls.
    frame.style.cssText = "position:absolute;inset:32px 0 0;width:100%;height:calc(100% - 32px);border:0;display:block;";
    frame.title = title;
    close.type = "button";
    close.textContent = "← Return to Foundry  ·  Esc";
    close.style.cssText = "position:absolute;inset:0 auto auto 0;margin:0;width:auto;padding:0 16px;height:32px;border:0;color:#f6ead6;font:14px system-ui;background:#17252d;cursor:pointer;";
    const focus = () => frame.contentWindow?.focus();
    const finish = () => this.closeEncounter();
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopImmediatePropagation();
      finish();
    };
    const message = (event: MessageEvent) => {
      if (event.source === frame.contentWindow && event.origin === window.location.origin &&
          event.data?.type === "khnum:close") finish();
    };
    const loaded = () => {
      frame.contentWindow?.addEventListener("keydown", escape, true);
      focus();
    };
    let unsubscribe: (() => void) | undefined;
    this.overlay = {
      live, focus, close: () => {
        window.removeEventListener("keydown", escape, true);
        window.removeEventListener("message", message);
        frame.removeEventListener("load", loaded);
        frame.contentWindow?.removeEventListener("keydown", escape, true);
        close.removeEventListener("click", finish);
        dialog.removeEventListener("cancel", finish);
        dialog.removeEventListener("close", finish);
        try { unsubscribe?.(); }
        finally {
          frame.remove(); // detaching the browsing context tears down its WebGL resources
          if (dialog.open) dialog.close();
          dialog.remove();
          if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
        }
      },
    };
    try {
      window.addEventListener("keydown", escape, true);
      window.addEventListener("message", message);
      frame.addEventListener("load", loaded);
      close.addEventListener("click", finish);
      dialog.addEventListener("cancel", finish);
      dialog.addEventListener("close", finish);
      // https://foundryvtt.com/api/v14/functions/foundry.utils.getRoute.html
      frame.src = foundry.utils.getRoute("modules/" + MODULE_ID + "/encounter/index.html") + (live ? "?live=1" : "");
      dialog.append(close, frame);
      document.body.append(dialog);
      if (live) unsubscribe = registerSunkenBellBridge(frame);
      dialog.showModal();
    } catch (err) {
      finish();
      throw err;
    }
  }

  closeEncounter(resume = true): void {
    const current = this.overlay;
    if (!current) return;
    this.overlay = undefined;
    try { current.close(); }
    finally { if (resume) this.resume(); }
  }

  /** https://foundryvtt.com/api/v14/functions/hookEvents.getSceneControlButtons.html */
  controls(controls: any): void {
    const tools = controls.tokens?.tools;
    if (!tools) return;
    const add = (name: string, title: string, icon: string, onChange: () => void) => {
      tools[name] = { name, title, icon, button: true, visible: true, order: Object.keys(tools).length, onChange };
    };
    add("khnumPlay", "KHNUM.Tools.Play", "fa-solid fa-bell", () => this.openEncounter());
    if (isSunkenBellScene()) add("khnumLive", "KHNUM.Tools.Live", "fa-solid fa-cube", () => this.openEncounter({live: true}));
    if (game.user?.isGM) add("khnumInstall", "KHNUM.Tools.Install", "fa-solid fa-map-location-dot", () => void installSunkenBell());
  }
}
