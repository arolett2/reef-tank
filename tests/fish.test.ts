// Fish behaviour, checked by simulating minutes of tank life without drawing anything.
import { describe, expect, test, vi } from 'vitest';
import { STEP } from '../src/fish/clock';
import type { MindWorld } from '../src/fish/field';
import type { Fish } from '../src/fish/fish';
import { Mind } from '../src/fish/mind';
import { LIMITS } from '../src/fish/moving';
import { POSE_CHANNELS, type Pose } from '../src/fish/pose';
import { dist } from '../src/fish/vec';
import type { Ball } from '../src/scene/part';
import { insideTank, type Vec3 } from '../src/tank';
import { frozenWorld } from './frozen-world';

// Minutes of tank life take some seconds, and on a busy computer much longer.
vi.setConfig({ testTimeout: 120_000 });

const { size, stock } = frozenWorld;

/** A small made-up reef: four big balls and a mound of little ones. */
const world = (): MindWorld => {
  const solids: Ball[] = [
    [-0.3, 0.12, -0.28, 0.12],
    [-0.12, 0.1, -0.33, 0.1],
    [0.36, 0.11, -0.3, 0.11],
    [0.06, 0.105, -0.22, 0.045],
  ];
  for (let i = 0; i < 60; i++) {
    const angle = i * 2.4;
    const radius = 0.1 + 0.05 * Math.sin(i * 5.1);
    solids.push([
      -0.28 + Math.cos(angle) * radius,
      0.1 + 0.14 * (i / 60),
      -0.3 + Math.sin(angle) * radius * 0.7,
      0.022,
    ]);
  }
  return { size, current: 1, stock, solids, host: { at: [0.06, 0.17, -0.22], radius: 0.07, top: 0.2 } };
};

const blankPose = () => Object.fromEntries(POSE_CHANNELS.map((channel) => [channel, 0])) as Pose;
/** Simulate this many seconds in steps. */
const pass = (mind: Mind, seconds: number) => {
  for (let i = 0; i < seconds * 60; i++) mind.step();
};
const isChromis = (fish: Fish) => fish.kind === 'chromis';

/** Root mean square distance of the chromis from their common middle. */
function schoolSpread(mind: Mind): number {
  const school = mind.fish.filter(isChromis);
  const middle = [0, 1, 2].map(
    (axis) => school.reduce((sum, fish) => sum + fish.position[axis], 0) / school.length,
  ) as Vec3;
  return Math.sqrt(school.reduce((sum, fish) => sum + dist(fish.position, middle) ** 2, 0) / school.length);
}

/** Ten minutes of life at a given frame rate, and the extremes seen on the way. */
function watch(fps: number) {
  const reefWorld = world();
  const { solids, host } = reefWorld;
  const mind = new Mind(reefWorld, 5);
  const seen = {
    notFinite: 0,
    outOfWater: 0,
    inRock: 0,
    fastestTurn: 0,
    fastestAccel: 0,
    fastestTravel: 0,
    clownfishNearHost: 0,
    clownfishFrames: 0,
    spread: [] as number[],
  };
  const pose = blankPose();
  const last = mind.fish.map((fish) => ({ u: fish.speed, p: [...fish.position] as Vec3 }));
  for (let frame = 0; frame < 600 * fps; frame++) {
    const before = mind.time;
    mind.advance(1 / fps);
    const elapsed = Math.round((mind.time - before) / STEP) * STEP;
    for (const fish of mind.fish) {
      mind.pose(fish.id, pose);
      if (!POSE_CHANNELS.every((channel) => Number.isFinite(pose[channel]))) seen.notFinite++;
      if (!insideTank(size, pose.x, pose.y, pose.z, 0.005)) seen.outOfWater++;
      for (const [x, y, z, radius] of solids)
        if (dist([pose.x, pose.y, pose.z], [x, y, z]) < radius) seen.inRock++;
      seen.fastestTurn = Math.max(seen.fastestTurn, Math.abs(fish.yawRate));
      if (elapsed) {
        const { u, p } = last[fish.id];
        seen.fastestAccel = Math.max(seen.fastestAccel, Math.abs(fish.speed - u) / elapsed);
        seen.fastestTravel = Math.max(seen.fastestTravel, dist(fish.position, p) / elapsed / fish.length);
        last[fish.id] = { u: fish.speed, p: [...fish.position] };
      }
      if (fish.kind === 'clownfish') {
        seen.clownfishFrames++;
        if (dist(fish.position, host.at) < host.radius + 0.15) seen.clownfishNearHost++;
      }
    }
    if (frame % fps === 0) seen.spread.push(schoolSpread(mind));
  }
  seen.spread.sort((a, b) => a - b);
  return seen;
}

