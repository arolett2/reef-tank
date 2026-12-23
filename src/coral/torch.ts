/**
 * Torch coral: hundreds of long tentacles, each a chain of points moved by a small simulation
 * on the graphics card, and the flesh and skeleton they grow from.
 */
import * as THREE from 'three/webgpu';
import {
  Fn as FnTyped,
  If,
  Loop as LoopTyped,
  attribute,
  attributeArray,
  clamp,
  cos,
  cross,
  float,
  instanceIndex,
  int,
  length as lengthOf,
  mx_noise_float,
  mx_noise_vec3,
  max,
  min,
  mix,
  normalize,
  normalView,
  positionLocal,
  positionViewDirection,
  positionPrevious,
  select,
  smoothstep,
  sin,
  storage,
  normalMap,
  texture,
  vec2,
  transformNormalToView,
  uniform,
  uniformArray,
  varying,
  vec3,
  vec4,
} from 'three/tsl';
import { waterVelocity } from '../life-flow';
import { loadBlob } from '../util/blob';
import { loadPieces, type Piece } from '../util/glb';
import { living, pigment } from '../render/living-material';
import { stage, swap } from '../render/stage';
import type { ReefLights } from '../render/water';
import { KNOB, tentacleGeometry } from './tentacle';

// three's TSL types do not cover nested loops or typed Fn arguments; the shader compiler checks
// these instead. For the same reason shader nodes are `any` throughout this file.
const Fn = FnTyped as any;
const Loop = LoopTyped as any;

/** Length of one simulation step in seconds. */
const STEP = 1 / 60;
/** Drawn thinner than settled: photos show fingers about ten times longer than wide. */
const SLIM = 0.8;
/** How many spheres can push the tentacles at once. */
const MAX_BODIES = 8;

/**
 * What the simulation step reads and writes. Chains are vec4: xyz position, w distance along
 * the tentacle 0-1.
 */
interface ChainState {
  /** Points per tentacle. */
  points: number;
  /** The settled shape every chain leans back to. */
  rest: any;
  now: any;
  before: any;
  stepTime: any;
  /** Where the coral stands in the tank. */
  origin: any;
  bodyNode: any;
}

/**
 * One simulation step. One invocation moves one whole tentacle, root to tip, so every link can
 * hold its length.
 */
