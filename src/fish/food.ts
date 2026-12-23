// Food: how flakes fall into the tank and drift, and how a fish hunts them.
import { SAND_DEPTH, type Vec3 } from '../tank';
import { STEP } from './clock';
import type { Fish } from './fish';
import { aboveHost } from './lives/coral';
import type { Mind } from './mind';
import { TAU, add, clamp, dist, dot, follow, len, mix, smooth, sub, unit } from './vec';
import { water } from './water';

/** Most flakes that can be in the tank at once. */
export const MAX_FLAKES = 128;
/** Seconds that a settled flake stays before it is gone. */
export const SETTLED_SECONDS = 14;
/** Seconds after feeding at which every fish loses interest. */
const INTEREST_SECONDS = 75;
/** Distance from the middle of a fish to its mouth, in body lengths. */
const MOUTH = 0.46;

export interface Flake {
  /** Position and velocity. */
  position: Vec3;
  velocity: Vec3;
  /** Random 0..99; sets how it tumbles, floats and sinks. */
  spin: number;
  size: number;
  /** Seconds since it hit the water. */
  age: number;
  /** Id of the fish that is after it (-1 for none), and until when that holds. */
  claimed: number;
  claimedUntil: number;
  alive: boolean;
  /** Seconds since it came to rest; 0 while it is still adrift. */
  settled: number;
}

/** One pinch of food being sprinkled: where, flakes left, and when the next one falls. */
export interface Pinch {
  x: number;
  z: number;
  flakesLeft: number;
  nextAt: number;
}

const isAdrift = (flake: Flake) => flake.alive && !flake.settled;

// ------------------------------------------------------------ flakes

export function moveFood(mind: Mind) {
  for (const pinch of mind.dropping)
    while (pinch.flakesLeft > 0 && mind.time >= pinch.nextAt) dropFlake(mind, pinch);
  mind.dropping = mind.dropping.filter((pinch) => pinch.flakesLeft > 0);
  for (const flake of mind.flakes) if (flake.alive) drift(mind, flake);
}

function dropFlake(mind: Mind, pinch: Pinch) {
  const { random, room, flakes } = mind;
  const angle = random() * TAU;
  const radius = 0.075 * Math.sqrt(random());
  pinch.flakesLeft--;
  pinch.nextAt += 0.03 + 0.17 * random();
  const flake: Flake = {
    position: [
      clamp(pinch.x + Math.cos(angle) * radius, -room.side(0.07), room.side(0.07)),
      mind.world.size.water - 0.003,
      clamp(pinch.z + Math.sin(angle) * radius * 0.8, room.back(0.05), -0.05),
    ],
    velocity: [0, 0, 0],
    spin: random() * 99,
    size: 0.6 + 0.8 * random() ** 2,
    age: 0,
    claimed: -1,
    claimedUntil: 0,
    alive: true,
    settled: 0,
  };
  const unused = flakes.findIndex((other) => !other.alive);
  if (unused >= 0) flakes[unused] = flake;
  else if (flakes.length < MAX_FLAKES) flakes.push(flake);
}

/** One step of a flake: it floats for a while, then sinks, tumbling, until it lands. */
function drift(mind: Mind, flake: Flake) {
  flake.age += STEP;
  if (flake.settled > 0) {
    flake.settled += STEP;
    if (flake.settled > SETTLED_SECONDS) flake.alive = false;
    return;
  }
  const flow = water(flake.position, mind.time + mind.waterLead);
  const floatSeconds = 0.6 + (flake.spin % 1) * 3.5;
  const floating = flake.age < floatSeconds;
  const sinkSpeed = floating
    ? 0
    : (0.013 + 0.012 * ((flake.spin * 7) % 1)) * smooth(floatSeconds, floatSeconds + 1, flake.age);
  const tumble = mind.time * 3.1 + flake.spin;
  const wish: Vec3 = [
    flow[0] * 0.45 + Math.sin(tumble) * 0.01,
    (floating ? 0 : flow[1] * 0.4) - sinkSpeed * (1 + 0.5 * Math.sin(tumble * 2)),
    flow[2] * 0.45 + Math.cos(tumble * 0.83) * 0.01,
  ];
  for (let i = 0; i < 3; i++) {
    flake.velocity[i] = follow(flake.velocity[i], wish[i], STEP, 0.2);
    flake.position[i] += flake.velocity[i] * STEP;
  }
  const { room } = mind;
  flake.position[0] = clamp(flake.position[0], -room.side(0.04), room.side(0.04));
  flake.position[2] = clamp(flake.position[2], room.back(0.03), -0.03);
  if (flake.position[1] < SAND_DEPTH + 0.002 || mind.rock.at(flake.position).distance < 0.002)
    flake.settled = STEP;
}

// ------------------------------------------------------------ eating

/**
 * Pick one flake, dash, brake, snap, choose again; lose interest when full or when nothing is left.
 * Returns false once it has lost interest. While feeding, `count` is the time left to chew and
 * `phase` the time spent with no food in sight.
 */