describe.each([30, 60, 120])('ten minutes at %i fps', (fps) => {
  const seen = watch(fps);
  test('stays in the water, out of the rock, finite', () => {
    const { notFinite, outOfWater, inRock } = seen;
    expect({ notFinite, outOfWater, inRock }).toEqual({ notFinite: 0, outOfWater: 0, inRock: 0 });
  });
  test('turns and accelerates within the calm limits', () => {
    expect(seen.fastestTurn).toBeLessThanOrEqual(LIMITS.turn[1]);
    expect(seen.fastestAccel).toBeLessThanOrEqual(LIMITS.accel[1]);
    expect(seen.fastestTravel).toBeLessThan(4.5);
  });
  test('clownfish stay near the torch', () => {
    expect(seen.clownfishNearHost / seen.clownfishFrames).toBeGreaterThan(0.8);
  });
  test('the chromis neither collapse nor scatter', () => {
    const { spread } = seen;
    expect(spread[Math.floor(spread.length * 0.02)]).toBeGreaterThan(0.045);
    expect(spread[Math.floor(spread.length * 0.98)]).toBeLessThan(0.2);
  });
});

test('nobody travels sideways: calm motion follows the nose', () => {
  const mind = new Mind(world(), 8);
  const before = mind.fish.map((fish) => [...fish.position] as Vec3);
  let sideways = 0;
  let total = 0;
  for (let i = 0; i < 180 * 60; i++) {
    mind.step();
    for (const fish of mind.fish) {
      const velocity = fish.position.map((x, axis) => (x - before[fish.id][axis]) / STEP) as Vec3;
      const nose = fish.direction;
      const ahead = velocity[0] * nose[0] + velocity[1] * nose[1] + velocity[2] * nose[2];
      const aside = Math.sqrt(Math.max(velocity[0] ** 2 + velocity[2] ** 2 - ahead * ahead, 0));
      total++;
      if (aside > Math.max(0.045, Math.abs(ahead))) sideways++;
      before[fish.id] = [...fish.position];
    }
  }
  expect(sideways / total).toBeLessThan(0.01);
});

test('speed is never constant: every fish varies and rests', () => {
  const mind = new Mind(world(), 3);
  const speeds = mind.fish.map(() => [] as number[]);
  for (let i = 0; i < 120 * 60; i++) {
    mind.step();
    if (i % 6 === 0) mind.fish.forEach((fish, id) => speeds[id].push(fish.speed));
  }
  for (const samples of speeds) {
    const mean = samples.reduce((sum, u) => sum + u, 0) / samples.length;
    const deviation = Math.sqrt(samples.reduce((sum, u) => sum + (u - mean) ** 2, 0) / samples.length);
    expect(deviation / mean).toBeGreaterThan(0.25);
  }
});

test('one seed gives one life at any draw rate', () => {
  const run = (fps: number, seed: number) => {
    const mind = new Mind(world(), seed);
    for (let i = 0; i < 90 * fps; i++) {
      if (i === 20 * fps) mind.feed(0.2, -0.2);
      mind.advance(1 / fps);
    }
    return mind.fish.map((_, id) => {
      const { x, y, z } = mind.pose(id, blankPose());
      return [x, y, z] as Vec3;
    });
  };
  const at60 = run(60, 11);
  const at30 = run(30, 11);
  const at144 = run(144, 11);
  const otherSeed = run(60, 12);
  at60.forEach((p, id) => {
    expect(dist(p, at30[id])).toBeLessThan(0.004);
    expect(dist(p, at144[id])).toBeLessThan(0.004);
  });
  expect(at60.some((p, id) => dist(p, otherSeed[id]) > 0.02)).toBe(true);
});

test.each([
  [0.3, -0.2, 1],
  [-0.45, -0.1, 2],
  [0.1, -0.4, 3],
])('food at %f, %f brings everybody, and ends', (x, z, seed) => {
  const mind = new Mind(world(), seed);
  pass(mind, 20);
  const start = mind.time;
  mind.feed(x, z);
  // seconds after feeding at which each fish set off, and at which it got to the food
  const began = mind.fish.map(() => 1e9);
  const came = mind.fish.map(() => 1e9);
  let over = 0;
  for (let i = 0; i < 90 * 60; i++) {
    mind.step();
    const now = mind.time - start;
    for (const fish of mind.fish) {
      const feeding = fish.activity.name === 'feed';
      if (feeding) began[fish.id] = Math.min(began[fish.id], now);
      const atFood =
        feeding &&
        mind.flakes.some((flake) => flake.alive && dist(flake.position, fish.position) < fish.length + 0.03);
      if (atFood || fish.bites > 0) came[fish.id] = Math.min(came[fish.id], now);
    }
    if (!mind.feeding && !over && i > 300) over = now;
  }
  expect(Math.max(...came)).toBeLessThan(25);
  expect(new Set(began.map((seconds) => seconds.toFixed(2))).size).toBeGreaterThan(5);
  expect(over).toBeGreaterThan(5);
  expect(over).toBeLessThan(80);
  expect(mind.flakes.every((flake) => !flake.alive)).toBe(true);
  expect(mind.fish.filter((fish) => fish.bites > 0).length).toBeGreaterThanOrEqual(8);
});

