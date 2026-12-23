// Fright: bolt for open water, wait somewhere safe, calm down.
import type { Vec3 } from '../tank';
import type { Fish } from './fish';
import type { Mind } from './mind';
import { add, dist, dot, len, sub, unit } from './vec';

/** React to a fright. Returns true while escaping or waiting, false when life goes on. */
export function flee(mind: Mind, fish: Fish): boolean {
  if (fish.boltsAt > 0 && mind.time >= fish.boltsAt) bolt(mind, fish);
  if (fish.state === 'escape') {
    if (fish.secondsLeft > 0) {
      fish.go(fish.place, fish.body.burst, { urgency: 2, through: !fish.livesInCoral });
      return true;
    }
    fish.state = 'refuge';
    fish.secondsLeft = fish.range(2.5, 6);
    if (fish.species.habits.home === 'rock') fish.place = fish.nook;
  }
  if (fish.state === 'refuge') {
    if (fish.secondsLeft > 0 && !fish.school) {
      fish.cover = fish.livesInCoral ? 1 : 0;
      fish.go(fish.place, 1.5, { urgency: dist(fish.position, fish.place) > fish.length ? 0.7 : 0 });
      return true;
    }
    fish.state = 'start';
    fish.secondsLeft = 0;
  }
  return false;
}

/** Start an escape: away from the fright, but along open water and rather towards home. */
function bolt(mind: Mind, fish: Fish) {
  const { host } = mind.world;
  fish.boltsAt = -1;
  fish.state = 'escape';
  fish.secondsLeft = fish.range(0.22, 0.4);
  fish.calmAt = mind.time + fish.range(4, 9);
  if (fish.asleep) fish.noticesFoodAt = -1;
  fish.asleep = false;

  const away = unit(add(sub(fish.position, fish.boltsFrom), [0, 0.01, 0]));
  const home = homeOf(mind, fish);
  const pullHome = fish.livesInCoral ? 1.4 : 0.4;
  const radius = fish.body.girth * fish.length;
  const field = mind.fieldFor(fish);
  let best = -1e9;
  for (let i = 0; i < 14; i++) {
    const place = mind.somewhere(fish, radius + 0.01);
    const path = sub(place, fish.position);
    const score =
      dot(unit(path), away) * 1.2 +
      dot(unit(path), unit(sub(home, fish.position))) * pullHome +
      Math.min(len(path), 0.3) * 2 +
      (field.open(fish.position, place, radius) ? 1 : 0);
    if (score > best) {
      best = score;
      fish.place = place;
    }
  }
  // whatever happens, a fish that lives in the coral dives into it
  if (fish.livesInCoral)
    fish.place = mind.free(fish, [
      host.at[0] + fish.range(-0.3, 0.3) * host.radius,
      host.top,
      host.at[2] + fish.range(-0.3, 0.3) * host.radius,
    ]);
  if (fish.school) fish.school.alarm = 1;
}

/** The middle of what the fish calls home. */
function homeOf(mind: Mind, fish: Fish): Vec3 {
  const { host } = mind.world;
  if (fish.livesInCoral) return [host.at[0], host.top, host.at[2]];
  return fish.school ? fish.school.centre : fish.nook;
}
