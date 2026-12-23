// Loads the models: whole, or as a light version now and a full one later.
import * as THREE from 'three/webgpu';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { later } from './detail';

MeshoptDecoder.useWorkers?.(2); // unpacking happens beside the picture, not in its way

/** Reads both the original models and the packed ones made by tools/pack.mjs. */
export const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);

/** One mesh of a model, with its pictures as plain, unconverted data. */
export interface Piece {
  name: string;
  geometry: THREE.BufferGeometry;
  map: THREE.Texture | null;
  normalMap: THREE.Texture | null;
  roughnessMap: THREE.Texture | null;
}

/**
 * All meshes of a GLB, with transforms applied and COLOR_0 kept as plain data in the attribute
 * `mask`.
 */
export async function loadPieces(url: string): Promise<Piece[]> {
  const model = await loader.loadAsync(url);
  const pieces: Piece[] = [];
  model.scene.updateMatrixWorld(true);
  model.scene.traverse((object: any) => {
    if (!object.isMesh) return;
    const { map, normalMap, roughnessMap } = object.material;
    const geo = object.geometry as THREE.BufferGeometry;
    geo.applyMatrix4(object.matrixWorld);
    // Under its own name three would multiply it into the base colour.
    if (geo.hasAttribute('color')) {
      geo.setAttribute('mask', geo.getAttribute('color'));
      geo.deleteAttribute('color');
    }
    for (const picture of [map, normalMap, roughnessMap]) {
      if (!picture) continue;
      picture.anisotropy = 8;
      picture.colorSpace = THREE.NoColorSpace;
    }
    pieces.push({ name: object.name, geometry: geo, map, normalMap, roughnessMap });
  });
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
 * need no change. `at` is where the model stands; what is nearest to the eye arrives first.
 */
export async function loadPair(
  base: string,
  renderer: THREE.WebGPURenderer,
  at: THREE.Vector3,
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
    at,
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

/**
 * Whether a file is there. A development server answers a missing file with the start page, so HTML
 * means no.
 */
export const exists = async (url: string) => {
  const response = await fetch(url, { method: 'HEAD' });
  return response.ok && !(response.headers.get('content-type') ?? '').includes('text/html');
};
