// Do fish and corals feel the same water? Its formula stands twice: in src/fish/water.ts for the fish, and as
// shader code in src/life-flow.ts for everything the graphics card moves. Here plain numbers take the place
// of shader nodes, so the shader's formula can be worked out as well.
import { expect, test, vi } from 'vitest';
import { water } from '../src/fish/water';
import { flow, waterVelocity } from '../src/life-flow';
import type { Vec3 } from '../src/tank';

vi.mock('three/tsl', () => {
  /** Stands in for a node: the steps that the formula uses, done at once. */
  class PlainNumber {
    constructor(public value: number) {}
    add = (other: PlainNumber | number) => new PlainNumber(this.value + plain(other));
    sub = (other: PlainNumber | number) => new PlainNumber(this.value - plain(other));
    mul = (other: PlainNumber | number) => new PlainNumber(this.value * plain(other));
  }
  const plain = (number: PlainNumber | number) => (number instanceof PlainNumber ? number.value : number);
  const node = (number: PlainNumber | number) => new PlainNumber(plain(number));
  return {
    uniform: node,
    float: node,
    sin: (angle: PlainNumber) => new PlainNumber(Math.sin(angle.value)),
    vec3: (...parts: (PlainNumber | number)[]) => {
      const [x, y, z] = parts.map(node);
      return { x, y, z, mul: (factor: PlainNumber) => [x, y, z].map((part) => part.mul(factor).value) };
    },
    Fn:
      (body: (given: unknown[]) => unknown) =>
      (...given: unknown[]) =>
        body(given),
  };
});

const PLACES: Vec3[] = [
  [0, 0, 0],
  [0.41, 0.13, -0.07],
  [-0.52, 0.38, -0.44],
  [0.09, 0.27, -0.21],
];
const TIMES = [0, 3, 17.3, 604.9];

test.each([1, -1])('fish and shaders have the same water (current %i)', async (current) => {
  const { float, vec3 } = await import('three/tsl');
  flow.current.value = current;
  for (const place of PLACES)
    for (const time of TIMES) {
      const inShader = waterVelocity(vec3(...place), float(time)) as unknown as Vec3;
      water(place, time, current).forEach((speed, axis) => expect(inShader[axis]).toBeCloseTo(speed, 12));
    }
});
