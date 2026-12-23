// How a fish carries out what steering.ts wishes: the body bends first and the turn follows; it strokes,
// glides or brakes; and it gives way to the water.
import type { Vec3 } from '../tank';
import { STEP } from './clock';
import type { Fish } from './fish';
import type { Mind } from './mind';
import type { Steering } from './steering';
import { RAD, TAU, clamp, dist, follow, mix, smooth, wrap } from './vec';
import { water } from './water';

/**
 * What no fish exceeds, by urgency: 0 calm, 1 hurry, 2 escape. Turn rates (radians per second) are
 * from docs/m0/FISH.md section 5; accelerations (body lengths per second squared) are ours, it gives none.
 */
export const LIMITS = {
  turn: [90 * RAD, 300 * RAD, 1500 * RAD],
  pitchRate: [70 * RAD, 200 * RAD, 700 * RAD],
  accel: [4, 14, 90],
} as const;

/** What the body is doing in one step; the fins follow from it. */
export interface Motion {
  /** Forward speed at the start of the step in body lengths per second, never negative. */
  speed: number;
  /** Change of the forward speed, in body lengths per second squared. */
  accel: number;
  gliding: boolean;
  /** 0 not braking, 1 braking hard. */
  braking: number;
  /** Holding still or barely moving. */
  calm: boolean;
  /** How hard it turns: 1 left, -1 right. */
  turn: number;
}

export class Moving {
  private accel = 0;
  /** Turn rate the body is bent for; the real one, fish.yawRate, follows it. */
  private turning = 0;
  private pitchRate = 0;
  /** Slow whole-body correction, and velocity given by the water, in m/s. */
  private drift: Vec3 = [0, 0, 0];
  private pushed: Vec3 = [0, 0, 0];
  /** Seconds left of the current glide, then of the current bout of strokes, and its strength. */
  private glideLeft = 0;
  private strokeLeft = 1;
  private strokeStrength = 1.15;
  /** Seconds spent hardly moving while trying to travel. */
  private stuckFor = 0;

  constructor(
    private readonly fish: Fish,
    private readonly steering: Steering,
  ) {}

  /** One step of the body. */
  step(mind: Mind): Motion {
    const speed = Math.max(this.fish.speed, 0);
    this.turnBody(mind.time, speed);
    const { gliding, braking } = this.swim(speed);
    this.travel(mind);
    return {
      speed,
      accel: this.accel,
      gliding,
      braking,
      calm: this.steering.hovering || speed < 0.35,
      turn: clamp(this.turning / (120 * RAD), -1, 1),
    };
  }

  /** Turn towards the wished heading; the body bends first and the turn follows. */
  private turnBody(time: number, speed: number) {
    const { fish } = this;
    const { pose } = fish;
    const { body } = fish.species;
    const { urgency } = fish.intent;
    const { wish, hovering } = this.steering;
    const lag = this.byUrgency(0.09, 0.05, 0.02);

    const yawError = wrap(wish.yaw - fish.yaw);
    const maxYawRate =
      this.limit(LIMITS.turn) * (urgency < 0.5 ? mix(0.62, 0.95, smooth(0.1, 0.8, speed)) : 0.97);
    const wishedYawRate = clamp(yawError * this.byUrgency(3.0, 6.5, 16), -maxYawRate, maxYawRate);
    this.turning = follow(this.turning, wishedYawRate, STEP, lag);
    fish.yawRate = follow(fish.yawRate, this.turning, STEP, lag);
    fish.yaw += fish.yawRate * STEP;
    const bend = body.bend * Math.tanh(this.turning / (150 * RAD));
    pose.bendFront += (bend - pose.bendFront) * Math.min(STEP / 0.05, 1);
    pose.bendRear = follow(pose.bendRear, pose.bendFront, STEP, urgency > 1 ? 0.05 : 0.12);

    const maxPitchRate = this.limit(LIMITS.pitchRate) * 0.97;
    const wishedPitchRate = clamp(
      (wish.pitch - fish.pitch) * (urgency > 0.5 ? 6 : 2.6),
      -maxPitchRate,
      maxPitchRate,
    );
    this.pitchRate = follow(this.pitchRate, wishedPitchRate, STEP, lag * 1.3);
    fish.pitch += this.pitchRate * STEP;
    pose.bendPitch = follow(pose.bendPitch, clamp(this.pitchRate * 0.12, -0.12, 0.12), STEP, 0.1);

    const bank =
      -body.bank * clamp(fish.yawRate / (110 * RAD), -1.6, 1.6) * smooth(0.1, 0.7, speed) +
      fish.intent.roll * (hovering ? 1 : 0) +
      fish.wander(5, time, 4.1) * 1.2 * RAD;
    fish.roll = follow(fish.roll, bank, STEP, 0.22);

    // the eyes look where it is about to turn
    const gaze = clamp(yawError * 0.4, -6 * RAD, 6 * RAD) + fish.wander(6, time, 1.9) * 2 * RAD;
    pose.eyeYaw = follow(pose.eyeYaw, gaze, STEP, 0.05);
  }

