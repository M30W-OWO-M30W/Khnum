import * as T from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { buildEnvironment } from "./environment";
import { pruneRestTracks } from "../figures/library";
import { Table, available } from "./table";
import { dress } from "./miniatures";
import { canHit, reach, selected, type Role, type State, type Pos } from "./rules";

declare const __KHNUM_FACES__: Record<string, string>;
declare const __KHNUM_RIG__: string;
export type Quality = "high" | "low" | "auto" | "table";
const v = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
const boss = (role: Role) => role === "warden";
export const roles: Role[] = ["knight", "ranger", "guard", "warden"];
const facing = (role: Role) => ({ knight: -0.62, ranger: 0.72, guard: 0.48, warden: -0.38 })[role];
const height = (role: Role) => (boss(role) ? 1.72 : 1.4);
const plane = new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
const circle = new T.RingGeometry(0.41, 0.44, 48).rotateX(-Math.PI / 2);
const disk = new T.CylinderGeometry(0.39, 0.415, 0.064, 48);
const polished = new T.MeshStandardMaterial({ color: 0x29252a, roughness: 0.55, metalness: 0.35 });
function texture(size: number, draw: (ctx: CanvasRenderingContext2D, s: number) => void) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  draw(c.getContext("2d")!, size);
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  return tex;
}
const ao = new T.MeshBasicMaterial({
  map: texture(128, (c, s) => {
    const g = c.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    g.addColorStop(0, "#04050afa");
    g.addColorStop(0.51, "#01050ad1");
    g.addColorStop(1, "#00000000");
    c.fillStyle = g;
    c.fillRect(0, 0, s, s);
  }),
  transparent: true,
  depthWrite: false,
});
const edge = (color: number, opacity = 1) =>
  new T.MeshBasicMaterial({ color, opacity, transparent: opacity < 1, depthWrite: opacity === 1 });
