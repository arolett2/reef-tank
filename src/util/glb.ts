// Loads the models: whole, or as a light version now and a full one later.
import * as THREE from 'three/webgpu';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { later } from './detail';

MeshoptDecoder.useWorkers?.(2); // unpacking happens beside the picture, not in its way

/** Reads both the original models and the packed ones made by tools/pack.mjs. */
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);

/** The scene inside a GLB. If it cannot be read, the error names the file. */
export async function loadScene(url: string) {
  try {
    return (await loader.loadAsync(url)).scene;
  } catch (cause) {
    throw new Error(`${url} is missing or cannot be read`, { cause });
  }
}

/** All meshes in this object, itself included, from the top down. */
export function meshesOf(root: THREE.Object3D) {
  const meshes: THREE.Mesh[] = [];
  root.traverse((object) => {
    if ((object as THREE.Mesh).isMesh) meshes.push(object as THREE.Mesh);
  });
  return meshes;
}

/**
 * One mesh of a model, with its pictures as plain, unconverted data. There is no roughness picture: only
 * fish have one, and they are loaded by src/fish/drawing/model.ts. All else is given its roughness as a
 * number in the shader, and tools/pack.mjs does not send the pictures.
 */
export interface Piece {
  name: string;
  geometry: THREE.BufferGeometry;
  map: THREE.Texture | null;
  normalMap: THREE.Texture | null;
}

/**
 * All meshes of a GLB, with transforms applied and COLOR_0 kept as plain data in the attribute
 * `mask`.
 */
export async function loadPieces(url: string): Promise<Piece[]> {
  const scene = await loadScene(url);
  const pieces: Piece[] = [];
  scene.updateMatrixWorld(true);
  for (const mesh of meshesOf(scene)) {
    const { map, normalMap } = mesh.material as THREE.MeshStandardMaterial;
    const geo = mesh.geometry;
    geo.applyMatrix4(mesh.matrixWorld);
    // Under its own name three would multiply it into the base colour.
    if (geo.hasAttribute('color')) {
      geo.setAttribute('mask', geo.getAttribute('color'));
      geo.deleteAttribute('color');
    }
    for (const picture of [map, normalMap]) {
      if (!picture) continue;
      picture.anisotropy = 8;
      picture.colorSpace = THREE.NoColorSpace;
    }
    pieces.push({ name: mesh.name, geometry: geo, map, normalMap });
  }
  if (!pieces.length) throw new Error(`${url}: no mesh`);
  return pieces;
}

/** A model in two versions: `mid` for afar and for the mirrors, `close` for close up. */
export interface Pair {
  mid: Piece;
  close: Piece;
  /** Called with the full shape when it has arrived. */
  whenFull(use: (geometry: THREE.BufferGeometry) => void): void;
}

/**
 * A model with a light version for afar. Only the light one is loaded now: `close` wears its shape
 * and pictures until the full ones arrive, in the same texture objects, so materials made from it
 * need no change. `places` is everywhere the model stands, and may be filled in later, while the tank is
 * built; what is nearest to the eye arrives first.
 */
export async function loadPair(
  base: string,
  renderer: THREE.WebGPURenderer,
  places: readonly THREE.Vector3[],
): Promise<Pair> {
  const [mid] = await loadPieces(`${base}-mid.glb`);
  const waiting: ((geometry: THREE.BufferGeometry) => void)[] = [];
  const copy = (picture: THREE.Texture | null) => {
    const twin = picture?.clone() ?? null;
    if (twin) twin.needsUpdate = true;
    return twin;
  };
  const close: Piece = { ...mid, map: copy(mid.map), normalMap: copy(mid.normalMap) };
  later({
    url: `${base}.glb`,
    places,
    load: async () => {
      const [full] = await loadPieces(`${base}.glb`);
      return () => {
        // Pictures and shape change in the same frame: a rock's two versions lay their pictures out
        // differently.
        for (const kind of ['map', 'normalMap'] as const) {
          const to = close[kind];
          const from = full[kind];
          if (!to || !from) continue;
          to.dispose(); // a new size needs a new texture on the graphics card
          to.source = from.source;
          to.needsUpdate = true;
          renderer.initTexture(to);
        }
        close.geometry = full.geometry;
        for (const use of waiting) use(full.geometry);
      };
    },
  });
  return {
    mid,
    close,
    whenFull: (use) => {
      waiting.push(use);
    },
  };
}
