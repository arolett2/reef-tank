// One fish: its body, how it steers towards a goal, and how it moves.
// Behaviour files set a goal with go(); steer() turns that into a wish; move() carries it out.
import type { Field, Wall } from './field';
import type { School } from './lives/school';
import type { Mind } from './mind';
import { CH, type Pose } from './pose';
import type { Body, FishSpecies, Habits } from './species/species';
import {
  RAD,
  TAU,
  add,
  clamp,
  dist,
  dot,
  follow,
  forward,
  len,
  mix,
  random,
  smooth,
  sub,
  unit,
  wrap,
  yawOf,
  type V3,
} from './vec';
import { water } from './water';

/** Length of one simulation step, in seconds. */
export const STEP = 1 / 60;
/** A fish thinks and steers on every third step, 20 times a second. */
export const THINK_EVERY = 3;
export const THINK_STEP = THINK_EVERY * STEP;

/**
 * What no fish exceeds, by urgency: 0 calm, 1 hurry, 2 escape. Turn rates (radians per second) are
 * from docs/m0/FISH.md section 5; accelerations (TL per second squared) are ours, it gives none.
 */
export const LIMITS = {
  turn: [90 * RAD, 300 * RAD, 1500 * RAD],
  pitchRate: [70 * RAD, 200 * RAD, 700 * RAD],
  accel: [4, 14, 90],
} as const;

/** With no headway for this many seconds a fish backs out of where it is. */
const NO_HEADWAY_SECONDS = 2.5;

/** What a fish currently wants to do. */
interface Intent {
  /** The point to reach. */
  at: V3;
  /** In TL per second. */
  speed: number;
  /** 0 calm, 1 hurry, 2 escape. */
  urgency: number;
  /** Yaw to hold on arrival; null for no preference. */
  face: number | null;
  /** Pitch and roll to hold on arrival. */
  facePitch: number;
  roll: number;
  /** Swim through the point without slowing down for it. */
  through: boolean;
  /** Forward speed while holding still, to peck at rock; 0 for none. */
  lunge: number;
}

/** What the body is doing in one step; the fins follow from it. */
interface Motion {
  /** Forward speed at the start of the step, never negative. */
  speed: number;
  gliding: boolean;
  /** 0 not braking, 1 braking hard. */
  braking: number;
  /** Holding still or barely moving. */
  calm: boolean;
  /** How hard it turns: 1 left, -1 right. */
  turn: number;
}

export class Fish {
  /** Position in metres, and heading in radians. */
  p: V3 = [0, 0.3, -0.25];
  yaw = 0;
  pitch = 0;
  roll = 0;
  /** Forward speed in TL/s, and slow whole-body correction in m/s. */
  u = 0;
  drift: V3 = [0, 0, 0];
  /** Velocity given by the water, in m/s. */
  private pushed: V3 = [0, 0, 0];
  private accel = 0;
  yawRate = 0;
  /** Turn rate the body is bent for; the real one, yawRate, follows it. */
  private turning = 0;
  pitchRate = 0;
  /** The pose now and one step ago. */
  c = Object.fromEntries(CH.map((k) => [k, 0])) as Pose;
  was = { ...this.c };

  /** Name of the current activity, and the seconds left of it. */
  state = 'start';
  left = 0;
  intent: Intent = {
    at: [0, 0.3, -0.25],
    speed: 0,
    urgency: 0,
    face: null,
    facePitch: 0,
    roll: 0,
    through: false,
    lunge: 0,
  };
  /** Holding a place, as opposed to travelling to one. */
  hovering = true;
  private wishYaw = 0;
  private wishPitch = 0;
  private wishSpeed = 0;
  private wishDrift: V3 = [0, 0, 0];
  /** A point to go round by while the direct way is blocked, and when to give it up. */
  private detour: V3 | null = null;
  private detourUntil = 0;
  /** Seconds left of the current glide, then of the current bout of strokes, and its strength. */
  private glideLeft = 0;
  private strokeLeft = 1;
  private strokeStrength = 1.15;
  /** Seconds spent hardly moving while trying to travel. */
  private stuckFor = 0;
  /** Side fin beats per second. */
  private pecHz = 2;
  /** Tail wave: size and beats per second. */
  private wave = { gain: 0, hz: 1 };
  urgency = 0;

