// A day in a school: a loose group in midwater, facing the flow, everybody picking at something.
// Each species that lives this way has a school of its own.
import type { Vec3 } from '../../tank';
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

/** Open midwater, away from the host coral. */
function findHome(mind: Mind): Vec3 {
  const { random, room } = mind;
  let best = -1e9;
  let home: Vec3 = [0, room.below(0.2), -0.24];
  for (let i = 0; i < 400; i++) {
    const point: Vec3 = [
      mix(-room.side(0.22), room.side(0.22), random()),
      mix(room.below(0.22), room.below(0.14), random()),
      mix(room.back(0.17), -0.17, random()),
    ];
    const score =
      Math.min(mind.rockAndHost.at(point).distance, 0.13) * 6 +
      Math.min(Math.abs(point[0] - mind.world.host.at[0]), 0.4) * 1.2 -
      Math.abs(point[0]) * 0.5;
    if (score > best) {
      best = score;
      home = point;
    }
  }
  return home;
}

/** Drift the school's centre; now and then it shifts to another part of its open water. */
export function moveSchool(mind: Mind, school: School) {
  school.alarm = Math.max(0, school.alarm - STEP / ALARM_SECONDS);
  school.secondsLeft -= STEP;
  if (school.secondsLeft < 0) chooseGoal(mind, school);
  const path = sub(school.goal, school.centre);
  const distance = len(path);
  school.moving = distance > 0.03;
  const speed = school.moving ? 0.05 : 0.02; // m/s
  if (distance > 1e-4) school.centre = add(school.centre, path, Math.min((speed * STEP) / distance, 1));
}

function chooseGoal(mind: Mind, school: School) {
  const { room } = mind;
  const { leader } = school;
  school.secondsLeft = leader.range(25, 60);
  let best = -1e9;
  for (let i = 0; i < 16; i++) {
    const place: Vec3 = [
      clamp(school.home[0] + leader.range(-0.24, 0.24), -room.side(0.24), room.side(0.24)),
      leader.range(room.below(0.26), room.below(0.13)),
      leader.range(room.back(0.16), -0.16),
    ];
    const score =
      Math.min(mind.rockAndHost.at(place).distance, 0.12) * 8 +
      dist(place, school.centre) +
      dist(place, mind.world.host.at) * 0.4;
    if (score > best) {
      best = score;
      school.goal = place;
    }
  }
}

/** Give a fish a new place in its school: the roomiest of nine random ones. */
export function newSlot(mind: Mind, fish: Fish, school: School) {
  let roomiest = -1;
  for (let i = 0; i < 9; i++) {
    // a random point in a ball, flattened to the shape of the group
    const angle = fish.random() * TAU;
    const height = fish.random() * 2 - 1;
    const radius = Math.cbrt(fish.random());
    const level = Math.sqrt(1 - height * height);
    const slot: Vec3 = [
      radius * level * Math.cos(angle) * 0.17,
      radius * height * 0.085,
      radius * level * Math.sin(angle) * 0.1,
    ];
    let room = 0.2;
    for (const other of fish.mates) if (other !== fish) room = Math.min(room, dist(other.slot, slot));
    room = Math.min(room, mind.rockAndHost.at(add(school.centre, slot)).distance * 1.5);
    if (room > roomiest) {
      roomiest = room;
      fish.slot = slot;
    }
  }
}

// ------------------------------------------------------------ one fish