  /** Change the forward speed: by strokes, by gliding between them, or by braking. */
  private swim(speed: number): { gliding: boolean; braking: number } {
    const { fish } = this;
    const { body } = fish.species;
    const { urgency } = fish.intent;
    const { wish, hovering } = this.steering;
    const maxAccel = this.limit(LIMITS.accel) * 0.95;
    const wanted = wish.speed + (hovering ? 0.16 * Math.min(Math.abs(fish.yawRate) / (60 * RAD), 1) : 0);
    const travelling = !hovering && wanted > 0.3 && urgency < 1.5;
    if (travelling) {
      if (this.glideLeft > 0) this.glideLeft -= STEP;
      else if ((this.strokeLeft -= STEP) <= 0) {
        this.glideLeft =
          fish.random() < body.glide * 1.7 + 0.1 ? fish.range(0.3, 1.2) * (0.4 + body.glide * 1.6) : 0;
        this.strokeLeft = fish.range(0.7, 2.0) * (1.25 - body.glide);
        this.strokeStrength = fish.range(0.92, 1.42);
      }
    } else this.glideLeft = 0;

    const gliding = this.glideLeft > 0 && speed > wanted * 0.45;
    let braking = 0;
    let accel: number;
    if (fish.speed > wanted * 1.35 + 0.12) {
      accel = (wanted - fish.speed) / 0.28;
      braking = clamp((fish.speed - wanted) / 0.8, 0, 1);
    } else if (gliding) accel = -fish.speed / body.coast;
    else {
      const target = travelling ? wanted * this.strokeStrength : wanted;
      accel = (target - fish.speed) / this.byUrgency(0.32, 0.14, 0.05);
    }
    this.accel +=
      (clamp(accel, -maxAccel, maxAccel) - this.accel) * Math.min(STEP / (urgency > 1 ? 0.02 : 0.06), 1);
    fish.speed += this.accel * STEP;
    return { gliding, braking };
  }

  /** Move through the water and with it, and notice when that leads nowhere. */
  private travel(mind: Mind) {
    const { fish } = this;
    const { length } = fish;
    const { body } = fish.species;
    const { wish, hovering } = this.steering;
    const { time } = mind;
    // water moves the fish first; it answers about a third of a second later
    const flow = water(fish.position, time + mind.waterLead);
    const yielding = body.surge * (fish.asleep ? 0.4 : 1) * (1 - fish.cover * 0.5);
    for (let i = 0; i < 3; i++) {
      this.drift[i] = follow(this.drift[i], wish.drift[i], STEP, 0.35);
      // the steady 0.03 m/s along x drift is left out: the fish swims against that all the time
      this.pushed[i] = follow(this.pushed[i], (flow[i] - (i ? 0 : 0.03)) * yielding, STEP, 0.15);
    }
    const nose = fish.direction;
    const old = fish.position;
    fish.position = [0, 1, 2].map(
      (i) => old[i] + (nose[i] * fish.speed * length + this.drift[i] + this.pushed[i]) * STEP,
    ) as Vec3;
    // a slow rise and fall of about a millimetre per second
    fish.position[1] += Math.cos((time * TAU) / 3.3 + fish.wanderPhases[8]) * 0.0012 * STEP;
    mind.keepOut(fish);

    const hardlyMoved = dist(old, fish.position) < 0.04 * length * STEP * 10;
    this.stuckFor = !hovering && hardlyMoved ? this.stuckFor + STEP : 0;
    if (this.stuckFor > 1.5) {
      this.stuckFor = 0;
      this.steering.forgetDetour();
      fish.secondsLeft = 0;
    }
  }

  /** A limit from LIMITS, blended for the urgency of the moment. */
  private limit([calm, hurry, escape]: readonly [number, number, number]) {
    const { urgency } = this.fish.intent;
    return urgency <= 1 ? mix(calm, hurry, Math.max(urgency, 0)) : mix(hurry, escape, urgency - 1);
  }

  /** One of three values, by urgency. */
  private byUrgency(calm: number, hurry: number, escape: number) {
    const { urgency } = this.fish.intent;
    return urgency > 1 ? escape : urgency > 0.5 ? hurry : calm;
  }
}
