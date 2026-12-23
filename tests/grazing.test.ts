// The grazing life in a tank that has nothing to graze on.
import { expect, test } from 'vitest';
import { Mind } from '../src/fish/mind';
import type { MindWorld } from '../src/fish/mind';
import { stockFor } from '../src/fish/species';
import { insideTank } from '../src/tank';
import { homeReef } from '../src/tanks/home-reef';

const { size } = homeReef;

/** The home tank with a tang and the host coral, but without any rock. */
const bareWorld: MindWorld = {
  size,
  stock: stockFor(homeReef.fish).filter(({ kind }) => kind === 'tang'),
  solids: [],
  host: { at: [0.06, 0.17, -0.22], radius: 0.07, top: 0.2 },
};

/** Simulates this many seconds and returns every activity seen, checking that the fish is in the water. */
function live(mind: Mind, seconds: number) {
  const [tang] = mind.fish;
  const states = new Set<string>();
  for (let i = 0; i < seconds * 60; i++) {
    mind.step();
    states.add(tang.state);
    expect(insideTank(size, ...tang.p, 0.005)).toBe(true);
  }
  return states;
}

// Each event leaves the fish without an activity, which is when it would look for rock.
test.each([1, 2, 3, 4])('without rock a tang eats, flees, sleeps and swims on (seed %i)', (seed) => {
  const mind = new Mind(bareWorld, seed);
  const [tang] = mind.fish;
  live(mind, 20);

  mind.feed(0, -0.2);
  expect(live(mind, 90)).toContain('feed');

  mind.startle([...tang.p]);
  expect(live(mind, 20)).toContain('escape');

  mind.setNight(1);
  live(mind, 120);
  expect(tang.asleep).toBe(true);

  mind.setNight(0);
  expect(live(mind, 60)).toContain('cruise');
  expect(tang.asleep).toBe(false);
});