/** An ordinary day for a fish in a school. */
export function hang(mind: Mind, fish: Fish) {
  const { school } = fish;
  if (!school) throw new Error(`${fish.species.name}: a day in a school needs habits.home = 'school'.`);
  const t = mind.time;
  if (fish.secondsLeft <= 0) chooseActivity(mind, fish, school);
  const spacing = mix(1, ALARMED_SPACING, school.alarm);
  const home = mind.free(
    fish,
    [
      school.centre[0] + fish.slot[0] * spacing + fish.wander(0, t, 11) * 0.012,
      school.centre[1] + fish.slot[1] * spacing + fish.wander(1, t, 8) * 0.008,
      school.centre[2] + fish.slot[2] * spacing + fish.wander(2, t, 13) * 0.012,
    ],
    fish.body.girth * fish.length + 0.015,
  );
  if (fish.state === 'pick') pick(fish);
  else if (fish.state === 'dash') fish.go(home, 2.6, { urgency: 0.8 });
  else if (fish.state === 'amble') amble(mind, fish, home);
  else hold(mind, fish, school, home);
}

function chooseActivity(mind: Mind, fish: Fish, school: School) {
  const choice = fish.random();
  if (fish.random() < 0.3) newSlot(mind, fish, school);
  const unsettled = school.moving || school.alarm > 0.25;
  if (fish.state === 'pick' || unsettled || choice < 0.42) {
    // phase: angle off the common heading; side: 1 for the few that face the other way
    fish.state = 'hold';
    fish.secondsLeft = fish.range(1.2, 6.5);
    fish.phase = fish.range(-0.55, 0.55);
    fish.side = fish.random() < 0.12 ? 1 : 0;
  } else if (choice < 0.8) {
    // spot: the speck to snap at; count: speed towards it, 0 once it has snapped
    fish.state = 'pick';
    fish.secondsLeft = fish.range(0.7, 1.7);
    const yaw = fish.yaw + fish.range(-1.1, 1.1);
    const pitch = fish.range(-0.5, 0.7);
    fish.place = mind.free(fish, add(fish.position, forward(yaw, pitch), fish.length * fish.range(0.7, 1.9)));
    fish.count = fish.range(1.3, 2.6);
  } else if (choice < 0.95) {
    // phase: angle at the start of the loop; side: which way round; count: size of the loop
    fish.state = 'amble';
    fish.secondsLeft = fish.range(3, 8);
    fish.phase = fish.random() * TAU;
    fish.side = fish.random() < 0.5 ? -1 : 1;
    fish.count = fish.range(0.03, 0.06);
  } else {
    fish.state = 'dash';
    fish.secondsLeft = fish.range(0.7, 1.3);
    newSlot(mind, fish, school);
  }
}

/** Dart at a speck in the water and snap. */
function pick(fish: Fish) {
  if (dist(fish.position, fish.place) < 0.45 * fish.length && fish.count > 0) {
    fish.count = 0;
    fish.snapSeconds = 0.15;
    fish.secondsLeft = Math.min(fish.secondsLeft, 0.25);
  }
  fish.go(fish.place, fish.count || 0.4, { urgency: fish.count ? 0.7 : 0 });
}

/** Swim a small loop around the own place. */
function amble(mind: Mind, fish: Fish, home: Vec3) {
  const angle = fish.phase + fish.side * mind.time * 0.55;
  const point = mind.free(fish, [
    home[0] + Math.cos(angle) * fish.count * 1.6,
    home[1] + Math.sin(angle * 0.7) * 0.015,
    home[2] + Math.sin(angle) * fish.count,
  ]);
  fish.go(point, 0.6, { through: true });
}

/** Keep the own place, facing the way the group does. */
function hold(mind: Mind, fish: Fish, school: School, home: Vec3) {
  const t = mind.time;
  // upstream is -x; a few look the other way
  const heading = school.moving ? yawOf(sub(school.goal, school.centre)) : Math.PI + fish.side * Math.PI;
  const speed = school.alarm > 0.3 ? 2.4 : clamp(0.55 + dist(fish.position, home) * 7, 0.55, 1.7);
  fish.go(home, speed, {
    urgency: school.alarm > 0.5 ? 1 : 0,
    face:
      heading +
      fish.phase * (1 - school.alarm * 0.7) +
      0.18 * Math.sin(t * 0.35 + school.home[0]) +
      fish.wander(6, t, 7) * 0.22,
  });
}