  /** This fish's own random numbers. */
  rnd: () => number;
  /** Fixed random phases, so that no two fish wander alike. */
  readonly ph: number[];
  /** Personal speed factor, courage 0..1 and colour shift -1..1. */
  readonly pace: number;
  readonly bold: number;
  readonly tint: number;

  // Company. The mind sets these once, when the whole stock is known.
  /** All fish of its species in stock order, itself included, and its own index among them. */
  mates: readonly Fish[] = [this];
  rank = 0;
  /** The group it swims in; null if its home is not a school. */
  school: School | null = null;

  // Memory of the current activity. `count` and `phase` mean something different in each one: a
  // time, an angle, a speed or a distance.
  /** Its place in the school, relative to the centre. */
  slot: V3 = [0, 0, 0];
  /** Where the current activity takes place, and the direction out of the rock there. */
  spot: V3 = [0, 0, 0];
  normal: V3 = [0, 1, 0];
  count = 0;
  phase = 0;
  /** Which way round, or on which side: usually 1 or -1. */
  side = 1;
  /** When it will bolt (-1 for never), what from, and when it has calmed down again. */
  fright = -1;
  from: V3 = [0, 0, 0];
  calmAt = 0;
  /** Flakes it still wants, when it notices food (-1: none about), the flake it is after. */
  hunger = 0;
  seen = -1;
  food = -1;
  /** Seconds left of the current snap of the mouth, and flakes eaten at this feeding. */
  chew = 0;
  bites = 0;
  /** Its bed, a point in open water that leads to it, and when it turns in (-1 by day). */
  nook: V3 = [0, 0, 0];
  door: V3 = [0, 0, 0];
  bedAt = -1;
  asleep = false;
  /** 0..1: greeting shiver, wriggling in the coral, and shelter from the water. */
  shiverWant = 0;
  wiggle = 0;
  cover = 0;

  /** Last place where it was making headway, and when; and until when it backs out. */
  private headwayAt: V3 = [0, 9, 0];
  private headwayTime = 0;
  private backingUntil = -1;
  /** How this fish moves and eats, from its species. */
  readonly S: Body & Pick<Habits, 'notice' | 'appetite'>;

  constructor(
    readonly id: number,
    /** Key of the species in its list. */
    readonly kind: string,
    readonly species: FishSpecies,
    /** Total length in metres. */
    readonly TL: number,
    seed: number,
  ) {
    const { notice, appetite } = species.habits;
    this.S = { ...species.body, notice, appetite };
    this.rnd = random(seed * 7919 + id * 104729 + 17);
    for (let i = 0; i < 4; i++) this.rnd();
    this.ph = Array.from({ length: 10 }, () => this.rnd() * TAU);
    this.pace = 0.9 + 0.2 * this.rnd();
    this.bold = this.rnd();
    this.tint = this.rnd() * 2 - 1;
    this.c.pecL = this.rnd();
    this.c.pecR = this.c.pecL + 0.5;
    this.c.tailPhase = this.rnd();
    this.c.ripple = this.rnd() * 9;
  }

  /** A random number between a and b. */
  range(a: number, b: number) {
    return a + (b - a) * this.rnd();
  }

  /** Slow wandering value in -1..1, own to this fish; period in seconds. */
  wob(channel: number, t: number, period: number) {
    const w = TAU / period;
    return (
      (Math.sin(t * w + this.ph[channel % 10]) +
        0.6 * Math.sin(t * w * 1.71 + this.ph[(channel + 3) % 10]) +
        0.35 * Math.sin(t * w * 2.93 + this.ph[(channel + 7) % 10])) /
      1.6
    );
  }

  /** The host coral is its home: it may go in among the tentacles, and hides and sleeps there. */
  get livesInCoral() {
    return this.species.habits.home === 'coral';
  }

  /** The direction of the nose. */
  get dir() {
    return forward(this.yaw, this.pitch);
  }

  /** Set the goal. Everything not given in `options` is calm and neutral. */
  go(at: V3, speed: number, options: Partial<Intent> = {}) {
    this.intent = {
      at,
      speed: speed * this.pace,
      urgency: 0,
      face: null,
      facePitch: 0,
      roll: 0,
      through: false,
      lunge: 0,
      ...options,
    };
  }

  // ------------------------------------------------------------ steering

