// A day in the host coral. The first fish of a species leads; the others follow it on trips and
// shiver when they greet it.
import type { Vec3 } from '../../tank';
import type { Doing, Side } from '../activity';
import type { Fish } from '../fish';
import type { Mind } from '../mind';
import { RAD, TAU, add, dist, len, smooth, sub, unit, yawOf } from '../vec';

/** An ordinary day for a fish that lives in the host coral. */
export function stayHome(mind: Mind, fish: Fish) {
  const partner = partnerOf(fish);
  const hasNobodyToGreet = fish.activity.name === 'greet' && !partner;
  if (fish.secondsLeft <= 0 || hasNobodyToGreet) chooseActivity(mind, fish);
  const { activity } = fish;
  switch (activity.name) {
    case 'hover':
      hover(mind, fish, activity);
      break;
    case 'nestle':
      nestle(mind, fish, activity);
      break;
    case 'wiggle':
      wiggle(mind, fish, activity);
      break;
    case 'pass':
      fish.go(fish.place, 0.65);
      break;
    case 'trip':
      trip(mind, fish, activity);
      break;
    case 'greet':
      if (partner) greet(mind, fish, partner, activity);
  }
}

/** The leader's partner is the second of its species; everybody else's is the leader. */
const partnerOf = (fish: Fish): Fish | undefined => fish.mates[fish.rank === 0 ? 1 : 0];

const eitherSide = (fish: Fish): Side => (fish.random() < 0.5 ? -1 : 1);

// ------------------------------------------------------------ choosing

function chooseActivity(mind: Mind, fish: Fish) {
  const choice = fish.random();
  const joinsTrip = wantsToJoin(fish);
  const side = eitherSide(fish);
  if (joinsTrip) joinTrip(mind, fish);
  else if (choice < 0.33 || (choice >= 0.95 && !partnerOf(fish))) startHover(mind, fish, side);
  else if (choice < 0.58) startNestle(mind, fish, side);
  else if (choice < 0.7) startWiggle(mind, fish, side);
  else if (choice < 0.84) startPass(mind, fish);
  else if (choice < 0.95) startTrip(mind, fish);
  else fish.begin({ name: 'greet', side }, fish.range(2.5, 4));
}

/** Followers like to go along when their leader is on a trip, unless they just made one. */
const wantsToJoin = (fish: Fish) =>
  fish.rank > 0 &&
  fish.mates[0].activity.name === 'trip' &&
  fish.activity.name !== 'trip' &&
  fish.random() < 0.6;

function joinTrip(mind: Mind, fish: Fish) {
  const [leader] = fish.mates;
  const seconds = leader.secondsLeft + fish.range(0, 1.5);
  fish.place = mind.free(fish, add(leader.place, aLittleWay(fish, 0.05)));
  fish.begin({ name: 'trip', speed: fish.range(0.6, 0.95) }, seconds);
}

function startHover(mind: Mind, fish: Fish, side: Side) {
  const seconds = fish.range(5, 18);
  const { place, angle } = aboveHost(mind, fish);
  fish.place = place;
  fish.begin({ name: 'hover', angle, side }, seconds);
}

function startNestle(mind: Mind, fish: Fish, side: Side) {
  const seconds = fish.range(5, 15);
  fish.place = inCoral(mind, fish, 0.6);
  const yaw = fish.yaw + fish.range(-1, 1);
  fish.begin({ name: 'nestle', yaw, roll: fish.range(10, 24) * RAD * side }, seconds);
}

function startWiggle(mind: Mind, fish: Fish, side: Side) {
  const seconds = fish.range(3, 7);
  fish.place = inCoral(mind, fish, 0.7);
  const yaw = fish.yaw + fish.range(-0.7, 0.7);
  fish.begin({ name: 'wiggle', yaw, roll: fish.range(8, 18) * RAD * side }, seconds);
}

/** Straight across the coral to its far edge. */
function startPass(mind: Mind, fish: Fish) {
  const { host } = mind.world;
  const seconds = fish.range(2.2, 4.2);
  // the small extra gives a direction even to a fish right in the middle
  const across = unit([host.at[0] - fish.position[0] + 1e-4, 0, host.at[2] - fish.position[2]]);
  fish.place = mind.free(fish, [
    host.at[0] + across[0] * host.radius * 1.05,
    host.top + fish.range(0.002, 0.012),
    host.at[2] + across[2] * host.radius * 1.05,
  ]);
  fish.begin({ name: 'pass' }, seconds);
}

/** Out into open water, mostly on the side of the viewer. */
function startTrip(mind: Mind, fish: Fish) {
  const { host } = mind.world;
  const seconds = fish.range(3.5, 7.5);
  const angle = fish.random() * Math.PI * 1.3 - 0.15 * Math.PI;
  const distance = host.radius + fish.range(0.07, 0.22);
  fish.place = mind.free(fish, [
    host.at[0] + Math.cos(angle) * distance,
    host.top + fish.range(-0.01, 0.13),
    host.at[2] + Math.sin(angle) * distance * 0.7,
  ]);
  fish.begin({ name: 'trip', speed: fish.range(0.6, 1.05) }, seconds);
}

