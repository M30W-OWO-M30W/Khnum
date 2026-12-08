/**
 * Repaint page: the two halves of putting better paint on a generated sculpt, both run from repaint.mjs.
 *  - view(): draw the model from a known camera, as a picture an image model can repaint;
 *  - bake(): lay a repainted picture back onto the model's own texture, as seen from that same camera.
 * Because the same camera does both, the paint lands on the sculpt exactly where the picture showed it.
 */
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";

/** A camera looking at the figure. The figure stands on the ground, centred, one unit tall, facing yaw 0. */
export interface ViewSpec {
  name: string;
  /** Degrees around the figure: 0 front, 90 its left side, 180 back. */
  yaw: number;
  /** Degrees above the horizon. */
  pitch: number;
  /** The point the camera looks at, in figure heights. */
  target: [number, number, number];
  /** Height and width of the picture, in figure heights. */
  span: number;
  /** How strongly surfaces darken as they turn away from the camera, 0 to 1. */
  shade?: number;
  /** How strongly surfaces darken as they turn to face the ground, 0 to 1. */
  zenith?: number;
}

const NEAR = 0.5;
const FAR = 3.5;
const DEPTH_PX = 2048;

const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: true });
renderer.setPixelRatio(1);
const scene = new THREE.Scene();
const meshes: THREE.Mesh[] = [];
let texture: THREE.Texture | null = null;

const VIEW_VERTEX = `
varying vec2 vUv; varying vec3 vNormal;
void main() {
  vUv = uv;
  vNormal = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
}`;
// The model's own colours with just enough shading for the shapes to read: darker where a surface turns
// away from the camera, and darker where it faces the ground. The second part is the same from every
// camera, so what a repaint keeps of it agrees between views, like the shading painted on a miniature.
const VIEW_FRAGMENT = `
uniform sampler2D map; uniform vec3 toCamera; uniform float shade; uniform float zenith; uniform vec3 clay; uniform float useClay;
varying vec2 vUv; varying vec3 vNormal;
void main() {
  vec3 base = mix(texture2D(map, vUv).rgb, clay, useClay);
  vec3 n = normalize(vNormal);
  float light = mix(1.0 - shade, 1.0, max(dot(n, toCamera), 0.0)) * mix(1.0 - zenith, 1.0, 0.5 + 0.5 * n.y);
  gl_FragColor = vec4(base * light, 1.0);
}`;
// Drawn in the texture's own layout: each texel finds where the camera saw it and takes that colour.
const BAKE_VERTEX = `
varying vec3 vWorld; varying vec3 vNormal;
void main() {
  vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
  vNormal = normalize(mat3(modelMatrix) * normal);
  gl_Position = vec4(uv * 2.0 - 1.0, 0.0, 1.0);
}`;
const BAKE_FRAGMENT = `
uniform sampler2D paint; uniform sampler2D mask; uniform sampler2D depthMap;
uniform mat4 cameraMatrix; uniform vec3 toCamera; uniform float edge; uniform float depthPerUnit; uniform float span;
uniform float facingFrom; uniform float facingTo; uniform vec4 window;
varying vec3 vWorld; varying vec3 vNormal;
void main() {
  vec4 clip = cameraMatrix * vec4(vWorld, 1.0);
  vec3 ndc = clip.xyz / clip.w;
  vec2 st = ndc.xy * 0.5 + 0.5;
  float facing = dot(normalize(vNormal), toCamera);
  if (facing <= 0.0 || st.x < 0.0 || st.x > 1.0 || st.y < 0.0 || st.y > 1.0) { gl_FragColor = vec4(0.0); return; }
  // Hidden behind something else, or within a few pixels of something nearer: paint there cannot be trusted.
  float z = ndc.z * 0.5 + 0.5;
  float slope = sqrt(max(0.0, 1.0 - facing * facing)) / max(facing, 0.05);
  float bias = (0.004 + edge * span * slope) * depthPerUnit;
  float seen = 1.0;
  for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++)
    seen *= step(z - bias, texture2D(depthMap, st + vec2(float(i), float(j)) * edge).r);
  vec2 inset = min(st, 1.0 - st);
  float frame = smoothstep(0.0, 0.05, min(inset.x, inset.y));
  // The weight follows how squarely the camera saw the surface, all the way up: where two cameras
  // overlap, the merge can then tell which had the better view and take that one's paint, not a mix.
  float weight = seen * frame * facing * smoothstep(facingFrom, facingTo, facing) * texture2D(mask, st).r;
  // An optional oval window: only this part of the picture is used, fading out towards its rim.
  if (window.z > 0.0) weight *= 1.0 - smoothstep(0.8, 1.0, length((st - window.xy) / window.zw));
  gl_FragColor = vec4(texture2D(paint, st).rgb, weight);
}`;

