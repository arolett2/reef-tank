// Do the fish still swim exactly as before? Seven minutes with a feeding, a fright and a night, for
// four seeds, boiled down to one hash each and compared with tests/fish-trace.json.
//
// After changing behaviour on purpose, record it again:
//   npx vitest run tests/fish-trace.test.ts -u
// The last digits of a sine differ between processors, so the trace only holds on the kind of
// computer named in the file; elsewhere the test is skipped. To record on another kind, write its
// `platform` and `arch` into the file first.
import { describe, expect, test, vi } from 'vitest';
import { CH, Mind } from '../src/fish/mind';
import type { MindWorld } from '../src/fish/mind';
import { stockFor } from '../src/fish/species';
import { homeReef } from '../src/tanks/home-reef';
import recorded from './fish-trace.json';
import reef from './solids/home.json';

// Four long lives take some 20 s, and on a busy computer much longer.
vi.setConfig({ testTimeout: 300_000 });

declare const process: { platform: string; arch: string };

const SEEDS = [7, 1, 2, 3];
const STEPS = 420 * 60;
/** What happens, by the number of the step before which it does. */
const EVENTS: Record<number, (mind: Mind) => void> = {
  3600: (mind) => mind.feed(0.2, -0.2),
  9000: (mind) => mind.startle([...mind.school!.c]),
  11000: (mind) => mind.setNight(1),
  20000: (mind) => mind.setNight(0),
};
/** The mouth is left out: it moves nothing else, and nothing steers by it. */
const CHANNELS = CH.filter((channel) => channel !== 'mouth');

const world = { ...reef, size: homeReef.size, stock: stockFor(homeReef.fish) } as unknown as MindWorld;

/** SHA-256 over every fish's place, heading and pose after every step. */
async function trace(seed: number) {
  const mind = new Mind(world, seed);
  const numbers = new Float64Array(STEPS * mind.fish.length * (6 + CHANNELS.length));
  let next = 0;
  for (let i = 0; i < STEPS; i++) {
    EVENTS[i]?.(mind);
    mind.step();
    for (const fish of mind.fish) {
      const pose = CHANNELS.map((channel) => fish.c[channel]);
      numbers.set([...fish.p, fish.yaw, fish.pitch, fish.roll, ...pose], next);
      next += 6 + CHANNELS.length;
    }
  }
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', numbers));
  return [...hash].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

const sameComputer = process.platform === recorded.platform && process.arch === recorded.arch;

describe.skipIf(!sameComputer)('the recorded life', () => {
  test('is lived again to the last digit', async () => {
    const seeds: Record<string, string> = {};
    for (const seed of SEEDS) seeds[`seed ${seed}`] = await trace(seed);
    const now = { platform: process.platform, arch: process.arch, seeds };
    await expect(`${JSON.stringify(now, null, 2)}\n`).toMatchFileSnapshot('./fish-trace.json');
  });
});
