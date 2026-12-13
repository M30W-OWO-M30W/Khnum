import { Stage, roles, type Mirror, type Quality } from "./stage";
import {
  start,
  act,
  byId,
  inside,
  at,
  selected,
  alive,
  enemyMove,
  enemyStrike,
  nextRound,
  type Action,
  type Pos,
  type Unit,
} from "./rules";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>("world");
const params = new URLSearchParams(location.search);
const live = params.has("live"),
  lab = params.has("lab") && !live;
const dialogue = $<HTMLDialogElement>("manual");
const quality = $<HTMLSelectElement>("quality");
let stage: Stage,
  s = start(),
  epoch = 0,
  busy = false,
  ready = false,
  index = 0,
  last = 0;
let focus: Pos | undefined;
let checkpoint: ReturnType<typeof start> | undefined;
const lore = [
  [
    "Alden",
    "Knight of the Dawn",
    "He carried the chapel key for seven winters. Tonight the lock has a name.",
  ],
  [
    "Iria",
    "Reedwalker",
    "She knows the sound of every bird in the marsh. All of them went quiet at sundown.",
  ],
  [
    "The sentinel",
    "Keeper of the nave",
    "An oath struck into red brass keeps the watch long after the flesh has gone.",
  ],
  [
    "The Warden",
    "Lord of the drowned",
    "Each tine carries an offering from a village that no longer stands above the water.",
  ],
];
const markers = new Map<string, HTMLElement>();
const pointer = new Map<number, Pos>();
const disabled = (id: string, value: boolean) => {
  $<HTMLButtonElement>(id).disabled = value;
};
function status() {
  $("status").textContent = s.line;
  $("objective").textContent = live
    ? "Live scene  ·  Select a figure to focus in Foundry"
    : s.gate
      ? "The gate is open. Defeat the Warden."
      : "Reach the gold seal. Defeat the Warden.";
  if (live) return;
  $("round").textContent = "Round " + s.round + "  /  " + (s.phase === "enemy" ? "Foes" : "Party");
  const u = selected(s);
  disabled("heal", busy || !u.flask || u.hp === u.max || !u.ap || s.phase !== "player");
  disabled("end-turn", busy || s.phase !== "player");
  disabled("inspect", busy || s.phase !== "player");
  for (const v of s.units.filter((k) => k.team === "party")) {
    const id = "pick-" + v.id;
    if (!$(id)) {
      const b = document.createElement("button");
      b.className = "hero";
      b.id = id;
      b.addEventListener("click", () => go({ x: v.x, z: v.z }));
      b.innerHTML =
        '<img alt=""><span><strong></strong><span class="hp"></span><span class="ap"></span></span>';
      b.querySelector("img")!.src = stage.icon(v.role)!;
      b.querySelector("strong")!.textContent = v.name;
      $("party").append(b);
    }
    const b = $(id);
    b.classList.toggle("active", u === v);
    b.querySelector(".hp")!.textContent = v.hp ? v.hp + " / " + v.max + " HP" : "Fallen";
    b.querySelector(".ap")!.innerHTML = [0, 1, 2]
      .map((i) => (i < v.ap ? "<b></b>" : '<b class="spent"></b>'))
      .join("");
    b.setAttribute("aria-label", v.name + ", " + v.hp + " health, " + v.ap + " actions");
    disabled(id, busy || v.hp <= 0);
  }
}
function labels() {
  $("markers").replaceChildren();
  markers.clear();
  for (const u of s.units) {
    if (!u.hp || live) continue;
    const mark = document.createElement("div");
    mark.className = "marker" + (u.team === "party" ? " friend" : "");
    mark.innerHTML = '<span class="detail"></span><div class="meter"><div></div></div>';
    mark.querySelector(".detail")!.textContent = u.name + " · " + u.hp;
    mark.querySelector<HTMLElement>(".meter div")!.style.width = (100 * u.hp) / u.max + "%";
    markers.set(u.id, mark);
    $("markers").append(mark);
  }
}
function position() {
  for (const [id, mark] of markers) {
    const p = stage.pieces.get(id);
    if (!p?.root.visible) {
      mark.hidden = true;
      continue;
    }
    const { x, z } = p.root.position;
    const pt = stage.project(x, z, p.role === "warden" ? 2.19 : 1.68);
    mark.style.left = pt.x + "px";
    mark.style.top = pt.y + "px";
    mark.classList.toggle("focus", !!focus && at(s, focus)?.id === id);
    mark.hidden = pt.y < 36 || pt.x < 0 || pt.x > innerWidth;
  }
}
function repaint() {
  stage.sync(s);
  status();
  labels();
  position();
}
function float(u: Unit, n: string) {
  const p = stage.project(u.x, u.z, 1.4),
    tag = document.createElement("span");
  tag.className = "float";
  tag.textContent = n;
  tag.style.left = p.x + "px";
  tag.style.top = p.y + "px";
  $("markers").append(tag);
  setTimeout(() => tag.remove(), 960);
}
function wait(ms: number, token: number, fn?: (t: number) => void) {
  return new Promise<void>((resolve) => {
    const t0 = performance.now();
    function tick(t: number) {
      if (epoch !== token || stage.lost) {
        resolve();
        return;
      }
      const f = Math.min(1, Math.max(0, (t - t0) / ms));
      fn?.(f);
      if (f === 1) resolve();
      else requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  });
}
async function animate(a: Action | undefined, token: number) {
  if (!a || token !== epoch) return;
  status();
  const p = stage.pieces.get(a.id)!;
  if (a.kind === "walk") {
    p.play("Walk");
    for (const tile of a.path) {
      const start = p.root.position.clone();
      p.target = Math.atan2(tile.x - start.x, tile.z - start.z);
      await wait(215, token, (f) =>
        p.root.position.set(start.x + (tile.x - start.x) * f, 0, start.z + (tile.z - start.z) * f),
      );
      if (epoch !== token) return;
    }
    p.play("Idle");
    if (a.opens) {
      stage.gate = true;
      await wait(540, token);
    }
  } else if (a.kind === "strike") {
    const u = byId(s, a.target),
      other = stage.pieces.get(a.target)!;
    p.target = Math.atan2(u.x - p.root.position.x, u.z - p.root.position.z);
    p.play(p.role === "ranger" ? "Shoot" : "Attack_Chop");
    await wait(p.role === "ranger" ? 785 : 515, token);
    if (epoch !== token) return;
    other.play(a.down ? "Death" : "Hit");
    labels();
    float(u, "−" + a.damage);
    await wait(a.down ? 1110 : 440, token);
  } else {
    float(byId(s, a.id), "+");
    await wait(480, token);
  }
  if (epoch === token) repaint();
}
async function go(input: Pos | "heal" | "end") {
  if (!ready || stage.lost || busy || stage.showing || s.phase !== "player") return;
  if (live) {
    if (typeof input === "object") {
      const target = at(s, input);
      if (target) parent.postMessage({ type: "khnum:select", id: target.id }, location.origin);
    }
    return;
  }
  checkpoint = structuredClone(s);
  busy = true;
  const token = epoch;
  try {
    if (input === "end") s.phase = "enemy";
    else await animate(act(s, input), token);
    if (token !== epoch) return;
    if ((s.phase as string) === "enemy") {
      status();
      for (const f of alive(s, "enemy")) {
        await animate(enemyMove(s, f), token);
        if (token !== epoch) return;
        await animate(enemyStrike(s, f), token);
        if (token !== epoch) return;
      }
      nextRound(s);
    }
    finish();
  } finally {
    if (token === epoch) {
      busy = false;
      checkpoint = undefined;
      repaint();
    }
  }
}
function finish() {
  if (s.phase !== "won" && s.phase !== "lost") return;
  const won = s.phase === "won";
  $("ending").hidden = false;
  $("result").textContent = (won ? "Victory" : "Defeat") + "  ·  Round " + s.round;
  $("ending-title").textContent = won ? "The waters still" : "The chapel claims you";
  $("ending-text").textContent = s.line;
}
function menu(i?: number) {
  if (live || busy || !ready) return;
  if (i === undefined) {
    stage.see();
    document.body.classList.remove("inspect");
    $("gallery").hidden = true;
    return;
  }
  document.body.classList.add("inspect");
  $("gallery").hidden = false;
  index = (i + 4) % 4;
  stage.see(roles[index]);
  $("folio").textContent = "Miniature   /   0" + (index + 1) + "   of   04";
  [$("role-name").textContent, $("mini-name").textContent, $("story").textContent] = lore[index];
}
function reset() {
  if (live || !ready) return;
  epoch++;
  busy = false;
  checkpoint = undefined;
  s = start();
  $("ending").hidden = true;
  $("party").replaceChildren();
  menu();
  stage.reset(s);
  stage.hover();
  focus = undefined;
  repaint();
}
function bind(id: string, fn: () => void) {
  $(id).addEventListener("click", fn);
}
bind("inspect", () => menu(selected(s).role === "ranger" ? 1 : 0));
bind("back", () => menu());
bind("prev", () => menu(index - 1));
bind("next", () => menu(index + 1));
bind("play-clip", () => stage.demoClip());
bind("again", reset);
bind("restart", reset);
bind("end-turn", () => go("end"));
bind("heal", () => go("heal"));
bind("help", () => dialogue.showModal());
bind("dismiss", () => dialogue.close());
bind("home", () => stage.home());
bind("orbit-left", () => stage.rotate(-0.42, 0));
bind("orbit-right", () => stage.rotate(0.42, 0));
quality.onchange = () => stage.quality(quality.value as Quality);
let down: Pos | undefined,
  drag = false,
  distance = 0;
function hover(p?: Pos) {
  focus = p;
  stage.hover(p);
}
canvas.oncontextmenu = (e) => e.preventDefault();
canvas.onpointerdown = (e) => {
  canvas.setPointerCapture(e.pointerId);
  down = { x: e.clientX, z: e.clientY };
  pointer.set(e.pointerId, down);
  drag = pointer.size > 1;
  if (drag) distance = 0;
};
canvas.onpointermove = (e) => {
  if (!ready) return;
  const prev = pointer.get(e.pointerId);
  if (!prev || !down) {
    const p = stage.pick(e.clientX, e.clientY, s.units);
    hover(inside(p) ? p : undefined);
    return;
  }
  if (Math.hypot(e.clientX - down.x, e.clientY - down.z) > 4) drag = true;
  if (!drag) return;
  hover();
  const dx = e.clientX - prev.x,
    dy = e.clientY - prev.z;
  pointer.set(e.pointerId, { x: e.clientX, z: e.clientY });
  if (pointer.size > 1) {
    const [a, b] = [...pointer.values()];
    const d = Math.hypot(a.x - b.x, a.z - b.z);
    if (distance > 0) stage.scale(d / distance);
    distance = d;
    return;
  }
  if ((e.buttons & 2 || e.shiftKey) && !stage.showing) stage.rotate(dx, dy, true);
  else stage.rotate(dx * 0.009, dy * 0.006);
};
canvas.onpointercancel = (e) => {
  pointer.delete(e.pointerId);
  drag = true;
};
canvas.onpointerleave = () => {
  if (ready) hover();
};
canvas.onpointerup = (e) => {
  pointer.delete(e.pointerId);
  if (!ready || drag || stage.showing || e.button !== 0) return;
  const tile = stage.pick(e.clientX, e.clientY, s.units);
  if (inside(tile)) void go(tile);
};
canvas.addEventListener(
  "wheel",
  (e) => {
    e.preventDefault();
    if (ready) stage.scale(Math.exp(-e.deltaY * 0.001));
  },
  { passive: false },
);
window.onkeydown = (e) => {
  if (!ready || dialogue.open || e.target === quality || e.metaKey || e.ctrlKey || e.altKey) return;
  const k = e.key.toLowerCase();
  if (k === "?") dialogue.showModal();
  if (k === "i") menu(stage.showing ? undefined : 0);
  if (k === "escape" && stage.showing) menu();
  if (k === "q" || k === "e") stage.rotate(k === "q" ? -0.42 : 0.42, 0);
  if (k === "c") stage.home();
  if (k.startsWith("arrow")) {
    e.preventDefault();
    if (stage.showing) menu(index + (k === "arrowleft" ? -1 : 1));
    else {
      const u = focus ?? selected(s) ?? { x: 4, z: 3 };
      const p = {
        x: u.x + Number(k === "arrowright") - Number(k === "arrowleft"),
        z: u.z + Number(k === "arrowdown") - Number(k === "arrowup"),
      };
      if (inside(p)) hover(p);
      canvas.focus();
    }
  }
  if (k === "enter" && focus && e.target === canvas) go(focus);
};
function mirror() {
  document.body.classList.add("live");
  $("solo-guide").hidden = true;
  $("live-guide").hidden = false;
  $("eyebrow").textContent = "Khnum   /   Foundry VTT";
  s.units = [];
  s.line = "Waiting for the active scene…";
  stage.mask(new Set());
  repaint();
  const cast = start().units;
  addEventListener("message", (e) => {
    if (e.source !== window.parent || e.origin !== location.origin || e.data?.type !== "khnum:scene") return;
    const { tokens, visibleCells, sceneId, gateOpen } = e.data;
    const visible = new Set<string>(sceneId && Array.isArray(visibleCells) ? visibleCells : []);
    const units: Unit[] = [];
    let active = "";
    if (sceneId && Array.isArray(tokens))
      for (const token of tokens as Mirror[]) {
        const u = cast.find((u) => u.id === token.key);
        if (!u || typeof token.id !== "string" || !Number.isFinite(token.x) || !Number.isFinite(token.z))
          continue;
        if (!visible.has(Math.round(token.x) + "," + Math.round(token.z))) continue;
        units.push({ ...u, id: token.id, x: token.x, z: token.z, hp: token.defeated ? 0 : u.hp });
        if (token.controlled) active = token.id;
      }
    s = {
      ...s,
      units,
      gate: !!gateOpen && visible.has("4,1"),
      selected: active,
      line: sceneId
        ? "Close this view for movement and PF2e actions."
        : "Open the installed scene in Foundry.",
    };
    stage.mask(visible);
    repaint();
  });
  if (parent !== window) parent.postMessage({ type: "khnum:ready" }, location.origin);
}
let wasFlat = false;
function frame(now: number) {
  if (!ready || stage.lost) return;
  if (!document.hidden) {
    stage.render(Math.min(0.2, Math.max(0, (now - last) * 0.001)));
    if (!stage.showing) position();
    if (!stage.showing && wasFlat !== stage.flat) {
      wasFlat = stage.flat;
      if (!stage.showing) {
        if (!wasFlat && quality.value === "table") quality.value = "low";
        $("eyebrow").textContent = wasFlat ? "Khnum  /  Table view" : "Khnum  /  Encounter I";
      }
    }
  }
  last = now;
  requestAnimationFrame(frame);
}
function fail(reason: string) {
  $("loading").hidden = true;
  $("recovery").hidden = false;
  $("failure").textContent = reason;
}
canvas.addEventListener("webglcontextlost", (e) => {
  e.preventDefault();
  epoch++;
  busy = false;
  if (checkpoint) {
    // Return to the last complete user action. Never replay half an enemy turn.
    s = checkpoint;
    checkpoint = undefined;
    $("party").replaceChildren();
  }
  if (stage) stage.lost = true;
  fail("The browser lost its graphics context. Restore the view to continue this encounter.");
});
canvas.addEventListener("webglcontextrestored", () => {
  if (!ready) return;
  stage.lost = false;
  stage.quality("auto");
  quality.value = "auto";
  if (!live) stage.reset(s);
  menu();
  repaint();
  finish();
  $("recovery").hidden = true;
  last = performance.now();
  requestAnimationFrame(frame);
});
bind("restore", () => {
  if (!ready) {
    location.reload();
    return;
  }
  if (stage.lost) stage.restore();
});
async function main() {
  stage = new Stage(canvas);
  stage.live = live;
  await stage.init();
  ready = true;
  if (live) mirror();
  else repaint();
  addEventListener("resize", () => stage.resize());
  $("loading").hidden = true;
  last = performance.now();
  frame(last);
}
const launched = main().catch((err) => {
  console.error(err);
  fail("This encounter needs WebGL 2. Check hardware acceleration or try a different browser.");
  throw err;
});
if (lab)
  Object.assign(window, {
    khnumLab: {
      ready: launched,
      state: () => ({ ...s, busy }),
      click: (x: number, z: number) => go({ x, z }),
      reset,
      project: (x: number, z: number) => stage.project(x, z),
      orbit: (angle: number) => {
        if (!stage.flat) {
          stage.yaw = angle;
          stage.camera();
        }
      },
      metrics: () => stage.metrics(),
      stress: async (n: number, unique: boolean) => {
        if (n < 0 || n > 100 || !Number.isInteger(n)) throw Error("Invalid count");
        stage.stressTest(n, unique);
        labels();
        stage.render(0.016);
      },
      quality: (q: Quality) => {
        quality.value = q;
        stage.quality(q);
      },
      assets: () => {
        const imgs: Record<string, string> = {
          board: stage.board(),
          "face-knight": stage.portrait("knight", true),
          "face-ranger": stage.portrait("ranger", true),
        };
        for (const r of roles) imgs[r] = stage.portrait(r);
        stage.resize();
        return imgs;
      },
    },
  });
