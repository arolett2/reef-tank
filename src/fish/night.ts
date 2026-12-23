// Night: each fish goes to bed in its own time. Those at home in the coral stay restless among the
// tentacles; all others lie down in a nook of the rock.
import type { Fish } from './fish';
import { restInCoral } from './lives/coral';
import type { Mind } from './mind';
import { dist } from './vec';

/** A fish that has not reached its bed after this many seconds looks for another one. */
const GIVE_UP_BED_SECONDS = 25;

/** Go to bed, sleep and wake up. Returns true from bedtime until morning. */
export function sleep(mind: Mind, fish: Fish): boolean {
  const t = mind.time;
  const isNight = mind.night > 0.5;
  if (isNight && fish.bedAt < 0) fish.bedAt = t + fish.range(...fish.species.habits.bedtime);
  if (!isNight && fish.bedAt >= 0) wake(fish);
  if (fish.bedAt < 0 || t <= fish.bedAt) return false;

  fish.noticesFoodAt = -1;
  fish.asleep = dist(fish.position, fish.nook) < fish.length * 1.2 || fish.livesInCoral;
  if (fish.state !== 'sleep') {
    fish.state = 'sleep';
    fish.secondsLeft = 0;
  }
  if (fish.asleep) fish.bedAt = t;
  else if (t > fish.bedAt + GIVE_UP_BED_SECONDS) {
    // no way in to this one: look for another bed
    fish.nook = mind.findNook(fish);
    fish.bedAt = t;
  }
  if (fish.livesInCoral) restInCoral(mind, fish);
  else restInNook(mind, fish);
  return true;
}

function wake(fish: Fish) {
  fish.bedAt = -1;
  if (!fish.asleep) return;
  fish.asleep = false;
  fish.state = 'start';
  fish.secondsLeft = fish.range(1, 12);
}

/** Swim to the nook, by way of its door if need be, and lie there. `count` is the yaw to lie at. */
function restInNook(mind: Mind, fish: Fish) {
  const speed = fish.body.cruise * 0.8;
  if (fish.secondsLeft <= 0) {
    fish.secondsLeft = fish.range(30, 90);
    fish.count = fish.yaw + fish.range(-0.5, 0.5);
  }
  if (fish.asleep) {
    fish.go(fish.nook, speed, { face: fish.count, roll: fish.species.habits.bedRoll });
    return;
  }
  const radius = fish.body.girth * fish.length * 0.9;
  if (mind.fieldFor(fish).open(fish.position, fish.nook, radius)) fish.go(fish.nook, speed);
  else fish.go(fish.door, speed, { through: true });
}
