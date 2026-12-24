// How a fish finds its way: towards the goal its behaviour has set, round rock and glass, and clear of
// other fish. The result is a wish, which moving.ts carries out.
import type { Vec3 } from '../tank';
import { bestOf } from './choose';
import type { Field, Wall } from './field';
import type { Fish } from './fish';
import type { Mind } from './mind';
import { RAD, add, clamp, dist, dot, len, mix, smooth, sub, unit, wrap, yawOf } from './vec';

/** With no headway for this many seconds a fish backs out of where it is. */
const NO_HEADWAY_SECONDS = 2.5;

/** What the body should do next. */
interface Wish {
  /** Where to point, in radians. */
  yaw: number;
  pitch: number;
  /** Forward speed in body lengths per second; below 0 it backs. */
  speed: number;
  /** Slow sliding of the whole body, in m/s. */
  drift: Vec3;
}

export class Steering {
  readonly wish: Wish = { yaw: 0, pitch: 0, speed: 0, drift: [0, 0, 0] };
  /** Holding a place, as opposed to travelling to one. */
  hovering = true;
  /** A point to go round by while the direct way is blocked, and when to give it up. */
  private detour: Vec3 | null = null;
  private detourUntil = 0;
  /** Last place where it was making headway, and when; and until when it backs out. */
  private headwayAt: Vec3 = [0, 9, 0];
  private headwayTime = 0;
  private backingUntil = -1;

  constructor(private readonly fish: Fish) {}

  /** Where to point and how fast to go, 20 times a second. */
  steer(mind: Mind) {
    const { fish } = this;
    const { length, intent } = fish;
    const toGoal = sub(intent.at, fish.position);
    this.hovering = !intent.through && len(toGoal) < (this.hovering ? 0.9 : 0.4) * length;
    const away = this.awayFromOthers(mind);
    if (this.hovering) this.steerHover(mind.time, toGoal, away);
    else if (!this.backOut(mind, away)) this.steerTravel(mind, away);
  }

  /** Keep clear of others; the small give way sooner. */
  private awayFromOthers(mind: Mind): Vec3 {
    const { fish } = this;
    const away: Vec3 = [0, 0, 0];
    for (const other of mind.fish) {
      if (other === fish) continue;
      const apart = sub(fish.position, other.position);
      const gap = len(apart);
      const wanted = mind.spacing(fish, other);
      if (gap >= wanted) continue;
      const push = ((wanted - gap) / wanted) * clamp(other.length / fish.length, 0.5, 1.6);
      for (let i = 0; i < 3; i++) away[i] += (apart[i] / Math.max(gap, 1e-4)) * push;
    }
    return away;
  }

  /** Hold a place: slide gently towards it and face the way the intent asks. */
  private steerHover(time: number, toGoal: Vec3, away: Vec3) {
    const { fish, wish } = this;
    const { length, intent } = fish;
    this.headwayTime = time;
    this.detour = null;
    const nose = fish.direction;
    const ahead = dot(toGoal, nose);
    const aside = add(toGoal, nose, -ahead);
    const asideDistance = len(aside);
    const maxSlide = Math.min(0.3 * length, 0.022);
    const slide = Math.min(1.1, maxSlide / Math.max(asideDistance, 1e-5));
    wish.speed = intent.lunge || clamp((ahead / length) * 1.1, -0.18, 0.3);
    // far off to one side: turn and swim there instead of sliding
    const lost = smooth(0.25, 1.1, asideDistance / length);
    wish.drift = add(
      [aside[0] * slide * (1 - lost * 0.7), aside[1] * slide, aside[2] * slide * (1 - lost * 0.7)],
      away,
      0.03,
    );
    const face = intent.face ?? fish.yaw + fish.wander(0, time, 9) * 0.25;
    wish.yaw =
      lost > 0.02 ? fish.yaw + mix(wrap(face - fish.yaw), wrap(yawOf(toGoal) - fish.yaw), lost) : face;
    if (lost > 0.3) wish.speed = Math.max(wish.speed, 0.35 * lost);
    wish.pitch = intent.facePitch + fish.wander(1, time, 3.7) * 2 * RAD;
  }

