import * as THREE from 'three/webgpu';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { later } from './detail';
MeshoptDecoder.useWorkers?.(2); // unpacking happens beside the picture, not in its way
/** Reads both the original models and the packed ones made by tools/pack.mjs. */
export const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
export interface Piece {
  name: string;
  geometry: THREE.BufferGeometry;
  map: THREE.Texture | null;
  normalMap: THREE.Texture | null;
  roughnessMap: THREE.Texture | null;
}
/** All meshes of a GLB, with transforms applied and COLOR_0 kept as plain data. */
export async function loadPieces(url: string): Promise<Piece[]> {
  const g = await loader.loadAsync(url),
    out: Piece[] = [];
  g.scene.updateMatrixWorld(true);
  g.scene.traverse((o: any) => {
    if (!o.isMesh) return;
    const geo = o.geometry as THREE.BufferGeometry;
    geo.applyMatrix4(o.matrixWorld);
    if (geo.hasAttribute('color')) {
      geo.setAttribute('mask', geo.getAttribute('color'));
      geo.deleteAttribute('color');
    } // or three would multiply it into the base colour
    for (const t of [o.material.map, o.material.normalMap, o.material.roughnessMap])
      if (t) {
        t.anisotropy = 8;
        t.colorSpace = THREE.NoColorSpace;
      }
    out.push({
      name: o.name,
      geometry: geo,
      map: o.material.map,
      normalMap: o.material.normalMap,
      roughnessMap: o.material.roughnessMap,
    });
  });
  if (!out.length) throw new Error(`${url}: no mesh`);
  return out;
}
export interface Pair {
  mid: Piece;
  close: Piece;
  /** Called with the full shape when it has arrived. */ whenFull(
    fn: (g: THREE.BufferGeometry) => void,
  ): void;
}
/** A model with a light version for afar. Only the light one is loaded now: `close` wears its shape and pictures until the full ones arrive, in the same texture objects, so materials made from it need no change. */
export async function loadPair(
  base: string,
  renderer: THREE.WebGPURenderer,
  at: THREE.Vector3,
): Promise<Pair> {
  const [mid] = await loadPieces(`${base}-mid.glb`),
    ready: ((g: THREE.BufferGeometry) => void)[] = [],
    MAPS = ['map', 'normalMap'] as const;
  const copy = (t: THREE.Texture | null) => {
    const c = t?.clone() ?? null;
    if (c) c.needsUpdate = true;
    return c;
  };
  const close: Piece = { ...mid, map: copy(mid.map), normalMap: copy(mid.normalMap) };
  later({
    url: `${base}.glb`,
    at,
    load: async () => {
      const [full] = await loadPieces(`${base}.glb`);
      return () => {
        // pictures and shape change in the same frame: a rock's two versions lay their pictures out differently
        for (const k of MAPS) {
          const to = close[k],
            from = full[k];
          if (!to || !from) continue;
          to.dispose();
          to.source = from.source;
          to.needsUpdate = true;
          renderer.initTexture(to);
        } // a new size needs a new texture on the graphics card
        close.geometry = full.geometry;
        for (const f of ready) f(full.geometry);
      };
    },
  });
  return {
    mid,
    close,
    whenFull: (fn) => {
      ready.push(fn);
    },
  };
}
export const exists = async (url: string) => {
  const r = await fetch(url, { method: 'HEAD' });
  return r.ok && !(r.headers.get('content-type') ?? '').includes('text/html');
};