function cameraFor(view: ViewSpec) {
  const half = view.span / 2;
  const camera = new THREE.OrthographicCamera(-half, half, half, -half, NEAR, FAR);
  const yaw = THREE.MathUtils.degToRad(view.yaw);
  const pitch = THREE.MathUtils.degToRad(view.pitch);
  const toCamera = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
  const target = new THREE.Vector3(...view.target);
  camera.position.copy(target).addScaledVector(toCamera, (NEAR + FAR) / 2);
  camera.lookAt(target);
  camera.updateMatrixWorld(true);
  camera.updateProjectionMatrix();
  return { camera, toCamera };
}

function withMaterial<T>(material: THREE.Material, work: () => T): T {
  const kept = meshes.map((mesh) => mesh.material);
  meshes.forEach((mesh) => (mesh.material = material));
  try {
    return work();
  } finally {
    meshes.forEach((mesh, i) => (mesh.material = kept[i]));
  }
}

function read(target: THREE.WebGLRenderTarget) {
  const pixels = new Uint8Array(target.width * target.height * 4);
  renderer.readRenderTargetPixels(target, 0, 0, target.width, target.height, pixels);
  return pixels;
}

/** Writes pixels into a canvas. `pick` gives the colour of one pixel; rows can be flipped, as camera pictures come back bottom row first. */
function toCanvas(pixels: Uint8Array, width: number, height: number, flip: boolean, pick: (p: Uint8Array, i: number, out: Uint8ClampedArray, o: number) => void) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d")!;
  const image = context.createImageData(width, height);
  for (let y = 0; y < height; y++) {
    const from = (flip ? height - 1 - y : y) * width * 4;
    for (let x = 0; x < width; x++) pick(pixels, from + x * 4, image.data, (y * width + x) * 4);
  }
  context.putImageData(image, 0, 0);
  return canvas;
}

function shrink(canvas: HTMLCanvasElement, size: number) {
  if (canvas.width === size) return canvas;
  const small = document.createElement("canvas");
  small.width = small.height = size;
  const context = small.getContext("2d")!;
  context.imageSmoothingQuality = "high";
  context.drawImage(canvas, 0, 0, size, size);
  return small;
}

const colourOf = (p: Uint8Array, i: number, out: Uint8ClampedArray, o: number) => {
  out[o] = p[i];
  out[o + 1] = p[i + 1];
  out[o + 2] = p[i + 2];
  out[o + 3] = 255;
};
// A distance or position, 0 to 1, split over two bytes so it survives being stored in a picture.
const PACK = `
vec2 pack(float v) { float scaled = clamp(v, 0.0, 1.0) * 255.0; return vec2(floor(scaled) / 255.0, floor(fract(scaled) * 255.0) / 255.0); }`;
const alphaOf = (p: Uint8Array, i: number, out: Uint8ClampedArray, o: number) => {
  out[o] = out[o + 1] = out[o + 2] = p[i + 3];
  out[o + 3] = 255;
};

async function load(url: string) {
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url);
  const box = new THREE.Box3().setFromObject(gltf.scene);
  const size = box.getSize(new THREE.Vector3());
  const centre = box.getCenter(new THREE.Vector3());
  gltf.scene.position.sub(new THREE.Vector3(centre.x, box.min.y, centre.z));
  const root = new THREE.Group().add(gltf.scene);
  root.scale.setScalar(1 / size.y);
  scene.add(root);
  root.updateMatrixWorld(true);
  let triangles = 0;
  const maps = new Set<THREE.Texture>();
  gltf.scene.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh) return;
    meshes.push(mesh);
    if (!mesh.geometry.attributes.normal) mesh.geometry.computeVertexNormals();
    triangles += (mesh.geometry.index ? mesh.geometry.index.count : mesh.geometry.attributes.position.count) / 3;
    const map = (mesh.material as THREE.MeshStandardMaterial).map;
    if (map) maps.add(map);
  });
  if (maps.size !== 1) throw new Error(`expected one colour texture on the model, found ${maps.size}`);
  // Read the texture's bytes as they are stored, so colours go through this page unchanged.
  texture = [...maps][0].clone();
  texture.colorSpace = THREE.NoColorSpace;
  texture.needsUpdate = true;
  const image = texture.image as { width: number; height: number };
  return { triangles: Math.round(triangles), texture: [image.width, image.height], size: size.toArray().map((v) => +(v / size.y).toFixed(3)) };
}