  /** Where to point and how fast to go, 20 times a second. */
  steer(mind: Mind) {
    const { TL, intent } = this;
    const toGoal = sub(intent.at, this.p);
    this.hovering = !intent.through && len(toGoal) < (this.hovering ? 0.9 : 0.4) * TL;
    this.urgency = intent.urgency;
    const away = this.awayFromOthers(mind);
    if (this.hovering) this.steerHover(mind.time, toGoal, away);
    else if (!this.backOut(mind, away)) this.steerTravel(mind, away);
  }

  /** Keep clear of others; the small give way sooner. */
  private awayFromOthers(mind: Mind): V3 {
    const away: V3 = [0, 0, 0];
    for (const other of mind.fish) {
      if (other === this) continue;
      const apart = sub(this.p, other.p);
      const gap = len(apart);
      const wanted = mind.spacing(this, other);
      if (gap >= wanted) continue;
      const push = ((wanted - gap) / wanted) * clamp(other.TL / this.TL, 0.5, 1.6);
      for (let i = 0; i < 3; i++) away[i] += (apart[i] / Math.max(gap, 1e-4)) * push;
    }
    return away;
  }

  /** Hold a place: slide gently towards it and face the way the intent asks. */
  private steerHover(t: number, toGoal: V3, away: V3) {
    const { TL, intent } = this;
    this.headwayTime = t;
    this.detour = null;
    const nose = this.dir;
    const ahead = dot(toGoal, nose);
    const aside = add(toGoal, nose, -ahead);
    const asideDistance = len(aside);
    const maxSlide = Math.min(0.3 * TL, 0.022);
    const slide = Math.min(1.1, maxSlide / Math.max(asideDistance, 1e-5));
    this.wishSpeed = intent.lunge || clamp((ahead / TL) * 1.1, -0.18, 0.3);
    // far off to one side: turn and swim there instead of sliding
    const lost = smooth(0.25, 1.1, asideDistance / TL);
    this.wishDrift = add(
      [aside[0] * slide * (1 - lost * 0.7), aside[1] * slide, aside[2] * slide * (1 - lost * 0.7)],
      away,
      0.03,
    );
    const face = intent.face ?? this.yaw + this.wob(0, t, 9) * 0.25;
    this.wishYaw =
      lost > 0.02 ? this.yaw + mix(wrap(face - this.yaw), wrap(yawOf(toGoal) - this.yaw), lost) : face;
    if (lost > 0.3) this.wishSpeed = Math.max(this.wishSpeed, 0.35 * lost);
    this.wishPitch = intent.facePitch + this.wob(1, t, 3.7) * 2 * RAD;
  }

  /**
   * Snout in a crevice and no way on: back out on the side fins and turn to open water, as fish do.
   * Returns true while doing so.
   */
  private backOut(mind: Mind, away: V3): boolean {
    const { TL, intent } = this;
    const t = mind.time;
    // easing into bed is slow on purpose
    const easingIntoBed = intent.at === this.nook;
    if (dist(this.p, this.headwayAt) > 0.3 * TL || intent.urgency > 1 || easingIntoBed) {
      this.headwayAt = [...this.p];
      this.headwayTime = t;
    }
    // among the tentacles hardly moving is normal
    if (t - this.headwayTime > NO_HEADWAY_SECONDS && !this.livesInCoral) {
      this.backingUntil = t + this.range(1.2, 2.0);
      this.headwayTime = t;
      this.detour = null;
    }
    if (t >= this.backingUntil) return false;
    const rock = mind.fieldFor(this).at(this.p);
    const out = unit(add(rock.n, this.dir, -0.8));
    this.wishSpeed = -0.35;
    this.wishDrift = add(add([0, 0, 0], out, 0.035), away, 0.02);
    this.wishYaw = yawOf(add(rock.n, this.dir, -0.3));
    this.wishPitch = 0;
    return true;
  }

