// What the fish drawing works out on the CPU: measures of a model's shape, and the numbers it sends
// to the graphics card.
import { describe, expect, test } from 'vitest';
import * as THREE from 'three/webgpu';
import chromis from '../public/assets/fish/chromis.json';
import clownfish from '../public/assets/fish/clownfish.json';
import tang from '../public/assets/fish/tang.json';
import { poseRows } from '../src/fish/drawing/pose-rows';
import { foldHeights, PART, PART_IDS, restDirection } from '../src/fish/drawing/shape';
import { passedOn } from '../src/fish/drawing/swim';
import { POSE_CHANNELS, type Pose } from '../src/fish/pose';

interface Corner {
  at: [x: number, y: number, z: number];
  /** Part id of the fin it belongs to; the body if left out. */
  fin?: number;
  flex?: number;
}

/** A shape with the vertex data of a fish model. */
function shapeOf(corners: Corner[]) {
  const colours = corners.map(({ fin = 0, flex = 0 }) => [fin ? 1 : 0, flex, fin / PART_IDS, 0]);
  const shape = new THREE.BufferGeometry();
  shape.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      corners.flatMap(({ at }) => at),
      3,
    ),
  );
  shape.setAttribute('color', new THREE.Float32BufferAttribute(colours.flat(), 4));
  return shape;
}

describe('height of the upright fins', () => {
  const root: Corner[] = [
    { at: [0.02, 0.01, 0], fin: PART.dorsal },
    { at: [0, 0.03, 0], fin: PART.dorsal },
  ];

  test('is measured from the line where the fin meets the body', () => {
    const tip: Corner = { at: [0.01, 0.05, 0], fin: PART.dorsal, flex: 1 };
    const heights = foldHeights(shapeOf([...root, tip]));
    expect(heights[0]).toBeCloseTo(0, 6);
    expect(heights[1]).toBeCloseTo(0, 6);
    expect(heights[2]).toBeCloseTo(0.03, 6);
  });

  test('uses the nearest end of that line beyond it', () => {
    const behind: Corner = { at: [-0.01, 0.05, 0], fin: PART.dorsal, flex: 1 };
    expect(foldHeights(shapeOf([...root, behind]))[2]).toBeCloseTo(0.02, 6);
  });

  test('is 0 on the body, the eyes and other fins', () => {
    const others: Corner[] = [
      { at: [0, 0.05, 0] },
      { at: [0, -0.05, 0], fin: PART.pelvic, flex: 1 },
      { at: [-0.05, 0.05, 0], fin: PART.tail, flex: 1 },
    ];
    expect([...foldHeights(shapeOf([...root, ...others]))].slice(2)).toEqual([0, 0, 0]);
  });
});

test('a side fin points from its joint to its middle', () => {
  const shape = shapeOf([
    { at: [-0.02, 0.01, 0], fin: PART.pectoralL },
    { at: [-0.02, -0.01, 0], fin: PART.pectoralL },
    { at: [0, 0.5, 0], fin: PART.pectoralR },
  ]);
  const [x, y, z] = restDirection(shape, PART.pectoralL, [0.01, 0, 0]);
  expect(x).toBeCloseTo(-1, 6);
  expect(y).toBeCloseTo(0, 6);
  expect(z).toBeCloseTo(0, 6);
});

test.each([
  ['tang', tang],
  ['chromis', chromis],
  ['clownfish', clownfish],
])('the %s has its mouth at the front, with the left corner behind the middle', (_, { eye, mouth }) => {
  const { middle, corner } = mouth;
  expect(middle[0]).toBeGreaterThan(corner[0]);
  expect(corner[0]).toBeGreaterThan(eye[0]);
  expect(middle[2]).toBeCloseTo(0, 6);
  expect(corner[2]).toBeLessThan(0);
});

test('the key of a species makes names that a shader accepts', () => {
  const names = (kind: string) => Object.values(passedOn(kind)).map(({ name }) => name);
  expect(names('tang')).toEqual(['vWhotang', 'vAttang', 'vParttang']);
  expect(names('royal-gramma')).toEqual(['vWhoroyal_gramma', 'vAtroyal_gramma', 'vPartroyal_gramma']);
});

describe('the rows of a pose', () => {
  const poseAt = (x: number, more: Partial<Pose> = {}): Pose => ({
    ...(Object.fromEntries(POSE_CHANNELS.map((channel) => [channel, 0])) as Pose),
    x,
    ...more,
  });
  const individual = { scale: 1.5, tint: 0.2 };
  /** The rows of fish number `index`, `framesAgo` frames back. */
  const read = (rows: ReturnType<typeof poseRows>, index: number, framesAgo: number) =>
    (rows.node.array as THREE.Vector4[]).slice((index * 2 + framesAgo) * 7, (index * 2 + framesAgo + 1) * 7);

  test('keep the last frame beside this one, and start as if standing still', () => {
    const rows = poseRows(2);
    rows.write(1, poseAt(0.1), individual);
    expect(read(rows, 1, 0)[0].toArray()).toEqual([0.1, 0, 0, 1.5]);
    expect(read(rows, 1, 1)).toEqual(read(rows, 1, 0));
    rows.write(1, poseAt(0.2), individual);
    expect(read(rows, 1, 0)[0].x).toBe(0.2);
    expect(read(rows, 1, 1)[0].x).toBe(0.1);
    expect(read(rows, 0, 0)[0].toArray()).toEqual([0, 0, 0, 1]);
  });

  test('hold the turn as a unit quaternion and phases as a share of a turn', () => {
    const rows = poseRows(1);
    rows.write(0, poseAt(0, { yaw: Math.PI / 2, tailPhase: 12.25, finPhaseL: 3.5 }), individual);
    const [, turn, timing] = read(rows, 0, 0);
    expect(turn.length()).toBeCloseTo(1, 6);
    expect(turn.y).toBeCloseTo(Math.SQRT1_2, 6);
    expect(timing.x).toBeCloseTo(0.25, 6);
    expect(timing.z).toBeCloseTo(0.5, 6);
  });
});
