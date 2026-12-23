// Does the sand reach the glass of every tank, with grains of the same size? Uses the real model.
import { beforeAll, describe, expect, test } from 'vitest';
import * as THREE from 'three/webgpu';
import sandModel from '../public/assets/sand/sand.glb?url&inline';
import sandInfo from '../public/assets/sand/sand.json';
import { fitSand, stretchTo } from '../src/scene/fit-sand';
import { homeReef } from '../src/tanks/home-reef';
import { nano } from '../src/tanks/nano';

/** Metres covered by one repeat of the sand's picture, and of the one of sand pressed against glass. */
const TILE = 0.12;
const FACE_TILE = 0.28;
const MODEL_SIZE = sandInfo.size as [number, number];

/** The part of a glTF file's description that is read here. */
interface Description {
  meshes: { primitives: { attributes: Record<string, number> }[] }[];
  accessors: { bufferView: number; byteOffset?: number; count: number; type: 'VEC2' | 'VEC3' | 'VEC4' }[];
  bufferViews: { byteOffset?: number }[];
}
const NUMBERS = { VEC2: 2, VEC3: 3, VEC4: 4 };
const NAMES = {
  POSITION: 'position',
  NORMAL: 'normal',
  TANGENT: 'tangent',
  TEXCOORD_0: 'uv',
  TEXCOORD_1: 'uv1',
};

let file: ArrayBuffer;
beforeAll(async () => {
  file = await (await fetch(sandModel)).arrayBuffer();
});

/** The top and the cut faces as they lie in the file. three's own loader would want the pictures too. */
function readSand() {
  const HEADER = 20; // bytes before the description, and 8 more after it before the numbers
  const length = new DataView(file).getUint32(12, true);
  const description = new TextDecoder().decode(new Uint8Array(file, HEADER, length));
  const { meshes, accessors, bufferViews }: Description = JSON.parse(description);
  return meshes[0].primitives.map(({ attributes }) => {
    const geometry = new THREE.BufferGeometry();
    for (const [key, name] of Object.entries(NAMES)) {
      const { bufferView, byteOffset = 0, count, type } = accessors[attributes[key]];
      const start = HEADER + length + 8 + (bufferViews[bufferView].byteOffset ?? 0) + byteOffset;
      const numbers = new Float32Array(file.slice(start, start + count * NUMBERS[type] * 4));
      geometry.setAttribute(name, new THREE.BufferAttribute(numbers, NUMBERS[type]));
    }
    return geometry;
  });
}

/** Every vertex as place, direction and both picture coordinates. */
const vertices = (geometry: THREE.BufferGeometry) => {
  const { position, normal, uv, uv1 } = geometry.attributes as Record<string, THREE.BufferAttribute>;
  return Array.from({ length: position.count }, (_, i) => ({
    at: new THREE.Vector3().fromBufferAttribute(position, i),
    normal: new THREE.Vector3().fromBufferAttribute(normal, i),
    uv: new THREE.Vector2().fromBufferAttribute(uv, i),
    faceUV: new THREE.Vector2().fromBufferAttribute(uv1, i),
  }));
};

const largest = (values: number[]) => values.reduce((a, b) => Math.max(a, Math.abs(b)), 0);

test('sand of the right size is not touched', () => {
  const fitted = readSand();
  fitSand(fitted, stretchTo(homeReef.size, MODEL_SIZE));
  const original = readSand();
  fitted.forEach((geometry, piece) => {
    for (const name of Object.values(NAMES))
      expect(geometry.getAttribute(name).array).toEqual(original[piece].getAttribute(name).array);
  });
});

describe('sand fitted to the nano tank', () => {
  const { width, depth } = nano.size;
  let top: THREE.BufferGeometry;
  let faces: THREE.BufferGeometry;
  beforeAll(() => {
    [top, faces] = readSand();
    fitSand([top, faces], stretchTo(nano.size, MODEL_SIZE));
  });

  test('ends exactly at the glass', () => {
    for (const geometry of [top, faces]) {
      geometry.computeBoundingBox();
      const { min, max } = geometry.boundingBox!;
      expect(min.x).toBeCloseTo(-width / 2, 7);
      expect(max.x).toBeCloseTo(width / 2, 7);
      expect(min.z).toBeCloseTo(-depth, 7);
      expect(max.z).toBeCloseTo(0, 7);
    }
  });

  test('keeps 12 cm for each repeat of the picture on top', () => {
    // On the first 3 cm the picture follows the slope of the front lip instead of z.
    const flat = vertices(top).filter(({ at }) => at.z < -0.03);
    expect(flat.length).toBeGreaterThan(10000);
    expect(largest(flat.map(({ at, uv }) => uv.x - at.x / TILE))).toBeLessThan(1e-5);
    expect(largest(flat.map(({ at, uv }) => uv.y - (1 + at.z / TILE)))).toBeLessThan(1e-5);
  });

  test('keeps the size of both pictures on the cut faces', () => {
    const before = vertices(readSand()[1]);
    const after = vertices(faces);
    const front = after.filter(({ normal }) => normal.z > 0.9);
    const sides = after.filter(({ normal }) => Math.abs(normal.x) > 0.9);
    expect(front.length).toBeGreaterThan(0);
    expect(front.length + sides.length).toBe(after.length);
    for (const [part, along] of [
      [front, 'x'],
      [sides, 'z'],
    ] as const) {
      expect(largest(part.map(({ at, uv }) => Math.abs(uv.x) - Math.abs(at[along]) / TILE))).toBeLessThan(
        1e-5,
      );
      expect(
        largest(part.map(({ at, faceUV }) => Math.abs(faceUV.x) - Math.abs(at[along]) / FACE_TILE)),
      ).toBeLessThan(1e-5);
    }
    expect(after.map(({ uv }) => uv.y)).toEqual(before.map(({ uv }) => uv.y));
    expect(after.map(({ faceUV }) => faceUV.y)).toEqual(before.map(({ faceUV }) => faceUV.y));
  });

  test('turns its normals along with the slopes', () => {
    const before = vertices(readSand()[0]);
    const after = vertices(top);
    expect(largest(after.map(({ normal }) => normal.length() - 1))).toBeLessThan(1e-5);
    // Half as wide makes a slope along x twice as steep.
    const steepest = before.reduce(
      (best, { normal }, i) => (Math.abs(normal.x) > Math.abs(before[best].normal.x) ? i : best),
      0,
    );
    const slope = ({ x, y }: THREE.Vector3) => x / y;
    const wider = homeReef.size.width / width;
    expect(slope(after[steepest].normal)).toBeCloseTo(slope(before[steepest].normal) * wider, 4);
  });
});