  /** Swim to the goal: round what blocks the way, sliding along rock and glass. */
  private steerTravel(mind: Mind, away: V3) {
    const { TL, intent } = this;
    const t = mind.time;
    const toTarget = sub(this.nextPoint(mind), this.p);
    const distance = len(toTarget);
    const nose = this.dir;
    const { heading, room } = this.avoid(mind.fieldFor(this), mind.walls, unit(toTarget), nose);

    const course = unit(add(heading, away, 0.9));
    course[1] += this.wob(2, t, 4.3) * 0.05;
    const weave = this.wob(3, t, 5.1) * this.S.weave;
    this.wishYaw = Math.hypot(course[0], course[2]) > 0.12 ? yawOf(course) + weave : this.yaw;
    const rise = unit(course)[1];
    const maxPitch = this.steepest(Math.abs(toTarget[1]) / distance);
    this.wishPitch =
      clamp(Math.asin(clamp(rise, -1, 1)), -maxPitch, maxPitch) * (intent.urgency ? 1.25 : 0.85);

    const turnToGo = Math.abs(wrap(this.wishYaw - this.yaw));
    const arrivalSpeed = intent.through ? 9 : 0.25 + (distance / TL) * (intent.urgency ? 2.6 : 1.3);
    this.wishSpeed =
      Math.min(intent.speed * (1 + 0.18 * this.wob(4, t, 6)), arrivalSpeed) *
      mix(1, 0.3, smooth(0.5, 2.0, turnToGo)) *
      (intent.urgency > 1 ? Math.max(room, 0.5) : room);
    const heightOff = toTarget[1] - nose[1] * distance;
    this.wishDrift = add([0, clamp(heightOff * 0.6, -0.25 * TL, 0.25 * TL), 0], away, 0.015);
  }

  /** The goal itself, or if the way is blocked a point to go round by that sees both ends. */
  private nextPoint(mind: Mind): V3 {
    const { S, TL } = this;
    const t = mind.time;
    const goal = this.intent.at;
    const distance = dist(goal, this.p);
    // among the tentacles there is no way round, only the direct one
    const isInCoral = this.livesInCoral && distance < 0.1;
    if (distance <= 1.5 * TL || isInCoral) {
      this.detour = null;
      return goal;
    }
    if (this.detour && (t > this.detourUntil || dist(this.p, this.detour) < 0.7 * TL)) this.detour = null;
    const field = mind.fieldFor(this);
    const radius = S.girth * TL + S.clear * 0.6;
    if (!this.detour && goal !== this.nook && !field.open(this.p, goal, radius)) {
      let shortest = Infinity;
      for (let i = 0; i < 20; i++) {
        const point = mind.somewhere(this, S.girth * TL + S.clear);
        const length = dist(this.p, point) + dist(point, goal);
        if (length < shortest && field.open(this.p, point, radius) && field.open(point, goal, radius * 0.7)) {
          shortest = length;
          this.detour = point;
        }
      }
      this.detourUntil = t + 4;
      if (!this.detour) {
        this.detour = mind.somewhere(this, S.girth * TL + S.clear);
        this.detourUntil = t + 1.2;
      }
    }
    return this.detour ?? goal;
  }

  /**
   * Bend a heading away from rock and walls, tested at the body and two points ahead of the nose.
   * Near a surface the part of the wish that points into it is removed, so the fish slides along,
   * and a push outward is added. `room` (0.2..1) says how far to slow down.
   */
  private avoid(field: Field, walls: Wall[], wish: V3, nose: V3): { heading: V3; room: number } {
    const { S, TL } = this;
    // a feeding fish dares to go closer
    const caution = this.state === 'feed' ? 0.25 : 1;
    const reach = clamp(this.u * 0.5, 0.45, 2) * TL;
    let heading = wish;
    let room = 1;
    for (const ahead of [0, 0.6, 1]) {
      const probe = add(this.p, nose, ahead * reach + 0.3 * TL * (ahead ? 1 : 0));

      const rock = field.at(probe);
      const comfort = S.clear * 2 + S.girth * TL;
      const gap = rock.d - S.girth * TL * 0.6;
      if (gap < comfort) {
        // 0 at a comfortable distance, 1 when touching
        const closeness = clamp(1 - gap / comfort, 0, 1);
        const into = Math.min(dot(heading, rock.n), 0);
        heading = add(heading, rock.n, -into * closeness * 1.2 + closeness * closeness * 0.9 * caution);
        if (ahead) room = Math.min(room, clamp(gap / comfort + 0.25, 0.2, 1));
      }

      for (const wall of walls) {
        const wallGap = dot(probe, wall.n) - wall.at - S.wall * caution;
        // sand and surface matter from half as far as the glass
        const wallComfort = 0.08 * (wall.n[1] ? 0.5 : 1);
        if (wallGap < wallComfort) {
          const closeness = clamp(1 - wallGap / wallComfort, 0, 1.4);
          const into = Math.min(dot(heading, wall.n), 0);
          heading = add(heading, wall.n, (-into * closeness + closeness * closeness * 0.7) * caution);
        }
      }
    }
    return { heading, room };
  }

