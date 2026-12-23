// The vertex stage of the fish: moves the mouth, beats the fins, turns the eyes and bends the spine,
// all from the rows of pose-rows.ts. It works in the model's own axes, nose towards +x and y up, and
// puts the fish in its place at the end.
//
// The steps change one vertex in place, one after another: mouth, side fins, upright fins, eyes,
// spine.
import type * as THREE from 'three/webgpu';
import {
  attribute,
  cos,
  dot,
  float,
  floor,
  instanceIndex,
  mix,
  normalGeometry,
  normalLocal,
  normalize,
  positionGeometry,
  positionPrevious,
  sin,
  smoothstep,
  tangentGeometry,
  tangentLocal,
  varying,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import { Fn, select, type ShaderNode } from '../../render/tsl';
import type { Look } from '../species/species';
import { TAU } from '../vec';
import type { FishModel } from './model';
import { readMotion, type MotionRows } from './pose-rows';
import { PART, PART_IDS } from './shape';
import { turnAbout, turnByQuaternion } from './turning';

/** What the vertex stage works from. */
interface Swimmer {
  look: Look;
  model: FishModel;
  /** The rows of all fish in the draw. */
  rows: ShaderNode;
}

/** Values that the vertex stage hands to the fragment stage. */
export interface Passed {
  /** Number of the fish within its draw. */
  who: ShaderNode;
  /** x along the body from the snout, y height, z fin flex, w sideways; lengths in body lengths. */
  at: ShaderNode;
  /** The vertex colour: which part of the fish this is. See shape.ts. */
  part: ShaderNode;
}

/**
 * The names under which the values travel, made from the key of the species to keep two species apart. A
 * key may be any text, but a name in a shader may not: whatever it does not allow becomes `_`.
 */
export function passedOn(kind: string): Passed {
  const own = kind.replace(/\W/g, '_');
  return {
    who: varying(float(0), `vWho${own}`),
    at: varying(vec4(0), `vAt${own}`),
    part: varying(attribute('color', 'vec4'), `vPart${own}`),
  };
}

/**
 * The whole vertex stage. It also places the vertex as it was one frame ago, for motion vectors.
 */
export function swimmingPosition(swimmer: Swimmer, shape: THREE.BufferGeometry, passed: Passed) {
  const { length } = swimmer.model.measures;
  const hasTangent = shape.hasAttribute('tangent');
  return Fn(() => {
    const now = swim(swimmer, 0, hasTangent ? [normalGeometry, tangentGeometry.xyz] : [normalGeometry]);
    normalLocal.assign(normalize(now.directions[0]));
    if (hasTangent) tangentLocal.assign(normalize(now.directions[1]));
    positionPrevious.assign(swim(swimmer, 1, []).position);
    passed.who.assign(float(instanceIndex));
    passed.at.assign(
      vec4(
        now.along,
        positionGeometry.y.div(length),
        (attribute('color', 'vec4') as ShaderNode).y,
        positionGeometry.z.div(length),
      ),
    );
    return now.position;
  })();
}

/** One vertex in one pose. `directions` are turned along with the skin. */
function swim(swimmer: Swimmer, framesAgo: 0 | 1, directions: ShaderNode[]) {
  const rows = readMotion(swimmer.rows, framesAgo);
  const vertex = readVertex(directions);
  moveMouth(vertex, rows, swimmer.model);
  beatPectorals(vertex, rows, swimmer.model);
  const tail = foldAndRipple(vertex, rows, swimmer.model);
  turnEyes(vertex, rows, swimmer.model);
  const along = bendSpine(vertex, rows, swimmer, tail);
  const { place, turn } = rows;
  return {
    position: place.xyz.add(turnByQuaternion(vertex.position, turn).mul(place.w)),
    directions: vertex.directions,
    along,
  };
}

/** The vertex being moved. */
interface Vertex {
  position: ShaderNode;
  /** Normal, and tangent if there is one. */
  directions: ShaderNode[];
  /** 0 on the body, 1 on a fin. */
  fin: ShaderNode;
  /** How far out on its fin: 0 at the base, 1 at the free edge. */
  flex: ShaderNode;
  partId: ShaderNode;
  /** Height above the line where a dorsal or anal fin meets the body; see foldHeights(). */
  lift: ShaderNode;
  /** True on the fin with this part id. */
  is: (part: number) => ShaderNode;
}

function readVertex(startDirections: ShaderNode[]): Vertex {
  const data: ShaderNode = attribute('color', 'vec4');
  const fin = data.x;
  const partId = floor(data.z.mul(PART_IDS).add(0.5)).toVar();
  return {
    position: vec3(positionGeometry).toVar(),
    directions: startDirections.map((direction) => vec3(direction).toVar()),
    fin,
    flex: data.y,
    partId,
    lift: attribute('lift', 'float'),
    is: (part) =>
      partId
        .greaterThan(part - 0.5)
        .and(partId.lessThan(part + 0.5))
        .and(fin.greaterThan(0.5)),
  };
}

// How far a wide open mouth moves and how far the gill covers swell, in body lengths.
const LIPS_FORWARD = 0.01;
const JAW_DROP = 0.012;
const GILL_SWELL = 0.007;
/** How much of the head the push stretches, in body lengths. */
const SNOUT_LENGTH = 0.08;
/** How far behind the lips the lower jaw still moves, in body lengths. */
const JAW_LENGTH = 0.07;
/** Quiet breathing opens the mouth this far at most; see mouthOpening() in fins.ts. */
const BREATH = 0.2;

/**
 * Breathing and biting: the snout pushes forward and the lower jaw drops. The gill covers swell
 * while the mouth is closed.
 */
function moveMouth({ position, fin, partId }: Vertex, { mouth }: MotionRows, model: FishModel) {
  const { length } = model.measures;
  const isEye = partId.greaterThan(PART.eye - 0.5);
  const skin: ShaderNode = select(isEye, 0, fin.oneMinus());
  const along: ShaderNode = float(model.nose).sub(position.x).div(length).toVar(); // 0 at the snout

  const push = smoothstep(0, SNOUT_LENGTH, along).oneMinus();
  const closed = mouth.div(BREATH).saturate().oneMinus();
  const forward: ShaderNode = push.mul(mouth).mul(LIPS_FORWARD);
  const down: ShaderNode = shareOfJaw(position, along, model).mul(mouth).mul(JAW_DROP);
  const outward: ShaderNode = shareOfGillCover(position, along, model).mul(closed).mul(GILL_SWELL);
  const move = vec3(forward, down.negate(), outward.mul(position.z.sign()));
  position.addAssign(move.mul(skin).mul(length));
}

/**
 * 1 in the middle of the lower lip, less towards the corners of the mouth and the throat, so that
 * the skin there does not tear, and 0 on everything above the mouth.
 */
function shareOfJaw(position: ShaderNode, along: ShaderNode, { measures }: FishModel): ShaderNode {
  const { middle, corner } = measures.mouth;
  const across: ShaderNode = position.z.div(corner[2]).abs().toVar(); // 1 at the corners
  // the lips meet along an arch, rather flat in the middle
  const lips = across
    .pow(3)
    .mul(corner[1] - middle[1])
    .add(middle[1]);
  const fromLips = vec2(across, along.div(JAW_LENGTH)).length();
  return select(position.y.lessThan(lips), smoothstep(0, 1, fromLips).oneMinus(), 0);
}

/** 1 on the rear of the gill covers, which end just before the joints of the side fins. */
function shareOfGillCover(position: ShaderNode, along: ShaderNode, { measures, nose }: FishModel) {
  const { length, pivots } = measures;
  const [jointX, jointY] = pivots.pectoralL;
  const beforeJoint = float((nose - jointX) / length).sub(along);
  const fromMiddle = position.y.sub(jointY).div(length).abs();
  return smoothstep(0.005, 0.025, beforeJoint)
    .mul(smoothstep(0.03, 0.12, beforeJoint).oneMinus())
    .mul(smoothstep(0.05, 0.14, fromMiddle).oneMinus());
}

/**
 * Side fins: they sweep about the line of their base. The blade twists a quarter beat ahead; the tip
 * and the trailing rays come late.
 */
function beatPectorals(vertex: Vertex, { timing, stroke }: MotionRows, { measures, blades }: FishModel) {
  const { position, directions, flex, is } = vertex;
  const { pivots } = measures;
  for (const left of [true, false]) {
    const joint: ShaderNode = vec3(...pivots[left ? 'pectoralL' : 'pectoralR']);
    const axis: ShaderNode = normalize(vec3(...pivots[left ? 'axisL' : 'axisR']));
    const blade: ShaderNode = vec3(...blades[left ? 0 : 1]);
    const side = left ? -1 : 1;
    const here = select(is(left ? PART.pectoralL : PART.pectoralR), 1, 0);
    const offset = position.sub(joint);
    const late = flex.mul(0.12).add(dot(offset, axis).div(measures.length).mul(-0.5));
    const beat = (left ? timing.z : timing.w).sub(late).mul(TAU).toVar();
    // the added sine makes one half of the stroke quicker than the other
    const phase = beat.add(sin(beat).mul(0.3));
    const sweep = left ? stroke.x : stroke.y;
    const heldOut = left ? stroke.z : stroke.w;
    const twist = cos(phase)
      .mul(sweep)
      .mul(0.75)
      .add(heldOut.max(0).mul(0.5))
      .mul(flex.mul(0.6).add(0.4))
      .mul(here)
      .mul(side)
      .toVar();
    const open = sin(phase).mul(sweep).add(heldOut);
    // the joint stops a fin from folding forward over the eye
    const angle = open.sub(open.sub(0.45).max(0).mul(0.65)).mul(here).mul(side).toVar();
    const turned = (vector: ShaderNode) => turnAbout(turnAbout(vector, blade, twist), axis, angle);
    position.assign(joint.add(turned(offset)));
    for (const direction of directions) direction.assign(turned(direction));
  }
}

/**
 * Upright fins lie back when folded; every free edge ripples. Returns 1 on the tail fin and 0
 * elsewhere.
 */
function foldAndRipple(vertex: Vertex, rows: MotionRows, { measures, nose }: FishModel): ShaderNode {
  const { position, fin, flex, lift, is } = vertex;
  const { length } = measures;
  const spread = rows.bend.w;
  const ripplePhase = rows.extra.x;
  const along = float(nose).sub(position.x).div(length).toVar(); // 0 at the snout, 1 at the tail
  const soft = flex.mul(flex);
  const fold = float(1).sub(spread);

  const upright = select(is(PART.dorsal).or(is(PART.anal)), 1, 0);
  position.y.subAssign(lift.mul(fold).mul(0.55).mul(upright));
  position.x.subAssign(lift.abs().mul(fold).mul(0.55).mul(upright));
  const tail = select(is(PART.tail), 1, 0);
  position.y.mulAssign(tail.mul(flex).mul(fold).mul(-0.22).add(1));

  const wave = sin(ripplePhase.sub(along.mul(2.2)).add(position.y.div(length).mul(2)).mul(TAU));
  const isPectoral = is(PART.pectoralL).or(is(PART.pectoralR));
  position.z.addAssign(
    wave
      .mul(soft)
      .mul(0.012 * length)
      .mul(select(isPectoral, 0.4, fin)),
  );

  // the two pelvic fins wave out of step with each other, and spread apart with the upright fins
  const waving = sin(ripplePhase.mul(TAU).mul(0.7).add(position.z.sign()))
    .mul(soft)
    .mul(0.02 * length);
  const apart = position.z
    .sign()
    .mul(soft)
    .mul(spread.sub(0.5))
    .mul(0.05 * length);
  position.z.addAssign(select(is(PART.pelvic), waving.add(apart), 0));
  return tail;
}

/** Each eye turns about its own upright axis. */
function turnEyes({ position, directions, partId }: Vertex, { extra }: MotionRows, { measures }: FishModel) {
  const [x, y, z] = measures.eye;
  const up: ShaderNode = vec3(0, 1, 0);
  for (const side of [-1, 1]) {
    const isThisEye = partId.greaterThan(PART.eye - 0.5).and(position.z.mul(side).greaterThan(0));
    const angle = extra.z.mul(select(isThisEye, 1, 0));
    const middle: ShaderNode = vec3(x, y, side * Math.abs(z));
    position.assign(middle.add(turnAbout(position.sub(middle), up, angle)));
    for (const direction of directions) direction.assign(turnAbout(direction, up, angle));
  }
}

/** The place along the body that stays put when it bends; 0 at the snout, 1 at the tail. */
const STILL_POINT = 0.36;

/**
 * Bends the spine: an arc for turning, whose rear follows the front late, plus the swimming wave.
 * Returns the place along the body.
 */
function bendSpine(vertex: Vertex, rows: MotionRows, { look, model }: Swimmer, tail: ShaderNode): ShaderNode {
  const { position, directions, flex } = vertex;
  const { turn, bend } = rows;
  const { nose, measures } = model;
  const { length } = measures;
  const along: ShaderNode = float(nose).sub(position.x).div(length).toVar();
  const fromStill = along.sub(STILL_POINT).toVar();
  // the edge of the tail fin trails behind, its middle more than its tips
  const high = position.y.div(length).abs();
  const late = tail.mul(flex).mul(0.08).sub(tail.mul(high).mul(flex).mul(0.2));
  const wave = swimmingWave(along, late, rows, look);
  const arc = turningArc(along, fromStill, bend);

  // -z is the fish's left, and a left turn curls both ends left
  const heading = arc.angle.sub(wave.slope).toVar();
  const cosHeading = cos(heading);
  const sinHeading = sin(heading);
  const sideways = position.z.toVar();
  const rise: ShaderNode = bend.z.mul(fromStill).mul(fromStill).mul(1.2);
  const x: ShaderNode = float(nose)
    .sub(arc.along.add(STILL_POINT).mul(length))
    .sub(wave.offset.mul(sin(arc.angle)).mul(length))
    .sub(sideways.mul(sinHeading));
  const z: ShaderNode = arc.across
    .negate()
    .mul(length)
    .add(wave.offset.mul(cos(arc.angle)).mul(length))
    .add(sideways.mul(cosHeading));
  position.assign(vec3(x, position.y.add(rise.mul(length)), z));

  const swing = (d: ShaderNode) =>
    vec3(d.x.mul(cosHeading).sub(d.z.mul(sinHeading)), d.y, d.z.mul(cosHeading).add(d.x.mul(sinHeading)));
  for (const direction of directions) direction.assign(turnByQuaternion(swing(direction), turn));
  return along;
}

/** Size of the shiver in body lengths, and how many of its waves fit along the body. */
const SHIVER = 0.018;
const SHIVER_WAVES = 0.6;

/**
 * The wave that drives the fish: it travels to the tail and grows on the way (docs/m0/FISH.md
 * section 5). `offset` is how far this place swings sideways, in body lengths, and `slope` how fast
 * that changes along the body, leaving the species' own `curl` aside. `late` is how much later the
 * wave arrives, in turns.
 */
function swimmingWave(along: ShaderNode, late: ShaderNode, { timing, extra }: MotionRows, look: Look) {
  const effort = timing.y;
  const shiverSize = extra.y;
  const size = along
    .mul(along)
    .mul(0.28)
    .sub(along.mul(0.13))
    .add(0.05)
    .mul(mix(1, look.curl, along))
    .mul(0.5);
  const phase = timing.x.sub(along.div(look.wave)).sub(late).mul(TAU).toVar();
  const shiverPhase = extra.w.fract().sub(along.mul(SHIVER_WAVES)).mul(TAU);
  const offset = sin(phase).mul(size).mul(effort).add(sin(shiverPhase).mul(SHIVER).mul(shiverSize));
  const slope = cos(phase)
    .mul(-TAU / look.wave)
    .mul(size)
    .add(sin(phase).mul(along.mul(0.28).sub(0.065)))
    .mul(effort)
    .add(
      cos(shiverPhase)
        .mul(-SHIVER * SHIVER_WAVES * TAU)
        .mul(shiverSize),
    );
  return { offset, slope };
}

/**
 * The bend of a turn: where a place `fromStill` body lengths behind the still point ends up on the
 * arc, and the `angle` of the spine there. Sine and cosine are the first terms of their series,
 * because the exact formula divides by the curvature, which is 0 in a straight fish.
 */
function turningArc(along: ShaderNode, fromStill: ShaderNode, bend: ShaderNode) {
  const curvature = mix(bend.x, bend.y, smoothstep(0.1, 0.8, along))
    .mul(1.25)
    .toVar();
  const angle = curvature.mul(fromStill).toVar();
  const squared = angle.mul(angle);
  return {
    angle,
    along: fromStill.mul(float(1).sub(squared.div(6))),
    across: fromStill.mul(angle.mul(0.5).sub(angle.mul(squared).div(24))),
  };
}
