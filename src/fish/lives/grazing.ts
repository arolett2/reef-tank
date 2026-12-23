// A day of grazing: laps of the tank, stops to pick at the rock. An activity here has parts, such as the
// way to one more place or the pecks at one patch. `secondsLeft` on the fish is the time for the present
// part, and the one in its GrazingMemory that for the whole activity.
import { SAND_DEPTH, type Vec3 } from '../../tank';
import type { Side } from '../activity';
import { bestOf } from '../choose';
import { THINK_STEP } from '../clock';
import type { Fish } from '../fish';
import type { Mind } from '../mind';
import { RAD, TAU, add, clamp, dist, dot, len, sub, unit, yawOf } from '../vec';

/** What a grazing fish keeps in mind from one activity to the next, also over a meal, a fright or a night. */
export interface GrazingMemory {
  /** Seconds left of the whole activity. One that was interrupted leaves the rest of its time. */
  secondsLeft: number;
  /** Which way along the tank it is going: 1 is +x. */
  way: Side;
  /** The direction out of the rock at the patch it grazed last. */
  normal: Vec3;
  /** An angle, new at every patch, that sets the rhythm of its pecks. */
  rhythm: number;
}

/** Distance from the middle of the fish to the rock it pecks at, in body lengths. */
const PECK_REACH = 0.56;

/** An ordinary day for a fish that grazes. */
export function roam(mind: Mind, fish: Fish) {
  const { grazing } = fish;
  grazing.secondsLeft -= THINK_STEP;
  // it does not leave a patch before it is done there
  const isAtPatch = fish.ongoing('graze') !== null;
  if (grazing.secondsLeft <= 0 && !isAtPatch) chooseActivity(mind, fish);

  const { name } = fish.activity;
  if (name === 'cruise') cruise(mind, fish);
  // After a meal, a fright or a night it has no activity yet, but perhaps some time left of the last one.
  // It spends that at the rock, or without rock hangs still.
  else if (name === 'pause' || !mind.world.solids.length) pause(mind, fish);
  else graze(mind, fish);
}

/** Only the time for the whole is set here: with none left for its first part, each activity begins at once. */
function chooseActivity(mind: Mind, fish: Fish) {
  const { grazing } = fish;
  const choice = fish.random();
  if (choice < 0.52 || !mind.world.solids.length) {
    grazing.secondsLeft = fish.range(14, 32);
    fish.begin({ name: 'cruise' }, 0);
  } else if (choice < 0.84) {
    grazing.secondsLeft = fish.range(8, 20);
    fish.begin({ name: 'graze' }, 0);
  } else {
    grazing.secondsLeft = fish.range(2.5, 6);
    fish.begin({ name: 'pause', yaw: fish.yaw }, 0);
  }
}

// ------------------------------------------------------------ laps

/** Swim from one open place to the next. */
function cruise(mind: Mind, fish: Fish) {
  const { grazing } = fish;
  const hasArrived = dist(fish.position, fish.place) < 0.75 * fish.length;
  if (hasArrived || fish.secondsLeft <= 0) {
    fish.secondsLeft = 9;
    // well over on one side: time to go back
    const [x] = fish.position;
    if (Math.abs(x) > mind.world.size.width / 4) grazing.way = x > 0 ? -1 : 1;
    fish.place = findWaypoint(mind, fish) ?? fish.place;
  }
  const speed = fish.species.body.cruise * (1 + 0.45 * fish.wander(8, mind.time, 17));
  fish.go(fish.place, speed, { through: true });
}

// What counts when it chooses where to swim next.
const CLEAR_WAY = 2;
const STRAIGHT_AHEAD = 1.1;
/** For each metre along the tank in the way it is going, and for each metre up or down. */
const ONWARD = 1.6;
const CHANGE_OF_HEIGHT = -1.2;
/** A random liking, for places and for patches. */
const TASTE = 0.5;

/** An open place with a clear way to it: rather ahead, along the tank, at about the same height. */
function findWaypoint(mind: Mind, fish: Fish): Vec3 | null {
  const room = roomFor(fish);
  const nose = fish.direction;
  return bestOf(
    18,
    () => {
      const place = mind.somewhere(fish, room);
      return dist(place, fish.position) < 0.16 ? null : place;
    },
    (place) => {
      const path = sub(place, fish.position);
      return (
        (mind.rockAndHosts.open(fish.position, place, room * 0.9) ? CLEAR_WAY : 0) +
        dot(unit(path), nose) * STRAIGHT_AHEAD +
        fish.grazing.way * path[0] * ONWARD +
        Math.abs(path[1]) * CHANGE_OF_HEIGHT +
        fish.random() * TASTE
      );
    },
  );
}

// ------------------------------------------------------------ pauses

/** Hang still for a moment and look about. */
function pause(mind: Mind, fish: Fish) {
  const { yaw } = fish.ongoing('pause') ?? stop(mind, fish);
  fish.go(fish.place, 0.4, { face: yaw + fish.wander(1, mind.time, 6) * 0.3 });
}

