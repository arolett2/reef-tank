// The numbers that go to the graphics card for every fish in every frame: seven vec4, called rows.
// They are written here by the CPU and read here by the shaders, so the two sides stay in step.
//
//   0  place; scale, which makes the model as long as this fish
//   1  turn, a quaternion
//   2  tail phase and effort; phase of the left and right pectoral. Phases are in turns, 0 to 1
//   3  bend of the front and rear, bend up or down, spread of the fins (0 folded, 1 open)
//   4  sweep of the left and right pectoral, then how far each is held out
//   5  ripple phase, shiver size, eye angle, shiver phase
//   6  tint, mouth (0 closed, 1 wide open), shift of the shine, night
//
// The rows of the last frame follow those of this one: motion vectors need both.
import * as THREE from 'three/webgpu';
import { instanceIndex, int, uniformArray } from 'three/tsl';
import { tune } from '../../render/stage';
import type { ShaderNode } from '../../render/tsl';
import type { Pose } from '../pose';

const ROWS = 7;
const ROWS_PER_FISH = ROWS * 2;
/** The ripple and the shiver look the same again after this many turns. */
const TURNS_KEPT = 10;

/** What the drawing needs to know of a fish besides its pose. */
interface Individual {
  /** Length of this fish as a multiple of the model's. */
  scale: number;
  /** Where its colour lies among its species, -1 to 1. */
  tint: number;
}

/** The rows of all fish of one draw. */
interface PoseRows {
  /** All of them, as an array in the shader. */
  node: ShaderNode;
  /** Sends the pose of fish number `index` of this draw, and keeps its last one. */
  write(index: number, pose: Pose, individual: Individual): void;
}

const fractionOf = (x: number) => x - Math.floor(x);

export function poseRows(count: number): PoseRows {
  const data = Array.from({ length: count * ROWS_PER_FISH }, () => new THREE.Vector4());
  const written = new Set<number>();
  const euler = new THREE.Euler();
  const turn = new THREE.Quaternion();

  const keepAsLastFrame = (first: number) => {
    for (let row = first; row < first + ROWS; row++) data[row + ROWS].copy(data[row]);
  };

  const fill = (first: number, pose: Pose, { scale, tint }: Individual) => {
    const [place, turning, timing, bend, stroke, extra, look] = data.slice(first, first + ROWS);
    turn.setFromEuler(euler.set(pose.roll, pose.yaw, pose.pitch, 'YZX'));
    place.set(pose.x, pose.y, pose.z, scale);
    turning.set(turn.x, turn.y, turn.z, turn.w);
    timing.set(
      fractionOf(pose.tailPhase),
      pose.tailGain * tune.swim,
      fractionOf(pose.finPhaseL),
      fractionOf(pose.finPhaseR),
    );
    bend.set(pose.bendFront * tune.swim, pose.bendRear * tune.swim, pose.bendPitch, pose.spread);
    stroke.set(pose.sweepL, pose.sweepR, pose.flareL, pose.flareR);
    extra.set(pose.ripple % TURNS_KEPT, pose.shiver, pose.eyeYaw, pose.shiverPhase % TURNS_KEPT);
    look.set(tint, pose.mouth, pose.alarm - 0.3 + 0.3 * tint, pose.night);
  };

  return {
    node: uniformArray(data, 'vec4'),
    write(index, pose, individual) {
      const first = index * ROWS_PER_FISH;
      if (written.has(index)) keepAsLastFrame(first);
      fill(first, pose, individual);
      // the first pose has none before it, so it counts as having stood still
      if (!written.has(index)) keepAsLastFrame(first);
      written.add(index);
    },
  };
}

/** The rows that move the fish, by name. */
export interface MotionRows {
  place: ShaderNode;
  turn: ShaderNode;
  timing: ShaderNode;
  bend: ShaderNode;
  stroke: ShaderNode;
  extra: ShaderNode;
  /** A single number, not a row: 0 closed, 1 wide open. */
  mouth: ShaderNode;
}

/** Vertex stage: this fish's rows, `framesAgo` 0 for this frame or 1 for the last. */
export function readMotion(rows: ShaderNode, framesAgo: 0 | 1): MotionRows {
  const row = (number: number): ShaderNode => {
    const index = int(instanceIndex)
      .mul(ROWS_PER_FISH)
      .add(ROWS * framesAgo + number);
    return rows.element(index).toVar();
  };
  return {
    place: row(0),
    turn: row(1),
    timing: row(2),
    bend: row(3),
    stroke: row(4),
    extra: row(5),
    mouth: row(6).y,
  };
}

/** Fragment stage: the row that sets fish number `who` apart: x tint, z shift of its shine, w night. */
export const readLook = (rows: ShaderNode, who: ShaderNode): ShaderNode =>
  rows.element(
    int(who.add(0.5))
      .mul(ROWS_PER_FISH)
      .add(ROWS - 1),
  );
