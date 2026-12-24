// What the pieces round the reef are made with: glass, mirrors, lamp and room are all plain shapes,
// each put in its place once.
import * as THREE from 'three/webgpu';
import { vec3 } from 'three/tsl';
import type { Vec3 } from '../tank';

/** Left and right, as the sign of x. */
export const SIDES = [-1, 1];

/**
 * The trace of light that every real room has at night, so that the tank's edges do not vanish. It is the
 * same in every light, but only shows by moonlight, when the eye has opened up (`eyeR` to `eyeB` in
 * lights.ts).
 */
export const roomLight = vec3(0.0008, 0.0012, 0.0026);

/** A mesh at the given place. It is never culled: these pieces are nearly always in view. */
export function pieceAt(
  position: Vec3,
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