  /** Largest climb or dive angle; `steepness` is 0 for a level goal, 1 for one overhead. */
  private steepest(steepness: number): number {
    const { S } = this;
    const toBed = this.intent.at === this.nook || this.intent.at === this.door;
    // steep only when the goal is right above or below
    const extra = (toBed ? S.bedExtra : S.steepExtra) * smooth(0.65, 0.95, steepness);
    return S.pitch * (toBed ? S.bedTilt : 1) * (1 + extra);
  }

  // ------------------------------------------------------------ moving

  /**
   * One 1/60 s step of the body: bend first, then turn; stroke, glide or brake; give way to the
   * water.
   */
  move(mind: Mind) {
    const t = mind.time;
    const speed = Math.max(this.u, 0);
    this.turnBody(t, speed);
    const { gliding, braking } = this.swim(speed);
    this.travel(mind);

    const motion: Motion = {
      speed,
      gliding,
      braking,
      calm: this.hovering || speed < 0.35,
      turn: clamp(this.turning / (120 * RAD), -1, 1),
    };
    this.beatSideFins(t, motion);
    this.beatTail(t, motion);
    this.moveSmallParts(t, motion);

    const { c } = this;
    c.x = this.p[0];
    c.y = this.p[1];
    c.z = this.p[2];
    c.yaw = this.yaw;
    c.pitch = this.pitch;
    c.roll = this.roll;
  }

  /** A limit from LIMITS, blended for the urgency of the moment. */
  private limit([calm, hurry, escape]: readonly [number, number, number]) {
    const g = this.urgency;
    return g <= 1 ? mix(calm, hurry, Math.max(g, 0)) : mix(hurry, escape, g - 1);
  }

  /** One of three values, by urgency. */
  private byUrgency(calm: number, hurry: number, escape: number) {
    return this.urgency > 1 ? escape : this.urgency > 0.5 ? hurry : calm;
  }

  /** Turn towards the wished heading; the body bends first and the turn follows. */
  private turnBody(t: number, speed: number) {
    const { S, c, urgency } = this;
    const lag = this.byUrgency(0.09, 0.05, 0.02);

    const yawError = wrap(this.wishYaw - this.yaw);
    const maxYawRate =
      this.limit(LIMITS.turn) * (urgency < 0.5 ? mix(0.62, 0.95, smooth(0.1, 0.8, speed)) : 0.97);
    const wishedYawRate = clamp(yawError * this.byUrgency(3.0, 6.5, 16), -maxYawRate, maxYawRate);
    this.turning = follow(this.turning, wishedYawRate, STEP, lag);
    this.yawRate = follow(this.yawRate, this.turning, STEP, lag);
    this.yaw += this.yawRate * STEP;
    const bend = S.bend * Math.tanh(this.turning / (150 * RAD));
    c.bendFront += (bend - c.bendFront) * Math.min(STEP / 0.05, 1);
    c.bendRear = follow(c.bendRear, c.bendFront, STEP, urgency > 1 ? 0.05 : 0.12);

    const maxPitchRate = this.limit(LIMITS.pitchRate) * 0.97;
    const wishedPitchRate = clamp(
      (this.wishPitch - this.pitch) * (urgency > 0.5 ? 6 : 2.6),
      -maxPitchRate,
      maxPitchRate,
    );
    this.pitchRate = follow(this.pitchRate, wishedPitchRate, STEP, lag * 1.3);
    this.pitch += this.pitchRate * STEP;
    c.bendPitch = follow(c.bendPitch, clamp(this.pitchRate * 0.12, -0.12, 0.12), STEP, 0.1);

    const bank =
      -S.bank * clamp(this.yawRate / (110 * RAD), -1.6, 1.6) * smooth(0.1, 0.7, speed) +
      this.intent.roll * (this.hovering ? 1 : 0) +
      this.wob(5, t, 4.1) * 1.2 * RAD;
    this.roll = follow(this.roll, bank, STEP, 0.22);

    // the eyes look where it is about to turn
    const gaze = clamp(yawError * 0.4, -6 * RAD, 6 * RAD) + this.wob(6, t, 1.9) * 2 * RAD;
    c.eyeYaw = follow(c.eyeYaw, gaze, STEP, 0.05);
  }