/** The model seen from one camera: a colour picture on a plain background, and its outline. */
function view(spec: ViewSpec, size: number, options: { clay?: boolean; shade?: number; background?: [number, number, number] } = {}) {
  const { camera, toCamera } = cameraFor(spec);
  const material = new THREE.ShaderMaterial({
    vertexShader: VIEW_VERTEX,
    fragmentShader: VIEW_FRAGMENT,
    uniforms: { map: { value: texture }, toCamera: { value: toCamera }, shade: { value: options.shade ?? spec.shade ?? 0.4 }, zenith: { value: spec.zenith ?? 0.3 }, clay: { value: new THREE.Vector3(0.72, 0.7, 0.66) }, useClay: { value: options.clay ? 1 : 0 } },
  });
  // Drawn at twice the size and scaled down, for smooth edges.
  const target = new THREE.WebGLRenderTarget(size * 2, size * 2, { depthBuffer: true });
  renderer.setRenderTarget(target);
  renderer.setClearColor(0x000000, 0);
  renderer.clear();
  withMaterial(material, () => renderer.render(scene, camera));
  const pixels = read(target);
  renderer.setRenderTarget(null);
  target.dispose();
  material.dispose();
  const [r, g, b] = options.background ?? [200, 200, 200];
  const colour = toCanvas(pixels, size * 2, size * 2, true, (p, i, out, o) => {
    const covered = p[i + 3] > 0;
    out[o] = covered ? p[i] : r;
    out[o + 1] = covered ? p[i + 1] : g;
    out[o + 2] = covered ? p[i + 2] : b;
    out[o + 3] = 255;
  });
  const outline = toCanvas(pixels, size * 2, size * 2, true, alphaOf);

  // How far each pixel is from the camera, so the fitting step knows where one part passes in front of another.
  const depthMaterial = new THREE.ShaderMaterial({
    vertexShader: "void main() { gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0); }",
    fragmentShader: PACK + "void main() { gl_FragColor = vec4(pack(gl_FragCoord.z), 0.0, 1.0); }",
  });
  const depthTarget = new THREE.WebGLRenderTarget(size, size, { depthBuffer: true });
  renderer.setRenderTarget(depthTarget);
  renderer.setClearColor(0xffff00, 1);
  renderer.clear();
  withMaterial(depthMaterial, () => renderer.render(scene, camera));
  const depth = toCanvas(read(depthTarget), size, size, true, colourOf);
  renderer.setRenderTarget(null);
  depthTarget.dispose();
  depthMaterial.dispose();
  return { colour: shrink(colour, size).toDataURL("image/png"), outline: shrink(outline, size).toDataURL("image/png"), depth: depth.toDataURL("image/png") };
}

function pictureTexture(url: string) {
  return new Promise<THREE.Texture>((resolve, reject) => {
    new THREE.TextureLoader().load(
      url,
      (loaded) => {
        loaded.colorSpace = THREE.NoColorSpace;
        loaded.generateMipmaps = false;
        loaded.minFilter = loaded.magFilter = THREE.LinearFilter;
        resolve(loaded);
      },
      undefined,
      () => reject(new Error("could not read picture")),
    );
  });
}

/**
 * Lays one repainted picture onto the texture. Returns the paint in the texture's layout and, per texel,
 * how far to trust it: most where the camera saw the surface square-on, not at all where it was hidden or edge-on.
 */
