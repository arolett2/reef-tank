// Fish behaviour, docs/m0/FISH.md sections 5 and 6. Pure numbers: no three.js, no DOM, no clock of
// its own. The space of tank.ts, metres and seconds. Yaw 0 faces +x, positive yaw turns to the
// fish's left. Speeds are in body lengths (TL) per second.
//
// This file holds the whole tank: clock, events, places, and the order of a fish's decisions. What
// a fish does is in fright.ts, night.ts, food.ts and, for an ordinary day, in lives/; how it gets
// there is in steering.ts, moving.ts and fins.ts. Everything the rest of the app needs is exported from here.
import type { Ball } from '../scene/part';
import { roomIn, SAND_DEPTH, tidy, type Room } from '../tank';
import { STEP, THINK_EVERY, THINK_STEP } from './clock';
import { Field, wallsOf, type MindWorld, type Wall } from './field';
import { Fish } from './fish';
import { eat, moveFood, type Flake, type Pinch } from './food';
import { flee } from './fright';
import { formSchool, moveSchool, newSlot, type School } from './lives/school';
import { sleep } from './night';
import { CH, type Pose } from './pose';
import type { Lengths } from './species/species';
import { TAU, add, clamp, dist, dot, forward, random, type V3 } from './vec';

export { STEP } from './clock';
export { Fish } from './fish';
export { LIMITS } from './moving';
export { CH, type Pose } from './pose';
export { forward, type V3 } from './vec';
export { water } from './water';
export type { MindWorld } from './field';
export type { Flake } from './food';

/** Longest frame simulated in full, in seconds; anything beyond it is dropped. */
const MAX_FRAME = 0.25;

/** Spheres along a fish that push tentacles aside: [place along the body in TL, share of girth]. */
const BODY_SPHERES = [
  [0.22, 0.85],
  [0.03, 1],
  [-0.16, 0.88],
  [-0.34, 0.65],
];

export class Mind {
  time = 0;
  /** Added to the clock when asking the water, so fish and coral feel the same surge. */
  waterLead = 0;
  /** Time received but not yet simulated, always less than a step. */
  private rest = 0;
  private tick = 0;
  readonly fish: Fish[] = [];
  readonly flakes: Flake[] = [];
  /** 0 day, 1 night. */
  night = 0;
  /** One for each species whose home is a school, in stock order. */
  readonly schools: School[] = [];

  // Shared with the behaviour files, not meant for the rest of the app.
  /** Limits written as a distance from the glass or the surface. */
  readonly room: Room;
  /** Glass, sand and surface. */
  readonly walls: Wall[];
  /** The host coral as one ball. */
  readonly hostBall: Ball;
  /** What fish at home in the coral keep clear of; and the same with the host coral, for all others. */
  readonly rock: Field;
  readonly rockAndHost: Field;
  readonly rnd: () => number;
  /** Food still being sprinkled, and the time of the last feeding. */
  dropping: Pinch[] = [];
  fedAt = -1e9;

  constructor(
    readonly world: MindWorld,
    readonly seed = 1,
    start = 0,
  ) {
    const { size, host, solids, stock } = world;
    this.time = start;
    this.rnd = random(seed * 6151 + 3);
    this.room = roomIn(size);
    this.walls = wallsOf(size);
    this.hostBall = [host.at[0], host.top - host.radius * 0.5, host.at[2], host.radius + 0.025];
    this.rock = new Field(solids, size);
    this.rockAndHost = new Field([...solids, this.hostBall], size);
    // all lengths are drawn before the first fish is made: the order of draws decides every life
    const lengths = stock.map((group) => this.drawLengths(group.lengths));
    stock.forEach(({ kind, species }, i) => {
      for (const length of lengths[i])
        this.fish.push(new Fish(this.fish.length, kind, species, length, seed));
    });
    this.bringTogether();
    for (const fish of this.fish) this.place(fish);
  }