function chainStep({ points: K, rest, now, before, stepTime, origin, bodyNode }: ChainState) {
  return Fn(() => {
    const first = int(instanceIndex).mul(K).toVar();
    const prevNew = rest.element(first).xyz.toVar();
    const prevRest = vec3(prevNew).toVar();
    const heading = vec3(0).toVar();
    Loop({ start: int(1), end: int(K), type: 'int' }, ({ i }: any) => {
      const id = first.add(i);
      const here = now.element(id).xyz.toVar();
      const old = before.element(id).xyz;
      const restPoint = rest.element(id).xyz.toVar();
      const s = float(i).div(K - 1); // 0 at the root, 1 at the tip
      const link = restPoint.sub(prevRest).toVar();
      const len = lengthOf(link);

      // Keep most of the motion, drift towards the water's speed, lean back towards rest.
      const vel = here.sub(old).toVar(),
        water = (waterVelocity as any)(here.add(origin), stepTime).mul(STEP);
      const goal = prevNew.add(link);
      const next = here
        .add(vel.mul(0.9))
        .add(water.sub(vel).mul(0.16))
        .add(goal.sub(here).mul(float(0.055).mul(float(1.6).sub(s))))
        .toVar();

      // Pushed out of every sphere, with 2.5 mm to spare for the finger's own thickness.
      Loop({ start: int(0), end: int(MAX_BODIES), type: 'int', name: 'b' }, ({ b }: any) => {
        const body = bodyNode.element(b);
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

/** What the tentacles' vertex shader hands to their colours. */
interface TentacleVaryings {
  /** x: along the tentacle 0-1, y: along the knob 0-1, z: a random number per tentacle. */
  vAlong: any;
  vNormal: any;
  /** Place on the skin in millimetres, different for every tentacle. */
  vSkin: any;
}

/** Colours of the tentacles. `uneven` is the noise that also ruffles the normal. */
function tentacleSkin(lights: ReefLights, clay: boolean, { vAlong, vSkin }: TentacleVaryings) {
  // Pale lavender-cream fingers with green tips (docs/m0/REFERENCES.md, V1). Colour turns over
  // about 3 mm, never at a line.
  const along = vAlong.x;
  const knob = vAlong.y;
  const own = vAlong.z;
  const tip = smoothstep(own.mul(0.5).add(0.05), 0.98, knob)
    .mul(own.mul(7).fract().mul(0.35).add(0.6))
    .add(smoothstep(0.66, 1, along).mul(0.1));
  const base = smoothstep(0.55, 0.0, along);
  const vary = own.sub(0.5);
  // Living skin: faint streaks along the finger, fine brown specks of algae in it, and a surface
  // that is never quite even. vSkin is in millimetres.
  const streak = (mx_noise_float as any)(vSkin.mul(vec3(1.5, 1.5, 0.1)));
  const speck = smoothstep(0.18, 0.55, (mx_noise_float as any)(vSkin.mul(2.6))).mul(tip.oneMinus());
  const uneven = (mx_noise_vec3 as any)(vSkin.mul(vec3(0.9, 0.9, 0.45)));
  const skin = mix(vec3(0.34, 0.265, 0.21), vec3(0.17, 0.1, 0.055), base.mul(0.9)).mul(vary.mul(0.22).add(1));
  const tipSkin = vec3(0.17, 0.46, 0.29);
  // Deep in the crown the fingers shade each other; at the outline light comes round through the
  // flesh.
  const depthShade = smoothstep(-0.05, 0.72, along).mul(0.8).add(0.2);
  const rim = float(1).sub(normalView.dot(positionViewDirection).abs()).pow(2.2) as any;
  const thickness = mix(float(3.0), float(3.6), tip);
  const material: any = clay
    ? new THREE.MeshPhysicalNodeMaterial({ color: 0xb9b4ad, roughness: 0.6 })
    : living({
        color: mix(skin, tipSkin, tip)
          .mul(streak.mul(0.28).add(1))
          .mul(mix(vec3(1), vec3(0.58, 0.46, 0.36), speck.mul(0.55)))
          .mul(depthShade)
          .mul(rim.mul(-0.3).add(1)),
        tissue: mix(mix(vec3(0.66, 0.46, 0.33), vec3(0.5, 0.28, 0.12), base), vec3(0.2, 0.72, 0.4), tip).mul(
          depthShade,
        ),
        scatter: mix(float(0.05), float(0.16), smoothstep(0.0, 0.8, along)).add(rim.mul(0.42)),
        softShadowMM: float(9),
        seep: vec3(0.36, 0.25, 0.17),
        wrap: 0.6,
        thicknessMM: thickness,
        roughness: streak.mul(0.1).add(uneven.x.mul(0.12)).add(0.36),
        glow: pigment(lights, 'green')
          .mul(tip.mul(1.5).add(along.mul(0.05)))
          .add(pigment(lights, 'gold').mul(0.1)),
        ao: mix(float(0.12), float(1), smoothstep(0.0, 0.8, along)),
      });
  return { material, uneven };
}

/** The chains as the vertex shader reads them. */
interface DrawnChains {
  points: number;
  chain: any;
  older: any;
  /** 0-1: how far the picture is between the last two steps. */
  blend: any;
  /** Simulation steps per drawn frame, for motion vectors. */
  frameSteps: any;
}

/**
 * Vertex shader of the tentacles: sweeps the tube of tentacle.ts along a smooth curve through
 * the chain's points.
 */
function tentaclePosition(
  { points: K, chain, older, blend, frameSteps }: DrawnChains,
  { vAlong, vNormal, vSkin }: TentacleVaryings,
) {
  return Fn(() => {
    const shape = attribute('shape', 'vec4') as any; // base radius, bulb radius, phase, head
    const plane = attribute('bendPlane', 'vec4') as any; // normal of the bending plane, length
    const profile = attribute('profile', 'vec4') as any; // see tentacleGeometry
    const size = shape.x.mul(SLIM).div(KNOB.belly * 1e-3);
    const len = plane.w;
    const knob = size.mul(KNOB.length);
    const isKnob = profile.y.greaterThanEqual(0);
    /** Metres from the root. */
    const z = select(isKnob, len.sub(profile.y.mul(size)), profile.x.mul(len.sub(knob)));
    const s = clamp(z.div(len), 0, 1).toVar();

    // Catmull-Rom curve through the four points around this vertex: b + c1 t + c2 t^2 + c3 t^3.
    const place = s.mul(K - 1).toVar();
    const cell = min(place.floor(), K - 2).toVar();
    const t = place.sub(cell).toVar();
    const t2 = t.mul(t);
    const id = (offset: number) =>
      int(instanceIndex)
        .mul(K)
        .add(int(clamp(cell.add(offset), 0, K - 1)));
    const at = (offset: number): any =>
      mix(older.element(id(offset)).xyz, chain.element(id(offset)).xyz, blend);
    const a = at(-1).toVar();
    const b = at(0).toVar();
    const c = at(1).toVar();
    const d = at(2).toVar();
    const c1 = c.sub(a).mul(0.5);
    const c2 = a.sub(b.mul(2.5)).add(c.mul(2)).sub(d.mul(0.5));
    const c3 = d.sub(a).mul(0.5).add(b.sub(c).mul(1.5));
    const centre = b.add(c1.mul(t)).add(c2.mul(t2)).add(c3.mul(t2).mul(t));

    // A frame around the curve, held steady by the plane the tentacle bends in.
    const tangent: any = normalize(c1.add(c2.mul(t.mul(2))).add(c3.mul(t2.mul(3)))).toVar();
    const sideways: any = normalize(plane.xyz.sub(tangent.mul(plane.xyz.dot(tangent)))).toVar();
    const across: any = cross(tangent as any, sideways as any);
    const radial = sideways.mul(positionLocal.x).add(across.mul(positionLocal.y)).toVar();
    vNormal.assign(normalize(radial.mul(cos(profile.w)).add(tangent.mul(sin(profile.w)))));
    vSkin.assign(vec3(positionLocal.x.mul(1.6), positionLocal.y.mul(1.6), z.mul(1000)).add(shape.z.mul(311)));
    vAlong.assign(vec3(s, select(isKnob, profile.y.div(KNOB.length).oneMinus(), 0), shape.z));

    // Slightly uneven thickness, different on every finger.
    const swell = sin(z.mul(210).add(shape.z.mul(97)))
      .mul(0.055)
      .add(sin(z.mul(95).add(shape.z.mul(41))).mul(0.06))
      .add(1);
    const position = centre
      .add(
        radial.mul(
          swap('float', profile.z.mul(size).mul(swell), profile.z.mul(size).mul(swell).mul(stage.tentacles)),
        ),
      )
      .toVar();
    /** How far a point moved in the last step. */
    const move = (offset: number): any => chain.element(id(offset)).xyz.sub(older.element(id(offset)).xyz);
    positionPrevious.assign(position.sub(mix(move(0), move(1), t).mul(frameSteps)));
    return position;
  })();
}

/**
 * Colours of the flesh the tentacles grow from, or of the bare skeleton stalks under it. In
 * clay view: `clayMaterial`.
 */
function baseMaterial(piece: Piece, flesh: boolean, mask: any, lights: ReefLights, clayMaterial: any): any {
  const detail = piece.map ? (texture(piece.map).r as any).sub(0.5) : float(0);
  const normal = piece.normalMap ? normalMap(texture(piece.normalMap), vec2(1, 1)) : undefined;
  if (clayMaterial) return clayMaterial;
  if (flesh)
    return living({
      color: mix(vec3(0.15, 0.095, 0.075), vec3(0.17, 0.15, 0.1), mask.b).mul(detail.mul(0.8).add(1)),
      tissue: vec3(0.34, 0.2, 0.13),
      thicknessMM: float(2.2),
      glow: pigment(lights, 'gold').mul(0.12),
      scatter: float(0.12),
      seep: vec3(0.26, 0.17, 0.1),
      normal,
      ao: mask.a,
      roughness: float(0.38),
    });
  return living({
    color: mix(
      vec3(0.17, 0.14, 0.115),
      vec3(0.15, 0.07, 0.09),
      smoothstep(0.45, 0.62, detail.mul(0.7).add(0.5)),
    ).mul(detail.mul(1.2).add(1)),
    normal,
    ao: mask.a,
    roughness: float(0.85),
    wrap: 0.15,
  });
}

/** Loads the torch coral. With `clay` everything is plain grey, for judging shape.
 *  Call `warm` once before the first picture and `update` every frame. */
export async function loadTorch(lights: ReefLights, clay = false) {
  const { meta, array } = await loadBlob<{ tentacles: number; points: number; layout: any }>(
    'assets/torch/torch',
  );
  const { tentacles: N, points: K } = meta;
  const geometry = tentacleGeometry();
  geometry.instanceCount = N;
  geometry.setAttribute('shape', new THREE.InstancedBufferAttribute(array('tentacles'), 4));
  geometry.setAttribute('bendPlane', new THREE.InstancedBufferAttribute(array('refs'), 4));

  const restData = array('chains');
  const rest = storage(new THREE.StorageBufferAttribute(restData, 4), 'vec4', N * K).toReadOnly();
  const now = attributeArray(new Float32Array(restData), 'vec4') as any;
  const before = attributeArray(new Float32Array(restData), 'vec4') as any;
  const stepTime = uniform(0);
  const blend = uniform(1);
  const frameSteps = uniform(0);
  const origin = uniform(new THREE.Vector3());
  /** Spheres that push tentacles aside (fish). xyz in coral space, w radius; radius 0 is unused. */
  const bodies = Array.from({ length: MAX_BODIES }, () => new THREE.Vector4(0, 0, 0, 0));
  const bodyNode = uniformArray(bodies, 'vec4') as any;
  const step = chainStep({ points: K, rest, now, before, stepTime, origin, bodyNode }).compute(N);

  const chain = storage(now.value, 'vec4', N * K).toReadOnly();
  const older = storage(before.value, 'vec4', N * K).toReadOnly();
  const vAlong = varying(vec3(0), 'vAlong');
  const vNormal = varying(vec3(0, 1, 0), 'vTentacleNormal');
  const vSkin = varying(vec3(0), 'vTentacleSkin') as any;
  const varyings = { vAlong, vNormal, vSkin };
  const { material, uneven } = tentacleSkin(lights, clay, varyings);
  material.positionNode = tentaclePosition({ points: K, chain, older, blend, frameSteps }, varyings);
  material.normalNode = transformNormalToView(
    normalize(normalize(vNormal).add(clay ? vec3(0) : uneven.mul(0.1))),
  );
  if (!clay) material.ior = 1.2;
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.castShadow = mesh.receiveShadow = true;

  // The flesh the tentacles grow from, and the bare skeleton stalks under it.
  const mask = varying(attribute('mask', 'vec4'), 'vMask') as any;
  for (const [file, flesh] of [
    ['torch-disc', true],
    ['torch-skeleton', false],
  ] as const)
    for (const piece of await loadPieces(`assets/torch/${file}.glb`)) {
      const part = new THREE.Mesh(
        piece.geometry,
        baseMaterial(piece, flesh, mask, lights, clay ? material : null),
      );
      part.castShadow = part.receiveShadow = true;
      part.frustumCulled = false;
      mesh.add(part);
    }

  let clock = 0;
  let last = 0;
  /** Advance to time t in fixed steps, so sway is the same at any frame rate. */
  const update = (renderer: THREE.WebGPURenderer, t: number) => {
    origin.value.copy(mesh.position);
    // after a pause, do not replay the gap
    if (t - clock > 0.25) clock = t - 4 * STEP;
    frameSteps.value = Math.min(Math.max(t - last, 0) / STEP, 2);
    last = t;
    // whole steps first; then draw between steps, so motion is smooth above 60 Hz
    while (clock + STEP <= t) {
      clock += STEP;
      stepTime.value = clock;
      renderer.compute(step);
    }
    blend.value = Math.min((t - clock) / STEP, 1);
  };
  /**
   * Runs the steps leading up to time t at once, so the coral is already swaying when it is
   * first seen.
   */
  const warm = (renderer: THREE.WebGPURenderer, t: number, steps = 240) => {
    origin.value.copy(mesh.position);
    for (let i = steps; i--;) {
      stepTime.value = t - i * STEP;
      renderer.compute(step);
    }
    clock = last = t;
  };
  return {
    mesh,
    chain,
    points: K,
    material,
    along: vAlong,
    bodies,
    update,
    warm,
    count: N,
    triangles: (N * geometry.index!.count) / 3,
  };
}
