// Food: how flakes fall into the tank and drift, and how a fish hunts them.
import { SAND_DEPTH, type Vec3 } from '../tank';
import type { Doing } from './activity';
import { STEP, THINK_STEP } from './clock';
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
  /** The fish that is after it, and until when that holds. */
  claimedBy: Fish | null;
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
    claimedBy: null,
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

type Meal = Doing<'feed'>;

/**
 * Pick one flake, dash, brake, snap, choose again; lose interest when full or when nothing is left.
 * Returns false once it has lost interest.
 */
export function eat(mind: Mind, fish: Fish): boolean {
  const meal = fish.activity.name === 'feed' ? fish.activity : startMeal(fish);
  const adrift = mind.flakes.filter(isAdrift);
  const isFoodAbout = adrift.length > 0 || mind.dropping.length > 0;
  const hasSearchedInVain = !isFoodAbout && meal.searchSeconds > 1.5;
  if (fish.hunger <= 0 || hasSearchedInVain || mind.time - mind.fedAt > INTEREST_SECONDS) {
    endMeal(fish, meal);
    return false;
  }
  if (!isFoodAbout) meal.searchSeconds += THINK_STEP;
  if (meal.chewSeconds > 0) {
    // chewing, moving off with it
    meal.chewSeconds -= THINK_STEP;
    fish.go(fish.place, fish.species.body.chewing, { urgency: 0.4 });
    return true;
  }
  hunt(mind, fish, meal, adrift);
  return true;
}

function startMeal(fish: Fish): Meal {
  fish.bites = 0;
  return fish.begin({ name: 'feed', target: null, chewSeconds: 0, searchSeconds: 0 }, 0);
}

/** Lose interest. A fish that grazes first turns to the rock, for as long as it searched here in vain. */
function endMeal(fish: Fish, { searchSeconds }: Meal) {
  fish.noticesFoodAt = null;
  fish.grazing.secondsLeft = searchSeconds;
  fish.begin({ name: 'start' }, 0);
}

/** Snap up the flake it is after if that is within reach, or else go for it, or for another. */
function hunt(mind: Mind, fish: Fish, meal: Meal, adrift: Flake[]) {
  const mouth = add(fish.position, fish.direction, MOUTH * fish.length);
  const held = claimedFlake(fish, meal);
  if (held && dist(mouth, held.position) < 0.1 * fish.length + 0.004) {
    snap(mind, fish, meal, held);
    return;
  }
  const isTooSlow = held && mind.time > held.claimedUntil;
  if (isTooSlow) held.claimedBy = null;
  const flake = held && !isTooSlow ? held : claimAnother(mind, fish, meal, mouth);
  if (flake) dash(fish, mouth, flake);
  else waitForFood(mind, fish, adrift);
}

/** The flake this fish is after, if it is still there to be had. */
function claimedFlake(fish: Fish, { target }: Meal): Flake | null {
  return target && isAdrift(target) && target.claimedBy === fish ? target : null;
}

/** Go after another flake, and keep the others off it for a while. */
function claimAnother(mind: Mind, fish: Fish, meal: Meal, mouth: Vec3): Flake | null {
  const flake = chooseFlake(mind, fish, mouth);
  meal.target = flake;
  if (!flake) return null;
  const speed = fish.species.body.hurry * fish.length * 0.6;
  flake.claimedBy = fish;
  flake.claimedUntil = mind.time + 1 + dist(fish.position, flake.position) / speed;
  return flake;
}

/** Eat the flake and move off, or carry it home. */
function snap(mind: Mind, fish: Fish, meal: Meal, flake: Flake) {
  flake.alive = false;
  fish.snapSeconds = 0.15;
  fish.hunger--;
  fish.bites++;
  meal.target = null;
  meal.chewSeconds = fish.range(0.25, 0.9);
  const onward = add(fish.position, fish.direction, fish.length * 0.8);
  const aside: Vec3 = [fish.range(-0.05, 0.05), fish.range(-0.05, 0.0), fish.range(-0.05, 0.05)];
  fish.place = mind.free(fish, add(onward, aside));
  const { carriesHome } = fish.species.habits;
  if (fish.livesInCoral && carriesHome && fish.random() < carriesHome) {
    fish.place = aboveHost(mind, fish, 0.4).place;
    meal.chewSeconds = fish.range(1.5, 3);
  }
}

/** The best flake nobody else is after: near, and rather ahead than behind. */
function chooseFlake(mind: Mind, fish: Fish, mouth: Vec3): Flake | null {
  const nose = fish.direction;
  const { surfaceShy } = fish.species.habits;
  /** Above this height it would rather not go. */
  const ceiling = surfaceShy ? mind.room.below(surfaceShy) : Infinity;
  let chosen: Flake | null = null;
  let lowest = Infinity;
  for (const [i, flake] of mind.flakes.entries()) {
    const isOthers = flake.claimedBy !== null && flake.claimedBy !== fish && mind.time < flake.claimedUntil;
    if (!isAdrift(flake) || isOthers) continue;
    const path = sub(flake.position, mouth);
    const distance = len(path);
    const cost =
      distance * (1.5 - (0.6 * dot(nose, path)) / (distance || 1)) +
      Math.max(0, flake.position[1] - ceiling) +
      // a small fixed taste of its own, so that not all fish pick the same one
      0.03 * Math.abs(Math.sin(i * 12.9 + fish.id * 7));
    if (cost < lowest) {
      lowest = cost;
      chosen = flake;
    }
  }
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
  fish.go(mind.free(fish, place), fish.species.body.cruise * 1.3, { urgency: 0.6 });
}

/** Swim at where the flake will be, slowing down close by if it is off to one side. */
function dash(fish: Fish, mouth: Vec3, flake: Flake) {
  const distance = dist(mouth, flake.position);
  const direction = unit(sub(flake.position, fish.position));
  const leadSeconds = Math.min(distance / (fish.species.body.hurry * fish.length), 0.8);
  // stop short, so that the mouth and not the middle of the fish meets the flake
  const aim = add(add(flake.position, flake.velocity, leadSeconds), direction, -0.3 * fish.length);
  const offAngle = Math.acos(clamp(dot(direction, fish.direction), -1, 1));
  const slowdown = distance < fish.length ? mix(0.75, 0.3, smooth(0.3, 1.2, offAngle)) : 1;
  fish.go(aim, fish.species.body.dash * slowdown, { urgency: 1, through: true });
}