  /** The first school, if there is one: a short way to it from the console. */
  get school(): School | undefined {
    return this.schools[0];
  }

  /** The length of every fish in a group, in metres. */
  private drawLengths(lengths: Lengths): number[] {
    if (Array.isArray(lengths)) return lengths;
    const { count, from, to } = lengths;
    return Array.from({ length: count }, () => from + tidy(to - from) * this.rnd());
  }

  /** Tells every fish who else of its species is here, and forms the schools. */
  private bringTogether() {
    for (const fish of this.fish) {
      fish.mates = this.fish.filter((other) => other.species === fish.species);
      fish.rank = fish.mates.indexOf(fish);
    }
    for (const leader of this.fish) {
      if (leader.rank > 0 || leader.species.habits.home !== 'school') continue;
      const school = formSchool(this, leader);
      this.schools.push(school);
      for (const fish of leader.mates) fish.school = school;
    }
  }

  /** Put a new fish where it belongs, and give it a bed. */
  private place(fish: Fish) {
    const { host } = this.world;
    fish.yaw = fish.rnd() * TAU;
    if (fish.school) {
      newSlot(this, fish, fish.school);
      fish.p = add(fish.school.c, fish.slot);
      fish.yaw = Math.PI + fish.range(-0.6, 0.6);
    } else if (fish.species.habits.home === 'rock') {
      fish.p = this.somewhere(fish, 0.05);
    } else {
      fish.p = [
        host.at[0] + fish.range(-0.5, 0.5) * host.radius,
        host.top + 0.03 + 0.03 * fish.rank,
        host.at[2] + 0.02 - 0.05 * fish.rank,
      ];
    }
    fish.nook = this.findNook(fish);
    this.keepOut(fish);
    fish.intent.at = [...fish.p];
    Object.assign(fish.c, { x: fish.p[0], y: fish.p[1], z: fish.p[2], yaw: fish.yaw });
    fish.was = { ...fish.c };
  }

  // ------------------------------------------------------------ places and distances

  /** What this fish must swim around. Only those at home in the host coral go into it. */
  fieldFor(fish: Fish) {
    return fish.livesInCoral ? this.rock : this.rockAndHost;
  }

  /** Distance that a likes to keep from b, in metres. */
  spacing(a: Fish, b: Fish) {
    const hungry = a.state === 'feed';
    if (a.species === b.species) {
      if (a.school) return a.TL * (hungry ? 0.7 : a.school.alarm > 0.3 ? 0.85 : 1.25);
      if (a.livesInCoral) return a.shiverWant || b.shiverWant ? 0.03 : 0.045;
    }
    if (a.livesInCoral && !hungry) return 0.05;
    // a fish in a school keeps well away from one much longer than itself
    const wary = a.school && b.TL > 1.8 * a.TL && !hungry;
    return (a.TL + b.TL) * (wary ? 0.95 : 0.6);
  }

  /** A random open place in this fish's part of the tank, with this much room. */
  somewhere(fish: Fish, room: number): V3 {
    const { width, depth } = this.world.size;
    const field = this.fieldFor(fish);
    const margin = 0.03 + fish.TL * 0.45;
    let point: V3 = [0, 0.4, -0.25];
    for (let i = 0; i < 24; i++) {
      point = [
        fish.range(-width / 2 + margin, width / 2 - margin),
        fish.range(SAND_DEPTH + 0.05 + fish.TL * 0.2, this.room.below(0.11)),
        fish.range(-depth + margin * 0.8, -margin * 0.8),
      ];
      if (field.at(point).d > room) return point;
    }
    // no luck: near the surface it is always open
    return [point[0], this.room.below(0.13), -0.2];
  }