/** Come to rest a little further on. */
function stop(mind: Mind, fish: Fish) {
  const ahead = add(fish.position, fish.direction, fish.length * 0.7);
  fish.place = mind.free(fish, ahead, roomFor(fish));
  return fish.begin({ name: 'pause', yaw: fish.yaw + fish.range(-0.6, 0.6) }, 99);
}

// ------------------------------------------------------------ at the rock

/** Hang in front of a patch, snout to the rock, several pecks, move on a little. */
function graze(mind: Mind, fish: Fish) {
  const { grazing } = fish;
  if (fish.secondsLeft <= 0 && !startPatch(mind, fish)) {
    leaveRock(fish);
    return;
  }
  const { normal } = grazing;
  const stand = add(fish.place, normal, PECK_REACH * fish.length);
  const inPlace = dist(fish.position, stand) < 0.35 * fish.length;
  if (!inPlace && fish.secondsLeft < 3) fish.secondsLeft = 3;
  if (!inPlace && grazing.secondsLeft < -6) {
    // cannot get there, however near it is: something is in the way
    leaveRock(fish);
    return;
  }
  const peck = pecking(mind.time, fish);
  if (inPlace && peck > 0.95 && fish.snapSeconds < -0.4) fish.snapSeconds = 0.15;
  const rockIsUpright = Math.hypot(normal[0], normal[2]) > 0.25;
  fish.go(stand, 0.7, {
    face: rockIsUpright ? yawOf([-normal[0], 0, -normal[2]]) : fish.yaw,
    facePitch: inPlace ? clamp(-Math.asin(normal[1]), -32 * RAD, 18 * RAD) : 0,
    lunge: inPlace && Math.abs(peck) > 0.35 ? peck * 0.42 : 0,
  });
}

function leaveRock(fish: Fish) {
  fish.grazing.secondsLeft = 0;
  fish.begin({ name: 'start' }, 0);
}

/** Uneven pecks from -1, back, to 1, at the rock; 0 while it looks around in between. */
function pecking(time: number, fish: Fish): number {
  const isLookingAround = fish.wander(9, time, 3.4) < -0.45;
  if (isLookingAround) return 0;
  const { rhythm } = fish.grazing;
  const seconds = 0.95 + 0.2 * Math.sin(rhythm);
  return Math.sin((time * TAU) / seconds + rhythm + 1.5 * fish.wander(5, time, 4));
}

/** Choose a patch to graze. Returns false if there is none. */
function startPatch(mind: Mind, fish: Fish): boolean {
  const patch = findPatch(mind, fish);
  if (!patch) return false;
  fish.place = patch.at;
  fish.secondsLeft = fish.range(4, 7.5);
  fish.grazing.normal = patch.normal;
  fish.grazing.rhythm = fish.range(0, TAU);
  return true;
}

/** A place on the rock, and the direction out of it. */
interface Patch {
  at: Vec3;
  normal: Vec3;
}

// What counts when it chooses a patch.
/** For each metre of the way there. */
const FAR_AWAY = -3;
/** Rock faces to the left and right show the fish from the side, those to the front or back do not. */
const FACES_SIDEWAYS = 0.6;
const FACES_VIEWER = -0.5;
const AHEAD = 0.3;

/** A patch of rock with room in front of it. */
function findPatch(mind: Mind, fish: Fish): Patch | null {
  const { room, rockAndHosts } = mind;
  const standAt = ({ at, normal }: Patch) => add(at, normal, 0.55 * fish.length);
  const isInReach = ([x, y, z]: Vec3) =>
    y <= room.below(0.1) &&
    y >= SAND_DEPTH + 0.05 &&
    Math.abs(x) <= room.side(0.1) &&
    z <= -0.07 &&
    z >= room.back(0.07);
  return bestOf(
    60,
    () => {
      const patch = somewhereOnRock(mind, fish);
      const stand = standAt(patch);
      const facesBack = patch.normal[2] < -0.6;
      if (facesBack || !isInReach(stand)) return null;
      const isBuried = rockAndHosts.at(patch.at).distance < -0.001;
      const isTight = rockAndHosts.at(stand).distance < 0.42 * fish.length;
      return isBuried || isTight ? null : patch;
    },
    (patch) =>
      Math.max(dist(standAt(patch), fish.position), 0.06) * FAR_AWAY +
      fish.random() * TASTE +
      Math.abs(patch.normal[0]) * FACES_SIDEWAYS +
      Math.abs(patch.normal[2]) * FACES_VIEWER +
      dot(unit(sub(patch.at, fish.position)), fish.direction) * AHEAD,
  );
}

/** A random point on a random ball, not on its underside. */
function somewhereOnRock(mind: Mind, fish: Fish): Patch {
  const { solids } = mind.world;
  const [x, y, z, radius] = solids[Math.floor(fish.random() * solids.length)];
  const angle = fish.random() * TAU;
  const up = fish.range(-0.25, 0.8);
  const level = Math.sqrt(1 - up * up);
  const normal: Vec3 = [Math.cos(angle) * level, up, Math.sin(angle) * level];
  return { at: add([x, y, z], normal, radius), normal };
}

/** Clear distance it wants around its middle, in metres. */
const roomFor = (fish: Fish) => fish.radius + fish.species.body.clear;
