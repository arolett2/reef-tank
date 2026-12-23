/**
 * How the tentacles of a torch coral move: each is a chain of points, moved in small steps by a
 * simulation on the graphics card.
 */
import * as THREE from 'three/webgpu';
import {
  If,
  attributeArray,
  float,
  instanceIndex,
  int,
  length as lengthOf,
  max,
  normalize,
  smoothstep,
  storage,
  uniform,
  uniformArray,
  vec3,
  vec4,
} from 'three/tsl';
import { waterVelocity } from '../life-flow';
import { Fn, Loop, type ShaderNode } from '../render/tsl';
import type { Ball } from '../scene/part';

/** Length of one simulation step in seconds. */
const STEP = 1 / 60;
/** How many balls can push the tentacles at once. */
const MAX_BODIES = 8;

/**
 * What the simulation step reads and writes. Chains are vec4: xyz position, w distance along the
 * tentacle 0-1.
 */
interface ChainState {
  /** Points per tentacle. */
  points: number;
  /** The settled shape every chain leans back to. */
  rest: ShaderNode;
  now: ShaderNode;
  before: ShaderNode;
  stepTime: ShaderNode;
  /** Where the coral stands in the tank. */
  origin: ShaderNode;
  /** Balls that push the tentacles aside: xyz in the coral's space, w radius; 0 is unused. */
  bodies: ShaderNode;
}

/**
 * One simulation step. One invocation moves one whole tentacle, root to tip, so every link can
 * hold its length.
 */
function chainStep({ points: K, rest, now, before, stepTime, origin, bodies }: ChainState) {
  return Fn(() => {
    const first = int(instanceIndex).mul(K).toVar();
    const prevNew = rest.element(first).xyz.toVar();
    const prevRest = vec3(prevNew).toVar();
    const heading = vec3(0).toVar();
    Loop({ start: int(1), end: int(K), type: 'int' }, ({ i }: ShaderNode) => {
      const id = first.add(i);
      const here = now.element(id).xyz.toVar();
      const old = before.element(id).xyz;
      const restPoint = rest.element(id).xyz.toVar();
      const s = float(i).div(K - 1); // 0 at the root, 1 at the tip
      const link = restPoint.sub(prevRest).toVar();
      const len = lengthOf(link);

      // Keep most of the motion, drift towards the water's speed, lean back towards rest.
      const vel = here.sub(old).toVar();
      const water = (waterVelocity as ShaderNode)(here.add(origin), stepTime).mul(STEP);
      const goal = prevNew.add(link);
      const next = here
        .add(vel.mul(0.9))
        .add(water.sub(vel).mul(0.16))
        .add(goal.sub(here).mul(float(0.055).mul(float(1.6).sub(s))))
        .toVar();

      // Pushed out of every sphere, with 2.5 mm to spare for the finger's own thickness.
      Loop({ start: int(0), end: int(MAX_BODIES), type: 'int', name: 'b' }, ({ b }: ShaderNode) => {
        const body = bodies.element(b);
        const away = next.sub(body.xyz);
        const distance = max(lengthOf(away), 1e-5);
        const reach = body.w.add(0.0025);
        If(body.w.greaterThan(0).and(distance.lessThan(reach)), () => {
          next.addAssign(away.div(distance).mul(reach.sub(distance)).mul(0.85));
        });
      });

      const raw = next.sub(prevNew);
      const dir0 = raw.div(max(lengthOf(raw), 1e-6)).toVar();
      // Flesh cannot fold flat: past about 40 degrees a link leans back towards the one before it.
      const dir = normalize(dir0.add(heading.mul(smoothstep(0.78, 0.0, dir0.dot(heading)).mul(1.4)))).toVar();
      If(i.equal(1), () => {
        dir.assign(dir0);
      });
      // Keep the direction, reset the length.
      heading.assign(dir);
      next.assign(prevNew.add(dir.mul(len)));
      before.element(id).assign(vec4(here, s));
      now.element(id).assign(vec4(next, s));
      prevNew.assign(next);
      prevRest.assign(restPoint);
    });
  })();
}

/** The settled shape of all tentacles. */
export interface RestingChains {
  /** Four numbers for each point, one tentacle after another: xyz position, distance along it 0-1. */
  chains: Float32Array;
  /** Number of tentacles, and points in each one's chain. */
  tentacles: number;
  points: number;
}

/** The chains as the vertex shader reads them. */
export interface DrawnChains {
  points: number;
  /** After the last step and after the one before it. */
  chain: ShaderNode;
  older: ShaderNode;
  /** 0-1: how far the picture is between the two. */
  blend: ShaderNode;
  /** Simulation steps per drawn frame, for motion vectors. */
  frameSteps: ShaderNode;
}

/**
 * Sets up the simulation for one coral. `standing` is where the coral stands in the tank; it is read
 * again for every step, so the coral may be moved.
 */
export function moveTentacles({ chains, tentacles, points }: RestingChains, standing: THREE.Vector3) {
  const total = tentacles * points;
  const rest = storage(new THREE.StorageBufferAttribute(chains, 4), 'vec4', total).toReadOnly();
  const now = attributeArray(new Float32Array(chains), 'vec4') as ShaderNode;
  const before = attributeArray(new Float32Array(chains), 'vec4') as ShaderNode;
  const stepTime = uniform(0);
  const origin = uniform(standing);
  const bodies = Array.from({ length: MAX_BODIES }, () => new THREE.Vector4(0, 0, 0, 0));
  const state = { points, rest, now, before, stepTime, origin, bodies: uniformArray(bodies, 'vec4') };
  const step = chainStep(state).compute(tentacles);

  const blend = uniform(1);
  const frameSteps = uniform(0);
  const drawn: DrawnChains = {
    points,
    chain: storage(now.value, 'vec4', total).toReadOnly(),
    older: storage(before.value, 'vec4', total).toReadOnly(),
    blend,
    frameSteps,
  };

  let clock = 0;
  let last = 0;
  return {
    drawn,
    bodies,
    /** Moves on to `time` in steps of fixed length, so the sway is the same at any frame rate. */
    update(renderer: THREE.WebGPURenderer, time: number) {
      // after a pause, do not replay the gap
      if (time - clock > 0.25) clock = time - 4 * STEP;
      frameSteps.value = Math.min(Math.max(time - last, 0) / STEP, 2);
      last = time;
      // whole steps first; then draw between steps, so motion is smooth above 60 Hz
      while (clock + STEP <= time) {
        clock += STEP;
        stepTime.value = clock;
        renderer.compute(step);
      }
      blend.value = Math.min((time - clock) / STEP, 1);
    },
    /**
     * Runs the steps that lead up to `time` at once, so the coral is already swaying when it is first
     * seen.
     */
    warm(renderer: THREE.WebGPURenderer, time: number, steps = 240) {
      for (let left = steps - 1; left >= 0; left--) {
        stepTime.value = time - left * STEP;
        renderer.compute(step);
      }
      clock = last = time;
    },
    /** Makes room for the first balls, given in tank position; there are places for MAX_BODIES. */
    part(balls: readonly Ball[]) {
      bodies.forEach((body, i) => {
        if (i >= balls.length) {
          body.set(0, 0, 0, 0);
          return;
        }
        const [x, y, z, radius] = balls[i];
        body.set(x - standing.x, y - standing.y, z - standing.z, radius);
      });
    },
  };
}
