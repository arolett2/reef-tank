import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
const loader = new GLTFLoader();
export interface Piece { name: string; geometry: THREE.BufferGeometry; map: THREE.Texture | null; normalMap: THREE.Texture | null; roughnessMap: THREE.Texture | null; }
/** All meshes of a GLB, with transforms applied and COLOR_0 kept as plain data. */
export async function loadPieces(url: string): Promise<Piece[]> {
  const g = await loader.loadAsync(url), out: Piece[] = []; g.scene.updateMatrixWorld(true);
  g.scene.traverse((o: any) => {
    if (!o.isMesh) return;
    const geo = o.geometry as THREE.BufferGeometry; geo.applyMatrix4(o.matrixWorld);
    if (geo.hasAttribute('color')) { geo.setAttribute('mask', geo.getAttribute('color')); geo.deleteAttribute('color'); } // or three would multiply it into the base colour
    for (const t of [o.material.map, o.material.normalMap, o.material.roughnessMap]) if (t) { t.anisotropy = 8; t.colorSpace = THREE.NoColorSpace; }
    out.push({ name: o.name, geometry: geo, map: o.material.map, normalMap: o.material.normalMap, roughnessMap: o.material.roughnessMap });
  });
  if (!out.length) throw new Error(`${url}: no mesh`);
  return out;
}
export const exists = async (url: string) => { const r = await fetch(url, { method: 'HEAD' }); return r.ok && !(r.headers.get('content-type') ?? '').includes('text/html'); };
