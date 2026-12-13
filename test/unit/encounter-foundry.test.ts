import { afterEach, describe, expect, it, vi } from "vitest";
import {
  installSunkenBell, isSunkenBellScene, readSunkenBellState, registerSunkenBellBridge, removeSunkenBell,
} from "../../src/encounter-foundry";
import { marker, sceneSource, walls } from "../../src/encounter-foundry/scene";
import { start, wall } from "../../src/encounter/rules";

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function collection() {
  const contents = new Map<string, any>();
  return {
    get: (key: string) => contents.get(key),
    get size() { return contents.size; },
    some: (fn: (doc: any) => boolean) => [...contents.values()].some(fn),
    find: (fn: (doc: any) => boolean) => [...contents.values()].find(fn),
    filter: (fn: (doc: any) => boolean) => [...contents.values()].filter(fn),
    add: (data: any) => {
      const entry = { ...data, delete: vi.fn(async () => contents.delete(data.id)) };
      contents.set(entry.id, entry);
      return entry;
    },
    documentClass: { create: vi.fn(), createDocuments: vi.fn() },
  };
}

function mockWorld() {
  const actors = Object.assign(collection(), { fromCompendium: vi.fn((source: any) => structuredClone(source)) });
  const scenes = collection();
  const pack = { getDocument: vi.fn(async (id: string) => ({ _id: id, type: "npc", system: { details: {} } })) };
  const packs = new Map([["pf2e.pathfinder-npc-core", pack], ["pf2e.pathfinder-monster-core", pack]]);
  const notifications = { warn: vi.fn(), info: vi.fn(), error: vi.fn() };
  const user = { isGM: true };
  const confirm = vi.fn().mockResolvedValue(true);
  let id = 0;
  vi.stubGlobal("game", { user, actors, scenes, packs, system: { id: "pf2e" }, release: { generation: 14 }, combats: collection() });
  vi.stubGlobal("foundry", { utils: { randomID: () => `unique-${++id}` }, applications: { api: { DialogV2: { confirm } } } });
  vi.stubGlobal("ui", { notifications });
  const original = scenes.add({ id: "unrelated", active: true, name: "The Sunken Bell", tokens: collection() });
  actors.documentClass.createDocuments.mockImplementation(async (data: any[]) => data.map((source, i) => {
    const actorId = `actor${i}`;
    return actors.add({ ...source, id: actorId, getTokenDocument: async (input: any, options: any) => {
      if (!options.parent) throw new Error("Need a parent scene");
      return { toObject: () => ({ ...input, actorId }) };
    } });
  }));
  const embeds = { Wall: collection(), Token: collection(), AmbientLight: collection() };
  const createEmbeddedDocuments = vi.fn(async (kind: keyof typeof embeds, docs: any[]) =>
    docs.map((d, i) => embeds[kind].add({ ...d, id: kind + i })));
  scenes.documentClass.create.mockImplementation(async (data: any) => {
    const levels = collection();
    for (const l of data.levels) levels.add({ ...l, id: l._id });
    return scenes.add({ ...data, id: data._id, levels, createEmbeddedDocuments,
      tokens: embeds.Token, lights: embeds.AmbientLight, walls: embeds.Wall });
  });
  return { actors, scenes, user, pack, packs, notifications, confirm, original, createEmbeddedDocuments };
}

