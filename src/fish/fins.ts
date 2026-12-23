// The fins of a fish and its small parts: how they beat, fold and spread follows from what the body is
// doing. The result is written into the fish's pose; nothing here moves the fish.
import { STEP } from './clock';
import type { Fish } from './fish';
import type { Motion } from './moving';
import { TAU, clamp, follow, mix, smooth, wrap } from './vec';

export class Fins {
  /** Side fin beats per second. */
  private sideFinHz = 2;
  /** Tail wave: size and beats per second. */
  private wave = { gain: 0, hz: 1 };

  constructor(private readonly fish: Fish) {}

  /** One step of everything that beats, folds or changes colour. */
  step(time: number, motion: Motion) {
    this.beatSideFins(time, motion);
    this.beatTail(time, motion);
    this.moveSmallParts(time, motion);
  }

  /** Side fins: they row at low speed, fold in a glide, and spread to brake and to turn. */
  private beatSideFins(time: number, motion: Motion) {
    const { fish } = this;
    const { pose } = fish;
    const { body } = fish.species;
    const { speed, gliding, braking, calm } = motion;
    const turnLeft = Math.max(motion.turn, 0);
    const turnRight = Math.max(-motion.turn, 0);

    const { asleepBeat, asleepFanning = 1 } = fish.species.habits;
    const { atRest, perSpeed, max } = body.sideFinBeat;
    const fanning = fish.asleep ? asleepFanning : 1;
    const hz =
      fish.asleep && asleepBeat !== undefined
        ? asleepBeat
        : Math.min(atRest + perSpeed * speed, max) * fish.pace * fanning;
    this.sideFinHz = follow(this.sideFinHz, hz, STEP, 0.15);
    const halfBeat = body.alternate ? 0.5 * smooth(1.1, 0.7, speed) : 0;
    pose.finPhaseL += this.sideFinHz * STEP * (1 - 0.25 * turnLeft);
    const gap =
      wrap((pose.finPhaseL + halfBeat + 0.06 * Math.sin(fish.wanderPhases[9]) - pose.finPhaseR) * TAU) / TAU;
    pose.finPhaseR += this.sideFinHz * STEP + (gap * STEP) / 0.5;

    const rowing = this.rowing(time, motion);
    const rate = STEP / 0.12;
    pose.sweepL += (body.sweep * rowing * (1 - 0.7 * turnLeft) - pose.sweepL) * rate;
    pose.sweepR += (body.sweep * rowing * (1 - 0.7 * turnRight) - pose.sweepR) * rate;

    const folded = gliding || (speed > body.tail[1] && braking < 0.2);
    const rest = folded ? -0.5 : calm ? 0.12 : 0.05;
    const turnFlare = calm ? 0.3 : 0.9;
    pose.flareL += (mix(rest, 0.62, clamp(braking + turnLeft * turnFlare, 0, 1)) - pose.flareL) * rate;
    pose.flareR += (mix(rest, 0.62, clamp(braking + turnRight * turnFlare, 0, 1)) - pose.flareR) * rate;
  }

  /** Share of the full side fin stroke in use. */
  private rowing(time: number, { speed, gliding, braking, calm }: Motion) {
    const { fish } = this;
    if (gliding) return 0.04;
    if (braking > 0.2) return 0.25;
    if (calm) return 0.5 + 0.12 * fish.wander(7, time, 2.7);
    return speed > fish.species.body.tail[1] ? 0.12 : 1;
  }

  /** Tail: idle at low speed, in full use at high speed or when accelerating hard. */
  private beatTail(time: number, { speed, accel, gliding, braking, turn }: Motion) {
    const { fish } = this;
    const { pose } = fish;
    const { body } = fish.species;
    let gain =
      gliding || braking > 0.3
        ? 0
        : Math.max(smooth(body.tail[0], body.tail[1], speed), smooth(1.5, 6, accel) * 0.9);
    let beat = Math.max(1, 1.6 * speed + Math.max(accel, 0) * 0.12);
    if (body.waddles) {
      const waddle = fish.asleep ? 0.06 : 0.27 + 0.1 * fish.wander(8, time, 5.3);
      gain = gliding ? 0.12 : Math.max(gain * 1.15, waddle * (1 + 0.6 * smooth(0.1, 0.6, speed)));
      beat = Math.max(1.5 + 0.9 * speed, beat);
      if (fish.wiggle > 0) {
        gain = 0.55 * fish.wiggle;
        beat = 3.5 * fish.pace;
      }
    } else gain = Math.max(gain, 0.05 + 0.05 * Math.abs(turn));
    const { wave } = this;
    wave.gain = follow(wave.gain, gain, STEP, gain > wave.gain ? 0.09 : 0.2);
    wave.hz = follow(wave.hz, Math.min(beat, 14) * mix(1, fish.pace, 0.5), STEP, 0.12);
    pose.tailGain = wave.gain;
    pose.tailPhase += wave.hz * STEP;
  }

  /** Upright fins, ripple, shiver and mouth, and the change of colour at night or in alarm. */
  private moveSmallParts(time: number, motion: Motion) {
    const { fish } = this;
    const { pose } = fish;
    pose.spread = follow(pose.spread, clamp(this.finSpread(time, motion), 0, 1), STEP, 0.25);
    pose.ripple += STEP * (1 + 0.5 * fish.pace);
    pose.shiver = follow(pose.shiver, fish.shiverWant, STEP, 0.12);
    pose.shiverPhase += 7 * STEP * fish.pace;
    pose.mouth = this.mouthOpening(time);
    fish.snapSeconds -= STEP;
    pose.night = follow(pose.night, fish.asleep ? 1 : 0, STEP, 20);
    const alarmed = time < fish.calmAt;
    pose.alarm = follow(pose.alarm, alarmed ? 1 : 0, STEP, alarmed ? 0.15 : 3);
  }

  /** How far the back and belly fins stand up: 0 folded, 1 raised. */
  private finSpread(time: number, { speed, gliding, braking, calm, turn }: Motion) {
    const { fish } = this;
    if (braking > 0.2 || fish.wiggle > 0) return 1;
    if (gliding) return 0.2;
    if (fish.asleep) return 0.25;
    if (calm) return 0.88 + 0.12 * fish.wander(9, time, 6);
    return mix(0.75, 0.35, smooth(0.3, 1.5, speed)) + 0.4 * Math.abs(turn);
  }

  /** Quiet breathing, or a quick snap while `snapSeconds` runs down from 0.15 s. */
  private mouthOpening(time: number) {
    const { fish } = this;
    if (fish.snapSeconds > 0.09) return smooth(0.15, 0.09, fish.snapSeconds);
    if (fish.snapSeconds > 0) return smooth(0, 0.09, fish.snapSeconds);
    return 0.1 + 0.1 * Math.sin(time * TAU * 0.9 * fish.pace + fish.wanderPhases[4]);
  }
}
