import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { EncounterLauncher } from "../../src/foundry/encounter";

const scenes = vi.hoisted(() => ({install: vi.fn(), subscribe: vi.fn(), clear: vi.fn(), live: vi.fn()}));
vi.mock("../../src/encounter-foundry", () => ({
  installSunkenBell: scenes.install, isSunkenBellScene: scenes.live, registerSunkenBellBridge: scenes.subscribe,
}));

class ElementStub extends EventTarget {
  style = {cssText:""};
  children: ElementStub[] = [];
  open = false;
  src = "";
  isConnected = true;
  contentWindow = Object.assign(new EventTarget(), { focus: vi.fn() });
  setAttribute() {}
  append(...children: ElementStub[]) { this.children.push(...children); }
  showModal() { this.open = true; }
  close() { this.open = false; }
  remove() { this.isConnected = false; }
  focus = vi.fn();
}

const suspend = vi.fn();
const resume = vi.fn();
let launcher: EncounterLauncher;
let dialog: ElementStub;
let parent: EventTarget;
let focusTarget: ElementStub;

beforeEach(() => {
  vi.clearAllMocks();
  scenes.subscribe.mockReturnValue(scenes.clear);
  scenes.live.mockReturnValue(true);
  launcher = new EncounterLauncher(suspend, resume);
  parent = Object.assign(new EventTarget(), {location:{origin:"https://vtt.test"}});
  vi.stubGlobal("window", parent);
  vi.stubGlobal("HTMLElement", ElementStub);
  vi.stubGlobal("game", {user:{isGM:false}});
  vi.stubGlobal("ui", {notifications:{warn:vi.fn()}});
  vi.stubGlobal("foundry", {utils:{getRoute:(s:string)=>"/host/"+s}});
  focusTarget = new ElementStub();
  vi.stubGlobal("document", {activeElement:focusTarget,createElement:()=>new ElementStub(),
    body:{append:(element:ElementStub) => { dialog = element; }}});
});
afterEach(() => { launcher.closeEncounter(); vi.unstubAllGlobals(); });

describe("Foundry encounter launcher", () => {
  it("registers player, GM and live buttons only when applicable", () => {
    const tools = () => {
      const controls = {tokens:{tools:{}}};
      launcher.controls(controls);
      return controls.tokens.tools as any;
    };
    scenes.live.mockReturnValue(false);
    expect(Object.keys(tools())).toEqual(["khnumPlay"]);
    scenes.live.mockReturnValue(true);
    game.user.isGM = true;
    const gm = tools();
    expect(Object.keys(gm)).toEqual(["khnumPlay","khnumLive","khnumInstall"]);
    expect(scenes.install).not.toHaveBeenCalled();
    gm.khnumInstall.onChange();
    expect(scenes.install).toHaveBeenCalledOnce();
  });

  it("opens one routed frame, restores focus and resumes figures exactly once", () => {
    launcher.openEncounter();
    const [close, frame] = dialog.children;
    launcher.openEncounter();
    expect(frame.src).toBe("/host/modules/khnum/encounter/index.html");
    expect(scenes.subscribe).not.toHaveBeenCalled();
    expect(suspend).toHaveBeenCalledOnce();
    expect(dialog.open).toBe(true);
    close.dispatchEvent(new Event("click"));
    launcher.closeEncounter();
    expect(frame.isConnected || dialog.isConnected || launcher.open).toBe(false);
    expect(resume).toHaveBeenCalledOnce();
    expect(focusTarget.focus).toHaveBeenCalledOnce();
  });

  it("closes a focused live frame with Escape and tears down its bridge", () => {
    launcher.openEncounter({live:true});
    const frame = dialog.children[1];
    expect(frame.src).toBe("/host/modules/khnum/encounter/index.html?live=1");
    expect(scenes.subscribe).toHaveBeenCalledWith(frame);
    frame.dispatchEvent(new Event("load"));
    frame.contentWindow.dispatchEvent(Object.assign(new Event("keydown"), {key:"Escape"}));
    expect(scenes.clear).toHaveBeenCalledOnce();
    expect(launcher.open).toBe(false);
    expect(resume).toHaveBeenCalledOnce();
  });

  it("ignores messages from other sources and does not resume on scene teardown", () => {
    launcher.openEncounter({live:true});
    const source = dialog.children[1].contentWindow;
    const send = (origin:string, win:any) => parent.dispatchEvent(
      Object.assign(new Event("message"), {data:{type:"khnum:close"},origin,source:win}));
    send("https://vtt.test", {});
    send("https://elsewhere.test", source);
    expect(launcher.open).toBe(true);
    launcher.closeEncounter(false);
    send("https://vtt.test", source);
    expect(resume).not.toHaveBeenCalled();
    expect(scenes.clear).toHaveBeenCalledOnce();
  });

  it("keeps the existing renderer when live mode is unavailable or another engine is running", () => {
    scenes.live.mockReturnValue(false);
    launcher.openEncounter({live:true});
    game.Levels3DPreview = {_active:true};
    launcher.openEncounter();
    expect(suspend).not.toHaveBeenCalled();
    expect(ui.notifications.warn).toHaveBeenCalledTimes(2);
  });
});
