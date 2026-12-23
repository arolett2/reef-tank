// Fright: bolt for open water, wait somewhere safe, calm down.
import type { Fish } from './fish';
import type { Mind } from './mind';
import { add, dist, dot, len, sub, unit, type V3 } from './vec';

/** React to a fright. Returns true while escaping or waiting, false when life goes on. */
export function flee(mind: Mind, fish: Fish): boolean {
  if (fish.fright > 0 && mind.time >= fish.fright) bolt(mind, fish);
  if (fish.state === 'escape') {
    if (fish.left > 0) {
      fish.go(fish.spot, fish.S.burst, { urgency: 2, through: fish.kind !== 'clownfish' });
      return true;
    }
    fish.state = 'refuge';
    fish.left = fish.range(2.5, 6);
    if (fish.kind === 'tang') fish.spot = fish.nook;
  }
  if (fish.state === 'refuge') {
    if (fish.left > 0 && fish.kind !== 'chromis') {
      fish.cover = fish.kind === 'clownfish' ? 1 : 0;
      fish.go(fish.spot, 1.5, { urgency: dist(fish.p, fish.spot) > fish.TL ? 0.7 : 0 });
      return true;
    }
    fish.state = 'start';
    fish.left = 0;
  }
  return false;
}

/** Start an escape: away from the fright, but along open water and rather towards home. */
function bolt(mind: Mind, fish: Fish) {
  const { host } = mind.world;
  fish.fright = -1;
  fish.state = 'escape';
  fish.left = fish.range(0.22, 0.4);
  fish.calmAt = mind.time + fish.range(4, 9);
  if (fish.asleep) fish.seen = -1;
  fish.asleep = false;

  const away = unit(add(sub(fish.p, fish.from), [0, 0.01, 0]));
  const home = homeOf(mind, fish);
  const radius = fish.S.girth * fish.TL;
  const field = mind.fieldFor(fish);
  let best = -1e9;
  for (let i = 0; i < 14; i++) {
    const place = mind.somewhere(fish, radius + 0.01);
    const path = sub(place, fish.p);
    const score =
      dot(unit(path), away) * 1.2 +
      dot(unit(path), unit(sub(home, fish.p))) * (fish.kind === 'clownfish' ? 1.4 : 0.4) +
      Math.min(len(path), 0.3) * 2 +
      (field.open(fish.p, place, radius) ? 1 : 0);
    if (score > best) {
      best = score;
      fish.spot = place;
    }
  }
  // whatever happens, a clownfish dives into its coral
  if (fish.kind === 'clownfish')
    fish.spot = mind.free(fish, [
      host.at[0] + fish.range(-0.3, 0.3) * host.radius,
      host.top,
      host.at[2] + fish.range(-0.3, 0.3) * host.radius,
    ]);
  if (fish.kind === 'chromis') mind.school.alarm = 1;
}

function homeOf(mind: Mind, fish: Fish): V3 {
  const { host } = mind.world;
  if (fish.kind === 'clownfish') return [host.at[0], host.top, host.at[2]];
  return fish.kind === 'chromis' ? mind.school.c : fish.nook;
}
