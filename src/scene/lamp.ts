// The lamp as a thing to look at: a slim aluminium bar with its emitters, hung on two thin rods. The
// light it gives is in src/render/water.ts.
import * as THREE from 'three/webgpu';
import type { LampSetup } from '../render/water';
import { LAMP_HEIGHT } from '../tank';
import { tidy } from '../tank';
import type { TankContext } from './part';
import { dryMaterial, pieceAt } from './shell-piece';

/** Returns the bar, and all pieces of the lamp with the bar among them. */
export function buildLamp({ size, lights }: TankContext, { bar: length }: LampSetup) {
  const y = size.water + LAMP_HEIGHT; // of the emitters, above the tank floor
  const z = -size.depth / 2;
  const metal = new THREE.MeshStandardNodeMaterial({ color: 0x32363b, roughness: 0.42, metalness: 0.0 });
  metal.fog = false;
  const bar = pieceAt([0, y + 0.014, z], new THREE.BoxGeometry(length, 0.022, 0.17), metal);

  const glowing = dryMaterial();
  glowing.colorNode = lights.glowRGB.mul(5);
  const emitters = lights.xs.map((x) =>
    pieceAt([x, y + 0.002, z], new THREE.CylinderGeometry(0.035, 0.035, 0.003, 32), glowing),
  );

  const rodX = tidy(length / 2 - 0.07);
  const rods = [-rodX, rodX].map((x) =>
    pieceAt([x, y + 0.62, z], new THREE.CylinderGeometry(0.0018, 0.0018, 1.2, 8), metal),
  );
  return { bar, pieces: [bar, ...emitters, ...rods] };
}
