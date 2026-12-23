// Equipment: every piece in the list has a model, a model the shader cannot use is refused by name, and
// what fish steer round reaches from the pane into the water.
import { expect, test, vi } from 'vitest';
import * as THREE from 'three/webgpu';
import { ReefLights } from '../src/render/water';
import { EQUIPMENT, buildHardware, type EquipmentPlace } from '../src/scene/hardware';
import type { TankContext } from '../src/scene/part';
import type { TankSize } from '../src/tank';

const files = Object.keys(import.meta.glob('../public/assets/hardware/*.glb'));

/** Whether the models that the test loads carry vertex colours. */
const model = vi.hoisted(() => ({ hasMask: true }));
vi.mock('../src/util/glb', () => ({
  loadPieces: async () => {
    const geometry = new THREE.BoxGeometry(0.01, 0.01, 0.01);
    if (model.hasMask) geometry.setAttribute('mask', new THREE.BufferAttribute(new Float32Array(96), 4));
    return [{ name: 'body', geometry }];
  },
}));

const size: TankSize = { width: 1, depth: 0.5, height: 0.6, water: 0.55, glass: 0.01 };
const context: TankContext = {
  size,
  renderer: {} as THREE.WebGPURenderer,
  lights: new ReefLights(size, { xs: [0], bar: 0.5 }),
  startTime: 0,
};
const pumpOn = (wall: EquipmentPlace['wall'], along: number) =>
  buildHardware(context, [{ model: 'wavemaker', wall, along, height: 0.4 }]);

test('every piece in the list has a model', () => {
  for (const id of Object.keys(EQUIPMENT)) expect(files).toContain(`../public/assets/hardware/${id}.glb`);
});

test('a model without vertex colours is refused by name', async () => {
  model.hasMask = false;
  await expect(pumpOn('back', 0)).rejects.toThrow('assets/hardware/wavemaker.glb');
  model.hasMask = true;
});

test('the balls of a pump reach from its pane into the water', async () => {
  const reach = EQUIPMENT.wavemaker.solids.map(([, , z]) => z);
  const left = await pumpOn('left', -0.3);
  const right = await pumpOn('right', -0.3);
  const back = await pumpOn('back', 0.1);
  reach.forEach((distance, i) => {
    expect(left.solids[i][0]).toBeCloseTo(-0.5 + distance, 9);
    expect(right.solids[i][0]).toBeCloseTo(0.5 - distance, 9);
    expect(back.solids[i][2]).toBeCloseTo(-0.5 + distance, 9);
    for (const { solids } of [left, right, back]) expect(solids[i][1]).toBeCloseTo(0.4, 9);
  });
});
