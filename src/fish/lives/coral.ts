// A day in the host coral. The first fish of a species leads; the others follow it on trips and
// shiver when they greet it.
import type { Vec3 } from '../../tank';
import type { Fish } from '../fish';
import type { Mind } from '../mind';
import { RAD, TAU, add, dist, len, smooth, sub, unit, yawOf } from '../vec';

/** An ordinary day for a fish that lives in the host coral. */
export function stayHome(mind: Mind, fish: Fish) {
  const t = mind.time;
  if (fish.secondsLeft <= 0) chooseActivity(mind, fish);
  switch (fish.state) {
    case 'hover':
      hover(mind, fish);
      break;
    case 'nestle':
      fish.cover = 1;
      fish.go(fish.place, 0.45, {
        face: fish.count + fish.wander(2, t, 9) * 0.5,
        roll: fish.phase,
        facePitch: 8 * RAD,
      });
      break;
    case 'wiggle': {
      const inPlace = dist(fish.position, fish.place) < 0.6 * fish.length;
      fish.cover = 1;
      fish.wiggle = inPlace ? smooth(-0.2, 0.3, Math.sin(t * 2.1 + fish.wanderPhases[3])) : 0;
      fish.go(fish.place, 0.5, {
        face: fish.count + fish.wander(2, t, 5) * 0.4,
        roll: fish.phase,
        facePitch: 6 * RAD,
      });
      break;
    }
    case 'pass':
      fish.go(fish.place, 0.65);
      break;
    case 'trip':
      if (
        dist(fish.position, fish.place) < fish.length * 0.8 &&
        fish.secondsLeft > 1.2 &&
        fish.random() < 0.06
      )
        fish.place = mind.free(
          fish,
          add(fish.place, [fish.range(-0.06, 0.06), fish.range(-0.03, 0.03), fish.range(-0.06, 0.06)]),
        );
      fish.go(fish.place, fish.phase);
      break;
    default: {
      // greeting, or just woken up
      const partner = partnerOf(fish);
      if (partner) greet(mind, fish, partner);
      else hover(mind, fish);
    }
  }
}

/** The leader's partner is the second of its species; everybody else's is the leader. */
const partnerOf = (fish: Fish): Fish | undefined => fish.mates[fish.rank === 0 ? 1 : 0];

function chooseActivity(mind: Mind, fish: Fish) {
  const { host } = mind.world;
  const [leader] = fish.mates;
  const choice = fish.random();
  const joinTrip = fish.rank > 0 && leader.state === 'trip' && fish.state !== 'trip' && fish.random() < 0.6;
  fish.side = fish.random() < 0.5 ? -1 : 1;
  if (joinTrip) {
    // phase: speed, here and in the other trip below
    fish.state = 'trip';
    fish.secondsLeft = leader.secondsLeft + fish.range(0, 1.5);
    fish.place = mind.free(
      fish,
      add(leader.place, [fish.range(-0.05, 0.05), fish.range(-0.03, 0.03), fish.range(-0.05, 0.05)]),
    );
    fish.phase = fish.range(0.6, 0.95);
  } else if (choice < 0.33 || (choice >= 0.95 && !partnerOf(fish))) {
    // count: angle around the coral
    fish.state = 'hover';
    fish.secondsLeft = fish.range(5, 18);
    fish.place = aboveHost(mind, fish);
  } else if (choice < 0.58) {
    // count: yaw; phase: roll, here and in 'wiggle'
    fish.state = 'nestle';
    fish.secondsLeft = fish.range(5, 15);
    fish.place = inCoral(mind, fish, 0.6);
    fish.count = fish.yaw + fish.range(-1, 1);
    fish.phase = fish.range(10, 24) * RAD * fish.side;
  } else if (choice < 0.7) {
    fish.state = 'wiggle';
    fish.secondsLeft = fish.range(3, 7);
    fish.place = inCoral(mind, fish, 0.7);
    fish.count = fish.yaw + fish.range(-0.7, 0.7);
    fish.phase = fish.range(8, 18) * RAD * fish.side;
  } else if (choice < 0.84) {
    // straight across the coral to its far edge
    fish.state = 'pass';
    fish.secondsLeft = fish.range(2.2, 4.2);
    const across = unit([host.at[0] - fish.position[0] + 1e-4, 0, host.at[2] - fish.position[2]]);
    fish.place = mind.free(fish, [
      host.at[0] + across[0] * host.radius * 1.05,
      host.top + fish.range(0.002, 0.012),
      host.at[2] + across[2] * host.radius * 1.05,
    ]);
  } else if (choice < 0.95) {
    // out into open water, mostly on the side of the viewer
    fish.state = 'trip';
    fish.secondsLeft = fish.range(3.5, 7.5);
    const angle = fish.random() * Math.PI * 1.3 - 0.15 * Math.PI;
    const distance = host.radius + fish.range(0.07, 0.22);
    fish.place = mind.free(fish, [
      host.at[0] + Math.cos(angle) * distance,
      host.top + fish.range(-0.01, 0.13),
      host.at[2] + Math.sin(angle) * distance * 0.7,
    ]);
    fish.phase = fish.range(0.6, 1.05);
  } else {
    fish.state = 'greet';
    fish.secondsLeft = fish.range(2.5, 4);
  }
}

