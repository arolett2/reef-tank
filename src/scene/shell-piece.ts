// What the pieces round the reef are made with: glass, mirrors, lamp and room are all plain shapes,
// each put in its place once.
import * as THREE from 'three/webgpu';
import type { Triple } from '../tank';

/** Left and right, as the sign of x. */
export const SIDES = [-1, 1];

/** A mesh at the given place. It is never culled: these pieces are nearly always in view. */
export function pieceAt(
  position: Triple,
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(...position);
  mesh.frustumCulled = false;
  return mesh;
}

/** A material outside the water: no lighting, no water veil. */
export function dryMaterial(options?: THREE.MeshBasicNodeMaterialParameters) {
  const material = new THREE.MeshBasicNodeMaterial(options);
  material.fog = false;
  return material;
}
