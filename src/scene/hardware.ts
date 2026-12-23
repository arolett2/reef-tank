// The equipment in the water. The models come from assets/hardware; propellers are found by their
// mesh name.
import * as THREE from 'three/webgpu';
import { attribute, float, mix, smoothstep, varying, vec3 } from 'three/tsl';
import { living } from '../render/living-material';
import type { ShaderNode } from '../render/tsl';
import type { TankSize, Triple } from '../tank';
import { loadPieces } from '../util/glb';
import type { Frame, TankContext } from './part';

type Wall = 'left' | 'right' | 'back';

/** One piece of equipment, fixed to a pane. */
export interface EquipmentPlace {
  model: 'wavemaker' | 'nozzle' | 'weir' | 'probe';
  wall: Wall;
  /** Where along the pane: x on the back pane, z on a side pane. Metres. */
  along: number;
  /** Height above the tank floor, in metres. */
  height: number;
}

/** The models are made for the back pane; for a side pane they turn to face the other side. */
const TURN: Record<Wall, number> = { left: Math.PI / 2, right: -Math.PI / 2, back: 0 };

const PROPELLER_SPEED = 21; // radians per second

/** Black plastic, with a purple crust where it is overgrown (green channel of the baked mask). */
const plasticMaterial = () => {
  const mask: ShaderNode = varying(attribute('mask', 'vec4'), 'vHwMask');
  const grown = smoothstep(0.6, 0.85, mask.g);
  return living({
    color: mix(vec3(0.022, 0.023, 0.026), vec3(0.085, 0.03, 0.052), grown),
    roughness: mix(float(0.38), float(0.9), grown),
    ao: mask.r,
    wrap: 0.05,
  });
};

/** Where a piece of equipment is fixed to its pane. */
export const positionOf = ({ width, depth }: TankSize, { wall, along, height }: EquipmentPlace): Triple => {
  if (wall === 'back') return [along, height, -depth];
  return [wall === 'left' ? -width / 2 : width / 2, height, along];
};

/**
 * Pumps, return nozzle, overflow comb and thermometer: plain things that make it somebody's tank.
 */
export async function buildHardware({ size }: TankContext, equipment: readonly EquipmentPlace[]) {
  const material = plasticMaterial();
  const propellers: THREE.Object3D[] = [];
  const object = new THREE.Group();

  const load = async (model: EquipmentPlace['model']) => {
    const pieces = await loadPieces(`assets/hardware/${model}.glb`);
    for (const place of equipment.filter((other) => other.model === model)) {
      const holder = new THREE.Group();
      holder.position.set(...positionOf(size, place));
      holder.rotation.y = TURN[place.wall];
      for (const piece of pieces) {
        const mesh = new THREE.Mesh(piece.geometry, material);
        mesh.castShadow = mesh.receiveShadow = true;
        mesh.frustumCulled = false;
        holder.add(mesh);
        if (/propeller/i.test(piece.name)) propellers.push(mesh);
      }
      object.add(holder);
    }
  };
  await Promise.all([...new Set(equipment.map((place) => place.model))].map(load));

  return {
    object,
    update({ dt }: Frame) {
      for (const propeller of propellers) propeller.rotation.z += dt * PROPELLER_SPEED;
    },
  };
}
