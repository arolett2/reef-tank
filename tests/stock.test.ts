// Can the tank be stocked with other fish, and the fish live in other tanks? Ten minutes with a
// feeding, a fright and a night for every tank in the list, and for the home reef with fish added,
// missing, in another order, or of species made up here.
import { describe, expect, test, vi } from 'vitest';
import { crownBall, type MindWorld } from '../src/fish/field';
import type { Fish } from '../src/fish/fish';
import { hang } from '../src/fish/lives/school';
import { roam } from '../src/fish/lives/grazing';
import { Mind } from '../src/fish/mind';
import { POSE_CHANNELS } from '../src/fish/pose';
import { stockFor, type FishGroup } from '../src/fish/species';
import { chromis } from '../src/fish/species/chromis';
import { clownfish } from '../src/fish/species/clownfish';
import type { FishSpecies, StockGroup } from '../src/fish/species/species';
import { dist } from '../src/fish/vec';
import { insideTank, type TankSize, type Vec3 } from '../src/tank';
import { TANKS } from '../src/tanks';
import type { TankDefinition } from '../src/tanks/definition';

// One simulated life takes a few seconds, and on a busy computer much longer.
vi.setConfig({ testTimeout: 180_000 });

const MINUTE = 60 * 60; // steps
const LIFE = 10 * MINUTE;

/** The shape of a tank's reef, as tools/fish-track.mjs saves it. */
type Reef = Pick<MindWorld, 'solids' | 'host' | 'otherHosts'>;
const reefs = import.meta.glob<Reef>('./solids/*.json', { import: 'default', eager: true });

/** A tank with its own reef; with other fish than its own if `stock` is given. */
function worldOf(tankId: string, stock?: StockGroup[]): MindWorld {
  const tank: TankDefinition = (TANKS as Record<string, TankDefinition>)[tankId];
  const reef = reefs[`./solids/${tankId}.json`];
  if (!reef)
    throw new Error(
      `The shape of the reef in tank "${tankId}" is not saved yet. ` +
        `With "npm run dev" running: node tools/fish-track.mjs 10 --save --tank ${tankId}`,
    );
  return { ...reef, size: tank.size, current: tank.current, stock: stock ?? stockFor(tank.fish) };
}

/** What happens, by the number of the step before which it does. */
const EVENTS: Record<number, (mind: Mind) => void> = {
  [1 * MINUTE]: (mind) => mind.feed(0.1, -0.2),
  // far outside the tank: the food must still land in it
  [2 * MINUTE]: (mind) => mind.feed(9, 9),
  [2.2 * MINUTE]: (mind) => mind.feed(-9, -9),
  [4 * MINUTE]: (mind) => mind.fish.forEach((fish) => mind.startle(fish.position)),
  [5 * MINUTE]: (mind) => mind.setNight(1),
  [8 * MINUTE]: (mind) => mind.setNight(0),
};

const isFinitePose = (fish: Fish) => POSE_CHANNELS.every((channel) => Number.isFinite(fish.pose[channel]));

const isInRock = ({ solids }: MindWorld, [x, y, z]: Vec3) =>
  solids.some(([a, b, c, radius]) => (x - a) ** 2 + (y - b) ** 2 + (z - c) ** 2 < radius ** 2);

const isBehindGlass = ({ width, depth, water }: TankSize, [x, y, z]: Vec3) =>
  Math.abs(x) < width / 2 && y > 0 && y < water && z < 0 && z > -depth;

/** Lives ten minutes and counts what must never happen, looking ten times a second. */
function live(world: MindWorld, watch = (_mind: Mind) => {}) {
  const mind = new Mind(world, 7);
  const wrong = { notFinite: 0, outOfWater: 0, inRock: 0, flakesOutside: 0 };
  let flakesSeen = 0;
  for (let i = 0; i < LIFE; i++) {
    EVENTS[i]?.(mind);
    mind.step();
    if (i % 6) continue;
    for (const fish of mind.fish) {
      if (!isFinitePose(fish)) wrong.notFinite++;
      if (!insideTank(world.size, ...fish.position, 0.005)) wrong.outOfWater++;
      if (isInRock(world, fish.position)) wrong.inRock++;
    }
    for (const flake of mind.flakes) {
      if (!flake.alive) continue;
      flakesSeen++;
      if (!isBehindGlass(world.size, flake.position)) wrong.flakesOutside++;
    }
    watch(mind);
  }
  expect(wrong).toEqual({ notFinite: 0, outOfWater: 0, inRock: 0, flakesOutside: 0 });
  expect(flakesSeen).toBeGreaterThan(0);
  return mind;
}

/** Every fish knows the others of its species, and nobody else, as its mates. */
function expectOwnKind({ fish: everyone, schools }: Mind) {
  const ids = (some: readonly Fish[]) => some.map(({ id }) => id);
  for (const fish of everyone) {
    expect(fish.mates[fish.rank].id).toBe(fish.id);
    expect(ids(fish.mates)).toEqual(ids(everyone.filter((other) => other.kind === fish.kind)));
    expect(fish.school !== null).toBe(fish.species.habits.home === 'school');
    if (fish.school) expect(fish.school.leader.id).toBe(fish.mates[0].id);
  }
  const schooling = everyone.filter((fish) => fish.species.habits.home === 'school');
  expect(schools.length).toBe(new Set(schooling.map((fish) => fish.kind)).size);
}