  /** Change the forward speed: by strokes, by gliding between them, or by braking. */
  private swim(speed: number): { gliding: boolean; braking: number } {
    const { S, urgency } = this;
    const maxAccel = this.limit(LIMITS.accel) * 0.95;
    const wish =
      this.wishSpeed + (this.hovering ? 0.16 * Math.min(Math.abs(this.yawRate) / (60 * RAD), 1) : 0);
    const travelling = !this.hovering && wish > 0.3 && urgency < 1.5;
    if (travelling) {
      if (this.glideLeft > 0) this.glideLeft -= STEP;
      else if ((this.strokeLeft -= STEP) <= 0) {
        this.glideLeft = this.rnd() < S.glide * 1.7 + 0.1 ? this.range(0.3, 1.2) * (0.4 + S.glide * 1.6) : 0;
        this.strokeLeft = this.range(0.7, 2.0) * (1.25 - S.glide);
        this.strokeStrength = this.range(0.92, 1.42);
      }
    } else this.glideLeft = 0;

    const gliding = this.glideLeft > 0 && speed > wish * 0.45;
    let braking = 0;
    let accel: number;
    if (this.u > wish * 1.35 + 0.12) {
      accel = (wish - this.u) / 0.28;
      braking = clamp((this.u - wish) / 0.8, 0, 1);
    } else if (gliding) accel = -this.u / S.coast;
    else {
      const target = travelling ? wish * this.strokeStrength : wish;
      accel = (target - this.u) / this.byUrgency(0.32, 0.14, 0.05);
    }
    this.accel +=
      (clamp(accel, -maxAccel, maxAccel) - this.accel) * Math.min(STEP / (urgency > 1 ? 0.02 : 0.06), 1);
    this.u += this.accel * STEP;
    return { gliding, braking };
  }

  /** Move through the water and with it, and notice when that leads nowhere. */
  private travel(mind: Mind) {
    const { S, TL } = this;
    const t = mind.time;
    // water moves the fish first; it answers about a third of a second later
    const flow = water(this.p, t + mind.waterLead);
    const yielding = S.surge * (this.asleep ? 0.4 : 1) * (1 - this.cover * 0.5);
    for (let i = 0; i < 3; i++) {
      this.drift[i] = follow(this.drift[i], this.wishDrift[i], STEP, 0.35);
      // the steady 0.03 m/s along x drift is left out: the fish swims against that all the time
      this.pushed[i] = follow(this.pushed[i], (flow[i] - (i ? 0 : 0.03)) * yielding, STEP, 0.15);
    }
    const nose = this.dir;
    const old = this.p;
    this.p = [0, 1, 2].map(
      (i) => old[i] + (nose[i] * this.u * TL + this.drift[i] + this.pushed[i]) * STEP,
    ) as V3;
    // a slow rise and fall of about a millimetre per second
    this.p[1] += Math.cos((t * TAU) / 3.3 + this.ph[8]) * 0.0012 * STEP;
    mind.keepOut(this);

    const hardlyMoved = dist(old, this.p) < 0.04 * TL * STEP * 10;
    this.stuckFor = !this.hovering && hardlyMoved ? this.stuckFor + STEP : 0;
    if (this.stuckFor > 1.5) {
      this.stuckFor = 0;
      this.detour = null;
      this.left = 0;
    }
  }

  /** Side fins: they row at low speed, fold in a glide, and spread to brake and to turn. */
  private beatSideFins(t: number, motion: Motion) {
    const { S, c } = this;
    const { speed, gliding, braking, calm } = motion;
    const turnLeft = Math.max(motion.turn, 0);
    const turnRight = Math.max(-motion.turn, 0);

    const { asleepBeat, asleepFanning = 1 } = this.species.habits;
    const fanning = this.asleep ? asleepFanning : 1;
    const hz =
      this.asleep && asleepBeat !== undefined
        ? asleepBeat
        : Math.min(S.pec[0] + S.pec[1] * speed, S.pec[2]) * this.pace * fanning;
    this.pecHz = follow(this.pecHz, hz, STEP, 0.15);
    const halfBeat = S.alternate ? 0.5 * smooth(1.1, 0.7, speed) : 0;
    c.pecL += this.pecHz * STEP * (1 - 0.25 * turnLeft);
    const gap = wrap((c.pecL + halfBeat + 0.06 * Math.sin(this.ph[9]) - c.pecR) * TAU) / TAU;
    c.pecR += this.pecHz * STEP + (gap * STEP) / 0.5;

    const rowing = this.rowing(t, motion);
    const rate = STEP / 0.12;
    c.sweepL += (S.sweep * rowing * (1 - 0.7 * turnLeft) - c.sweepL) * rate;
    c.sweepR += (S.sweep * rowing * (1 - 0.7 * turnRight) - c.sweepR) * rate;

    const folded = gliding || (speed > S.tail[1] && braking < 0.2);
    const rest = folded ? -0.5 : calm ? 0.12 : 0.05;
    const turnFlare = calm ? 0.3 : 0.9;
    c.flareL += (mix(rest, 0.62, clamp(braking + turnLeft * turnFlare, 0, 1)) - c.flareL) * rate;
    c.flareR += (mix(rest, 0.62, clamp(braking + turnRight * turnFlare, 0, 1)) - c.flareR) * rate;
  }