  /**
   * Snout in a crevice and no way on: back out on the side fins and turn to open water, as fish do.
   * Returns true while doing so.
   */
  private backOut(mind: Mind, away: Vec3): boolean {
    const { fish, wish } = this;
    const { length, intent } = fish;
    const { time } = mind;
    // easing into bed is slow on purpose
    const easingIntoBed = intent.toBed === 'nook';
    if (dist(fish.position, this.headwayAt) > 0.3 * length || intent.urgency > 1 || easingIntoBed) {
      this.headwayAt = [...fish.position];
      this.headwayTime = time;
    }
    // among the tentacles hardly moving is normal
    if (time - this.headwayTime > NO_HEADWAY_SECONDS && !fish.livesInCoral) {
      this.backingUntil = time + fish.range(1.2, 2.0);
      this.headwayTime = time;
      this.detour = null;
    }
    if (time >= this.backingUntil) return false;
    const rock = mind.fieldFor(fish).at(fish.position);
    const out = unit(add(rock.normal, fish.direction, -0.8));
    wish.speed = -0.35;
    wish.drift = add(add([0, 0, 0], out, 0.035), away, 0.02);
    wish.yaw = yawOf(add(rock.normal, fish.direction, -0.3));
    wish.pitch = 0;
    return true;
  }

  /** Swim to the goal: round what blocks the way, sliding along rock and glass. */
  private steerTravel(mind: Mind, away: Vec3) {
    const { fish, wish } = this;
    const { length, intent } = fish;
    const { time } = mind;
    const toTarget = sub(this.nextPoint(mind), fish.position);
    const distance = len(toTarget);
    const nose = fish.direction;
    const { heading, room } = this.avoid(mind.fieldFor(fish), mind.walls, unit(toTarget), nose);

    const course = unit(add(heading, away, 0.9));
    course[1] += fish.wander(2, time, 4.3) * 0.05;
    const weave = fish.wander(3, time, 5.1) * fish.species.body.weave;
    wish.yaw = Math.hypot(course[0], course[2]) > 0.12 ? yawOf(course) + weave : fish.yaw;
    const rise = unit(course)[1];
    const maxPitch = this.steepest(Math.abs(toTarget[1]) / distance);
    wish.pitch = clamp(Math.asin(clamp(rise, -1, 1)), -maxPitch, maxPitch) * (intent.urgency ? 1.25 : 0.85);

    const turnToGo = Math.abs(wrap(wish.yaw - fish.yaw));
    const arrivalSpeed = intent.through ? 9 : 0.25 + (distance / length) * (intent.urgency ? 2.6 : 1.3);
    wish.speed =
      Math.min(intent.speed * (1 + 0.18 * fish.wander(4, time, 6)), arrivalSpeed) *
      mix(1, 0.3, smooth(0.5, 2.0, turnToGo)) *
      (intent.urgency > 1 ? Math.max(room, 0.5) : room);
    const heightOff = toTarget[1] - nose[1] * distance;
    wish.drift = add([0, clamp(heightOff * 0.6, -0.25 * length, 0.25 * length), 0], away, 0.015);
  }

  /** The goal itself, or if the way is blocked a point to go round by. */
  private nextPoint(mind: Mind): Vec3 {
    const { fish } = this;
    const { time } = mind;
    const goal = fish.intent.at;
    const distance = dist(goal, fish.position);
    // among the tentacles there is no way round, only the direct one
    const isInCoral = fish.livesInCoral && distance < 0.1;
    if (distance <= 1.5 * fish.length || isInCoral) {
      this.detour = null;
      return goal;
    }
    const isRound = this.detour !== null && dist(fish.position, this.detour) < 0.7 * fish.length;
    if (time > this.detourUntil || isRound) this.detour = null;
    if (this.detour) return this.detour;

    // The way into its bed may be narrower than the gaps it swims through at other times.
    if (fish.intent.toBed === 'nook' || mind.fieldFor(fish).open(fish.position, goal, this.passage))
      return goal;
    const way = this.findDetour(mind, goal);
    this.detour = way ?? mind.somewhere(fish, this.elbowRoom);
    this.detourUntil = time + (way ? 4 : 1.2);
    return this.detour;
  }

