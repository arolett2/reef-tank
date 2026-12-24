// Fright: bolt for open water, wait somewhere safe, calm down.
import type { Vec3 } from '../tank';
import { bestOf } from './choose';
import type { Fish } from './fish';
import type { Mind } from './mind';
import { add, dist, dot, len, sub, unit } from './vec';

// What counts when a fish chooses where to bolt.
const AWAY_FROM_FRIGHT = 1.2;
const TOWARDS_HOME = 0.4;
/** For each metre of the way, up to 0.3 m. */
const FAR_ENOUGH = 2;
const CLEAR_WAY = 1;

/** React to a fright. Returns true while escaping or waiting, false when life goes on. */
export function flee(mind: Mind, fish: Fish): boolean {
  if (fish.boltsAt !== null && mind.time >= fish.boltsAt) bolt(mind, fish);
  if (fish.activity.name === 'escape') {
    if (fish.secondsLeft > 0) {
      fish.go(fish.place, fish.species.body.burst, { urgency: 2, through: !fish.livesInCoral });
      return true;
    }
    fish.begin({ name: 'refuge' }, fish.range(2.5, 6));
    if (fish.species.habits.home === 'rock') fish.place = fish.bed.nook;
  }
  if (fish.activity.name === 'refuge') {
    // a school is its own refuge
    if (fish.secondsLeft > 0 && !fish.school) {
      fish.cover = fish.livesInCoral ? 1 : 0;
      const urgency = dist(fish.position, fish.place) > fish.length ? 0.7 : 0;
      fish.go(fish.place, 1.5, { urgency, toBed: fish.species.habits.home === 'rock' ? 'nook' : null });
      return true;
    }
    fish.begin({ name: 'start' }, 0);
  }
  return false;
}

/** Start an escape. */
function bolt(mind: Mind, fish: Fish) {
  fish.boltsAt = null;
  fish.begin({ name: 'escape' }, fish.range(0.22, 0.4));
  fish.calmAt = mind.time + fish.range(4, 9);
  if (fish.asleep) fish.noticesFoodAt = null;
  fish.asleep = false;
  // Chosen for every fish, needed or not: the order of random draws is part of the behaviour.
  const openWater = findOpenWater(mind, fish);
  fish.place = fish.livesInCoral ? amongTentacles(mind, fish) : openWater;
  if (fish.school) fish.school.alarm = 1;
}

/** A place away from the fright, but along open water and rather towards home. */
function findOpenWater(mind: Mind, fish: Fish): Vec3 {
  const away = unit(add(sub(fish.position, fish.boltsFrom), [0, 0.01, 0]));
  const home = fish.school ? fish.school.centre : fish.bed.nook;
  const homeward = unit(sub(home, fish.position));
  const field = mind.fieldFor(fish);
  const place = bestOf(
    14,
    () => mind.somewhere(fish, fish.radius + 0.01),
    (place) => {
      const path = sub(place, fish.position);
      const way = unit(path);
      return (
        dot(way, away) * AWAY_FROM_FRIGHT +
        dot(way, homeward) * TOWARDS_HOME +
        Math.min(len(path), 0.3) * FAR_ENOUGH +
        (field.open(fish.position, place, fish.radius) ? CLEAR_WAY : 0)
      );
    },
  );
  return place ?? home;
}

/** Whatever happens, a fish that lives in the coral dives into it. */
function amongTentacles(mind: Mind, fish: Fish): Vec3 {
  const { host } = mind.world;
  return mind.free(fish, [
    host.at[0] + fish.range(-0.3, 0.3) * host.radius,
    host.top,
    host.at[2] + fish.range(-0.3, 0.3) * host.radius,
  ]);
}
