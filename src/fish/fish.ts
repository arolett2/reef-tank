// One fish: who it is, where it is, what it wants and what it remembers. Behaviour files set a goal
// with go(); steering.ts turns that into a wish; moving.ts carries it out, and fins.ts follows.
import type { Vec3 } from '../tank';
import type { Activity, ActivityName, Doing } from './activity';
import { Fins } from './fins';
import type { GrazingMemory } from './lives/grazing';
import type { Bearing, School } from './lives/school';
import type { Mind } from './mind';
import { Moving } from './moving';
import type { Bed } from './night';
import { POSE_CHANNELS, type Pose } from './pose';
import type { FishSpecies } from './species/species';
import { Steering } from './steering';
import { TAU, forward, randomNumbers } from './vec';

/** What a fish currently wants to do. */
interface Intent {
  /** The point to reach. */
  at: Vec3;
  /** In body lengths per second. */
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
  /** Where on the way to its bed in the rock `at` is, for a fish that goes there; see `Bed`. */
  toBed: keyof Bed | null;
}

/** Number of the wander phase that the rhythm of a grazing fish stands in for. */
const GRAZING_RHYTHM = 2;

export class Fish {
  /** Position in metres, and heading in radians. */
  position: Vec3 = [0, 0.3, -0.25];
  yaw = 0;
  pitch = 0;
  roll = 0;
  /** Forward speed in body lengths per second, and turn rate in radians per second. */
  speed = 0;
  yawRate = 0;
  /** The pose now and one step ago. */
  pose = Object.fromEntries(POSE_CHANNELS.map((channel) => [channel, 0])) as Pose;
  previousPose = { ...this.pose };

  /** What it is doing, the seconds left of that, and the place it is about. */
  activity: Activity = { name: 'start' };
  secondsLeft = 0;
  place: Vec3 = [0, 0, 0];
  intent: Intent = {
    at: [0, 0.3, -0.25],
    speed: 0,
    urgency: 0,
    face: null,
    facePitch: 0,
    roll: 0,
    through: false,
    lunge: 0,
    toBed: null,
  };

  /** This fish's own random numbers, from 0 to 1. */
  readonly random: () => number;
  /** Fixed angles that set its slow wanderings going, so that no two fish wander alike. */
  readonly wanderPhases: readonly number[];
  /** Personal speed factor, courage 0..1 and colour shift -1..1. */
  readonly pace: number;
  readonly bold: number;
  readonly tint: number;
  /** Radius of its body, in metres. */
  readonly radius: number;

  // Company. The mind sets these once, when the whole stock is known.
  /** All fish of its species in stock order, itself included, and its own index among them. */
  mates: readonly Fish[] = [this];
  rank = 0;
  /** The group it swims in; null if its home is not a school. */
  school: School | null = null;

  // What it remembers from one activity to the next.
  /** Its place in the school, relative to the centre, and the way it turns there. */
  slot: Vec3 = [0, 0, 0];
  bearing: Bearing = { angle: 0, turn: 1 };
  /** Only used by fish that graze. */
  readonly grazing: GrazingMemory;
  /** When it will bolt (null for never), what from, and when it has calmed down again. */
  boltsAt: number | null = null;
  boltsFrom: Vec3 = [0, 0, 0];
  calmAt = 0;
  /** When it notices food (null: none about), flakes it still wants, and those eaten at this feeding. */
  noticesFoodAt: number | null = null;
  hunger = 0;
  bites = 0;
  /** Its bed, and when it turns in (null by day). */
  bed: Bed = { nook: [0, 0, 0], door: [0, 0, 0] };
  bedAt: number | null = null;
  asleep = false;

  // What the body does besides swimming.
  /** Seconds left of the current snap of the mouth; it goes on counting below 0. */
  snapSeconds = 0;
  /** 0..1, set anew at every thought: greeting shiver, wriggling in the coral, shelter from the water. */
  shiverWant = 0;
  wiggle = 0;
  cover = 0;

  private readonly steering = new Steering(this);
  private readonly moving = new Moving(this, this.steering);
  private readonly fins = new Fins(this);

  constructor(
    readonly id: number,
    /** Key of the species in its list. */
    readonly kind: string,
    readonly species: FishSpecies,
    /** Total length in metres. */
    readonly length: number,
    seed: number,
  ) {
    this.radius = species.body.girth * length;
    this.random = randomNumbers(seed * 7919 + id * 104729 + 17);
    for (let i = 0; i < 4; i++) this.random();
    this.wanderPhases = Array.from({ length: 10 }, () => this.random() * TAU);
    this.grazing = { secondsLeft: 0, way: 1, normal: [0, 1, 0], rhythm: this.wanderPhases[GRAZING_RHYTHM] };
    this.pace = 0.9 + 0.2 * this.random();
    this.bold = this.random();
    this.tint = this.random() * 2 - 1;
    this.pose.finPhaseL = this.random();
    this.pose.finPhaseR = this.pose.finPhaseL + 0.5;
    this.pose.tailPhase = this.random();
    this.pose.ripple = this.random() * 9;
  }

  /** A random number between a and b. */
  range(a: number, b: number) {
    return a + (b - a) * this.random();
  }

  /** Slow wandering value in -1..1, own to this fish; period in seconds. */
  wander(channel: number, time: number, period: number) {
    const speed = TAU / period;
    return (
      (Math.sin(time * speed + this.wanderPhase(channel)) +
        0.6 * Math.sin(time * speed * 1.71 + this.wanderPhase(channel + 3)) +
        0.35 * Math.sin(time * speed * 2.93 + this.wanderPhase(channel + 7))) /
      1.6
    );
  }

  /** One of the angles is the rhythm of its pecks: a grazing fish wanders differently at every patch. */
  private wanderPhase(channel: number) {
    const index = channel % this.wanderPhases.length;
    return index === GRAZING_RHYTHM ? this.grazing.rhythm : this.wanderPhases[index];
  }

  /** The host coral is its home: it may go in among the tentacles, and hides and sleeps there. */
  get livesInCoral() {
    return this.species.habits.home === 'coral';
  }

  /** The direction of the nose. */
  get direction() {
    return forward(this.yaw, this.pitch);
  }

  /** Start an activity that lasts this long. Returns it. */
  begin<Name extends ActivityName>(activity: Doing<Name>, seconds: number): Doing<Name> {
    this.activity = activity;
    this.secondsLeft = seconds;
    return activity;
  }

  /** The current activity if it is this one and has time left, or null. */
  ongoing<Name extends ActivityName>(name: Name): Doing<Name> | null {
    const isOngoing = this.activity.name === name && this.secondsLeft > 0;
    return isOngoing ? (this.activity as Doing<Name>) : null;
  }

  /** Set the goal. Everything not given in `options` is calm and neutral. */
  go(at: Vec3, speed: number, options: Partial<Intent> = {}) {
    this.intent = {
      at,
      speed: speed * this.pace,
      urgency: 0,
      face: null,
      facePitch: 0,
      roll: 0,
      through: false,
      lunge: 0,
      toBed: null,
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
    const { pose } = this;
    pose.x = this.position[0];
    pose.y = this.position[1];
    pose.z = this.position[2];
    pose.yaw = this.yaw;
    pose.pitch = this.pitch;
    pose.roll = this.roll;
  }
}
