// A day in a school: a loose group in midwater, facing the flow, everybody picking at something.
// Each species that lives this way has a school of its own.
import type { Vec3 } from '../../tank';
import type { Doing } from '../activity';
import { bestOf } from '../choose';
import { STEP } from '../clock';
import type { Fish } from '../fish';
import type { Mind } from '../mind';
import { TAU, add, clamp, dist, forward, len, mix, sub, yawOf } from '../vec';

/** The point that the group keeps around, and where it is heading. */
export interface School {
  /** The first of its fish, which lends its random numbers. All of them are its `mates`. */
  readonly leader: Fish;
  /** Centre now, centre it drifts to, and seconds until it chooses another. */
  centre: Vec3;
  goal: Vec3;
  secondsLeft: number;
  /** Middle of the open water that it stays in. */
  readonly home: Vec3;
  moving: boolean;
  /** 1 just after a fright, fading to 0; the group draws together. */
  alarm: number;
}

/**
 * The way a fish turns within its school. One that holds its place looks `angle` radians off the common
 * heading, and the other way round if `turn` is not 0; one that ambles starts its loop at `angle` and swims
 * it one way round (1) or the other (-1). It is kept overnight: a fish that wakes up holds its place with
 * the last one.
 */
export interface Bearing {
  angle: number;
  turn: -1 | 0 | 1;
}

/** Seconds for the alarm of the group to fade. */
const ALARM_SECONDS = 9;
/** Share of the usual spacing that is left when fully alarmed. */
const ALARMED_SPACING = 0.42;

// ------------------------------------------------------------ the group

/** A new school, resting at its home. */
export function formSchool(mind: Mind, leader: Fish): School {
  const home = findHome(mind);
  return { leader, centre: [...home], goal: [...home], secondsLeft: 20, home, moving: false, alarm: 0 };
}

// What counts when a school chooses its home, and later where to drift to. Each is for one metre.
const HOME_LIKES = { roomFromRock: 6, awayFromHost: 1.2, awayFromMiddle: -0.5 };
const GOAL_LIKES = { roomFromRock: 8, farFromHere: 1, awayFromHost: 0.4 };

/** Open midwater, away from the host coral. */
function findHome(mind: Mind): Vec3 {
  const { random, room, rockAndHost, world } = mind;
  const place = bestOf<Vec3>(
    400,
    () => [
      mix(-room.side(0.22), room.side(0.22), random()),
      mix(room.below(0.22), room.below(0.14), random()),
      mix(room.back(0.17), -0.17, random()),
    ],
    (place) =>
      rockAndHost.at(place).distance * HOME_LIKES.roomFromRock +
      Math.min(Math.abs(place[0] - world.host.at[0]), 0.4) * HOME_LIKES.awayFromHost +
      Math.abs(place[0]) * HOME_LIKES.awayFromMiddle,
  );
  return place ?? [0, room.below(0.2), -0.24];
}

/** Drift the school's centre; now and then it shifts to another part of its open water. */
export function moveSchool(mind: Mind, school: School) {
  school.alarm = Math.max(0, school.alarm - STEP / ALARM_SECONDS);
  school.secondsLeft -= STEP;
  if (school.secondsLeft < 0) {
    school.secondsLeft = school.leader.range(25, 60);
    school.goal = findGoal(mind, school);
  }
  const path = sub(school.goal, school.centre);
  const distance = len(path);
  school.moving = distance > 0.03;
  const speed = school.moving ? 0.05 : 0.02; // m/s
  if (distance > 1e-4) school.centre = add(school.centre, path, Math.min((speed * STEP) / distance, 1));
}

/** Somewhere else in its open water. */
function findGoal(mind: Mind, { leader, home, centre }: School): Vec3 {
  const { room, rockAndHost, world } = mind;
  const goal = bestOf<Vec3>(
    16,
    () => [
      clamp(home[0] + leader.range(-0.24, 0.24), -room.side(0.24), room.side(0.24)),
      leader.range(room.below(0.26), room.below(0.13)),
      leader.range(room.back(0.16), -0.16),
    ],
    (place) =>
      Math.min(rockAndHost.at(place).distance, 0.12) * GOAL_LIKES.roomFromRock +
      dist(place, centre) * GOAL_LIKES.farFromHere +
      dist(place, world.host.at) * GOAL_LIKES.awayFromHost,
  );
  return goal ?? home;
}

/** A place for a fish in its school, relative to the centre: the roomiest of nine random ones. */
export function findSlot(mind: Mind, fish: Fish, school: School): Vec3 {
  const slot = bestOf<Vec3>(
    9,
    () => {
      // a random point in a ball, flattened to the shape of the group
      const angle = fish.random() * TAU;
      const height = fish.random() * 2 - 1;
      const radius = Math.cbrt(fish.random());
      const level = Math.sqrt(1 - height * height);
      return [
        radius * level * Math.cos(angle) * 0.17,
        radius * height * 0.085,
        radius * level * Math.sin(angle) * 0.1,
      ];
    },
    (slot) => {
      const fromRock = mind.rockAndHost.at(add(school.centre, slot)).distance * 1.5;
      const fromOthers = fish.mates.filter((other) => other !== fish).map((other) => dist(other.slot, slot));
      return Math.min(0.2, fromRock, ...fromOthers);
    },
  );
  return slot ?? fish.slot;
}