  /** Share of the full side fin stroke in use. */
  private rowing(t: number, { speed, gliding, braking, calm }: Motion) {
    if (gliding) return 0.04;
    if (braking > 0.2) return 0.25;
    if (calm) return 0.5 + 0.12 * this.wob(7, t, 2.7);
    return speed > this.S.tail[1] ? 0.12 : 1;
  }

  /** Tail: idle at low speed, in full use at high speed or when accelerating hard. */
  private beatTail(t: number, { speed, gliding, braking, turn }: Motion) {
    const { S, c } = this;
    let gain =
      gliding || braking > 0.3
        ? 0
        : Math.max(smooth(S.tail[0], S.tail[1], speed), smooth(1.5, 6, this.accel) * 0.9);
    let beat = Math.max(1, 1.6 * speed + Math.max(this.accel, 0) * 0.12);
    if (S.waddles) {
      const waddle = this.asleep ? 0.06 : 0.27 + 0.1 * this.wob(8, t, 5.3);
      gain = gliding ? 0.12 : Math.max(gain * 1.15, waddle * (1 + 0.6 * smooth(0.1, 0.6, speed)));
      beat = Math.max(1.5 + 0.9 * speed, beat);
      if (this.wiggle > 0) {
        gain = 0.55 * this.wiggle;
        beat = 3.5 * this.pace;
      }
    } else gain = Math.max(gain, 0.05 + 0.05 * Math.abs(turn));
    const { wave } = this;
    wave.gain = follow(wave.gain, gain, STEP, gain > wave.gain ? 0.09 : 0.2);
    wave.hz = follow(wave.hz, Math.min(beat, 14) * mix(1, this.pace, 0.5), STEP, 0.12);
    c.tailGain = wave.gain;
    c.tailPhase += wave.hz * STEP;
  }

  /** Upright fins, ripple, shiver and mouth, and the change of colour at night or in alarm. */
  private moveSmallParts(t: number, motion: Motion) {
    const { c } = this;
    c.spread = follow(c.spread, clamp(this.finSpread(t, motion), 0, 1), STEP, 0.25);
    c.ripple += STEP * (1 + 0.5 * this.pace);
    c.shiver = follow(c.shiver, this.shiverWant, STEP, 0.12);
    c.shiverPhase += 7 * STEP * this.pace;
    c.mouth = this.mouthOpening(t);
    this.chew -= STEP;
    c.night = follow(c.night, this.asleep ? 1 : 0, STEP, 20);
    const alarmed = t < this.calmAt;
    c.alarm = follow(c.alarm, alarmed ? 1 : 0, STEP, alarmed ? 0.15 : 3);
  }

  /** How far the back and belly fins stand up: 0 folded, 1 raised. */
  private finSpread(t: number, { speed, gliding, braking, calm, turn }: Motion) {
    if (braking > 0.2 || this.wiggle > 0) return 1;
    if (gliding) return 0.2;
    if (this.asleep) return 0.25;
    if (calm) return 0.88 + 0.12 * this.wob(9, t, 6);
    return mix(0.75, 0.35, smooth(0.3, 1.5, speed)) + 0.4 * Math.abs(turn);
  }

  /** Quiet breathing, or a quick snap while `chew` runs down from 0.15 s. */
  private mouthOpening(t: number) {
    if (this.chew > 0.09) return smooth(0.15, 0.09, this.chew);
    if (this.chew > 0) return smooth(0, 0.09, this.chew);
    return 0.1 + 0.1 * Math.sin(t * TAU * 0.9 * this.pace + this.ph[4]);
  }
}