  /** The point that sees both ends and makes the shortest way round, or null. */
  private findDetour(mind: Mind, goal: Vec3): Vec3 | null {
    const { fish } = this;
    const field = mind.fieldFor(fish);
    return bestOf(
      20,
      () => mind.somewhere(fish, this.elbowRoom),
      (point) => -(dist(fish.position, point) + dist(point, goal)),
      (point) =>
        field.open(fish.position, point, this.passage) && field.open(point, goal, this.passage * 0.7),
    );
  }

  /** Half the width of a gap that it swims through, and the clear distance it wants at a turn, in metres. */
  private get passage() {
    return this.fish.radius + this.fish.species.body.clear * 0.6;
  }
  private get elbowRoom() {
    return this.fish.radius + this.fish.species.body.clear;
  }

  /**
   * Bend a heading away from rock and walls, tested at the body and two points ahead of the nose.
   * Near a surface the part of the heading that points into it is removed, so the fish slides along,
   * and a push outward is added. `room` (0.2..1) says how far to slow down.
   */
  private avoid(field: Field, walls: Wall[], direct: Vec3, nose: Vec3): { heading: Vec3; room: number } {
    const { fish } = this;
    const { length, radius } = fish;
    const { body } = fish.species;
    // a feeding fish dares to go closer
    const caution = fish.activity.name === 'feed' ? 0.25 : 1;
    const reach = clamp(fish.speed * 0.5, 0.45, 2) * length;
    let heading = direct;
    let room = 1;
    for (const ahead of [0, 0.6, 1]) {
      const probe = add(fish.position, nose, ahead * reach + 0.3 * length * (ahead ? 1 : 0));

      const rock = field.at(probe);
      const comfort = body.clear * 2 + radius;
      const gap = rock.distance - radius * 0.6;
      if (gap < comfort) {
        // 0 at a comfortable distance, 1 when touching
        const closeness = clamp(1 - gap / comfort, 0, 1);
        const into = Math.min(dot(heading, rock.normal), 0);
        heading = add(heading, rock.normal, -into * closeness * 1.2 + closeness * closeness * 0.9 * caution);
        if (ahead) room = Math.min(room, clamp(gap / comfort + 0.25, 0.2, 1));
      }

      for (const wall of walls) {
        const wallGap = dot(probe, wall.normal) - wall.at - body.wall * caution;
        // sand and surface matter from half as far as the glass
        const wallComfort = 0.08 * (wall.normal[1] ? 0.5 : 1);
        if (wallGap < wallComfort) {
          const closeness = clamp(1 - wallGap / wallComfort, 0, 1.4);
          const into = Math.min(dot(heading, wall.normal), 0);
          heading = add(heading, wall.normal, (-into * closeness + closeness * closeness * 0.7) * caution);
        }
      }
    }
    return { heading, room };
  }

  /** Largest climb or dive angle; `steepness` is 0 for a level goal, 1 for one overhead. */
  private steepest(steepness: number): number {
    const { fish } = this;
    const { body } = fish.species;
    const { toBed } = fish.intent;
    // steep only when the goal is right above or below
    const extra = (toBed ? body.bedExtra : body.steepExtra) * smooth(0.65, 0.95, steepness);
    return body.pitch * (toBed ? body.bedTilt : 1) * (1 + extra);
  }

  /** Look for the way anew: this one led nowhere. */
  forgetDetour() {
    this.detour = null;
  }
}