/** Hang above the coral, looking outwards and to either side. */
function hover(mind: Mind, fish: Fish) {
  const outwards = Math.atan2(-Math.sin(fish.count) * 0.8, Math.cos(fish.count));
  fish.go(fish.place, 0.55, {
    face: outwards + fish.side * 0.7 + fish.wander(1, mind.time, 7) * 0.7,
    facePitch: 5 * RAD,
  });
}

/** Swim up beside the partner; one that is not the leader leans over and shivers. */
function greet(mind: Mind, fish: Fish, partner: Fish) {
  const toPartner = sub(partner.position, fish.position);
  const back = unit([-toPartner[0], -toPartner[1], -toPartner[2]]);
  fish.place = mind.free(fish, add(partner.position, back, 0.055));
  const close = len(toPartner) < 0.09;
  const givesWay = fish.rank > 0 && close;
  if (givesWay) fish.shiverWant = smooth(-0.1, 0.4, Math.sin(mind.time * 2.6));
  fish.go(fish.place, 0.6, {
    face: close ? yawOf(toPartner) + 0.9 * fish.side : null,
    roll: givesWay ? 20 * RAD * fish.side : 0,
  });
}

/** Night among the tentacles, changing place now and then. `count` is the yaw it lies at. */
export function restInCoral(mind: Mind, fish: Fish) {
  fish.cover = 1;
  if (fish.secondsLeft <= 0) {
    fish.secondsLeft = fish.range(20, 60);
    fish.count = fish.range(0, TAU);
    fish.side = fish.random() < 0.5 ? -1 : 1;
    fish.place = inCoral(mind, fish, 0.45);
  }
  fish.go(fish.place, 0.35, { face: fish.count, roll: fish.side * 16 * RAD, facePitch: 4 * RAD });
}

/**
 * A place just above the tentacles, mostly towards the viewer; `height` scales how far above.
 * Leaves the angle around the coral in `count`.
 */
export function aboveHost(mind: Mind, fish: Fish, height = 1): Vec3 {
  const { host } = mind.world;
  const angle = fish.range(0.05, 0.95) * Math.PI + (fish.random() < 0.25 ? Math.PI : 0);
  const radius = host.radius * fish.range(0.35, 1.1);
  fish.count = angle;
  return mind.free(fish, [
    host.at[0] + Math.cos(angle) * radius,
    host.top + (0.008 + fish.range(0.004, 0.03)) * height + fish.length * 0.16,
    host.at[2] + Math.sin(angle) * radius * 0.9,
  ]);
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