async function bake(
  spec: ViewSpec,
  paintUrl: string,
  maskUrl: string,
  size: number,
  /** `window` is [x, y, half width, half height] in fractions of the picture, measured from its top left: use only that oval. */
  options: { facingFrom?: number; facingTo?: number; edgePx?: number; window?: [number, number, number, number] } = {},
) {
  const { camera, toCamera } = cameraFor(spec);
  const [paint, mask] = await Promise.all([pictureTexture(paintUrl), pictureTexture(maskUrl)]);

  // What the camera can actually see, as distances: the same job a shadow map does for a light.
  const depth = new THREE.WebGLRenderTarget(DEPTH_PX, DEPTH_PX, { depthBuffer: true });
  depth.depthTexture = new THREE.DepthTexture(DEPTH_PX, DEPTH_PX, THREE.UnsignedIntType);
  renderer.setRenderTarget(depth);
  renderer.clear();
  withMaterial(new THREE.MeshBasicMaterial(), () => renderer.render(scene, camera));

  const material = new THREE.ShaderMaterial({
    vertexShader: BAKE_VERTEX,
    fragmentShader: BAKE_FRAGMENT,
    side: THREE.DoubleSide,
    blending: THREE.NoBlending,
    depthTest: false,
    uniforms: {
      paint: { value: paint },
      mask: { value: mask },
      depthMap: { value: depth.depthTexture },
      cameraMatrix: { value: new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse) },
      toCamera: { value: toCamera },
      edge: { value: (options.edgePx ?? 3) / 1024 },
      depthPerUnit: { value: 1 / (FAR - NEAR) },
      span: { value: spec.span },
      facingFrom: { value: options.facingFrom ?? 0.15 },
      facingTo: { value: options.facingTo ?? 0.4 },
      window: { value: options.window ? new THREE.Vector4(options.window[0], 1 - options.window[1], options.window[2], options.window[3]) : new THREE.Vector4(0, 0, 0, 0) },
    },
  });
  const target = new THREE.WebGLRenderTarget(size, size, { depthBuffer: false });
  renderer.setRenderTarget(target);
  renderer.setClearColor(0x000000, 0);
  renderer.clear();
  withMaterial(material, () => renderer.render(scene, new THREE.Camera()));
  const pixels = read(target);
  renderer.setRenderTarget(null);
  [depth, depth.depthTexture, target, material, paint, mask].forEach((item) => item.dispose());
  return {
    layer: toCanvas(pixels, size, size, false, colourOf).toDataURL("image/png"),
    weight: toCanvas(pixels, size, size, false, alphaOf).toDataURL("image/png"),
  };
}

/** Which texels of the texture belong to the model at all. */
function coverage(size: number) {
  const material = new THREE.ShaderMaterial({
    vertexShader: "void main() { gl_Position = vec4(uv * 2.0 - 1.0, 0.0, 1.0); }",
    fragmentShader: "void main() { gl_FragColor = vec4(1.0); }",
    side: THREE.DoubleSide,
    blending: THREE.NoBlending,
    depthTest: false,
  });
  const target = new THREE.WebGLRenderTarget(size, size, { depthBuffer: false });
  renderer.setRenderTarget(target);
  renderer.setClearColor(0x000000, 0);
  renderer.clear();
  withMaterial(material, () => renderer.render(scene, new THREE.Camera()));
  const pixels = read(target);
  renderer.setRenderTarget(null);
  target.dispose();
  material.dispose();
  return toCanvas(pixels, size, size, false, alphaOf).toDataURL("image/png");
}

/**
 * Where on the figure each texel sits, in the texture's layout, as two pictures (coarse and fine bytes).
 * A position p in figure heights is stored as (p + POSITION_OFFSET) / POSITION_RANGE.
 */
const POSITION_OFFSET = [0.75, 0.25, 0.75];
const POSITION_RANGE = 1.5;
function positions(size: number) {
  const target = new THREE.WebGLRenderTarget(size, size, { depthBuffer: false });
  const pictures = [0, 1].map((part) => {
    const material = new THREE.ShaderMaterial({
      vertexShader: "varying vec3 vWorld; void main() { vWorld = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = vec4(uv * 2.0 - 1.0, 0.0, 1.0); }",
      fragmentShader: PACK + `
uniform vec3 offset; uniform float range; uniform int part; varying vec3 vWorld;
void main() {
  vec3 p = (vWorld + offset) / range;
  vec2 x = pack(p.x), y = pack(p.y), z = pack(p.z);
  gl_FragColor = part == 0 ? vec4(x.x, y.x, z.x, 1.0) : vec4(x.y, y.y, z.y, 1.0);
}`,
      uniforms: { offset: { value: new THREE.Vector3(...POSITION_OFFSET) }, range: { value: POSITION_RANGE }, part: { value: part } },
      side: THREE.DoubleSide,
      blending: THREE.NoBlending,
      depthTest: false,
    });
    renderer.setRenderTarget(target);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    withMaterial(material, () => renderer.render(scene, new THREE.Camera()));
    const canvas = toCanvas(read(target), size, size, false, colourOf);
    material.dispose();
    return canvas.toDataURL("image/png");
  });
  renderer.setRenderTarget(null);
  target.dispose();
  return { coarse: pictures[0], fine: pictures[1], offset: POSITION_OFFSET, range: POSITION_RANGE };
}

(window as any).__repaint = { load, view, bake, coverage, positions };
