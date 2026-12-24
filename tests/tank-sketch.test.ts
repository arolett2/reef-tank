// The sketch on the loading screen: it must stand where the real tank will.
import * as THREE from 'three/webgpu';
import { describe, expect, test } from 'vitest';
import { projection, waterOutlines } from '../src/app/tank-sketch';
import { SAND_DEPTH, type Vec3 } from '../src/tank';
import { TANKS } from '../src/tanks';
import type { TankDefinition } from '../src/tanks/definition';

/** The y of every corner of an outline; the first two are at the front pane. */
const heights = (outline: string) =>
  outline
    .slice(1, -1)
    .split('L')
    .map((corner) => Number(corner.split(',')[1]));

describe.each(Object.entries<TankDefinition>(TANKS))('the sketch of tank %s', (_, { size, views }) => {
  test('sees every corner of the glass where the camera does', () => {
    const { eye, target, fov } = views.wide;
    const camera = new THREE.PerspectiveCamera(fov, 1, 0.01, 10);
    camera.position.set(...eye);
    camera.lookAt(...target);
    camera.updateMatrixWorld(true);
    const project = projection(views.wide);
    for (const x of [-size.width / 2, size.width / 2])
      for (const y of [0, size.height])
        for (const z of [0, -size.depth]) {
          const corner: Vec3 = [x, y, z];
          const seen = new THREE.Vector3(...corner).project(camera);
          expect(project(corner)[0]).toBeCloseTo(seen.x, 5);
          expect(project(corner)[1]).toBeCloseTo(-seen.y, 5);
        }
  });

  test('fills from the sand to the height of the water', () => {
    const project = projection(views.wide);
    const surfaceAt = (share: number) => heights(waterOutlines(size, project, share).surface)[0];
    expect(surfaceAt(0)).toBeCloseTo(project([-size.width / 2, SAND_DEPTH, 0])[1], 3);
    expect(surfaceAt(1)).toBeCloseTo(project([-size.width / 2, size.water, 0])[1], 3);
    expect(surfaceAt(0.5)).toBeLessThan(surfaceAt(0.2)); // up is smaller
  });
});
