// How a single fish finds its way, one decision at a time: does it back out when stuck, and keep away from
// rock and glass? The recorded trace guards this too, but only on one kind of computer.
import { describe, expect, test } from 'vitest';
import type { Fish } from '../src/fish/fish';
import { THINK_STEP } from '../src/fish/clock';
import { flee } from '../src/fish/fright';
import { Mind } from '../src/fish/mind';
import { Steering } from '../src/fish/steering';
import { add } from '../src/fish/vec';
import type { Ball } from '../src/scene/part';
import type { Vec3 } from '../src/tank';
import { frozenWorld } from './frozen-world';

const { size, stock } = frozenWorld;
/** Open water in the middle of the tank. */
const MIDDLE: Vec3 = [0, 0.3, -0.25];
/** Left and right of a fish that swims along x. */
const LEFT = -1;
const RIGHT = 1;

/** A tang at `position`, on its way along x, in a tank with only these solids and a coral far away. */
function swimAlongX(position: Vec3, solids: Ball[]) {
  const host = { at: [-0.5, 0.1, -0.4] as Vec3, radius: 0.05, top: 0.12 };
  const mind = new Mind({
    size,
    current: 1,
    stock: stock.filter(({ kind }) => kind === 'tang'),
    solids,
    host,
  });
  const [fish] = mind.fish;
  fish.position = position;
  fish.yaw = 0;
  fish.pitch = 0;
  headAlongX(fish);
  return { mind, fish, steering: new Steering(fish) };
}

/** Sets a goal straight ahead, so near that the fish does not look for a way round. */
function headAlongX(fish: Fish, toBed: 'nook' | 'door' | null = null) {
  fish.go(add(fish.position, [1, 0, 0], 1.4 * fish.length), 1, { through: true, toBed });
}

describe('a fish with its snout against rock', () => {
  const snoutInRock = () => swimAlongX([...MIDDLE], [[0.2, 0.3, -0.25, 0.1]]);

  /** Lets it steer for some seconds without getting anywhere. Returns its wish once it backs, or null. */
  function waitForBacking({ mind, steering }: ReturnType<typeof swimAlongX>, seconds: number) {
    for (let passed = 0; passed < seconds; passed += THINK_STEP) {
      mind.time += THINK_STEP;
      steering.steer(mind);
      if (steering.wish.speed < 0) return steering.wish;
    }
    return null;
  }

  test('tries for a while, then backs out, away from the rock', () => {
    const stuck = snoutInRock();
    expect(waitForBacking(stuck, 1)).toBeNull();
    const wish = waitForBacking(stuck, 9);
    expect(wish).not.toBeNull();
    expect(wish!.drift[0]).toBeLessThan(0);
  });

  test('takes its time to get into bed, but not on the way to it', () => {
    const easingIntoBed = snoutInRock();
    headAlongX(easingIntoBed.fish, 'nook');
    expect(waitForBacking(easingIntoBed, 10)).toBeNull();
    const onTheWay = snoutInRock();
    headAlongX(onTheWay.fish, 'door');
    expect(waitForBacking(onTheWay, 10)).not.toBeNull();
  });

  test('takes the same time when it hides in its bed from a fright', () => {
    const { mind, fish } = snoutInRock();
    fish.begin({ name: 'escape' }, 0);
    expect(flee(mind, fish)).toBe(true);
    expect(fish.intent).toMatchObject({ at: fish.bed.nook, toBed: 'nook' });
  });
});

// Swimming along a surface, no part of the heading points into it: only the push outward turns the fish.
describe('a fish that swims close along', () => {
  /** The heading it wishes for, in radians: above 0 is to the left. */
  function wishedYaw(position: Vec3, solids: Ball[]) {
    const { mind, steering } = swimAlongX(position, solids);
    steering.steer(mind);
    return steering.wish.yaw;
  }

  test('rock turns away from it', () => {
    const besideRock = (side: number) => wishedYaw([...MIDDLE], [[0, 0.3, -0.25 + side * 0.13, 0.1]]);
    expect(besideRock(RIGHT) - besideRock(LEFT)).toBeGreaterThan(0.2);
  });

  test('glass turns away from it', () => {
    const besideFrontPane = wishedYaw([0, 0.3, -0.09], []);
    const besideBackPane = wishedYaw([0, 0.3, 0.09 - size.depth], []);
    expect(besideFrontPane - besideBackPane).toBeGreaterThan(0.2);
  });
});
