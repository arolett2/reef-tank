// Pulls the set apart, so you can see that the tank is a stage made of separate pieces.
import * as THREE from 'three/webgpu';
import type { World } from './world';

/** Rocks and corals spread sideways by this share of their distance from the middle. */
const SPREAD = 0.45;

export function buildTakeApart(w: World) {
  const moves: { object: THREE.Object3D; from: THREE.Vector3; by: THREE.Vector3 }[] = [];
  /** Register a piece and how far it travels, in metres, when fully apart. */
  const move = (object: THREE.Object3D, x: number, y: number, z: number) =>
    moves.push({ object, from: object.position.clone(), by: new THREE.Vector3(x, y, z) });

  for (const rock of w.reef.rocks) move(rock, rock.position.x * SPREAD, 0.02, 0);
  for (const { object } of w.corals.slice(1)) {
    if (object) move(object, object.position.x * SPREAD, 0.17, 0.02);
  }
  move(w.torch.mesh, w.torch.mesh.position.x * SPREAD, 0.19, 0.02);
  for (const bed of w.reef.bed) move(bed, 0, -0.14, 0);
  for (const lamp of w.shell.lamp) move(lamp, 0, 0.16, 0);
  for (const glass of w.shell.glass) move(glass, 0, 0, 0.3);
  move(w.shell.back, 0, 0, -0.28);
  move(w.shell.wall, 0, 0, -0.75);
  move(w.shell.cabinet, 0, -0.34, 0);
  move(w.hardware, 0, 0.02, -0.12);

  let apart = 0;
  return {
    /** 0 together, 1 fully apart. */
    get amount() {
      return apart;
    },
    /** Go a share `ease` of the way from here to `target`. */
    update(target: number, ease: number) {
      const before = apart;
      apart += (target - apart) * ease;
      if (Math.abs(target - apart) < 0.001) apart = target;
      if (apart === before) return;
      for (const { object, from, by } of moves) {
        object.position.copy(from).addScaledVector(by, apart);
        object.updateMatrixWorld(true);
      }
    },
  };
}
