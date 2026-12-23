// Is every tank in the list one that can be built and lived in?
import { describe, expect, test, vi } from 'vitest';
import * as THREE from 'three/webgpu';
import { CORALS } from '../src/coral/species';
import { insideTank } from '../src/tank';
import { TANKS } from '../src/tanks';
import type { TankDefinition } from '../src/tanks/definition';
import { ReefLights } from '../src/render/water';
import type { TankContext } from '../src/scene/part';

// render/density.ts reads the options in the page's address, and there is no page here.
vi.hoisted(() => vi.stubGlobal('location', { search: '' }));

// Models cannot be read here. Tiny shapes and tables take their place, enough to plant a coral.
vi.mock('../src/util/glb', () => {
  const piece = () => ({
    name: 'tiny',
    geometry: new THREE.BoxGeometry(0.01, 0.01, 0.01),
    map: null,
    normalMap: null,
    roughnessMap: null,
  });
  return {
    loadPieces: async () => [piece()],
    loadPair: async () => ({ mid: piece(), close: piece(), whenFull() {} }),
  };
});
vi.mock('../src/util/blob', () => ({
  loadBlob: async () => ({
    meta: { tentacles: 1, points: 2, spheres: [] },
    array: () => new Float32Array(8),
  }),
}));

/** Plants the host coral of a tank with nothing but its own files. */
async function plantHost({ size, lamp, host }: TankDefinition) {
  const renderer = { compute() {} } as unknown as THREE.WebGPURenderer;
  const context: TankContext = { size, renderer, lights: new ReefLights(size, lamp), startTime: 0 };
  const model = await CORALS[host.species].load(context);
  const seat = { at: new THREE.Vector3(host.x, 0.1, host.z), turn: new THREE.Euler() };
  return model.plant(seat, host.scale, () => 0);
}

describe.each(Object.entries<TankDefinition>(TANKS))('tank %s', (_, tank) => {
  const { width, depth, height } = tank.size;

  test('rocks and corals stand inside the glass', () => {
    for (const { x, z } of [...tank.rocks, tank.host, ...tank.corals])
      expect(insideTank(tank.size, x, 0.1, z, 0.02)).toBe(true);
  });

  test('equipment hangs on its pane', () => {
    for (const { wall, along, height: up } of tank.equipment) {
      expect(up).toBeGreaterThan(0);
      expect(up).toBeLessThanOrEqual(height);
      if (wall === 'back') expect(Math.abs(along)).toBeLessThan(width / 2);
      else {
        expect(along).toBeLessThan(0);
        expect(along).toBeGreaterThan(-depth);
      }
    }
  });

  test('fish can live in the host coral', async () => {
    const { host } = await plantHost(tank);
    expect(host).toBeDefined();
    expect(host!.top).toBeGreaterThan(host!.at.y);
    expect(insideTank(tank.size, ...host!.at.toArray())).toBe(true);
  });

  test('the opening view looks from the air into the water', () => {
    const { eye, target } = tank.views.wide;
    expect(eye[2]).toBeGreaterThan(0);
    expect(insideTank(tank.size, ...target)).toBe(true);
  });
});