  /** The point itself, or if it is too close to something solid, one nearby that is not. */
  free(fish: Fish, point: V3, room = fish.S.girth * fish.TL + 0.004): V3 {
    const field = this.fieldFor(fish);
    for (let i = 0; i < 4; i++) {
      const solid = field.at(point);
      if (solid.d < room) point = add(point, solid.n, room - solid.d);
    }
    const { width, depth, water } = this.world.size;
    const margin = fish.S.wall * 0.6 + fish.TL * 0.3;
    return [
      clamp(point[0], -width / 2 + margin, width / 2 - margin),
      clamp(point[1], SAND_DEPTH + 0.02 + fish.TL * 0.2, water - 0.03 - fish.TL * 0.2),
      clamp(point[2], -depth + margin, -margin),
    ];
  }

  /** A sheltered place to sleep: close to rock, low, not shared. Also sets the fish's `door`. */
  findNook(fish: Fish): V3 {
    const { host } = this.world;
    if (fish.livesInCoral) return host.at;
    const wantedGap = fish.species.habits.bedGap;
    let best = -1e9;
    let nook: V3 = [fish.range(-this.room.side(0.2), this.room.side(0.2)), 0.12, this.room.back(0.08)];
    for (let i = 0; i < 900; i++) {
      const point = this.somewhere(fish, wantedGap * 0.8);
      if (dist(point, host.at) < host.radius + 0.06 + fish.TL * 0.5) continue;
      const score = this.scoreNook(fish, point, wantedGap);
      if (score <= best) continue;
      const door = this.findDoor(fish, point);
      if (door) {
        best = score;
        nook = point;
        fish.door = door;
      }
    }
    return nook;
  }

  private scoreNook(fish: Fish, point: V3, wantedGap: number): number {
    let score = -Math.abs(this.rock.at(point).d - wantedGap) * 30 - point[1] * 1.5 + fish.rnd() * 0.15;
    // enclosed is better than exposed
    const around: V3[] = [
      [0.05, 0, 0],
      [-0.05, 0, 0],
      [0, 0, 0.05],
      [0, 0, -0.05],
    ];
    for (const offset of around) if (this.rockAndHost.at(add(point, offset)).d < 0.03) score += 0.25;
    for (const other of this.fish) {
      const hasNook = other.id < fish.id && !other.livesInCoral;
      if (hasNook && dist(other.nook, point) < 0.09) score -= 3;
    }
    return score;
  }

  /** There must be a way in from open water: a point above the rocks that sees the nook. */
  private findDoor(fish: Fish, nook: V3): V3 | null {
    const radius = fish.S.girth * fish.TL * 0.9;
    for (let i = 0; i < 10; i++) {
      const entry = this.somewhere(fish, 0.06);
      if (entry[1] > this.room.below(0.28) && this.rockAndHost.open(entry, nook, radius)) return entry;
    }
    return null;
  }

  /** Hard limits for snout, middle and tail; continuous, so it never shows as a jump. */
  keepOut(fish: Fish) {
    const { TL } = fish;
    const nose = fish.dir;
    // [place along the body, radius there], both in TL
    const probes: [number, number][] = [
      [0.46, 0.035],
      [-0.42, 0.07],
      [0, fish.S.girth],
    ];
    for (let pass = 0; pass < 2; pass++)
      for (const [along, radius] of probes) {
        const solid = this.rock.at(add(fish.p, nose, along * TL));
        if (solid.d < radius * TL) fish.p = add(fish.p, solid.n, radius * TL - solid.d);
        for (const wall of this.walls) {
          // a fish is taller than it is wide, so its middle keeps further from sand and surface
          const margin = along ? 0.05 * TL + 0.003 : (wall.n[1] ? 0.24 : 0.12) * TL;
          const gap = dot(add(fish.p, nose, along * TL), wall.n) - wall.at - margin;
          if (gap < 0) fish.p = add(fish.p, wall.n, -gap);
        }
      }
  }

  // ------------------------------------------------------------ outside events