// ------------------------------------------------------------ one fish

/** An ordinary day for a fish in a school. */
export function hang(mind: Mind, fish: Fish) {
  const { school } = fish;
  if (!school) throw new Error(`${fish.species.name}: a day in a school needs habits.home = 'school'.`);
  if (fish.secondsLeft <= 0) chooseActivity(mind, fish, school);
  const place = placeInSchool(mind, fish, school);
  const { activity } = fish;
  if (activity.name === 'pick') pick(fish, activity);
  else if (activity.name === 'dash') fish.go(place, 2.6, { urgency: 0.8 });
  else if (activity.name === 'amble') amble(mind, fish, place, activity);
  else hold(mind, fish, school, place);
}

/** Where a fish belongs just now: its slot, drawn in when the group is alarmed, and never quite still. */
function placeInSchool(mind: Mind, fish: Fish, { centre, alarm }: School): Vec3 {
  const { time } = mind;
  const { slot } = fish;
  const spacing = mix(1, ALARMED_SPACING, alarm);
  const place: Vec3 = [
    centre[0] + slot[0] * spacing + fish.wander(0, time, 11) * 0.012,
    centre[1] + slot[1] * spacing + fish.wander(1, time, 8) * 0.008,
    centre[2] + slot[2] * spacing + fish.wander(2, time, 13) * 0.012,
  ];
  return mind.free(fish, place, fish.radius + 0.015);
}

function chooseActivity(mind: Mind, fish: Fish, school: School) {
  const choice = fish.random();
  if (fish.random() < 0.3) fish.slot = findSlot(mind, fish, school);
  const isUnsettled = school.moving || school.alarm > 0.25;
  if (fish.activity.name === 'pick' || isUnsettled || choice < 0.42) startHold(fish);
  else if (choice < 0.8) startPick(mind, fish);
  else if (choice < 0.95) startAmble(fish);
  else {
    fish.begin({ name: 'dash' }, fish.range(0.7, 1.3));
    fish.slot = findSlot(mind, fish, school);
  }
}

function startHold(fish: Fish) {
  fish.begin({ name: 'hold' }, fish.range(1.2, 6.5));
  // a few look the other way
  fish.bearing = { angle: fish.range(-0.55, 0.55), turn: fish.random() < 0.12 ? 1 : 0 };
}

/** Notice a speck in the water, somewhere ahead. */
function startPick(mind: Mind, fish: Fish) {
  const seconds = fish.range(0.7, 1.7);
  const yaw = fish.yaw + fish.range(-1.1, 1.1);
  const pitch = fish.range(-0.5, 0.7);
  const distance = fish.length * fish.range(0.7, 1.9);
  fish.place = mind.free(fish, add(fish.position, forward(yaw, pitch), distance));
  fish.begin({ name: 'pick', speed: fish.range(1.3, 2.6), hasSnapped: false }, seconds);
}

function startAmble(fish: Fish) {
  const seconds = fish.range(3, 8);
  fish.bearing = { angle: fish.random() * TAU, turn: fish.random() < 0.5 ? -1 : 1 };
  fish.begin({ name: 'amble', size: fish.range(0.03, 0.06) }, seconds);
}

/** Dart at a speck in the water and snap. */
function pick(fish: Fish, activity: Doing<'pick'>) {
  const isThere = dist(fish.position, fish.place) < 0.45 * fish.length;
  if (isThere && !activity.hasSnapped) {
    activity.hasSnapped = true;
    fish.snapSeconds = 0.15;
    fish.secondsLeft = Math.min(fish.secondsLeft, 0.25);
  }
  if (activity.hasSnapped) fish.go(fish.place, 0.4);
  else fish.go(fish.place, activity.speed, { urgency: 0.7 });
}

/** Swim a small loop around the own place. */
function amble(mind: Mind, fish: Fish, place: Vec3, { size }: Doing<'amble'>) {
  const { angle: start, turn } = fish.bearing;
  const angle = start + turn * mind.time * 0.55;
  const point = mind.free(fish, [
    place[0] + Math.cos(angle) * size * 1.6,
    place[1] + Math.sin(angle * 0.7) * 0.015,
    place[2] + Math.sin(angle) * size,
  ]);
  fish.go(point, 0.6, { through: true });
}

/** Keep the own place, facing the way the group does. */
function hold(mind: Mind, fish: Fish, school: School, place: Vec3) {
  const { time } = mind;
  const { angle, turn } = fish.bearing;
  // upstream is -x
  const heading = school.moving ? yawOf(sub(school.goal, school.centre)) : Math.PI + turn * Math.PI;
  const speed = school.alarm > 0.3 ? 2.4 : clamp(0.55 + dist(fish.position, place) * 7, 0.55, 1.7);
  fish.go(place, speed, {
    urgency: school.alarm > 0.5 ? 1 : 0,
    face:
      heading +
      angle * (1 - school.alarm * 0.7) +
      0.18 * Math.sin(time * 0.35 + school.home[0]) +
      fish.wander(6, time, 7) * 0.22,
  });
}