describe("Native PF2e encounter", () => {
  it("performs no compendium reads or writes for a player, cancellation or incompatible host", async () => {
    const w = mockWorld();
    w.user.isGM = false;
    expect(await installSunkenBell()).toBeNull();
    expect(w.confirm).not.toHaveBeenCalled();
    w.user.isGM = true;
    w.confirm.mockResolvedValueOnce(false);
    expect(await installSunkenBell()).toBeNull();
    game.release.generation = 13;
    expect(await installSunkenBell()).toBeNull();
    expect(w.pack.getDocument).not.toHaveBeenCalled();
    expect(w.actors.documentClass.createDocuments).not.toHaveBeenCalled();
  });

  it("preflights packs, installs once, and does not touch a same-name scene", async () => {
    const w = mockWorld();
    const [scene, result] = await Promise.all([installSunkenBell(), installSunkenBell()]);
    expect(scene).toBe(result);
    expect(await installSunkenBell()).toBe(scene);
    expect(w.confirm).toHaveBeenCalledOnce();
    expect(w.original.active).toBe(true);
    expect(w.scenes.size).toBe(2);
    expect(w.actors.size).toBe(4);
    expect(scene).toMatchObject({ width: 1800, height: 1400, active: false, padding: 0, grid: { size: 200 } });
    expect(scene.levels.get(scene.initialLevel).background.src).toBe("modules/khnum/encounter/board.webp");
    expect(scene.lights.size).toBe(3);
    expect(scene.walls.size).toBe(25);
    expect(scene.tokens.size).toBe(5);
    expect(isSunkenBellScene({ ...scene, id: "copy" })).toBe(false);
    for (const unit of start().units) {
      const t = scene.tokens.find((doc: any) => marker(doc).key === unit.id);
      expect(t.flags.khnum.model).toBe(`modules/khnum/encounter/${unit.role}.glb`);
      expect(t).toMatchObject({ name: unit.name, x: unit.x*200, y: unit.z*200, level: scene.initialLevel,
        texture: { src: `modules/khnum/encounter/${unit.role}.webp` }, sight: { enabled: unit.team === "party" } });
      expect(w.actors.get(t.actorId)).toMatchObject({ ownership: {default: 0},
        system: { details: { alliance: unit.team === "party" ? "party" : "opposition" } } });
    }
    expect(scene.tokens.get("Token2").actorId).toBe(scene.tokens.get("Token3").actorId);
    expect(scene.tokens.get("Token2").actorLink).toBe(false);
    expect(scene.tokens.get("Token3").actorLink).toBe(false);
    expect(scene.tokens.get("Token0").actorLink).toBe(true);
  });

  it("surrounds every solid cell in the 3D board and defines one native interactive gate", () => {
    const all = walls("floor");
    const state = start();
    state.gate = true;
    const blocks = [];
    for (let z = 0; z < 7; z++) for (let x = 0; x < 9; x++) {
      if (wall(state, { x, z })) blocks.push([x, z]);
    }
    for (const [x, z] of blocks) {
      const edges = all.filter(w => !w.door && [0, 2].every(i =>
        [x, x+1].includes(w.c[i]/200) && [z, z+1].includes(w.c[i+1]/200)));
      expect(edges).toHaveLength(4);
    }
    expect(all.filter(w => w.door)).toMatchObject([{ c:[800,400,1000,400], ds:0, door:1, levels:["floor"] }]);
  });

  it("aborts on a missing pack and rolls back a rejected wall creation", async () => {
    const w = mockWorld();
    vi.spyOn(console, "error").mockImplementation(() => {});
    w.packs.delete("pf2e.pathfinder-npc-core");
    expect(await installSunkenBell()).toBeNull();
    expect(w.actors.documentClass.createDocuments).not.toHaveBeenCalled();
    w.packs.set("pf2e.pathfinder-npc-core", w.pack);
    w.createEmbeddedDocuments.mockRejectedValueOnce(new Error("Denied"));
    expect(await installSunkenBell()).toBeNull();
    expect(w.actors.size).toBe(0);
    expect(w.scenes.size).toBe(1);
    expect(w.original.delete).not.toHaveBeenCalled();
  });

  it("refuses unsafe removal and preserves actors referenced in other scenes", async () => {
    const w = mockWorld();
    const scene = await installSunkenBell();
    w.original.tokens.add({ id: "other", actorId: "actor1" });
    expect(await removeSunkenBell("unrelated")).toBe(false);
    scene.isView = true;
    expect(await removeSunkenBell(scene.id)).toBe(false);
    scene.isView = false;
    w.confirm.mockResolvedValueOnce(false);
    expect(await removeSunkenBell(scene.id)).toBe(false);
    expect(await removeSunkenBell(scene.id)).toBe(true);
    expect(w.scenes.size).toBe(1);
    expect(w.actors.size).toBe(1);
    expect(w.actors.get("actor1")).toBeDefined();
  });
});

function mockCanvas(gm = false) {
  vi.stubGlobal("game", { user: {isGM: gm} });
  const scene = { ...sceneSource("scene", "floor", []), id: "scene", walls: collection() };
  const gate = scene.walls.add({ ...walls("floor").at(-1), id: "gate", object: { doorControl: { isVisible: false } } });
  const placeables = start().units.map(unit => ({
    isVisible: true, visible: true, isOwner: unit.team === "party", control: vi.fn(),
    center: {x: unit.x * 200 + 100, y: unit.z * 200 + 100},
    document: { id: "id-" + unit.id, hidden: false, parent: scene, flags: { khnum: { sunkenBell: { key: unit.id } } } },
  }));
  const visibility = { initialized: true, testVisibility: vi.fn(({y}: {y:number}) => y > 500) };
  vi.stubGlobal("canvas", { ready: true, scene, visibility, tokens: { placeables,
    get: (id: string) => placeables.find(t => t.document.id === id) } });
  return { scene, gate, placeables, visibility };
}

