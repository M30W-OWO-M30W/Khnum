/** Loads figure models once and hands out the shared template. Each token gets its own cheap copy (see Figure). */
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";

export interface FigureTemplate {
  url: string;
  scene: THREE.Object3D;
  clips: Map<string, THREE.AnimationClip>;
  /** Height of the model in its own units, measured in its rest pose. */
  height: number;
  triangles: number;
  bones: number;
  /** How tall the figure should stand on the table, in grid squares, when the model itself says so. */
  heightSquares?: number;
}

export class FigureLibrary {
  // Meshopt-compressed models are accepted: detailed figures are several times smaller that way.
  private loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  private cache = new Map<string, Promise<FigureTemplate>>();

  load(url: string): Promise<FigureTemplate> {
    let pending = this.cache.get(url);
    if (!pending) {
      pending = this.loader.loadAsync(url).then((gltf) => {
        const box = new THREE.Box3().setFromObject(gltf.scene);
        let triangles = 0;
        let bones = 0;
        let heightSquares: number | undefined;
        gltf.scene.traverse((node) => {
          if (typeof node.userData?.heightSquares === "number") heightSquares = node.userData.heightSquares;
          const mesh = node as THREE.Mesh;
          if (mesh.isMesh) {
            const geometry = mesh.geometry;
            triangles += (geometry.index ? geometry.index.count : geometry.attributes.position.count) / 3;
          }
          if ((node as THREE.Bone).isBone) bones++;
        });
        let scene: THREE.Object3D = gltf.scene;
        let height = box.max.y - Math.min(0, box.min.y);
        if (bones === 0) {
          // A model with no skeleton (straight from a sculpting or generating tool) can sit anywhere
          // in its file: stand it on the ground, centred, so it is framed like a rigged figure.
          const centre = box.getCenter(new THREE.Vector3());
          gltf.scene.position.sub(new THREE.Vector3(centre.x, box.min.y, centre.z));
          scene = new THREE.Group().add(gltf.scene);
          height = box.max.y - box.min.y;
        }
        return {
          url,
          scene,
          clips: new Map(gltf.animations.map((clip) => [clip.name, clip])),
          height: Math.max(0.001, height),
          triangles: Math.round(triangles),
          bones,
          heightSquares,
        };
      });
      // A failed download must not poison the cache for the rest of the session.
      pending.catch(() => this.cache.delete(url));
      this.cache.set(url, pending);
    }
    return pending;
  }
}
