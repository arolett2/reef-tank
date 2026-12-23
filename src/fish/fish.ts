// One fish: who it is, where it is, what it wants and what it remembers. Behaviour files set a goal
// with go(); steering.ts turns that into a wish; moving.ts carries it out, and fins.ts follows.
import { Fins } from './fins';
import type { School } from './lives/school';
import type { Mind } from './mind';
import { Moving } from './moving';
import { CH, type Pose } from './pose';
import type { Body, FishSpecies, Habits } from './species/species';
import { Steering } from './steering';
import { TAU, forward, random, type V3 } from './vec';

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

export class Fish {
  /** Position in metres, and heading in radians. */
  p: V3 = [0, 0.3, -0.25];
  yaw = 0;
  pitch = 0;
  roll = 0;
  /** Forward speed in TL per second, and turn rate in radians per second. */
  u = 0;
  yawRate = 0;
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

  /** How this fish moves and eats, from its species. */
  readonly S: Body & Pick<Habits, 'notice' | 'appetite'>;

  private readonly steering = new Steering(this);
  private readonly moving = new Moving(this, this.steering);
  private readonly fins = new Fins(this);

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

  /** Where to point and how fast to go, 20 times a second. */
  steer(mind: Mind) {
    this.steering.steer(mind);
  }

  /** One step of the body and its fins. */
  move(mind: Mind) {
    const motion = this.moving.step(mind);
    this.fins.step(mind.time, motion);
    const { c } = this;
    c.x = this.p[0];
    c.y = this.p[1];
    c.z = this.p[2];
    c.yaw = this.yaw;
    c.pitch = this.pitch;
    c.roll = this.roll;
  }
}
