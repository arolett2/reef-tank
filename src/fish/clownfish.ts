// Clownfish: the torch coral is home. The first of the pair leads; the other follows it on trips
// and shivers when they greet.
import type { Fish } from './fish';
import type { Mind } from './mind';
import { RAD, TAU, add, dist, len, smooth, sub, unit, yawOf, type V3 } from './vec';

/** An ordinary day for a clownfish. */
export function stayHome(mind: Mind, fish: Fish) {
  const t = mind.time;
  if (fish.left <= 0) chooseActivity(mind, fish);
  switch (fish.state) {
    case 'hover':
      fish.go(fish.spot, 0.55, {
        face:
          Math.atan2(-Math.sin(fish.count) * 0.8, Math.cos(fish.count)) +
          fish.side * 0.7 +
          fish.wob(1, t, 7) * 0.7,
        facePitch: 5 * RAD,
      });
      break;
    case 'nestle':
      fish.cover = 1;
      fish.go(fish.spot, 0.45, {
        face: fish.count + fish.wob(2, t, 9) * 0.5,
        roll: fish.phase,
        facePitch: 8 * RAD,
      });
      break;
    case 'wiggle': {
      const inPlace = dist(fish.p, fish.spot) < 0.6 * fish.TL;
      fish.cover = 1;
      fish.wiggle = inPlace ? smooth(-0.2, 0.3, Math.sin(t * 2.1 + fish.ph[3])) : 0;
      fish.go(fish.spot, 0.5, {
        face: fish.count + fish.wob(2, t, 5) * 0.4,
        roll: fish.phase,
        facePitch: 6 * RAD,
      });
      break;
    }
    case 'pass':
      fish.go(fish.spot, 0.65);
      break;
    case 'trip':
      if (dist(fish.p, fish.spot) < fish.TL * 0.8 && fish.left > 1.2 && fish.rnd() < 0.06)
        fish.spot = mind.free(
          fish,
          add(fish.spot, [fish.range(-0.06, 0.06), fish.range(-0.03, 0.03), fish.range(-0.06, 0.06)]),
        );
      fish.go(fish.spot, fish.phase);
      break;
    default:
      greet(mind, fish);
  }
}

function chooseActivity(mind: Mind, fish: Fish) {
  const { host } = mind.world;
  const leader = mind.fish[0];
  const choice = fish.rnd();
  const joinTrip = fish.id && leader.state === 'trip' && fish.state !== 'trip' && fish.rnd() < 0.6;
  fish.side = fish.rnd() < 0.5 ? -1 : 1;
  if (joinTrip) {
    // phase: speed, here and in the other trip below
    fish.state = 'trip';
    fish.left = leader.left + fish.range(0, 1.5);
    fish.spot = mind.free(
      fish,
      add(leader.spot, [fish.range(-0.05, 0.05), fish.range(-0.03, 0.03), fish.range(-0.05, 0.05)]),
    );
    fish.phase = fish.range(0.6, 0.95);
  } else if (choice < 0.33) {
    fish.state = 'hover';
    fish.left = fish.range(5, 18);
    fish.spot = aboveHost(mind, fish);
  } else if (choice < 0.58) {
    // count: yaw; phase: roll, here and in 'wiggle'
    fish.state = 'nestle';
    fish.left = fish.range(5, 15);
    fish.spot = inCoral(mind, fish, 0.6);
    fish.count = fish.yaw + fish.range(-1, 1);
    fish.phase = fish.range(10, 24) * RAD * fish.side;
  } else if (choice < 0.7) {
    fish.state = 'wiggle';
    fish.left = fish.range(3, 7);
    fish.spot = inCoral(mind, fish, 0.7);
    fish.count = fish.yaw + fish.range(-0.7, 0.7);
    fish.phase = fish.range(8, 18) * RAD * fish.side;
  } else if (choice < 0.84) {
    // straight across the coral to its far edge
    fish.state = 'pass';
    fish.left = fish.range(2.2, 4.2);
    const across = unit([host.at[0] - fish.p[0] + 1e-4, 0, host.at[2] - fish.p[2]]);
    fish.spot = mind.free(fish, [
      host.at[0] + across[0] * host.radius * 1.05,
      host.top + fish.range(0.002, 0.012),
      host.at[2] + across[2] * host.radius * 1.05,
    ]);
  } else if (choice < 0.95) {
    // out into open water, mostly on the side of the viewer
    fish.state = 'trip';
    fish.left = fish.range(3.5, 7.5);
    const angle = fish.rnd() * Math.PI * 1.3 - 0.15 * Math.PI;
    const distance = host.radius + fish.range(0.07, 0.22);
    fish.spot = mind.free(fish, [
      host.at[0] + Math.cos(angle) * distance,
      host.top + fish.range(-0.01, 0.13),
      host.at[2] + Math.sin(angle) * distance * 0.7,
    ]);
    fish.phase = fish.range(0.6, 1.05);
  } else {
    fish.state = 'greet';
    fish.left = fish.range(2.5, 4);
  }
}

/** Swim up beside the partner; the smaller one leans over and shivers. */
function greet(mind: Mind, fish: Fish) {
  const partner = mind.fish[1 - fish.id];
  const toPartner = sub(partner.p, fish.p);
  const back = unit([-toPartner[0], -toPartner[1], -toPartner[2]]);
  fish.spot = mind.free(fish, add(partner.p, back, 0.055));
  const close = len(toPartner) < 0.09;
  if (fish.id && close) fish.shiverWant = smooth(-0.1, 0.4, Math.sin(mind.time * 2.6));
  fish.go(fish.spot, 0.6, {
    face: close ? yawOf(toPartner) + 0.9 * fish.side : null,
    roll: fish.id && close ? 20 * RAD * fish.side : 0,
  });
}

/** Night among the tentacles, changing place now and then. `count` is the yaw it lies at. */
export function restInCoral(mind: Mind, fish: Fish) {
  fish.cover = 1;
  if (fish.left <= 0) {
    fish.left = fish.range(20, 60);
    fish.count = fish.range(0, TAU);
    fish.side = fish.rnd() < 0.5 ? -1 : 1;
    fish.spot = inCoral(mind, fish, 0.45);
  }
  fish.go(fish.spot, 0.35, { face: fish.count, roll: fish.side * 16 * RAD, facePitch: 4 * RAD });
}

/**
 * A place just above the tentacles, mostly towards the viewer; `height` scales how far above.
 * Leaves the angle around the coral in `count`.
 */
export function aboveHost(mind: Mind, fish: Fish, height = 1): V3 {
  const { host } = mind.world;
  const angle = fish.range(0.05, 0.95) * Math.PI + (fish.rnd() < 0.25 ? Math.PI : 0);
  const radius = host.radius * fish.range(0.35, 1.1);
  fish.count = angle;
  return mind.free(fish, [
    host.at[0] + Math.cos(angle) * radius,
    host.top + (0.008 + fish.range(0.004, 0.03)) * height + fish.TL * 0.16,
    host.at[2] + Math.sin(angle) * radius * 0.9,
  ]);
}

/** A place among the tentacle tips; `reach` is the share of the coral's radius to use. */
function inCoral(mind: Mind, fish: Fish, reach: number): V3 {
  const { host } = mind.world;
  const angle = fish.rnd() * TAU;
  const radius = host.radius * reach * Math.sqrt(fish.rnd());
  return mind.free(fish, [
    host.at[0] + Math.cos(angle) * radius,
    host.top - fish.range(0.006, 0.018),
    host.at[2] + Math.sin(angle) * radius + host.radius * 0.15,
  ]);
}
