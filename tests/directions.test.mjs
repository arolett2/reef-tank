// Normals and tangents as tools/pack.mjs sends them, and as the app wants them.
import { MeshoptEncoder } from 'meshoptimizer';
import * as THREE from 'three/webgpu';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { expect, test } from 'vitest';
import { unpackDirections } from '../src/util/directions';
import { randomShares } from '../src/util/random';
import { DIRECTION_BITS } from '../tools/packed-format.mjs';

const COUNT = 500;

/** Random directions; the fourth number is 1 or -1, as in a tangent. */
function directions() {
  const random = randomShares(3);
  const list = Array.from({ length: COUNT }, () =>
    new THREE.Vector3(random() - 0.5, random() - 0.5, random() - 0.5).normalize(),
  );
  const fours = list.flatMap((direction, i) => [...direction.toArray(), i % 3 ? 1 : -1]);
  return { list, fours: new Float32Array(fours) };
}

test('directions come back as floats of length 1, less than 0.06 degrees off', async () => {
  await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
  const { list, fours } = directions();
  const rounded = MeshoptEncoder.encodeFilterOct(fours, COUNT, 8, DIRECTION_BITS);
  const sent = MeshoptEncoder.encodeVertexBuffer(rounded, COUNT, 8);
  const bytes = new Uint8Array(COUNT * 8);
  MeshoptDecoder.decodeGltfBuffer(bytes, COUNT, 8, sent, 'ATTRIBUTES', 'OCTAHEDRAL');
  const shorts = new Int16Array(bytes.buffer);

  const geometry = new THREE.BufferGeometry();
  // three.js keeps the gap after three numbers of a normal, but a tangent has none.
  const spread = new THREE.InterleavedBuffer(shorts, 4);
  geometry.setAttribute('normal', new THREE.InterleavedBufferAttribute(spread, 3, 0, true));
  geometry.setAttribute('tangent', new THREE.BufferAttribute(shorts, 4, true));
  unpackDirections(geometry);

  for (const name of ['normal', 'tangent']) {
    const attribute = geometry.getAttribute(name);
    expect(attribute.array).toBeInstanceOf(Float32Array);
    expect(attribute.normalized).toBe(false);
    list.forEach((direction, i) => {
      const found = new THREE.Vector3().fromBufferAttribute(attribute, i);
      expect(found.length()).toBeCloseTo(1, 6);
      expect(THREE.MathUtils.radToDeg(found.angleTo(direction))).toBeLessThan(0.06);
      if (name === 'tangent') expect(attribute.getW(i)).toBe(i % 3 ? 1 : -1);
    });
  }
});

test('directions that are floats already are left alone', () => {
  const geometry = new THREE.BoxGeometry();
  const normal = geometry.getAttribute('normal');
  unpackDirections(geometry);
  expect(geometry.getAttribute('normal')).toBe(normal);
});
