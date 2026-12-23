import * as THREE from 'three/webgpu';
import { attribute, float, mix, smoothstep, varying, vec3 } from 'three/tsl';
import { living } from '../render/living-material';
import { TANK } from '../tank';
import { loadPieces } from '../util/glb';

/** Pumps, return nozzle, overflow comb and thermometer: plain things that make it somebody's tank. */
export async function buildHardware(scene: THREE.Scene) {
  const mask = varying(attribute('mask', 'vec4'), 'vHwMask') as any,
    grown = smoothstep(0.6, 0.85, mask.g);
  const m = living({
    color: mix(vec3(0.022, 0.023, 0.026), vec3(0.085, 0.03, 0.052), grown),
    roughness: mix(float(0.38), float(0.9), grown),
    ao: mask.r,
    wrap: 0.05,
  });
  const spin: THREE.Object3D[] = [],
    group = new THREE.Group();
  scene.add(group);
  const load = async (
    name: string,
    spots: { at: [number, number, number]; turn?: [number, number, number] }[],
  ) => {
    const pieces = await loadPieces(`assets/hardware/${name}.glb`);
    for (const s of spots) {
      const o = new THREE.Group();
      o.position.set(...s.at);
      if (s.turn) o.rotation.set(...s.turn);
      for (const p of pieces) {
        const q = new THREE.Mesh(p.geometry, m);
        q.castShadow = q.receiveShadow = true;
        q.frustumCulled = false;
        o.add(q);
        if (/propeller/i.test(p.name)) spin.push(q);
      }
      group.add(o);
    }
  };
  const W = TANK.width / 2,
    D = TANK.depth;
  await Promise.all([
    load('wavemaker', [
      { at: [-W, 0.4, -0.36], turn: [0, Math.PI / 2, 0] },
      { at: [W, 0.4, -0.4], turn: [0, -Math.PI / 2, 0] },
    ]),
    load('nozzle', [{ at: [0.42, TANK.height, -D] }]),
    load('weir', [{ at: [-0.36, TANK.water - 0.03, -D] }]),
    load('probe', [{ at: [W - 0.1, 0.34, -D] }]),
  ]);
  return {
    group,
    update: (dt: number) => {
      for (const p of spin) p.rotation.z += dt * 21;
    },
  };
}
