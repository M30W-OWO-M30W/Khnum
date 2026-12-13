/** Templates own mesh data. Each successful load acquires one reference until release(url). */
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";

export interface FigureTemplate {
  url: string;
  scene: THREE.Object3D;
  clips: Map<string, THREE.AnimationClip>;
  height: number;
  triangles: number;
  bones: number;
  heightSquares?: number;
}

interface Entry {
  promise: Promise<FigureTemplate>;
  users: number;
}

export class FigureLibrary {
  private loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  private cache = new Map<string, Entry>();
  private disposed = false;

  load(url: string): Promise<FigureTemplate> {
    if (this.disposed) return Promise.reject(new Error("Figure library closed"));
    const entry = this.cache.get(url);
    if (entry) {
      ++entry.users;
      return entry.promise;
    }
    const promise = this.loader.loadAsync(url).then(({ scene, animations }) => {
      if (this.disposed) {
        disposeModel(scene);
        throw new Error("Figure library closed during load");
      }
      try {
        return prepareTemplate(url, scene, animations);
      } catch (error) {
        disposeModel(scene);
        throw error;
      }
    });
    this.cache.set(url, { promise, users: 1 });
    // Failed downloads never poison a future attempt, including a later request for the same URL.
    promise.catch(() => {
      if (this.cache.get(url)?.promise === promise) this.cache.delete(url);
    });
    return promise;
  }

  /** Release after removing the figure, or after an obsolete load finishes. */
  release(url: string): void {
    const entry = this.cache.get(url);
    if (!entry || --entry.users > 0) return;
    this.cache.delete(url);
    void entry.promise.then(({ scene }) => disposeModel(scene), () => {});
  }

  /** Called once all figures have been removed. Also handles outstanding loads. */
  dispose(): void {
    this.disposed = true;
    for (const { promise } of this.cache.values()) {
      void promise.then(({ scene }) => disposeModel(scene), () => {});
    }
    this.cache.clear();
  }
}

function prepareTemplate(url: string, model: THREE.Object3D, animations: THREE.AnimationClip[]): FigureTemplate {
  const box = new THREE.Box3().setFromObject(model);
  if (box.isEmpty() || !Number.isFinite(box.max.y - box.min.y)) throw new Error("Empty or invalid figure bounds");
  let triangles = 0;
  let bones = 0;
  let heightSquares: number | undefined;
  model.traverse((node) => {
    if (Number.isFinite(node.userData?.heightSquares) && node.userData.heightSquares > 0) heightSquares = node.userData.heightSquares;
    const mesh = node as THREE.Mesh;
    if (mesh.isMesh) {
      const geometry = mesh.geometry;
      triangles += (geometry.index ? geometry.index.count : geometry.attributes.position.count) / 3;
    }
    if ((node as THREE.Bone).isBone) bones++;
  });
  let scene = model;
  let height = box.max.y - Math.min(0, box.min.y);
  if (bones === 0) {
    const centre = box.getCenter(new THREE.Vector3());
    model.position.sub(new THREE.Vector3(centre.x, box.min.y, centre.z));
    scene = new THREE.Group().add(model);
    height = box.max.y - box.min.y;
  } else {
    pruneRestTracks(scene, animations);
  }
  return {
    url, scene, heightSquares, bones,
    clips: new Map(animations.map((clip) => [clip.name, clip])),
    height: Math.max(0.001, height),
    triangles: Math.round(triangles),
  };
}

/**
 * Remove exporter noise only when the same bone property is at rest across EVERY clip.
 * Removing a rest track in isolation can change a cross-fade with a clip that animates it.
 * Only simple, uniquely named bone transforms qualify. Leave cubic and additive tracks alone.
 */
export function pruneRestTracks(scene: THREE.Object3D, clips: THREE.AnimationClip[]): void {
  const nodes = new Map<string, THREE.Object3D | null>();
  scene.traverse((n) => nodes.set(n.name, nodes.has(n.name) ? null : n));
  const atRest = new Map<string, number>();
  const keep = new Set<string>();
  for (const clip of clips) {
    for (const track of clip.tracks) {
      const match = /^([^.]+)\.(position|quaternion|scale)$/.exec(track.name);
      if (!match || keep.has(track.name)) continue;
      const bone = nodes.get(match[1]) as THREE.Bone | null;
      if (!bone?.isBone) continue;
      const rest = bone[match[2] as "position" | "quaternion" | "scale"].toArray();
      const interpolation = track.getInterpolation();
      if (clip.blendMode === THREE.NormalAnimationBlendMode &&
          (interpolation === THREE.InterpolateDiscrete || interpolation === THREE.InterpolateLinear) &&
          track.getValueSize() === rest.length &&
          track.values.every((n, i) => Math.abs(n - rest[i % rest.length]) <= 1e-6)) {
        atRest.set(track.name, (atRest.get(track.name) ?? 0) + 1);
      } else {
        keep.add(track.name);
      }
    }
  }
  for (const clip of clips) {
    // Retain clip duration, including an entirely stationary clip.
    clip.tracks = clip.tracks.filter((track) => atRest.get(track.name) !== clips.length || keep.has(track.name));
  }
}

/** Dispose each shared resource once, including bitmap memory owned by the glTF loader. */
function disposeModel(scene: THREE.Object3D): void {
  const materials = new Set<THREE.Material>();
  const resources = new Set<THREE.BufferGeometry | THREE.Skeleton | THREE.Texture>();
  const bitmaps = new Set<ImageBitmap>();
  scene.traverse((node) => {
    const mesh = node as THREE.SkinnedMesh;
    if (!mesh.geometry) return;
    resources.add(mesh.geometry);
    if (mesh.skeleton) resources.add(mesh.skeleton);
    for (const mat of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      if (mat) materials.add(mat);
    }
  });
  for (const mat of materials) {
    for (const entry of Object.values(mat)) {
      if (!entry?.isTexture) continue;
      resources.add(entry);
      if (typeof ImageBitmap !== "undefined" && entry.image instanceof ImageBitmap) bitmaps.add(entry.image);
    }
    mat.dispose();
  }
  for (const resource of resources) resource.dispose();
  for (const bitmap of bitmaps) bitmap.close();
}
