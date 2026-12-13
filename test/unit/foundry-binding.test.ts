import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { EventStream } from "../../src/core/events";
import { TokenBinding } from "../../src/foundry/binding";
import { modelPath } from "../../src/foundry/access";
import { readDownState } from "../../src/systems/pf2e";
import { Group } from "three";

const io = vi.hoisted(() => ({
  load: vi.fn(), release: vi.fn(), dispose: vi.fn(), update: vi.fn(), textureDestroyed: vi.fn(),
}));
vi.mock("../../src/figures/library", () => ({
  FigureLibrary: class { load = io.load; release = io.release; dispose = io.dispose; },
}));
vi.mock("../../src/figures/sheet", () => ({
  FigureSheet: class {
    capacity = 2;
    canvas = new EventTarget();
    footY = 0.64;
    cellSquares = 2.6;
    figures = new Map<string, any>();
    get(id: string) { return this.figures.get(id); }
    add(f: any) { this.figures.set(f.id, f); return true; }
    remove(id: string) { this.figures.get(id)?.dispose(); this.figures.delete(id); }
    update(dt: number) {
      for (const f of this.figures.values()) f.needsDraw = false;
      return io.update(dt);
    }
    rect() { return { x: 0, y: 0, width: 64, height: 64 }; }
    dispose() {}
  },
}));
const scene = {id:"one"};
const template = () => ({ scene: new Group(), clips: new Map(), height: 1 });
const tokens = new Map<string, any>();
let binding: TokenBinding;
let events: EventStream;
const onFailure = vi.fn();

function place(id = "A"): any {
  const token = {
    id, isVisible: true, actor: { system: { attributes: { hp: { value: 10, max: 15 } } } },
    mesh: { x: 40, y: 55, width: 50, height: 55, texture: { name:"native" }, rotation: 0.2,
      anchor: {x:0.25, y:0.6, set(x: number,y: number) { this.x=x; this.y=y; }} },
    w: 50, h: 50, center: {x:40,y:55},
    document: { parent: scene, level: "l", width: 0.5, height: 0.5,
      getFlag: vi.fn((_: string, key: string) => key === "model" ? "modules/khnum/test.glb" : undefined) },
  };
  tokens.set(id, token);
  return token;
}

beforeEach(() => {
  vi.clearAllMocks();
  tokens.clear();
  io.load.mockImplementation(async () => template());
  io.update.mockReturnValue(1);
  vi.stubGlobal("game", { system: {id: "pf2e"}, user:{isGM:false}, settings:{ get: vi.fn(() => false) }});
  vi.stubGlobal("canvas", { ready:true, grid:{size:100}, scene, level:{id:"l"},
    tokens: { get: (id: string) => tokens.get(id), get placeables() {return [...tokens.values()];} }});
  vi.stubGlobal("foundry", {utils:{getRoute:(s:string)=>"/vtt/"+s}});
  vi.stubGlobal("PIXI", { BaseTexture: {from: () => ({destroy: vi.fn(), update:vi.fn()})}, MIPMAP_MODES:{OFF:0},
    Rectangle: class {}, Texture: class { destroy = io.textureDestroyed; } });
  events = new EventStream();
  binding = new TokenBinding(events, {onFailure});
});
afterEach(() => { binding.dispose(); vi.unstubAllGlobals(); });