export function eat(mind: Mind, fish: Fish, dt: number): boolean {
  if (fish.state !== 'feed') {
    fish.state = 'feed';
    fish.food = -1;
    fish.secondsLeft = 0;
    fish.bites = 0;
    fish.count = 0;
    fish.phase = 0;
  }
  const adrift = mind.flakes.filter(isAdrift);
  const anyFood = adrift.length > 0 || mind.dropping.length > 0;
  if (fish.hunger <= 0 || (!anyFood && fish.phase > 1.5) || mind.time - mind.fedAt > INTEREST_SECONDS) {
    fish.noticesFoodAt = -1;
    fish.state = 'start';
    fish.secondsLeft = 0;
    fish.food = -1;
    return false;
  }
  if (!anyFood) fish.phase += dt;
  if (fish.count > 0) {
    // chewing, moving off with it
    fish.count -= dt;
    fish.go(fish.place, fish.body.chewing, { urgency: 0.4 });
    return true;
  }

  const mouth = add(fish.position, fish.direction, MOUTH * fish.length);
  let target = claimedFlake(mind, fish);
  if (target && dist(mouth, target.position) < 0.1 * fish.length + 0.004) {
    snap(mind, fish, target);
    return true;
  }
  if (target && mind.time > target.claimedUntil) {
    target.claimed = -1;
    target = undefined;
    fish.food = -1;
  }
  if (!target) {
    target = chooseFlake(mind, fish, mouth);
    if (!target) {
      waitForFood(mind, fish, adrift);
      return true;
    }
    target.claimed = fish.id;
    target.claimedUntil =
      mind.time + 1 + dist(fish.position, target.position) / (fish.body.hurry * fish.length * 0.6);
  }
  dash(fish, mouth, target);
  return true;
}

/** The flake this fish is after, if it is still there to be had. */
function claimedFlake(mind: Mind, fish: Fish): Flake | undefined {
  const flake: Flake | undefined = mind.flakes[fish.food];
  return flake && isAdrift(flake) && flake.claimed === fish.id ? flake : undefined;
}

/** Eat the flake and move off, or carry it home. */
function snap(mind: Mind, fish: Fish, flake: Flake) {
  flake.alive = false;
  fish.snapSeconds = 0.15;
  fish.hunger--;
  fish.bites++;
  fish.food = -1;
  fish.count = fish.range(0.25, 0.9);
  const onward = add(fish.position, fish.direction, fish.length * 0.8);
  fish.place = mind.free(
    fish,
    add(onward, [fish.range(-0.05, 0.05), fish.range(-0.05, 0.0), fish.range(-0.05, 0.05)]),
  );
  const { carriesHome } = fish.species.habits;
  if (fish.livesInCoral && carriesHome && fish.random() < carriesHome) {
    fish.place = aboveHost(mind, fish, 0.4);
    fish.count = fish.range(1.5, 3);
  }
}

/** The best flake nobody else is after: near, and rather ahead than behind. */
function chooseFlake(mind: Mind, fish: Fish, mouth: Vec3): Flake | undefined {
  const nose = fish.direction;
  const { surfaceShy } = fish.species.habits;
  /** Above this height it would rather not go. */
  const ceiling = surfaceShy ? mind.room.below(surfaceShy) : Infinity;
  let chosen: Flake | undefined;
  let lowest = 1e9;
  mind.flakes.forEach((flake, i) => {
    const taken = flake.claimed >= 0 && flake.claimed !== fish.id && mind.time < flake.claimedUntil;
    if (!isAdrift(flake) || taken) return;
    const path = sub(flake.position, mouth);
    const distance = len(path);
    const cost =
      distance * (1.5 - (0.6 * dot(nose, path)) / (distance || 1)) +
      Math.max(0, flake.position[1] - ceiling) +
      // a small fixed taste of its own, so that not all fish pick the same one
      0.03 * Math.abs(Math.sin(i * 12.9 + fish.id * 7));
    if (cost < lowest) {
      lowest = cost;
      fish.food = i;
      chosen = flake;
    }
  });
  return chosen;
}

/** Nothing to go for just now: hang about near the middle of the food. */
function waitForFood(mind: Mind, fish: Fish, adrift: Flake[]) {
  let middle = fish.position;
  if (adrift.length) {
    const sum = adrift.reduce((total, flake) => add(total, flake.position), [0, 0, 0] as Vec3);
    middle = add([0, 0, 0], sum, 1 / adrift.length);
  } else if (mind.dropping.length) middle = [mind.dropping[0].x, mind.room.below(0.05), mind.dropping[0].z];
  const angle = fish.wanderPhases[0];
  const place = add(middle, [Math.cos(angle) * 0.06, -0.05, Math.sin(angle) * 0.06]);
  fish.go(mind.free(fish, place), fish.body.cruise * 1.3, { urgency: 0.6 });
}

/** Swim at where the flake will be, slowing down close by if it is off to one side. */
function dash(fish: Fish, mouth: Vec3, flake: Flake) {
  const distance = dist(mouth, flake.position);
  const direction = unit(sub(flake.position, fish.position));
  const leadSeconds = Math.min(distance / (fish.body.hurry * fish.length), 0.8);
  // stop short, so that the mouth and not the middle of the fish meets the flake
  const aim = add(add(flake.position, flake.velocity, leadSeconds), direction, -0.3 * fish.length);
  const offAngle = Math.acos(clamp(dot(direction, fish.direction), -1, 1));
  const slowdown = distance < fish.length ? mix(0.75, 0.3, smooth(0.3, 1.2, offAngle)) : 1;
  fish.go(aim, fish.body.dash * slowdown, { urgency: 1, through: true });
}
