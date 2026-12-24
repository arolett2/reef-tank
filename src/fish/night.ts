// Night: each fish goes to bed in its own time. Those at home in the coral stay restless among the
// tentacles; all others lie down in a nook of the rock.
import type { Vec3 } from '../tank';
import { bestOf } from './choose';
import type { Fish } from './fish';
import { restInCoral } from './lives/coral';
import type { Mind } from './mind';
import { add, dist } from './vec';

/** Where a fish sleeps. */
export interface Bed {
  nook: Vec3;
  /** A point in open water from which there is a clear way in. */
  door: Vec3;
}

/** A fish that has not reached its bed after this many seconds looks for another one. */
const GIVE_UP_BED_SECONDS = 25;

// What counts when a fish chooses its bed.
/** For each metre that the room round it is more or less than the fish likes. */
const WRONG_ROOM = -30;
/** For each metre above the floor. */
const HIGH_UP = -1.5;
/** For each side on which something solid is near: enclosed is better than exposed. */
const SHELTERED_SIDE = 0.25;
const TAKEN_BY_ANOTHER = -3;
/** A random liking, so that not all fish want the same bed. */
const TASTE = 0.15;

/** Go to bed, sleep and wake up. Returns true from bedtime until morning. */
export function sleep(mind: Mind, fish: Fish): boolean {
  const { time } = mind;
  const isNight = mind.night > 0.5;
  if (isNight && fish.bedAt === null) fish.bedAt = time + fish.range(...fish.species.habits.bedtime);
  if (!isNight && fish.bedAt !== null) wake(fish);
  if (fish.bedAt === null || time <= fish.bedAt) return false;

  fish.noticesFoodAt = null;
  fish.asleep = fish.livesInCoral || dist(fish.position, fish.bed.nook) < fish.length * 1.2;
  if (fish.asleep) fish.bedAt = time;
  else if (time > fish.bedAt + GIVE_UP_BED_SECONDS) {
    // no way in to this one: look for another bed
    fish.bed = findBed(mind, fish);
    fish.bedAt = time;
  }
  if (fish.livesInCoral) restInCoral(mind, fish);
  else restInNook(mind, fish);
  return true;
}

function wake(fish: Fish) {
  const { activity, asleep } = fish;
  fish.bedAt = null;
  if (activity.name !== 'sleep') return;
  fish.asleep = false;
  const seconds = asleep ? fish.range(1, 12) : fish.secondsLeft;
  // those in the coral greet each other, to the side on which they lay
  if (fish.livesInCoral) fish.begin({ name: 'greet', side: activity.roll < 0 ? -1 : 1 }, seconds);
  else fish.begin({ name: 'start' }, seconds);
}

/** Swim to the nook, by way of its door if need be, and lie there. */
function restInNook(mind: Mind, fish: Fish) {
  const { yaw, roll } = fish.ongoing('sleep') ?? lieDown(fish);
  const { nook, door } = fish.bed;
  const speed = fish.species.body.cruise * 0.8;
  if (fish.asleep) fish.go(nook, speed, { face: yaw, roll, toBed: 'nook' });
  else if (mind.fieldFor(fish).open(fish.position, nook, fish.radius * 0.9))
    fish.go(nook, speed, { toBed: 'nook' });
  else fish.go(door, speed, { through: true, toBed: 'door' });
}

/** Lie another way than before. */
function lieDown(fish: Fish) {
  const seconds = fish.range(30, 90);
  const yaw = fish.yaw + fish.range(-0.5, 0.5);
  return fish.begin({ name: 'sleep', yaw, roll: fish.species.habits.bedRoll }, seconds);
}

// ------------------------------------------------------------ choosing a bed

/** A sheltered place to sleep: close to rock, low, not shared, and with a way in from open water. */
export function findBed(mind: Mind, fish: Fish): Bed {
  const { host } = mind.world;
  if (fish.livesInCoral) return { nook: host.at, door: host.at };
  const { room } = mind;
  const { bedGap } = fish.species.habits;
  const lastResort: Vec3 = [fish.range(-room.side(0.2), room.side(0.2)), 0.12, room.back(0.08)];
  const fromHost = host.radius + 0.06 + fish.length * 0.5;
  const bed = bestOf<Bed>(
    900,
    () => {
      const nook = mind.somewhere(fish, bedGap * 0.8);
      return dist(nook, host.at) < fromHost ? null : { nook, door: nook };
    },
    ({ nook }) => scoreNook(mind, fish, nook),
    // its door takes the longest to find, so it is only looked for if the nook is a good one
    (bed) => {
      const door = findDoor(mind, fish, bed.nook);
      if (door) bed.door = door;
      return door !== null;
    },
  );
  return bed ?? { nook: lastResort, door: lastResort };
}

function scoreNook(mind: Mind, fish: Fish, place: Vec3): number {
  let score =
    Math.abs(mind.rock.at(place).distance - fish.species.habits.bedGap) * WRONG_ROOM +
    place[1] * HIGH_UP +
    fish.random() * TASTE;
  const sides: Vec3[] = [
    [0.05, 0, 0],
    [-0.05, 0, 0],
    [0, 0, 0.05],
    [0, 0, -0.05],
  ];
  for (const side of sides)
    if (mind.rockAndHosts.at(add(place, side)).distance < 0.03) score += SHELTERED_SIDE;
  for (const other of mind.fish) {
    const hasNook = other.id < fish.id && !other.livesInCoral;
    if (hasNook && dist(other.bed.nook, place) < 0.09) score += TAKEN_BY_ANOTHER;
  }
  return score;
}

/** A point above the rocks that sees the nook, or null. */
function findDoor(mind: Mind, fish: Fish, nook: Vec3): Vec3 | null {
  for (let i = 0; i < 10; i++) {
    const entry = mind.somewhere(fish, 0.06);
    const isHigh = entry[1] > mind.room.below(0.28);
    if (isHigh && mind.rockAndHosts.open(entry, nook, fish.radius * 0.9)) return entry;
  }
  return null;
}