describe("Live board projection", () => {
  it("omits hidden tokens, unobservable cells and door state, then recovers after perception changes", () => {
    const { placeables, visibility, gate } = mockCanvas();
    placeables[0].document.hidden = true;
    placeables[1].isVisible = false;
    Object.assign(placeables[2], { detectionFilter: {} });
    expect(readSunkenBellState().tokens.map(t => t.key)).toEqual(["guard-east"]);
    expect(readSunkenBellState().visibleCells).not.toContain("4,0");
    expect(readSunkenBellState()).not.toHaveProperty("gateOpen");
    gate.object.doorControl.isVisible = true;
    gate.ds = 1;
    expect(readSunkenBellState().gateOpen).toBe(true);
    visibility.initialized = false;
    expect(readSunkenBellState()).toMatchObject({ visibleCells: [], tokens: [] });
    visibility.initialized = true;
    visibility.testVisibility.mockReturnValue(true);
    expect(readSunkenBellState().tokens.map(t => t.key)).toContain("warden");
    canvas.visibility = undefined;
    expect(readSunkenBellState().tokens).toHaveLength(0);
  });

  it("allows GM overview without a player vision source and blanks on scene changes", () => {
    mockCanvas(true);
    canvas.visibility = undefined;
    expect(readSunkenBellState().visibleCells).toHaveLength(63);
    expect(readSunkenBellState().tokens).toHaveLength(5);
    canvas.scene = {id: "other"};
    expect(readSunkenBellState()).toMatchObject({ sceneId:null, tokens:[], visibleCells:[] });
  });

  it("withholds secret, out-of-level, preview and detection-only tokens even in a lit cell", () => {
    const { placeables, visibility } = mockCanvas();
    visibility.testVisibility.mockReturnValue(true);
    canvas.level = { id: "floor" };
    Object.assign(placeables[0].document, { isSecret: true });
    Object.assign(placeables[1].document, { level: "upper" });
    Object.assign(placeables[2], { isPreview: true });
    Object.assign(placeables[3], { detectionFilter: {} });
    Object.assign(placeables[4], { isFilteredOut: true });
    expect(readSunkenBellState().tokens).toHaveLength(0);
    visibility.testVisibility.mockImplementationOnce(() => { throw new Error("Canvas is reloading"); });
    expect(readSunkenBellState()).toMatchObject({ sceneId:null, tokens:[], visibleCells:[] });
  });

  it("only accepts same-frame same-origin selection for currently owned visible tokens and stops on close", () => {
    vi.useFakeTimers();
    const { placeables } = mockCanvas();
    const origin = "https://game.example";
    const listeners = new Map<string, () => void>();
    vi.stubGlobal("Hooks", { on: (name: string, fn: () => void) => listeners.set(name, fn), off: (name: string) => listeners.delete(name) });
    vi.stubGlobal("window", Object.assign(new EventTarget(), { location: { origin }, setInterval, clearInterval }));
    vi.stubGlobal("document", Object.assign(new EventTarget(), { hidden: false }));
    const child = { postMessage: vi.fn() };
    const frame = Object.assign(new EventTarget(), { contentWindow: child });
    const close = registerSunkenBellBridge(frame as unknown as HTMLIFrameElement);
    const send = (id: string, from = origin, source: object = child, type = "khnum:select") =>
      window.dispatchEvent(Object.assign(new Event("message"), {origin: from, source, data: {type, id}}));
    send("id-knight", "https://wrong.example");
    send("id-knight", origin, {});
    send("id-knight", origin, child, "khnum:move");
    send("id-guard-east");
    expect(placeables.every(t => !t.control.mock.calls.length)).toBe(true);
    send("id-knight");
    expect(placeables[0].control).toHaveBeenCalledOnce();
    listeners.get("canvasTearDown")!();
    expect(child.postMessage).toHaveBeenLastCalledWith(expect.objectContaining({ sceneId:null, tokens:[] }), origin);
    listeners.get("canvasReady")!();
    expect(child.postMessage).toHaveBeenLastCalledWith(expect.objectContaining({ sceneId:"scene" }), origin);
    close();
    const count = child.postMessage.mock.calls.length;
    vi.advanceTimersByTime(500);
    send("id-knight");
    expect(listeners.size).toBe(0);
    expect(child.postMessage).toHaveBeenCalledTimes(count);
    expect(placeables[0].control).toHaveBeenCalledOnce();
  });
});
