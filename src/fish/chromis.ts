// Chromis: a loose group in midwater, facing the flow, everybody picking at something.
import { STEP, type Fish } from './fish';
import type { Mind } from './mind';
import { TAU, add, clamp, dist, forward, len, mix, sub, yawOf, type V3 } from './vec';

/** The point that the group keeps around, and where it is heading. */
export interface School {
  /** Centre now, centre it drifts to, and seconds until it chooses another. */
  c: V3;
  goal: V3;
  next: number;
  /** Middle of the open water that it stays in. */
  home: V3;
  moving: boolean;
  /** 1 just after a fright, fading to 0; the group draws together. */
  alarm: number;
}

/** Seconds for the alarm of the group to fade. */
const ALARM_SECONDS = 9;
/** Share of the usual spacing that is left when fully alarmed. */
const ALARMED_SPACING = 0.42;

// ------------------------------------------------------------ the group

/** Drift the school's centre; now and then it shifts to another part of its open water. */
export function moveSchool(mind: Mind) {
  const { school } = mind;
  school.alarm = Math.max(0, school.alarm - STEP / ALARM_SECONDS);
  school.next -= STEP;
  if (school.next < 0) chooseGoal(mind);
  const path = sub(school.goal, school.c);
  const distance = len(path);
  school.moving = distance > 0.03;
  const speed = school.moving ? 0.05 : 0.02; // m/s
  if (distance > 1e-4) school.c = add(school.c, path, Math.min((speed * STEP) / distance, 1));
}

function chooseGoal(mind: Mind) {
  const { school } = mind;
  const leader = mind.fish.find((fish) => fish.kind === 'chromis'); // lends its random numbers
  if (!leader) return; // no school in this tank
  school.next = leader.range(25, 60);
  let best = -1e9;
  for (let i = 0; i < 16; i++) {
    const place: V3 = [
      clamp(school.home[0] + leader.range(-0.24, 0.24), -0.36, 0.36),
      leader.range(0.29, 0.42),
      leader.range(-0.34, -0.16),
    ];
    const score =
      Math.min(mind.rockAndHost.at(place).d, 0.12) * 8 +
      dist(place, school.c) +
      dist(place, mind.world.host.at) * 0.4;
    if (score > best) {
      best = score;
      school.goal = place;
    }
  }
}

/** Give a chromis a new place in the group: the roomiest of nine random ones. */
export function newSlot(mind: Mind, fish: Fish) {
  let roomiest = -1;
  for (let i = 0; i < 9; i++) {
    // a random point in a ball, flattened to the shape of the group
    const angle = fish.rnd() * TAU;
    const height = fish.rnd() * 2 - 1;
    const radius = Math.cbrt(fish.rnd());
    const level = Math.sqrt(1 - height * height);
    const slot: V3 = [
      radius * level * Math.cos(angle) * 0.17,
      radius * height * 0.085,
      radius * level * Math.sin(angle) * 0.1,
    ];
    let room = 0.2;
    for (const other of mind.fish)
      if (other !== fish && other.kind === 'chromis') room = Math.min(room, dist(other.slot, slot));
    room = Math.min(room, mind.rockAndHost.at(add(mind.school.c, slot)).d * 1.5);
    if (room > roomiest) {
      roomiest = room;
      fish.slot = slot;
    }
  }
}

// ------------------------------------------------------------ one fish

/** An ordinary day for a chromis. */
export function hang(mind: Mind, fish: Fish) {
  const { school } = mind;
  const t = mind.time;
  if (fish.left <= 0) chooseActivity(mind, fish);
  const spacing = mix(1, ALARMED_SPACING, school.alarm);
  const home = mind.free(
    fish,
    [
      school.c[0] + fish.slot[0] * spacing + fish.wob(0, t, 11) * 0.012,
      school.c[1] + fish.slot[1] * spacing + fish.wob(1, t, 8) * 0.008,
      school.c[2] + fish.slot[2] * spacing + fish.wob(2, t, 13) * 0.012,
    ],
    fish.S.girth * fish.TL + 0.015,
  );
  if (fish.state === 'pick') pick(fish);
  else if (fish.state === 'dash') fish.go(home, 2.6, { urgency: 0.8 });
  else if (fish.state === 'amble') amble(mind, fish, home);
  else hold(mind, fish, home);
}

function chooseActivity(mind: Mind, fish: Fish) {
  const { school } = mind;
  const choice = fish.rnd();
  if (fish.rnd() < 0.3) newSlot(mind, fish);
  const unsettled = school.moving || school.alarm > 0.25;
  if (fish.state === 'pick' || unsettled || choice < 0.42) {
    // phase: angle off the common heading; side: 1 for the few that face the other way
    fish.state = 'hold';
    fish.left = fish.range(1.2, 6.5);
    fish.phase = fish.range(-0.55, 0.55);
    fish.side = fish.rnd() < 0.12 ? 1 : 0;
  } else if (choice < 0.8) {
    // spot: the speck to snap at; count: speed towards it, 0 once it has snapped
    fish.state = 'pick';
    fish.left = fish.range(0.7, 1.7);
    const yaw = fish.yaw + fish.range(-1.1, 1.1);
    const pitch = fish.range(-0.5, 0.7);
    fish.spot = mind.free(fish, add(fish.p, forward(yaw, pitch), fish.TL * fish.range(0.7, 1.9)));
    fish.count = fish.range(1.3, 2.6);
  } else if (choice < 0.95) {
    // phase: angle at the start of the loop; side: which way round; count: size of the loop
    fish.state = 'amble';
    fish.left = fish.range(3, 8);
    fish.phase = fish.rnd() * TAU;
    fish.side = fish.rnd() < 0.5 ? -1 : 1;
    fish.count = fish.range(0.03, 0.06);
  } else {
    fish.state = 'dash';
    fish.left = fish.range(0.7, 1.3);
    newSlot(mind, fish);
  }
}

/** Dart at a speck in the water and snap. */
function pick(fish: Fish) {
  if (dist(fish.p, fish.spot) < 0.45 * fish.TL && fish.count > 0) {
    fish.count = 0;
    fish.chew = 0.15;
    fish.left = Math.min(fish.left, 0.25);
  }
  fish.go(fish.spot, fish.count || 0.4, { urgency: fish.count ? 0.7 : 0 });
}

/** Swim a small loop around the own place. */
function amble(mind: Mind, fish: Fish, home: V3) {
  const angle = fish.phase + fish.side * mind.time * 0.55;
  const point = mind.free(fish, [
    home[0] + Math.cos(angle) * fish.count * 1.6,
    home[1] + Math.sin(angle * 0.7) * 0.015,
    home[2] + Math.sin(angle) * fish.count,
  ]);
  fish.go(point, 0.6, { through: true });
}

/** Keep the own place, facing the way the group does. */
function hold(mind: Mind, fish: Fish, home: V3) {
  const { school } = mind;
  const t = mind.time;
  // upstream is -x; a few look the other way
  const heading = school.moving ? yawOf(sub(school.goal, school.c)) : Math.PI + fish.side * Math.PI;
  const speed = school.alarm > 0.3 ? 2.4 : clamp(0.55 + dist(fish.p, home) * 7, 0.55, 1.7);
  fish.go(home, speed, {
    urgency: school.alarm > 0.5 ? 1 : 0,
    face:
      heading +
      fish.phase * (1 - school.alarm * 0.7) +
      0.18 * Math.sin(t * 0.35 + school.home[0]) +
      fish.wob(6, t, 7) * 0.22,
  });
}