const rims = [edge(0x58d9ca), edge(0xeb775b), edge(0xffdc83)];
const tiles = new T.MeshBasicMaterial({
  transparent: true,
  depthWrite: false,
  map: texture(128, (c, s) => {
    c.fillStyle = "#81f9ed17";
    c.fillRect(4, 4, s - 8, s - 8);
    c.strokeStyle = "#a2fff187";
    c.lineWidth = 1.6;
    c.strokeRect(4, 4, s - 8, s - 8);
    for (let i = 0; i < 4; i++) {
      c.strokeStyle = "#bdfff5ce";
      c.lineWidth = 3;
      c.beginPath();
      c.moveTo(4, 22);
      c.lineTo(4, 4);
      c.lineTo(22, 4);
      c.stroke();
      c.translate(s, 0);
      c.rotate(Math.PI / 2);
    }
  }),
});
class Piece {
  root = new T.Group();
  model: T.Object3D;
  mixer: T.AnimationMixer;
  actions = new Map<string, T.AnimationAction>();
  current?: T.AnimationAction;
  ring: T.Mesh;
  role: Role;
  target = 0;
  constructor(
    public rig: GLTF,
    role: Role,
  ) {
    this.role = role;
    this.model = clone(rig.scene);
    dress(this.model, role);
    this.ring = new T.Mesh(circle, rims[0]);
    this.model.scale.setScalar(height(role) / 1.82);
    this.model.position.y = 0.074;
    const base = new T.Mesh(disk, polished);
    base.position.y = 0.035;
    const shade = new T.Mesh(plane, ao);
    shade.scale.setScalar(1.46);
    shade.position.y = 0.011;
    this.ring.material = rims[role === "warden" || role === "guard" ? 1 : 0];
    this.ring.position.y = 0.03;
    this.root.add(shade, base, this.ring, this.model);
    this.mixer = new T.AnimationMixer(this.model);
    for (const clip of rig.animations) this.actions.set(clip.name, this.mixer.clipAction(clip));
    this.mixer.addEventListener("finished", (e) => {
      if (e.action === this.current && e.action.getClip().name !== "Death") this.play("Idle");
    });
    this.play("Idle", 0);
    this.mixer.update(0);
  }
  play(name: string, fade = 0.09) {
    const next = this.actions.get(name);
    if (!next) return;
    const loop = name === "Idle" || name === "Walk";
    next.reset().setLoop(loop ? T.LoopRepeat : T.LoopOnce, loop ? Infinity : 1);
    next.clampWhenFinished = !loop;
    if (this.current && this.current !== next) next.crossFadeFrom(this.current, fade, false);
    next.play();
    this.current = next;
  }
  tick(dt: number) {
    const a = this.model.rotation.y,
      delta = this.target - a;
    this.model.rotation.y += Math.atan2(Math.sin(delta), Math.cos(delta)) * Math.min(1, dt * 17);
    this.mixer.update(dt);
  }
  snap(a: number) {
    this.target = a;
    this.model.rotation.y = a;
  }
  dispose() {
    this.root.removeFromParent();
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.model);
    const bones = new Set<T.Skeleton>();
    this.model.traverse((o) => {
      if (o instanceof T.SkinnedMesh) bones.add(o.skeleton);
    });
    bones.forEach((s) => s.dispose());
  }
}
export interface Mirror {
  key: string;
  id: string;
  x: number;
  z: number;
  controlled: boolean;
  owned: boolean;
  defeated: boolean;
}
export class Stage {
  readonly renderer: T.WebGLRenderer;
  private map = new T.Scene();
  private display = new T.Scene();
  private cam = new T.OrthographicCamera(-1, 1, 1, -1, 0.05, 60);
  private cursor = new T.Mesh(plane, edge(0xffdc92, 0.36));
  private grid = new T.InstancedMesh(plane, tiles, 63);
  private hits = new T.InstancedMesh(circle, edge(0xff6243), 8);
  private environment?: ReturnType<typeof buildEnvironment>;
  private props = new Map<Role, Piece>();
  readonly pieces = new Map<string, Piece>();
  private portraits = new Map<Role, string>();
  private stressUnits: Piece[] = [];
  private fog: T.InstancedMesh;
  private motes: T.Points;
  private ac = 0;
  private frames = 0;
  private preview?: Piece;
  private rig!: GLTF;
  private low = false;
  private table?: Table;
  private lightsReady = false;
  private glRecovery: WEBGL_lose_context | null = null;
  private fixed = false;
  private software = false;
  private options: { tiles: Pos[]; hits: Pos[]; hover?: Pos } = { tiles: [], hits: [] };
  private mode: Quality = "auto";
  private missed = 0;
  private good = 0;
  private elapsed = 0;
  private count = 0;
  private mobile = false;
  private galleryYaw = 0;
  private galleryZoom = 1;
  private lift = 0;
  private stress = false;
  private unique = false;
  private basePitch = 0.9;
  yaw = 0.12;
  pitch = this.basePitch;
  zoom = 1;
  pan = v();
  time = 0;
  gate = false;
  showing = false;
  lost = false;
  live = false;
  constructor(public canvas: HTMLCanvasElement) {
    this.renderer = new T.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(1);
    canvas.addEventListener("webglcontextrestored", () => {
      this.map.environment = null;
      this.display.environment = null;
      this.lightsReady = false;
      const gl = this.renderer.getContext();
      this.glRecovery = gl.getExtension("WEBGL_lose_context");
    });
    this.cursor.position.y = 0.024;
    this.cursor.scale.setScalar(0.94);
    this.cursor.visible = false;
    this.grid.frustumCulled = false;
    this.grid.count = 0;
    this.hits.frustumCulled = false;
    this.hits.count = 0;
    this.fog = new T.InstancedMesh(new T.BoxGeometry(1.02, 5, 1.02), edge(0x09131a), 63);
    this.fog.count = 0;
    this.fog.frustumCulled = false;
    const g = new T.BufferGeometry(),
      pts = [];
    for (let i = 0; i < 112; i++)
      pts.push(
        Math.sin(i * 14.472) * 5,
        Math.abs(Math.sin(i * 5.37)) * 3.5,
        Math.sin(i * 3.1415 * 0.765) * 4,
      );
    g.setAttribute("position", new T.Float32BufferAttribute(pts, 3));
    this.motes = new T.Points(
      g,
      new T.PointsMaterial({
        color: 0xffcd81,
        size: 0.022,
        opacity: 0.72,
        transparent: true,
        depthWrite: false,
        blending: T.AdditiveBlending,
      }),
    );
    this.map.add(this.motes, this.cursor, this.grid, this.hits, this.fog);
    const studio = this.display;
    studio.add(new T.HemisphereLight(0xd3eaf4, 0x98675c, 0.84));
    for (const [color, int, x, y, z] of [
      [0xffe1b7, 2.8, 4, 6, 5],
      [0x75dafa, 4.2, -6, 2, -3],
      [0xff9d4d, 3.4, 3, 3, -4],
    ]) {
      const light = new T.DirectionalLight(color, int);
      light.position.set(x, y, z);
      studio.add(light);
    }
    this.display.background = texture(1024, (c, s) => {
      const g = c.createRadialGradient(s * 0.61, s * 0.35, 20, s * 0.61, s * 0.5, s * 0.67);
      g.addColorStop(0, "#395357");
      g.addColorStop(0.6, "#122630");
      g.addColorStop(1, "#070c13");
      c.fillStyle = g;
      c.fillRect(0, 0, s, s);
    });
    this.resize();
  }
  async init() {
    const raw = atob(__KHNUM_RIG__),
      buf = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) buf[i] = raw.charCodeAt(i);
    this.rig = await new GLTFLoader().parseAsync(buf.buffer, "");
    pruneRestTracks(this.rig.scene, this.rig.animations);
    if (available && !this.live) {
      this.table = new Table();
      await this.table.init();
    } else document.querySelector('option[value="table"]')?.remove();
    const gl = this.renderer.getContext();
    const dbg = gl.getExtension("WEBGL_debug_renderer_info");
    this.glRecovery = gl.getExtension("WEBGL_lose_context");
    this.software =
      !!dbg &&
      /swiftshader|llvmpipe|softpipe|software|lavapipe|microsoft basic render/i.test(
        gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL),
      );
    this.low = this.software;
    this.fixed = this.software && !!this.table;
    if (!this.live) {
      for (const role of roles) {
        const p = new Piece(this.rig, role);
        this.props.set(role, p);
        if (role === "knight" || role === "ranger")
          this.portraits.set(role, __KHNUM_FACES__[role] || this.portrait(role, true));
      }
    }
    this.resize();
  }
  private light() {
    if (this.lightsReady) return;
    const pm = new T.PMREMGenerator(this.renderer),
      room = new RoomEnvironment();
    this.display.environment = pm.fromScene(room, 0.045, 0.1, 20, { size: 64 }).texture;
    this.display.environmentIntensity = 0.43;
    this.map.environment = this.display.environment;
    this.map.environmentIntensity = 0.32;
    pm.dispose();
    room.dispose();
    this.lightsReady = true;
  }
  restore() {
    if (this.glRecovery) this.glRecovery.restoreContext();
    else location.reload();
  }
  get flat() {
    return !!this.table?.visible;
  }
  icon(role: Role) {
    return this.portraits.get(role);
  }
  private studioView(p: Piece, angle: number) {
    this.light();
    if (this.preview) this.preview.root.removeFromParent();
    this.preview = p;
    p.snap(angle);
    this.display.add(p.root);
    this.renderer.toneMapping = T.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
  }
  private projection(
    h: number,
    aspect: number,
    target: T.Vector3,
    d: number,
    angle: number,
    pitch: number,
    offset = 0,
  ) {
    const c = this.cam;
    c.left = -h * aspect * (0.5 + offset);
    c.right = h * aspect * (0.5 - offset);
    c.top = h * 0.5;
    c.bottom = -c.top;
    c.position
      .copy(target)
      .add(
        v(Math.sin(angle) * Math.cos(pitch) * d, Math.sin(pitch) * d, Math.cos(angle) * Math.cos(pitch) * d),
      );
    c.up.set(0, 1, 0);
    c.lookAt(target);
    c.updateProjectionMatrix();
    c.updateMatrixWorld(true);
  }
  portrait(role: Role, tight = false) {
    const p = this.props.get(role)!;
    const old = this.display.background;
    this.display.background = null;
    this.studioView(p, facing(role) * 0.8);
    p.play("Idle", 0);
    p.tick(0.02);
    this.renderer.setSize(tight ? 192 : 600, tight ? 192 : 600, false);
    const b = boss(role);
    this.projection(
      tight ? 0.82 : b ? 2.83 : 2.1,
      1,
      v(0, tight ? 1.215 : b ? 1.1 : 0.84, 0),
      9,
      0,
      tight ? 0.09 : 0.25,
    );
    this.renderer.render(this.display, this.cam);
    const image = this.canvas.toDataURL("image/webp", 0.96);
    this.display.background = old;
    p.root.removeFromParent();
    this.preview = undefined;
    this.renderer.toneMapping = T.NoToneMapping;
    return image;
  }
  board() {
    this.environment ??= buildEnvironment(this.map, false);
    this.light();
    this.renderer.setSize(1800, 1400, false);
    this.projection(7, 9 / 7, v(4, 0, 3), 12, 0, Math.PI / 2 - 1e-6);
    const gate = this.map.getObjectByName("khnum-gate")!;
    const hidden = [
      gate,
      this.grid,
      this.cursor,
      this.hits,
      this.motes,
      ...[...this.pieces.values()].map((p) => p.root),
    ];
    const prior = hidden.map((o) => o.visible);
    hidden.forEach((o) => (o.visible = false));
    this.renderer.render(this.map, this.cam);
    const result = this.canvas.toDataURL("image/webp", 0.96);
    hidden.forEach((o, i) => (o.visible = prior[i]));
    this.resize();
    return result;
  }
  see(role?: Role) {
    this.showing = !!role;
    if (role) {
      this.galleryYaw = facing(role);
      this.galleryZoom = 1;
      this.lift = 0;
      this.studioView(this.props.get(role)!, this.galleryYaw);
    } else {
      this.preview?.root.removeFromParent();
      this.preview = undefined;
      this.renderer.toneMapping = T.NoToneMapping;
    }
    this.resize();
  }
  demoClip() {
    if (this.preview) this.preview.play(this.preview.role === "ranger" ? "Shoot" : "Attack_Chop");
  }
  quality(mode: Quality) {
    this.mode = mode;
    this.low = mode === "low" || (this.software && mode === "auto");
    this.fixed = !!this.table && (mode === "table" || (mode === "auto" && this.software));
    if (this.fixed) this.home();
    this.good = this.missed = this.elapsed = this.count = 0;
    this.resize();
  }
  resize() {
    const a = innerWidth / innerHeight;
    const budget = this.low
      ? this.software && !this.showing
        ? 300000
        : 690000
      : this.mode === "high"
        ? 3800000
        : 2000000;
    const scale = Math.min(Math.sqrt(budget / (innerWidth * innerHeight)), Math.min(2, devicePixelRatio));
    this.renderer.setSize(
      Math.max(1, Math.floor(innerWidth * scale)),
      Math.max(1, Math.floor(innerHeight * scale)),
      false,
    );
    this.mobile = a < 0.9;
    this.camera();
    if (this.table) this.table.visible = this.fixed && !this.showing;
  }
  camera() {
    const a = innerWidth / innerHeight;
    if (this.showing && this.preview) {
      const b = boss(this.preview.role);
      const h = ((b ? 3.05 : 2.38) + this.lift * 1.25) / this.galleryZoom;
      this.projection(
        this.mobile ? h * 1.58 : h,
        a,
        v(0, (b ? 1.19 : 0.89) + this.lift - (this.mobile ? 0.32 : 0) + (this.galleryZoom - 1) * 0.33, 0),
        9,
        0,
        0.18,
        this.mobile ? 0 : 0.15,
      );
    } else {
      const size = Math.max(10.35, (this.mobile ? 11.6 : 12.9) / a);
      if (this.fixed) this.table?.resize(size / this.zoom);
      this.projection(size / this.zoom, a, v(4, 0.08, 2.92).add(this.pan), 14, this.yaw, this.pitch);
    }
  }
  home() {
    this.zoom = 1;
    this.pan.set(0, 0, 0);
    this.yaw = 0.12;
    this.pitch = this.basePitch;
    this.galleryZoom = 1;
    this.camera();
  }
  rotate(dx: number, dy: number, pan = false) {
    if (!this.showing && this.fixed) {
      this.quality("low");
      (document.getElementById("quality") as HTMLSelectElement).value = "low";
    }
    if (this.showing) {
      this.galleryYaw += dx;
      if (this.preview) this.preview.snap(this.galleryYaw);
    } else if (pan) {
      const d = (this.cam.top * 2) / innerHeight;
      this.pan.x = T.MathUtils.clamp(
        this.pan.x + d * (-dx * Math.cos(this.yaw) - dy * Math.sin(this.yaw)),
        -4,
        4,
      );
      this.pan.z = T.MathUtils.clamp(
        this.pan.z + d * (dx * Math.sin(this.yaw) - dy * Math.cos(this.yaw)),
        -3,
        3,
      );
    } else {
      this.yaw -= dx;
      this.pitch = T.MathUtils.clamp(this.pitch + dy, 0.32, 1.54);
    }
    this.camera();
  }
  scale(f: number) {
    if (this.showing) this.galleryZoom = T.MathUtils.clamp(this.galleryZoom * f, 0.72, 2.4);
    else this.zoom = T.MathUtils.clamp(this.zoom * f, this.fixed ? 1 : 0.68, 2.65);
    this.camera();
  }
  project(x: number, z: number, y = 0) {
    const p = v(x, y, z).project(this.cam);
    return { x: ((p.x + 1) * innerWidth) / 2, y: ((1 - p.y) * innerHeight) / 2 };
  }
  pick(x: number, y: number, units?: State["units"]): Pos {
    const ray = new T.Raycaster();
    ray.setFromCamera(new T.Vector2((x * 2) / innerWidth - 1, 1 - (y * 2) / innerHeight), this.cam);
    const p = ray.ray.intersectPlane(new T.Plane(v(0, 1, 0), 0), v())!;
    const tile = { x: Math.round(p.x), z: Math.round(p.z) };
    // A foot target wins over an overlapping torso. Otherwise accept the
    // miniature's projected body as well as its own square.
    if (units && Math.hypot(tile.x - p.x, tile.z - p.z) > 0.23) {
      const scale = innerHeight / (2 * this.cam.top);
      let best = 0.27 * scale;
      for (const u of units) {
        if (!u.hp) continue;
        const f = this.project(u.x, u.z),
          head = this.project(u.x, u.z, height(u.role) * 0.92);
        const d = Math.hypot(f.x - x, Math.max(0, y - f.y, head.y - y));
        if (d < best) {
          best = d;
          tile.x = u.x;
          tile.z = u.z;
        }
      }
    }
    return tile;
  }
  hover(p?: Pos) {
    this.options.hover = p;
    this.cursor.visible = !!p && !this.showing && !this.stress && !this.live;
    if (p) this.cursor.position.set(p.x, 0.025, p.z);
  }
  sync(s: State) {
    const possible = new Set(s.units.map((u) => u.id));
    for (const [id, p] of this.pieces)
      if (!possible.has(id)) {
        p.dispose();
        this.pieces.delete(id);
      }
    for (const u of s.units) {
      let p = this.pieces.get(u.id);
      if (!p) {
        p = new Piece(this.rig, u.role);
        this.pieces.set(u.id, p);
        this.map.add(p.root);
        p.snap(Math.atan2(4 - u.x, 3.5 - u.z));
        p.tick(this.pieces.size * 0.56);
      }
      p.root.position.set(u.x, 0, u.z);
      p.root.visible = !this.stress;
      const dead = p.current?.getClip().name === "Death";
      if (!u.hp && !dead) p.play("Death");
      if (u.hp && dead) p.play("Idle", 0);
      p.ring.material = rims[u.id === s.selected ? 2 : u.team === "party" ? 0 : 1];
      p.ring.visible = u.hp > 0;
    }
    this.options = { tiles: [], hits: [] };
    this.grid.count = this.hits.count = 0;
    if (!this.stress && !this.live && s.phase === "player") {
      const u = selected(s);
      if (u?.ap)
        for (const path of reach(s, u).values()) {
          const pos = path[path.length - 1];
          this.options.tiles.push({ x: pos.x, z: pos.z });
          this.grid.setMatrixAt(this.grid.count++, new T.Matrix4().makeTranslation(pos.x, 0.016, pos.z));
        }
      if (u?.ap)
        for (const target of s.units)
          if (canHit(s, u, target)) {
            this.options.hits.push({ x: target.x, z: target.z });
            this.hits.setMatrixAt(
              this.hits.count++,
              new T.Matrix4().makeScale(1.15, 1, 1.15).setPosition(target.x, 0.035, target.z),
            );
          }
    }
    this.grid.instanceMatrix.needsUpdate = true;
    this.hits.instanceMatrix.needsUpdate = true;
    this.gate = s.gate;
  }
  mask(visibleCells: Set<string>) {
    this.fog.count = 0;
    for (let z = 0; z < 7; z++)
      for (let x = 0; x < 9; x++)
        if (!visibleCells.has(x + "," + z))
          this.fog.setMatrixAt(this.fog.count++, new T.Matrix4().makeTranslation(x, 1.98, z));
    this.fog.instanceMatrix.needsUpdate = true;
  }
  reset(s: State) {
    this.clearStress();
    for (const p of this.pieces.values()) p.dispose();
    this.pieces.clear();
    this.see();
    this.home();
    this.sync(s);
  }
  private clearStress() {
    for (const p of this.stressUnits) p.dispose();
    this.stressUnits = [];
    this.stress = false;
    this.unique = false;
    for (const p of this.pieces.values()) p.root.visible = true;
  }
  stressTest(n: number, unique: boolean) {
    this.clearStress();
    this.stress = true;
    this.unique = unique;
    this.options = { tiles: [], hits: [] };
    this.grid.count = this.hits.count = 0;
    this.hover();
    for (const p of this.pieces.values()) p.root.visible = false;
    const width = Math.ceil(Math.sqrt((n * 9) / 7));
    for (let i = 0; i < n; i++) {
      const p = new Piece(this.rig, unique ? roles[i % 4] : "guard");
      p.root.scale.setScalar(Math.min(1, 7 / width) * (unique ? 0.86 + 0.12 * Math.sin(i * 7) : 1));
      p.root.position.set(
        (((i % width) + 0.5) * 9) / width - 0.5,
        0,
        ((Math.floor(i / width) + 0.5) * 7) / Math.ceil(n / width) - 0.5,
      );
      p.snap(unique ? i * 2.39 : 0);
      if (i % 7 === 0) p.play("Walk");
      p.tick(unique ? i * 0.19 : 0.4);
      this.map.add(p.root);
      this.stressUnits.push(p);
    }
  }
  metrics() {
    const i = this.renderer.info;
    if (this.table?.visible)
      return {
        frames: this.frames,
        calls: this.table.calls + 1,
        triangles: 0,
        geometries: i.memory.geometries,
        textures: i.memory.textures,
        quality: "table",
        instances: this.stress ? this.stressUnits.length : this.pieces.size,
        variants: this.unique,
      };
    return {
      frames: this.frames,
      calls: i.render.calls,
      triangles: i.render.triangles,
      geometries: i.memory.geometries,
      textures: i.memory.textures,
      quality: this.low ? "low" : "high",
      instances: this.stress ? this.stressUnits.length : this.pieces.size,
      variants: this.unique,
    };
  }
  render(dt: number) {
    if (this.lost) return;
    this.time += dt;
    if (this.table?.visible) {
      const actors = [];
      for (const p of this.stress ? this.stressUnits : this.pieces.values()) {
        if (!p.root.visible) continue;
        const name = p.current?.getClip().name;
        if (name !== "Idle" && !(name === "Death" && p.current?.paused)) p.tick(dt);
        actors.push({
          x: p.root.position.x,
          z: p.root.position.z,
          scale: p.root.scale.x,
          angle: p.target,
          clip: p.current?.getClip().name,
          phase: p.current?.time ?? 0,
          role: p.role,
          selected: p.ring.material === rims[2],
        });
      }
      if (
        this.table.draw(
          actors,
          this.gate,
          this.options.tiles,
          this.options.hits,
          this.options.hover,
          (p) => {
            const v = this.project(p.x, p.z);
            return { x: v.x, z: v.y };
          },
          this.time,
        )
      )
        this.frames++;
      return;
    }
    this.light();
    this.elapsed += dt;
    this.count++;
    if (this.mode === "auto" && this.elapsed >= 2) {
      const avg = this.elapsed / this.count;
      this.missed = avg > 0.036 ? this.missed + 1 : 0;
      this.good = avg < 0.021 ? this.good + 1 : 0;
      // A second sustained overrun at low detail selects the pre-rendered
      // scene, only in Auto. Users can explicitly select either 3D level.
      if (this.missed >= 2 && this.low && this.table && !this.showing) {
        this.fixed = true;
        this.home();
        this.resize();
        this.missed = this.good = this.elapsed = this.count = 0;
        return;
      }
      if ((this.missed >= 2 && !this.low) || (this.good >= 8 && this.low)) {
        this.low = !this.low;
        this.resize();
        this.missed = this.good = 0;
      }
      this.elapsed = this.count = 0;
    }
    if (this.showing) {
      const demo = this.preview!.current?.getClip().name === "Attack_Chop";
      const lift = T.MathUtils.lerp(this.lift, demo ? 0.19 : 0, Math.min(1, dt * 10));
      if (Math.abs(lift - this.lift) > 0.0001) {
        this.lift = lift;
        this.camera();
      }
      this.preview!.tick(dt);
      this.renderer.render(this.display, this.cam);
    } else {
      this.environment ??= buildEnvironment(this.map, false);
      this.environment.update(this.time, this.gate);
      this.motes.visible = !this.low;
      this.motes.position.set(4, Math.sin(this.time * 0.5) * 0.22, 3);
      this.motes.rotation.y = this.time * 0.024;
      this.ac += dt;
      const idle = this.ac > (this.low ? 1 / 10 : 1 / 24);
      const list = this.stress ? this.stressUnits : this.pieces.values();
      for (const p of list) {
        if (p.current?.getClip().name !== "Idle") p.tick(dt);
        else if (idle) p.tick(this.ac);
      }
      if (idle) this.ac = 0;
      this.cursor.material.opacity = 0.31 + Math.sin(this.time * 4) * 0.07;
      this.renderer.render(this.map, this.cam);
    }
    this.frames++;
  }
}
