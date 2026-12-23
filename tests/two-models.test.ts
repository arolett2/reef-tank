// The switch between a full and a light model, and balls carried from an object into the tank.
import { describe, expect, test } from 'vitest';
import * as THREE from 'three/webgpu';
import { EVERYONE, MIRRORS, VIEWER } from '../src/render/layers';
import { toTank, twoModels } from '../src/scene/two-models';

/** A 2 cm cube in both versions, standing at x = 0.3. */
function cube() {
  const shape = () => new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.02, 0.02));
  const near = shape();
  const far = shape();
  let arrive = (_: THREE.BufferGeometry) => {};
  const model = twoModels({ near, far, within: 0.75, whenFull: (use) => (arrive = use) });
  model.object.position.x = 0.3;
  return { near, far, model, arrive: (geometry: THREE.BufferGeometry) => arrive(geometry) };
}

function eyeAt(z: number) {
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(0.3, 0, z);
  return camera;
}

const seenBy = (mesh: THREE.Mesh) =>
  [EVERYONE, VIEWER, MIRRORS].filter((layer) => mesh.layers.isEnabled(layer));

describe('two models', () => {
  test('close up the visitor sees the full one and the mirrors the light one', () => {
    const { near, far, model } = cube();
    expect(model.seenFrom(eyeAt(0.5))).toBe(true);
    expect(near.visible).toBe(true);
    expect(seenBy(near)).toEqual([VIEWER]);
    expect(seenBy(far)).toEqual([MIRRORS]);
  });

  test('from afar everybody sees the light one', () => {
    const { near, far, model } = cube();
    expect(model.seenFrom(eyeAt(1))).toBe(false);
    expect(near.visible).toBe(false);
    expect(seenBy(far)).toEqual([EVERYONE]);
  });

  test('the ball round it is measured where it was put', () => {
    const { model } = cube();
    expect(model.centre.x).toBeCloseTo(0.3, 9);
    expect(model.radius).toBeCloseTo(0.01 * Math.sqrt(3), 6);
  });

  test('the full shape is worn when it arrives', () => {
    const { near, arrive } = cube();
    const full = new THREE.SphereGeometry(0.01);
    arrive(full);
    expect(near.geometry).toBe(full);
  });
});

test('balls move, turn and grow with their object', () => {
  const object = new THREE.Group();
  object.position.set(0.1, 0.2, -0.3);
  object.rotation.y = Math.PI / 2;
  object.scale.setScalar(2);
  const [[x, y, z, radius]] = toTank(object, [[0.01, 0, 0, 0.05]], 2);
  expect(x).toBeCloseTo(0.1, 9);
  expect(y).toBeCloseTo(0.2, 9);
  expect(z).toBeCloseTo(-0.32, 9);
  expect(radius).toBeCloseTo(0.1, 9);
});
