import { afterEach, describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { Figure } from "../../src/figures/figure";
import { FigureLibrary, type FigureTemplate, pruneRestTracks } from "../../src/figures/library";
import { FigureSheet } from "../../src/figures/sheet";

// Exercise real animation, scheduling, cell selection and ownership. Only GPU calls are stubbed.
vi.mock("three", async (load) => {
  const three = await load<typeof import("three")>();
  return {
    ...three,
    WebGLRenderer: class {
      domElement = new EventTarget();
      setPixelRatio() {}
      setSize(width: number, height: number) { Object.assign(this.domElement, { width, height }); }
      setClearColor() {} setViewport() {} setScissor() {}
      setScissorTest() {} clear() {} render() {} dispose() {} forceContextLoss() {}
    },
    PMREMGenerator: class {
      fromScene() { return { texture: new three.Texture(), dispose() {} }; }
      dispose() {}
    },
  };
});

function sheet(options = {}) {
  vi.stubGlobal("document", { createElement: () => ({ getContext: () => ({
    createRadialGradient: () => ({ addColorStop() {} }), fillRect() {},
  }) }) });
  return new FigureSheet({ shareIdle: true, cols: 2, rows: 2, ...options });
}

function template(names = ["Idle", "Walk", "Death"]): FigureTemplate {
  const scene = new THREE.Group();
  const hat = new THREE.Group();
  hat.name = "Hat";
  scene.add(hat);
  const clips = new Map(names.map((name) => [name, new THREE.AnimationClip(name, 1, [
    new THREE.NumberKeyframeTrack("Hat.position[y]", [0, 1], [0, name === "Death" ? -1 : 1]),
  ])]));
  return { scene, clips, height: 1, url: "a", triangles: 0, bones: 0 };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("idle cell sharing", () => {
  it("shares late arrivals and gives the former owner its own movement", () => {
    const s = sheet();
    const t = template();
    const a = new Figure("a", t);
    const b = new Figure("b", t);
    const changed = vi.fn();
    s.onCellChange = changed;
    s.add(a);
    s.update(0.1);
    s.add(b);
    expect(s.update(0.01)).toBe(0);
    expect(s.rect(b)).toEqual(s.rect(a));
    expect(changed).toHaveBeenCalledWith(b);
    expect(s.update(0.1)).toBe(1);
    a.input({ type: "moveStarted" });
    expect(s.update(0.01)).toBe(2);
    expect(s.rect(b)).not.toEqual(s.rect(a));
    expect(changed).toHaveBeenCalledTimes(2);
    expect(s.update(0.01)).toBe(1);
    s.dispose();
  });

  it("respects gear, scale, rotation, independent templates and motion", () => {
    const t = template();
    const idle = new Figure("a", t);
    const altered = new Figure("b", t, { parts: { Hat: false } });
    const taller = new Figure("c", t, { heightSquares: 2 });
    const other = new Figure("d", template());
    for (const f of [altered, taller, other]) expect(f.idleKey).not.toBe(idle.idleKey);
    idle.snapFacing(1);
    expect(idle.idleKey).not.toBe(new Figure("e", t).idleKey);
    idle.input({ type: "moveStarted" });
    expect(idle.idleKey).toBeNull();
    idle.input({ type: "moveEnded" });
    expect(idle.idleKey).toBeNull();
  });

  it("restores a private cell on leader removal, masks inactive actors and reuses slots", () => {
    const s = sheet({ rows: 1 });
    const t = template([]);
    const a = new Figure("a", t);
    const b = new Figure("b", t);
    const c = new Figure("c", template([]));
    s.add(a);
    s.add(b);
    expect(s.add(c)).toBe(false);
    expect(s.update(0)).toBe(1);
    expect(s.update(1)).toBe(0);
    s.remove("a");
    s.add(c);
    expect(s.update(0)).toBe(2);
    expect(s.rect(c)).not.toEqual(s.rect(b));
    c.active = false;
    c.snapFacing(2);
    expect(s.update(10)).toBe(0);
    c.active = true;
    expect(s.update(0)).toBe(1);
    s.dispose();
    expect(s.add(a)).toBe(false);
  });

  it("packs visible poses and redraws the complete atlas when a new row invalidates UVs", () => {
    const s = sheet({ growRows: true, cellPx: 192 });
    const t = template([]);
    const figures = ["a", "b", "c", "d"].map(id => new Figure(id, t));
    const resized = vi.fn();
    const frames = vi.fn();
    s.onResize = resized;
    s.onCellChange = frames;
    for (const f of figures) s.add(f);
    expect(s.update(0)).toBe(1);
    expect(s.canvas.height).toBe(192);
    figures[1].snapFacing(1);
    expect(s.update(0)).toBe(1);
    expect(s.canvas.height).toBe(192);
    frames.mockClear();
    figures[2].snapFacing(2);
    expect(s.update(0)).toBe(3);
    expect(s.canvas.height).toBe(384);
    expect(resized).toHaveBeenCalledOnce();
    expect(frames).toHaveBeenCalledTimes(4);
    expect(s.rect(figures[2]).y).toBe(192);
    expect(s.rect(figures[3])).toEqual(s.rect(figures[0]));
    figures[0].active = false;
    expect(s.update(0)).toBe(3);
    expect(s.rect(figures[3])).not.toEqual(s.rect(figures[1]));
    expect(s.update(1)).toBe(0);
    s.canvas.dispatchEvent(new Event("webglcontextrestored"));
    expect(s.update(0)).toBe(3);
    s.dispose();
  });

  it("keeps unshared sheet consumers frame-stable and carries idle clock remainder at 30 Hz", () => {
    const s = sheet({ shareIdle: false });
    const t = template();
    const a = new Figure("a", t);
    const b = new Figure("b", t);
    s.add(a);
    s.add(b);
    expect(s.update(0)).toBe(2);
    expect(s.rect(a)).not.toEqual(s.rect(b));
    let draws = 0;
    for (let i = 0; i < 30; i++) draws += s.update(1 / 30);
    expect(draws).toBe(24);
    expect(s.footY).toBe(0.64);
    s.dispose();
  });
});

describe("pose safety", () => {
  it("does not let missing-hit completion freeze the subsequent death clip", async () => {
    const f = new Figure("a", template());
    f.input({ type: "damaged" });
    f.input({ type: "downed" });
    await Promise.resolve();
    expect(f.still).toBe(false);
    expect(f.update(0.5)).toBe(true);
    expect(f.root.getObjectByName("Hat")!.position.y).toBeCloseTo(-0.5);
    f.update(0.6);
    expect(f.still).toBe(true);
    f.input({ type: "revived" });
    expect(f.still).toBe(false);
  });

  it("draws a static model once and permits facing changes without a walk clip", () => {
    const f = new Figure("a", template([]));
    expect(f.update(1 / 12)).toBe(false);
    f.input({ type: "moveStarted" });
    expect(f.busy).toBe(false);
    f.facing = Math.PI / 2;
    expect(f.update(1)).toBe(true);
    expect(f.still).toBe(true);
    f.input({ type: "cast" });
    expect(f.director.current.pose).toBe("walk");
    expect(f.still).toBe(true);
  });

  it("does not run a zero-duration loop or a loop with no animated tracks", () => {
    const t = template();
    t.clips.get("Idle")!.duration = 0;
    t.clips.get("Walk")!.tracks = [];
    const f = new Figure("a", t);
    expect(f.still).toBe(true);
    f.input({ type: "moveStarted" });
    expect(f.still).toBe(true);
    f.input({ type: "downed" });
    expect(f.update(.3)).toBe(true);
    expect(f.root.getObjectByName("Hat")!.position.y).toBeCloseTo(-.3);
  });

  it("shares skin state within one actor and frees it independently of other actors", () => {
    const t = template([]);
    const bone = new THREE.Bone();
    const skin = new THREE.Skeleton([bone]);
    t.scene.add(bone);
    for (let i = 0; i < 2; i++) {
      const part = new THREE.SkinnedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
      part.bind(skin);
      t.scene.add(part);
    }
    const a = new Figure("a", t);
    const b = new Figure("b", t);
    const skins = (f: Figure) => f.root.children[0].children.filter(n => (n as THREE.SkinnedMesh).isSkinnedMesh)
      .map(n => (n as THREE.SkinnedMesh).skeleton);
    const [a1, a2] = skins(a);
    const [b1] = skins(b);
    expect(a1).toBe(a2);
    expect(a1).not.toBe(b1);
    const disposeA = vi.spyOn(a1, "dispose");
    const disposeB = vi.spyOn(b1, "dispose");
    a.dispose();
    expect(disposeA).toHaveBeenCalledOnce();
    expect(disposeB).not.toHaveBeenCalled();
    b.dispose();
  });

  it("keeps rest transforms on properties animated by a different clip", () => {
    const root = new THREE.Group();
    const bone = new THREE.Bone();
    bone.name = "finger";
    root.add(bone);
    const make = (bend: number) => new THREE.AnimationClip("c", 1, [
      new THREE.VectorKeyframeTrack("finger.position", [0, 1], [0, 0, 0, bend, 0, 0]),
      new THREE.VectorKeyframeTrack("finger.scale", [0, 1], [1, 1, 1, 1, 1.0000001, 1]),
    ]);
    const clips = [make(0), make(0.2)];
    pruneRestTracks(root, clips);
    for (const clip of clips) expect(clip.tracks.map(t => t.name)).toEqual(["finger.position"]);
  });
});

describe("model resource ownership", () => {
  function mockModel() {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
    const scene = new THREE.Group().add(mesh);
    const disposed = vi.spyOn(mesh.geometry, "dispose");
    const loader = vi.spyOn(GLTFLoader.prototype, "loadAsync").mockResolvedValue({ scene, animations: [] } as unknown as GLTF);
    return { disposed, loader };
  }

  it("shares pending downloads, evicts only on last release and retries failed loads", async () => {
    const { disposed, loader } = mockModel();
    loader.mockRejectedValueOnce(new Error("offline"));
    const library = new FigureLibrary();
    await expect(library.load("x")).rejects.toThrow("offline");
    const [a, b] = await Promise.all([library.load("x"), library.load("x")]);
    expect(a).toBe(b);
    expect(loader).toHaveBeenCalledTimes(2);
    library.release("x");
    await Promise.resolve();
    expect(disposed).not.toHaveBeenCalled();
    library.release("x");
    await Promise.resolve();
    expect(disposed).toHaveBeenCalledTimes(1);
    library.dispose();
  });

  it("disposes late downloads rather than retaining resources after teardown", async () => {
    const { disposed } = mockModel();
    const library = new FigureLibrary();
    const load = library.load("x");
    library.dispose();
    await expect(load).rejects.toThrow("closed");
    expect(disposed).toHaveBeenCalledTimes(1);
  });
});
