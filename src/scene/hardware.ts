// The equipment in the water. The models come from assets/hardware; propellers are found by their
// mesh name.
import * as THREE from 'three/webgpu';
import { attribute, float, mix, smoothstep, varying, vec3 } from 'three/tsl';
import { living } from '../render/living-material';
import { TANK } from '../tank';
import { loadPieces } from '../util/glb';

type Triple = [number, number, number];

/** Where one copy of a model goes: position in metres, rotation in radians. */
interface Spot {
  at: Triple;
  turn?: Triple;
}

const PROPELLER_SPEED = 21; // radians per second

/** Black plastic, with a purple crust where it is overgrown (green channel of the baked mask). */
const plasticMaterial = () => {
  const mask = varying(attribute('mask', 'vec4'), 'vHwMask') as any;
  const grown = smoothstep(0.6, 0.85, mask.g);
  return living({
    color: mix(vec3(0.022, 0.023, 0.026), vec3(0.085, 0.03, 0.052), grown),
    roughness: mix(float(0.38), float(0.9), grown),
    ao: mask.r,
    wrap: 0.05,
  });
};

/**
 * Pumps, return nozzle, overflow comb and thermometer: plain things that make it somebody's tank.
 */
export async function buildHardware(scene: THREE.Scene) {
  const material = plasticMaterial();
  const propellers: THREE.Object3D[] = [];
  const group = new THREE.Group();
  scene.add(group);

  const load = async (name: string, spots: Spot[]) => {
    const pieces = await loadPieces(`assets/hardware/${name}.glb`);
    for (const spot of spots) {
      const holder = new THREE.Group();
      holder.position.set(...spot.at);
      if (spot.turn) holder.rotation.set(...spot.turn);
      for (const piece of pieces) {
        const mesh = new THREE.Mesh(piece.geometry, material);
        mesh.castShadow = mesh.receiveShadow = true;
        mesh.frustumCulled = false;
        holder.add(mesh);
        if (/propeller/i.test(piece.name)) propellers.push(mesh);
      }
      group.add(holder);
    }
  };

  const side = TANK.width / 2;
  const back = -TANK.depth;
  await Promise.all([
    load('wavemaker', [
      { at: [-side, 0.4, -0.36], turn: [0, Math.PI / 2, 0] },
      { at: [side, 0.4, -0.4], turn: [0, -Math.PI / 2, 0] },
    ]),
    load('nozzle', [{ at: [0.42, TANK.height, back] }]),
    load('weir', [{ at: [-0.36, TANK.water - 0.03, back] }]),
    load('probe', [{ at: [side - 0.1, 0.34, back] }]),
  ]);

  return {
    group,
    update: (dt: number) => {
      for (const propeller of propellers) propeller.rotation.z += dt * PROPELLER_SPEED;
    },
  };
}