describe("Foundry figure admission", () => {
  it("skips preview, hidden, secret, detection-only, off-level and offscreen figures before reading flags or fetching", async () => {
    for (const options of [{isPreview:true},{isVisible:false},{hasDynamicRing:true},{detectionFilter:{}},{isVideo:true}]) {
      const t = Object.assign(place(), options);
      await binding.attach(t);
      expect(t.document.getFlag).not.toHaveBeenCalled();
    }
    for (const options of [{isSecret:true}, {hidden:true}, {level:"elsewhere"}, {parent:{id:"two"}}]) {
      const t = place();
      Object.assign(t.document, options);
      await binding.attach(t);
      expect(t.document.getFlag).not.toHaveBeenCalled();
    }
    const t = place();
    canvas.app = {screen:{width:100,height:100}};
    canvas.stage = {worldTransform:{a:1,b:0,c:0,d:1,tx:5000,ty:0}};
    await binding.attach(t);
    expect(io.load).not.toHaveBeenCalled();
  });

  it("uses Foundry route prefixes and declines remote or malformed model flags", () => {
    const t = place();
    expect(modelPath(t)).toBe("/vtt/modules/khnum/test.glb");
    for (const path of ["https://host/a.glb","//host/a.glb","bad.html","data:blob.glb",4]) {
      t.document.getFlag = () => path;
      expect(modelPath(t)).toBeUndefined();
    }
  });

  it("reserves capacity before the first asynchronous load, then readmits overflow", async () => {
    const list = ["A","B","C"].map(place);
    await Promise.all(list.map(t => binding.attach(t)));
    expect(io.load).toHaveBeenCalledTimes(2);
    expect(binding.sheet.get("C")).toBeUndefined();
    binding.detach("A");
    await binding.attach(list[2]);
    expect(binding.sheet.get("C")).toBeDefined();
  });

  it("does not attach after teardown, hidden transitions or a replacement mesh", async () => {
    for (const change of ["hidden","replacement","disposed"]) {
      const t = place();
      let finish!: (v:any)=>void;
      io.load.mockImplementationOnce(() => new Promise(r => {finish = r;}));
      const waiting = binding.attach(t);
      if (change === "hidden") t.document.hidden = true;
      else if (change === "replacement") t.mesh = {...t.mesh};
      else binding.dispose();
      finish(template());
      await waiting;
      expect(binding.sheet.get("A")).toBeUndefined();
    }
    expect(io.release).toHaveBeenCalledTimes(3);
  });

  it("an old download cannot erase a replacement binding for the same ID", async () => {
    const t = place();
    let finish!: (v:any)=>void;
    io.load.mockImplementationOnce(() => new Promise(r => {finish = r;}));
    const late = binding.attach(t);
    const replacement = place();
    await binding.attach(replacement);
    const active = binding.sheet.get("A");
    finish(template());
    await late;
    binding.detach("A", t);
    expect(binding.sheet.get("A")).toBe(active);
    expect(io.release).toHaveBeenCalledOnce();
  });

  it("backs off failed requests without replacing native art", async () => {
    const warn = vi.spyOn(console,"warn").mockImplementation(()=>{});
    const t = place();
    io.load.mockRejectedValueOnce(new Error("404"));
    await binding.attach(t);
    await binding.attach(t);
    expect(io.load).toHaveBeenCalledOnce();
    expect(t.mesh.texture.name).toBe("native");
    warn.mockRestore();
  });
});

describe("Foundry native restoration and events", () => {
  it("does not flash an empty cell, restores on hide, and respects a fractional footprint", async () => {
    const t = place();
    const original = t.mesh.texture;
    await binding.attach(t);
    expect(t.mesh.texture).toBe(original);
    binding.tick(1/30);
    expect(t.mesh.texture).not.toBe(original);
    expect(t.mesh.width).toBe(130);
    t.document.hidden = true;
    binding.tick(1/60);
    expect(t.mesh).toMatchObject({texture:original,width:50,height:55,anchor:{x:0.25,y:0.6},rotation:0.2});
    expect(io.textureDestroyed).toHaveBeenCalledWith(false);
    expect(io.release).toHaveBeenCalledOnce();
  });

  it("accepts a reused idle frame with no upload, and releases on context loss", async () => {
    const t = place();
    io.update.mockReturnValue(0);
    await binding.attach(t);
    binding.tick(1/30);
    expect(t.mesh.texture.name).toBeUndefined();
    binding.sheet.canvas.dispatchEvent(new Event("webglcontextlost"));
    expect(t.mesh.texture.name).toBe("native");
    expect(onFailure).toHaveBeenCalledOnce();
    binding.dispose();
    expect(io.dispose).toHaveBeenCalledOnce();
  });

  it("limits animation sampling to 30Hz at 60Hz", async () => {
    await binding.attach(place());
    for (let i=0;i<60;i++) binding.tick(1/60);
    expect(io.update).toHaveBeenCalledTimes(30);
  });

  it("avoids a false first walk, rebinds a new model and leaves other modules' textures alone", async () => {
    const t = place();
    const log = vi.fn();
    events.on(log);
    await binding.attach(t);
    binding.tick(1/30);
    expect(log).not.toHaveBeenCalled();
    t.document.getFlag = (_:string,key:string) => key === "model" ? "new.glb" : undefined;
    await binding.attach(t);
    expect(io.release).toHaveBeenCalledOnce();
    expect(io.load).toHaveBeenLastCalledWith("/vtt/new.glb");
    binding.tick(1/30);
    t.mesh.texture = {name:"other"};
    binding.detach("A");
    expect(t.mesh.texture.name).toBe("other");
  });

  it("reconciles an already downed actor, then its revival, without leaking secret damage", async () => {
    const t = place();
    const log = vi.fn();
    events.on(log);
    t.actor.system.attributes.hp.value = 0;
    await binding.attach(t);
    expect(log).toHaveBeenCalledWith({type:"downed",tokenId:"A"});
    t.actor.system.attributes.hp.value = 8;
    binding.reconcileHealth(t);
    expect(log).toHaveBeenLastCalledWith({type:"revived",tokenId:"A"});
    game.settings.get.mockReturnValue(true);
    binding.reconcileHealth(t,4);
    expect(log).toHaveBeenCalledTimes(2);
    expect(readDownState({system:{attributes:{hp:{max:0,value:0}}}})).toBeUndefined();
    expect(readDownState({hasCondition:() => true})).toBe(true);
  });
});