/** Two species made only of parts that exist: a second one that schools, and a small grazer. */
const anthias: FishSpecies = {
  ...chromis,
  name: 'Lyretail anthias',
  body: { ...chromis.body, cruise: 0.9 },
  habits: { ...chromis.habits, bedtime: [10, 30] },
  day: hang,
};
const smallGrazer: FishSpecies = {
  ...clownfish,
  name: 'Small grazer',
  habits: { ...clownfish.habits, home: 'rock' },
  day: roam,
};
const fiveAnthias: StockGroup = {
  kind: 'anthias',
  species: anthias,
  lengths: { count: 5, from: 0.06, to: 0.08 },
};
const twoGrazers: StockGroup = { kind: 'small grazer', species: smallGrazer, lengths: [0.07, 0.09] };

const pair: FishGroup = { species: 'clownfish', lengths: [0.08, 0.06] };
const tang: FishGroup = { species: 'tang', lengths: [0.14] };
const school: FishGroup = { species: 'chromis', lengths: { count: 7, from: 0.055, to: 0.07 } };

describe('ten minutes in tank', () => {
  test.each(Object.keys(TANKS))('%s', (tankId) => {
    expectOwnKind(live(worldOf(tankId)));
  });
});

describe('ten minutes in the home reef with', () => {
  test.each<[string, StockGroup[]]>([
    ['no chromis', stockFor([pair, tang])],
    ['one clownfish', stockFor([{ species: 'clownfish', lengths: [0.08] }, tang, school])],
    ['three clownfish', stockFor([{ species: 'clownfish', lengths: [0.08, 0.06, 0.05] }, tang, school])],
    ['two tangs', stockFor([pair, { species: 'tang', lengths: [0.14, 0.12] }, school])],
    ['its fish in another order', stockFor([school, tang, pair])],
    ['a grazer made of existing parts', [...stockFor([pair, school]), twoGrazers]],
  ])('%s', (_, stock) => {
    expectOwnKind(live(worldOf('home', stock)));
  });
});

test('only fish that live in the coral carry food there', () => {
  /** Where two small grazers are after a feeding, if they would carry home this share of their bites. */
  const placesAfterMeal = (carriesHome: number) => {
    const species = { ...smallGrazer, habits: { ...smallGrazer.habits, carriesHome } };
    const mind = new Mind(worldOf('home', [{ ...twoGrazers, species }]), 7);
    mind.feed(0, -0.2);
    for (let i = 0; i < MINUTE; i++) mind.step();
    expect(mind.fish.some(({ bites }) => bites > 0)).toBe(true);
    return mind.fish.map(({ position }) => position);
  };
  expect(placesAfterMeal(1)).toEqual(placesAfterMeal(0));
});

test('a second species that schools lives as a school of its own', () => {
  const world = worldOf('home', [...stockFor([pair, tang, school]), fiveAnthias]);
  let looks = 0;
  let withSchool = 0;
  let atHost = 0;
  const mind = live(world, ({ fish: everyone, hostBall, night, time }) => {
    if (night || time > 8 * 60) return; // by day only, and not while they get up again
    for (const { kind, activity, position, school: own } of everyone) {
      if (kind !== 'anthias' || activity.name === 'feed') continue;
      looks++;
      if (dist(position, own!.centre) < 0.25) withSchool++;
      const [x, y, z, radius] = hostBall;
      if (dist(position, [x, y, z]) < radius + 0.02) atHost++;
    }
  });
  expectOwnKind(mind);
  expect(withSchool / looks).toBeGreaterThan(0.9);
  expect(atHost / looks).toBeLessThan(0.02);
});

test('fish swim round a second torch coral', () => {
  const alone = worldOf('home');
  // the same coral once more, in open water that the fish like
  const second = { ...alone.host, at: [0.2, 0.38, -0.15] as Vec3, top: 0.41 };
  const [x, y, z, radius] = crownBall(second);
  const shareInside = (world: MindWorld) => {
    const mind = new Mind(world, 7);
    let inside = 0;
    for (let i = 0; i < 3 * MINUTE; i++) {
      mind.step();
      for (const { position } of mind.fish) if (dist(position, [x, y, z]) < 0.8 * radius) inside++;
    }
    return inside / (3 * MINUTE * mind.fish.length);
  };
  expect(shareInside(alone)).toBeGreaterThan(0.01);
  expect(shareInside({ ...alone, otherHosts: [second] })).toBeLessThan(0.001);
});

test.each<[1 | -1, string]>([
  [1, 'left'],
  [-1, 'right'],
])('in a current of %i a school that rests looks to the %s', (current) => {
  const mind = new Mind({ ...worldOf('home', stockFor([school])), current }, 7);
  let looks = 0;
  let upstream = 0;
  for (let i = 0; i < 2 * MINUTE; i++) {
    mind.step();
    if (mind.schools[0].moving) continue;
    for (const { activity, position, intent, length, direction } of mind.fish) {
      const isInPlace = dist(position, intent.at) < 0.4 * length;
      if (activity.name !== 'hold' || !isInPlace) continue;
      looks++;
      if (direction[0] * current < 0) upstream++;
    }
  }
  expect(upstream / looks).toBeGreaterThan(0.7);
});
