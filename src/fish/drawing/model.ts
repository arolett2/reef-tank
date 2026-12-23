// Loads the model of a fish: two shapes, the pictures of the skin, and a few measures.
import * as THREE from 'three/webgpu';
import type { Triple } from '../../tank';
import { fetchFile } from '../../util/fetch-file';
import { loadScene } from '../../util/glb';
import { foldHeights, PART, restDirection } from './shape';

/** The .json file beside each model, as far as it is used. Metres, in the model's own axes. */
interface Measures {
  length: number;
  /** Joint and hinge direction of the two pectoral fins. */
  pivots: Record<'pectoralL' | 'pectoralR' | 'axisL' | 'axisR', Triple>;
  /** Middle of the left eye; the right one mirrors it. */
  eye: Triple;
  /** Where the lips meet in front, and the left corner of the mouth. */
  mouth: { middle: Triple; corner: Triple };
}

/** The pictures of the skin. */
export interface Maps {
  colour: THREE.Texture;
  normal: THREE.Texture;
  /** Red: ambient occlusion. Green: roughness. */
  shadeAndRoughness: THREE.Texture;
}

/** One model, ready to draw. */
export interface FishModel {
  /** Both shapes carry the attribute `lift`; see foldHeights(). */
  body: THREE.BufferGeometry;
  /** The clear dome over the eyes. */
  cornea: THREE.BufferGeometry;
  maps: Maps;
  measures: Measures;
  /** x of the snout. */
  nose: number;
  /** Where the left and right pectoral point at rest: the length axis, about which they twist. */
  blades: [left: Triple, right: Triple];
}

/** Loads the three files of a model. A file that is missing or incomplete is an error with its name. */
export async function loadModel(name: string): Promise<FishModel> {
  const base = `assets/fish/${name}`;
  const [measures, body, cornea] = await Promise.all([
    fetchFile(`${base}.json`).then((response) => response.json() as Promise<Measures>),
    loadMesh(`${base}.glb`),
    loadMesh(`${base}-cornea.glb`),
  ]);
  const { geometry } = body;
  geometry.computeBoundingBox();
  return {
    body: geometry,
    cornea: cornea.geometry,
    maps: mapsOf(body, `${base}.glb`),
    measures,
    nose: geometry.boundingBox!.max.x,
    blades: [
      restDirection(geometry, PART.pectoralL, measures.pivots.pectoralL),
      restDirection(geometry, PART.pectoralR, measures.pivots.pectoralR),
    ],
  };
}

/** The first mesh of a GLB, with the attribute `lift` added. */
async function loadMesh(url: string): Promise<THREE.Mesh> {
  const meshes: THREE.Mesh[] = [];
  (await loadScene(url)).traverse((object) => {
    if ((object as THREE.Mesh).isMesh) meshes.push(object as THREE.Mesh);
  });
  const [mesh] = meshes;
  if (!mesh) throw new Error(`${url}: no mesh`);
  const { geometry } = mesh;
  if (!geometry.hasAttribute('color')) throw new Error(`${url}: no vertex data`);
  geometry.setAttribute('lift', new THREE.BufferAttribute(foldHeights(geometry), 1));
  return mesh;
}

function mapsOf(mesh: THREE.Mesh, url: string): Maps {
  const { map, normalMap, roughnessMap } = mesh.material as THREE.MeshStandardMaterial;
  if (!map || !normalMap || !roughnessMap) throw new Error(`${url}: a picture is missing`);
  for (const picture of [map, normalMap, roughnessMap]) picture.anisotropy = 8;
  return { colour: map, normal: normalMap, shadeAndRoughness: roughnessMap };
}