// ------------------------------------------------------------ doing

/** Hang above the coral, looking outwards and to one side. */
function hover(mind: Mind, fish: Fish, { angle, side }: Doing<'hover'>) {
  const outwards = Math.atan2(-Math.sin(angle) * 0.8, Math.cos(angle));
  fish.go(fish.place, 0.55, {
    face: outwards + side * 0.7 + fish.wander(1, mind.time, 7) * 0.7,
    facePitch: 5 * RAD,
  });
}

/** Lie among the tentacles. */
function nestle(mind: Mind, fish: Fish, { yaw, roll }: Doing<'nestle'>) {
  fish.cover = 1;
  fish.go(fish.place, 0.45, {
    face: yaw + fish.wander(2, mind.time, 9) * 0.5,
    roll,
    facePitch: 8 * RAD,
  });
}

/** Rub against the tentacles, on and off. */
function wiggle(mind: Mind, fish: Fish, { yaw, roll }: Doing<'wiggle'>) {
  const inPlace = dist(fish.position, fish.place) < 0.6 * fish.length;
  fish.cover = 1;
  fish.wiggle = inPlace ? smooth(-0.2, 0.3, Math.sin(mind.time * 2.1 + fish.wanderPhases[3])) : 0;
  fish.go(fish.place, 0.5, {
    face: yaw + fish.wander(2, mind.time, 5) * 0.4,
    roll,
    facePitch: 6 * RAD,
  });
}

/** Swim about in open water: having arrived, now and then on to a place nearby. */
function trip(mind: Mind, fish: Fish, { speed }: Doing<'trip'>) {
  const hasArrived = dist(fish.position, fish.place) < fish.length * 0.8;
  if (hasArrived && fish.secondsLeft > 1.2 && fish.random() < 0.06)
    fish.place = mind.free(fish, add(fish.place, aLittleWay(fish, 0.06)));
  fish.go(fish.place, speed);
}

/** Swim up beside the partner; one that is not the leader leans over and shivers. */
function greet(mind: Mind, fish: Fish, partner: Fish, { side }: Doing<'greet'>) {
  const toPartner = sub(partner.position, fish.position);
  const back = unit([-toPartner[0], -toPartner[1], -toPartner[2]]);
  fish.place = mind.free(fish, add(partner.position, back, 0.055));
  const isClose = len(toPartner) < 0.09;
  const givesWay = fish.rank > 0 && isClose;
  if (givesWay) fish.shiverWant = smooth(-0.1, 0.4, Math.sin(mind.time * 2.6));
  fish.go(fish.place, 0.6, {
    face: isClose ? yawOf(toPartner) + 0.9 * side : null,
    roll: givesWay ? 20 * RAD * side : 0,
  });
}

/** Night among the tentacles, changing place now and then. */
export function restInCoral(mind: Mind, fish: Fish) {
  const { yaw, roll } = fish.ongoing('sleep') ?? settle(mind, fish);
  fish.cover = 1;
  fish.go(fish.place, 0.35, { face: yaw, roll, facePitch: 4 * RAD });
}

/** Choose another place to sleep in the coral. */
function settle(mind: Mind, fish: Fish) {
  const seconds = fish.range(20, 60);
  const yaw = fish.range(0, TAU);
  const roll = eitherSide(fish) * 16 * RAD;
  fish.place = inCoral(mind, fish, 0.45);
  return fish.begin({ name: 'sleep', yaw, roll }, seconds);
}

// ------------------------------------------------------------ places

/**
 * A place just above the tentacles, mostly towards the viewer, and its angle round the coral. `height`
 * scales how far above.
 */
export function aboveHost(mind: Mind, fish: Fish, height = 1): { place: Vec3; angle: number } {
  const { host } = mind.world;
  const angle = fish.range(0.05, 0.95) * Math.PI + (fish.random() < 0.25 ? Math.PI : 0);
  const radius = host.radius * fish.range(0.35, 1.1);
  const place = mind.free(fish, [
    host.at[0] + Math.cos(angle) * radius,
    host.top + (0.008 + fish.range(0.004, 0.03)) * height + fish.length * 0.16,
    host.at[2] + Math.sin(angle) * radius * 0.9,
  ]);
  return { place, angle };
}

/** A place among the tentacle tips; `reach` is the share of the coral's radius to use. */
function inCoral(mind: Mind, fish: Fish, reach: number): Vec3 {
  const { host } = mind.world;
  const angle = fish.random() * TAU;
  const radius = host.radius * reach * Math.sqrt(fish.random());
  return mind.free(fish, [
    host.at[0] + Math.cos(angle) * radius,
    host.top - fish.range(0.006, 0.018),
    host.at[2] + Math.sin(angle) * radius + host.radius * 0.15,
  ]);
}

/** A random step of up to so many metres to each side, and 3 cm up or down. */
const aLittleWay = (fish: Fish, reach: number): Vec3 => [
  fish.range(-reach, reach),
  fish.range(-0.03, 0.03),
  fish.range(-reach, reach),
];
