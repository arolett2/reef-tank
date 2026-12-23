// Marine snow: fine specks and pump bubbles that drift in the water.
import * as THREE from 'three/webgpu';
import {
  cameraPosition,
  fract,
  hash,
  instanceIndex,
  length,
  sin,
  smoothstep,
  uv,
  varying,
  vec3,
  vec4,
} from 'three/tsl';
import { flow } from '../life-flow';
import { apparentWorld } from '../render/glass';
import { VIEWER } from '../render/layers';
import { Fn } from '../render/tsl';
import type { TankContext } from './part';

/** Drifting specks in a litre of water. */
const SPECKS_PER_LITRE = 4.5;

/** All specks in one sprite. Plain to see from close by, and only a hint of them from across the room. */
export function buildSpecks({ size, lights }: TankContext) {
  const { width, depth, water } = size;
  const material = new THREE.SpriteNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  /** One of several independent random numbers, 0 to 1, that belong to each speck. */
  const random = (which: number) => hash(instanceIndex.add(which * 977));
  const position = Fn(() => {
    const drift = flow.time.mul(0.012);
    const home = vec3(random(1), random(2), random(3)).toVar();
    return vec3(
      fract(home.x.add(drift.mul(random(4).sub(0.35))))
        .sub(0.5)
        .mul(width * 0.97),
      fract(home.y.sub(drift.mul(random(5).mul(0.5))))
        .mul(water * 0.96)
        .add(0.01),
      fract(home.z.add(sin(flow.time.mul(0.13).add(random(6).mul(6.28))).mul(0.012)))
        .mul(-depth * 0.96)
        .sub(0.005),
    );
  })();
  const spot = varying(position); // where it really is, for the light
  material.fog = false;
  // The glass bends the middle of each speck; three.js then makes a square of it that faces the eye.
  material.positionNode = apparentWorld(position, cameraPosition);
  material.scaleNode = random(7).pow(5).mul(0.0009).add(0.0003);
  material.colorNode = Fn(() => {
    const radius = length(uv().sub(0.5)).mul(2);
    return vec4(lights.glowRGB.mul(0.7).mul(lights.caustic(spot, 0).x.pow(1.5)), smoothstep(1, 0.2, radius));
  })();
  const specks = new THREE.Sprite(material);
  specks.count = Math.round(width * depth * water * 1000 * SPECKS_PER_LITRE);
  specks.frustumCulled = false;
  specks.layers.set(VIEWER);
  return specks;
}
