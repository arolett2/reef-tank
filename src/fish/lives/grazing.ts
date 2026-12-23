// A day of grazing: laps of the tank, stops to pick at the rock. Here `phase` counts down the
// seconds of the current activity, and `left` those of its current part.
import { SAND_DEPTH, type Vec3 } from '../../tank';
import { THINK_STEP } from '../clock';
import type { Fish } from '../fish';
import type { Mind } from '../mind';
import { RAD, TAU, add, clamp, dist, dot, len, sub, unit, yawOf } from '../vec';

/** Distance from the middle of the fish to the rock it pecks at, in body lengths. */
const PECK_REACH = 0.56;

/** An ordinary day for a fish that grazes. */
export function roam(mind: Mind, fish: Fish): void {
  fish.phase -= THINK_STEP;
  if (fish.phase <= 0 && fish.state !== 'graze') chooseActivity(mind, fish);
  if (fish.state === 'cruise') cruise(mind, fish);
  // after a meal, a fright or a night it has no activity yet: it grazes, or without rock hangs still
  else if (fish.state === 'pause' || !mind.world.solids.length) pause(mind, fish);
  else graze(mind, fish);
}

function chooseActivity(mind: Mind, fish: Fish) {
  const choice = fish.random();
  if (choice < 0.52 || !mind.world.solids.length) {
    fish.state = 'cruise';
    fish.phase = fish.range(14, 32);
  } else if (choice < 0.84) {
    fish.state = 'graze';
    fish.phase = fish.range(8, 20);
  } else {
    fish.state = 'pause';
    fish.phase = fish.range(2.5, 6);
  }
  fish.secondsLeft = 0;
  fish.count = 0;
}

/** Swim from one open place to the next. `side` is the way along the tank it is going: 1 is +x. */
function cruise(mind: Mind, fish: Fish) {
  const arrived = dist(fish.position, fish.place) < 0.75 * fish.length;
  if (arrived || fish.secondsLeft <= 0) {
    fish.secondsLeft = 9;
    // well over on one side: time to go back
    if (Math.abs(fish.position[0]) > mind.world.size.width / 4) fish.side = fish.position[0] > 0 ? -1 : 1;
    chooseWaypoint(mind, fish);
  }
  fish.go(fish.place, fish.body.cruise * (1 + 0.45 * fish.wander(8, mind.time, 17)), { through: true });
}

/** An open place with a clear way to it: rather ahead, along the tank, at about the same height. */
function chooseWaypoint(mind: Mind, fish: Fish) {
  const room = roomFor(fish);
  const nose = fish.direction;
  let best = -1e9;
  for (let i = 0; i < 18; i++) {
    const place = mind.somewhere(fish, room);
    const path = sub(place, fish.position);
    if (len(path) < 0.16) continue;
    const score =
      (mind.rockAndHost.open(fish.position, place, room * 0.9) ? 2 : 0) +
      dot(unit(path), nose) * 1.1 +
      fish.side * path[0] * 1.6 -
      Math.abs(path[1]) * 1.2 +
      fish.random() * 0.5;
    if (score > best) {
      best = score;
      fish.place = place;
    }
  }
}

/** Hang still for a moment and look about. `count` is the yaw it holds. */
function pause(mind: Mind, fish: Fish) {
  if (fish.secondsLeft <= 0) {
    fish.secondsLeft = 99;
    fish.place = mind.free(fish, add(fish.position, fish.direction, fish.length * 0.7), roomFor(fish));
    fish.count = fish.yaw + fish.range(-0.6, 0.6);
  }
  fish.go(fish.place, 0.4, { face: fish.count + fish.wander(1, mind.time, 6) * 0.3 });
}

/** Hang in front of a patch, snout to the rock, several pecks, move on a little. */
function graze(mind: Mind, fish: Fish): void {
  const t = mind.time;
  if (fish.secondsLeft <= 0) {
    if (fish.phase <= 0) {
      fish.state = 'start';
      return roam(mind, fish);
    }
    if (!choosePatch(mind, fish)) {
      fish.phase = 0;
      fish.state = 'start';
      fish.secondsLeft = 0;
      return;
    }
    fish.secondsLeft = fish.range(4, 7.5);
    const rhythm = fish.range(0, TAU);
    fish.count = rhythm;
    fish.wanderPhases[2] = rhythm;
  }

  const { place, normal } = fish;
  const stand = add(place, normal, PECK_REACH * fish.length);
  const inPlace = dist(fish.position, stand) < 0.35 * fish.length;
  if (!inPlace && fish.secondsLeft < 3) fish.secondsLeft = 3;
  if (!inPlace && fish.phase < -6) {
    // cannot get there, however near it is: something is in the way
    fish.secondsLeft = 0;
    fish.phase = 0;
    fish.state = 'start';
    return;
  }
  // uneven pecks, with looks around in between
  const lookingAround = fish.wander(9, t, 3.4) < -0.45;
  const peck = lookingAround
    ? 0
    : Math.sin((t * TAU) / (0.95 + 0.2 * Math.sin(fish.count)) + fish.count + 1.5 * fish.wander(5, t, 4));
  if (inPlace && peck > 0.95 && fish.snapSeconds < -0.4) fish.snapSeconds = 0.15;
  const rockIsUpright = Math.hypot(normal[0], normal[2]) > 0.25;
  fish.go(stand, 0.7, {
    face: rockIsUpright ? yawOf([-normal[0], 0, -normal[2]]) : fish.yaw,
    facePitch: inPlace ? clamp(-Math.asin(normal[1]), -32 * RAD, 18 * RAD) : 0,
    lunge: inPlace && Math.abs(peck) > 0.35 ? peck * 0.42 : 0,
  });
}

/** Find a patch of rock to graze with room in front of it. Returns false if there is none. */
function choosePatch(mind: Mind, fish: Fish): boolean {
  const { room } = mind;
  const { solids } = mind.world;
  const field = mind.rockAndHost;
  let best = -1e9;
  for (let i = 0; i < 60; i++) {
    // a random point on a random ball, not on its underside
    const ball = solids[Math.floor(fish.random() * solids.length)];
    const angle = fish.random() * TAU;
    const up = fish.range(-0.25, 0.8);
    const level = Math.sqrt(1 - up * up);
    const normal: Vec3 = [Math.cos(angle) * level, up, Math.sin(angle) * level];
    const patch = add([ball[0], ball[1], ball[2]], normal, ball[3]);
    const stand = add(patch, normal, 0.55 * fish.length);
    const outOfReach =
      normal[2] < -0.6 ||
      stand[1] > room.below(0.1) ||
      stand[1] < SAND_DEPTH + 0.05 ||
      Math.abs(stand[0]) > room.side(0.1) ||
      stand[2] > -0.07 ||
      stand[2] < room.back(0.07);
    if (outOfReach) continue;
    // buried in another ball, or no room for the fish
    if (field.at(patch).distance < -0.001 || field.at(stand).distance < 0.42 * fish.length) continue;
    const score =
      -Math.max(dist(stand, fish.position), 0.06) * 3 +
      fish.random() * 0.5 +
      Math.abs(normal[0]) * 0.6 -
      Math.abs(normal[2]) * 0.5 +
      dot(unit(sub(patch, fish.position)), fish.direction) * 0.3;
    if (score > best) {
      best = score;
      fish.place = patch;
      fish.normal = normal;
    }
  }
  return best >= -1e8;
}

/** Clear distance it wants around its middle, in metres. */
function roomFor(fish: Fish) {
  return fish.body.girth * fish.length + fish.body.clear;
}