test('a fright sends fish off quickly, within the escape limits, and they calm down', () => {
  const mind = new Mind(world(), 4);
  pass(mind, 15);
  mind.startle([...mind.school!.centre]);
  const start = mind.time;
  const lastSpeed = mind.fish.map((fish) => fish.speed);
  const fled = new Map<number, number>(); // fish id, seconds after the fright
  let topSpeed = 0;
  let fastestTurn = 0;
  let fastestAccel = 0;
  for (let i = 0; i < 120; i++) {
    mind.step();
    for (const fish of mind.fish) {
      if (fish.activity.name === 'escape' && !fled.has(fish.id)) fled.set(fish.id, mind.time - start);
      topSpeed = Math.max(topSpeed, fish.speed);
      fastestTurn = Math.max(fastestTurn, Math.abs(fish.yawRate));
      fastestAccel = Math.max(fastestAccel, Math.abs(fish.speed - lastSpeed[fish.id]) / STEP);
      lastSpeed[fish.id] = fish.speed;
    }
  }
  expect(fled.size).toBeGreaterThan(4);
  // not all at once
  expect(new Set([...fled.values()].map((seconds) => seconds.toFixed(3))).size).toBeGreaterThan(2);
  expect(topSpeed).toBeGreaterThan(3.5);
  expect(fastestTurn).toBeLessThanOrEqual(LIMITS.turn[2]);
  expect(fastestAccel).toBeLessThanOrEqual(LIMITS.accel[2]);
  pass(mind, 20);
  for (const fish of mind.fish.filter(isChromis))
    expect(dist(fish.position, mind.school!.centre)).toBeLessThan(0.35);
});

test('at night they settle, and wake again', () => {
  const mind = new Mind(world(), 6);
  mind.setNight(1);
  pass(mind, 120);
  expect(mind.fish.every((fish) => fish.asleep)).toBe(true);
  expect(Math.max(...mind.fish.map((fish) => Math.abs(fish.speed)))).toBeLessThan(0.8);
  mind.feed(0, -0.2);
  pass(mind, 10);
  expect(mind.fish.every((fish) => fish.activity.name !== 'feed')).toBe(true);
  mind.setNight(0);
  pass(mind, 40);
  expect(mind.fish.some((fish) => fish.asleep)).toBe(false);
});

test.each([1, 2, 3, 4, 5, 6, 7, 8])(
  'every fish finds a bed it can get into (seed %i)',
  (seed) => {
    const mind = new Mind(world(), seed);
    const slept = new Set<number>();
    mind.setNight(1);
    for (let i = 0; i < 200 * 60; i++) {
      mind.step();
      for (const fish of mind.fish) if (fish.asleep) slept.add(fish.id);
    }
    expect(slept.size).toBe(mind.fish.length);
  },
  60000,
);

test('tentacles hear about the clownfish: spheres near the torch, along the body', () => {
  const mind = new Mind(world(), 2);
  pass(mind, 10);
  const spheres = mind.bodies([0.06, 0.17, -0.22], 0.2);
  expect(spheres.length).toBeGreaterThanOrEqual(3);
  for (const [x, y, z, radius] of spheres) {
    expect(radius).toBeGreaterThan(0.003);
    expect(radius).toBeLessThan(0.03);
    expect(Math.min(...mind.fish.map((fish) => dist(fish.position, [x, y, z])))).toBeLessThan(0.05);
  }
});

test.each([1, 2, 3, 7, 9])(
  'in the real reef the tang never gets stuck (seed %i)',
  (seed) => {
    const mind = new Mind(frozenWorld, seed);
    const tang = mind.fish.find((fish) => fish.kind === 'tang')!;
    // the last place it left behind, and when it was there
    let from = [...tang.position] as Vec3;
    let since = 0;
    let longestStay = 0;
    let leftmost = 1;
    let rightmost = -1;
    for (let i = 0; i < 900 * 60; i++) {
      mind.step();
      if (dist(tang.position, from) > 0.5 * tang.length) {
        from = [...tang.position];
        since = mind.time;
      }
      longestStay = Math.max(longestStay, mind.time - since);
      leftmost = Math.min(leftmost, tang.position[0]);
      rightmost = Math.max(rightmost, tang.position[0]);
    }
    expect(longestStay).toBeLessThan(60);
    expect(leftmost).toBeLessThan(-0.3);
    expect(rightmost).toBeGreaterThan(0.3);
  },
  60000,
);
