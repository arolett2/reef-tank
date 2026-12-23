// Night: the chromis settle first, then the tang; the clownfish stay restless in their coral.
import { restInCoral } from './clownfish';
import type { Fish } from './fish';
import type { Mind } from './mind';
import type { Kind } from './species';
import { RAD, dist } from './vec';

/** Earliest and latest bedtime, in seconds after the light goes out. */
const BEDTIME: Record<Kind, [number, number]> = {
  chromis: [3, 25],
  tang: [20, 40],
  clownfish: [8, 25],
};
/** A fish that has not reached its bed after this many seconds looks for another one. */
const GIVE_UP_BED_SECONDS = 25;

/** Go to bed, sleep and wake up. Returns true from bedtime until morning. */
export function sleep(mind: Mind, fish: Fish): boolean {
  const t = mind.time;
  const isNight = mind.night > 0.5;
  if (isNight && fish.bedAt < 0) fish.bedAt = t + fish.range(...BEDTIME[fish.kind]);
  if (!isNight && fish.bedAt >= 0) wake(fish);
  if (fish.bedAt < 0 || t <= fish.bedAt) return false;

  fish.seen = -1;
  fish.asleep = dist(fish.p, fish.nook) < fish.TL * 1.2 || fish.kind === 'clownfish';
  if (fish.state !== 'sleep') {
    fish.state = 'sleep';
    fish.left = 0;
  }
  if (fish.asleep) fish.bedAt = t;
  else if (t > fish.bedAt + GIVE_UP_BED_SECONDS) {
    // no way in to this one: look for another bed
    fish.nook = mind.findNook(fish);
    fish.bedAt = t;
  }
  if (fish.kind === 'clownfish') restInCoral(mind, fish);
  else restInNook(mind, fish);
  return true;
}

function wake(fish: Fish) {
  fish.bedAt = -1;
  if (!fish.asleep) return;
  fish.asleep = false;
  fish.state = 'start';
  fish.left = fish.range(1, 12);
}

/** Swim to the nook, by way of its door if need be, and lie there. `count` is the yaw to lie at. */
function restInNook(mind: Mind, fish: Fish) {
  const speed = fish.S.cruise * 0.8;
  if (fish.left <= 0) {
    fish.left = fish.range(30, 90);
    fish.count = fish.yaw + fish.range(-0.5, 0.5);
  }
  if (fish.asleep) {
    fish.go(fish.nook, speed, { face: fish.count, roll: fish.kind === 'tang' ? 7 * RAD : 0 });
    return;
  }
  const radius = fish.S.girth * fish.TL * 0.9;
  if (mind.fieldFor(fish).open(fish.p, fish.nook, radius)) fish.go(fish.nook, speed);
  else fish.go(fish.door, speed, { through: true });
}