  /** Sprinkle a pinch of food on the surface above x, z. */
  feed(x: number, z: number) {
    this.dropping.push({
      x: clamp(x, -this.room.side(0.1), this.room.side(0.1)),
      z: clamp(z, this.room.back(0.08), -0.08),
      n: 40,
      next: this.time + 0.4,
    });
    if (this.dropping.length > 3) this.dropping.shift();
    this.fedAt = this.time;
    for (const fish of this.fish) {
      if (fish.seen < 0 && !fish.asleep) fish.seen = this.time + 0.7 + fish.range(...fish.S.notice);
      fish.hunger = Math.round(fish.range(...fish.S.appetite));
    }
  }

  setNight(share: number) {
    this.night = share;
  }

  /** Frighten the fish near a point; the timid ones react from further away. */
  startle(at: V3) {
    for (const fish of this.fish) {
      const distance = dist(fish.p, at);
      if (distance < 0.32 + 0.25 * (1 - fish.bold) && this.time > fish.calmAt - 2) {
        fish.fright = this.time + fish.range(0.05, 0.15) + distance * 0.25;
        fish.from = [...at];
      }
    }
  }

  /** True while anybody is still busy with food. */
  get feeding() {
    return this.dropping.length > 0 || this.fish.some((fish) => fish.state === 'feed');
  }

  // ------------------------------------------------------------ clock

  /** Let dt seconds pass, in whole steps; what is left over waits for the next call. */
  advance(dt: number) {
    this.rest += Math.min(Math.max(dt, 0), MAX_FRAME);
    while (this.rest >= STEP - 1e-9) {
      this.rest -= STEP;
      this.step();
    }
  }

  /** The pose of fish i right now, blended between the last two steps, written into `out`. */
  pose(i: number, out: Pose): Pose {
    const { was, c: now } = this.fish[i];
    const share = clamp(this.rest / STEP, 0, 1);
    for (const channel of CH) out[channel] = was[channel] + (now[channel] - was[channel]) * share;
    return out;
  }

  step() {
    this.time += STEP;
    this.tick++;
    for (const school of this.schools) moveSchool(this, school);
    moveFood(this);
    for (const fish of this.fish) {
      Object.assign(fish.was, fish.c);
      // the fish take turns, so that the work is spread over the steps
      if ((this.tick + fish.id) % THINK_EVERY === 0) {
        this.think(fish);
        fish.steer(this);
      }
    }
    for (const fish of this.fish) fish.move(this);
  }

  /** What to do next: the first good reason wins. */
  private think(fish: Fish) {
    fish.left -= THINK_STEP;
    fish.shiverWant = 0;
    fish.wiggle = 0;
    fish.cover = 0;
    if (flee(this, fish)) return;
    if (sleep(this, fish)) return;
    if (fish.seen > 0 && this.time > fish.seen && eat(this, fish, THINK_STEP)) return;
    fish.species.day(this, fish);
  }

  // ------------------------------------------------------------ for the tentacles

  /**
   * Spheres that push tentacles aside: four along the body of every fish within reach of a point,
   * nearest fish first.
   */
  bodies(at: V3, reach = 0.2): Ball[] {
    const found: { distance: number; ball: Ball }[] = [];
    const pose = {} as Pose;
    for (const fish of this.fish) {
      this.pose(fish.id, pose);
      const p: V3 = [pose.x, pose.y, pose.z];
      const distance = dist(p, at);
      if (distance > reach) continue;
      const nose = forward(pose.yaw, pose.pitch);
      const girth = fish.S.girth * fish.TL * fish.S.parts;
      for (const [along, share] of BODY_SPHERES)
        found.push({
          // the small extra keeps the spheres of one fish in order, middle first
          distance: distance + Math.abs(along) * 0.001,
          ball: [...add(p, nose, along * fish.TL), share * girth],
        });
    }
    return found.sort((a, b) => a.distance - b.distance).map((entry) => entry.ball);
  }
}
