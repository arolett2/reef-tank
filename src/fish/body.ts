// Draws the fish. src/fish/mind.ts decides where each fish is and how it moves; this file turns
// those numbers into bent, coloured meshes. Each species is one instanced draw: the CPU sends a few
// vec4 per fish and the vertex shader beats the fins, turns the eyes and bends the spine. The food
// flakes are drawn here too.
//
// Fish models (docs/ASSETS.md): nose towards +x, y up, metres. Their vertex colour is data, not a
// colour:
//   x  0 body, 1 fin        y  fin flex, 0 at its base to 1 at its free edge
//   z  part id / 7          w  translucency
import * as THREE from 'three/webgpu';
import {
  Fn as FnT,
  attribute,
  cameraPosition,
  cos,
  cross,
  dot,
  float,
  floor,
  fract,
  hash,
  instanceIndex,
  int,
  length,
  max,
  mix,
  normalGeometry,
  normalLocal,
  normalMap,
  normalView,
  normalWorldGeometry,
  normalize,
  positionGeometry,
  positionPrevious,
  positionViewDirection,
  positionWorld,
  screenCoordinate,
  select as selectT,
  sin,
  smoothstep,
  tangentGeometry,
  tangentLocal,
  texture,
  uniform,
  uniformArray,
  uv,
  varying,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import type { Spot } from '../controls';
import { InTank } from '../render/glass';
import { LivingMaterial } from '../render/living-material';
import { layer, tune } from '../render/stage';
import type { ReefLights } from '../render/water';
import { loader } from '../util/glb';
import { Mind, type Ball, type Fish, type Kind, type Pose } from './mind';
import { standIn } from './standin';

/** A shader expression. Three's own types for these are incomplete, so they stay untyped here. */
type TslNode = any;
const Fn = FnT as any;
const select = selectT as any;
const TAU = Math.PI * 2;

export interface FishWorld {
  lights: ReefLights;
  solids: Ball[];
  /** torch crown: centre, radius, and world height of the tentacle tips */
  host: {
    at: THREE.Vector3;
    radius: number;
    top: number;
  };
}

/** The .json file beside each model. Metres, in the model's own axes. */
interface Meta {
  length: number;
  /**
   * Joint (`pectoralL`, `pectoralR`) and hinge direction (`axisL`, `axisR`) of the two pectoral
   * fins.
   */
  pivots: Record<string, number[]>;
  eye: number[];
}

/** Colour of the shine by viewing angle, from facing the eye to tilted away. */
interface Sheen {
  facing: string;
  tilted: string;
  strength: number;
  /** Roughness of the narrower of its two lobes. */
  roughness: number;
}

/** How one species moves and answers light. */
interface Look {
  /** Length of the swimming wave, in body lengths. */
  wave: number;
  /** Swing of the tail, as a multiple of the average fish; the nose is left alone. */
  curl: number;
  /** How much light the fins let through, as a multiple of the model's own translucency. */
  translucency: number;
  /** How clear the fin membranes are: 0 leaves them solid. */
  clearness: number;
  roughness: number;
  sheen: Sheen;
  /** How much the platelets under the skin lean at random, from one patch to the next. */
  plateletTilt: number;
  /** Size of one scale, in body lengths. */
  scalePitch: number;
  normalStrength: number;
  /** How far light creeps round the body past the edge of the lit side. */
  wrap: number;
  /** Light wandering inside the flesh, which lifts the shaded side. */
  fill: number;
}

// Starting values are in docs/m0/FISH.md section 4, "Surface response".
const LOOK: Record<Kind, Look> = {
  clownfish: {
    wave: 0.95,
    curl: 1.3,
    translucency: 1,
    clearness: 0,
    roughness: 0.5,
    sheen: { facing: '#ffd9a0', tilted: '#ffd9a0', strength: 0.05, roughness: 0.45 },
    plateletTilt: 0.02,
    scalePitch: 0.0185,
    normalStrength: 0.6,
    wrap: 0.15,
    fill: 0.1,
  },
  tang: {
    wave: 1.0,
    curl: 1,
    translucency: 1,
    clearness: 0,
    roughness: 0.5,
    sheen: { facing: '#ffe98a', tilted: '#fff3c8', strength: 0.07, roughness: 0.32 },
    plateletTilt: 0.03,
    scalePitch: 1 / 130,
    normalStrength: 0.7,
    wrap: 0.24,
    fill: 0.16,
  },
  chromis: {
    wave: 0.95,
    curl: 1,
    translucency: 1,
    clearness: 0.5,
    roughness: 0.38,
    sheen: { facing: '#22C98A', tilted: '#1E93C4', strength: 0.34, roughness: 0.24 },
    plateletTilt: 0.16,
    scalePitch: 1 / 27,
    normalStrength: 1.0,
    wrap: 0.05,
    fill: 0.03,
  },
};

/** Part ids, as stored in the vertex colour. */
const PART = { dorsal: 1, anal: 2, tail: 3, pectoralL: 4, pectoralR: 5, pelvic: 6, eye: 7 };

/** vec4 per fish and frame. Every fish has this frame's rows followed by the last frame's. */
const ROWS = 7;
const ROWS_PER_FISH = ROWS * 2;

/** Frame counter, 0 to 63, that moves the see-through grain of clear fins. */
const frame = uniform(0);

// ---- light on the skin

/**
 * Living skin plus the shine of the platelets under it: a coloured lobe, not a wet gloss (skin in
 * water hardly reflects).
 */
class FishMaterial extends (LivingMaterial as any) {
  static get type() {
    return 'FishMaterial';
  }
  platelet: TslNode = null;
  setupLightingModel(builder: any) {
    const model = (super.setupLightingModel as any)(builder);
    const platelet = this.platelet;
    if (!platelet) return model;
    const direct = model.direct;
    const indirect = model.indirectDiffuse;
    /** Colour of the shine, by the cosine of the angle between the platelets and the eye. */
    const hue = (cosine: TslNode) =>
      mix(platelet.front, platelet.tilted, smoothstep(0.02, 0.32, float(1).sub(cosine).add(platelet.shift)));

    model.direct = function (light: any, lightBuilder: any) {
      const normal = normalize(normalView.add(platelet.tilt)).toVar();
      const view = positionViewDirection;
      const halfway: TslNode = normalize(light.lightDirection.add(view)).toVar();
      const normalDotLight = normal.dot(light.lightDirection).clamp().toVar();
      const normalDotView = normal.dot(view).abs().add(0.05).toVar();
      const normalDotHalf = normal.dot(halfway).clamp().toVar();
      /** GGX highlight with a cheap stand-in for its shadowing term. */
      const lobe = (roughness: TslNode) => {
        const alpha = roughness.mul(roughness);
        const alpha2 = alpha.mul(alpha);
        const spread = normalDotHalf.mul(normalDotHalf).mul(alpha2.sub(1)).add(1);
        return alpha2
          .div(spread.mul(spread).mul(Math.PI))
          .mul(float(0.5).div(normalDotLight.add(normalDotView)));
      };
      light.reflectedLight.directSpecular.addAssign(
        hue(halfway.dot(view).clamp())
          .mul(platelet.strength)
          .mul(
            lobe(platelet.rough)
              .mul(0.5)
              .add(lobe(platelet.rough.add(0.35)).mul(0.9)),
          )
          .mul(normalDotLight)
          .mul(light.lightColor),
      );
      direct.call(this, light, lightBuilder);
    };

    model.indirectDiffuse = function (lightBuilder: any) {
      const normal = normalize(normalView.add(platelet.tilt));
      const normalDotView = normal.dot(positionViewDirection).abs();
      lightBuilder.context.reflectedLight.indirectSpecular.addAssign(
        mix(platelet.tilted.mul(0.8).add(0.06), hue(normalDotView), smoothstep(0.05, 0.5, normalDotView))
          .mul(platelet.strength)
          .mul(lightBuilder.context.irradiance)
          .mul(1 / Math.PI)
          .mul(platelet.sparkle),
      );
      indirect.call(this, lightBuilder);
    };
    return model;
  }
}

// ---- shape and motion, in the vertex stage

/** Turns vector `v` about the unit axis `axis` by `angle` (Rodrigues' formula). */
const turnBy = (v: TslNode, axis: TslNode, angle: TslNode) =>
  v
    .mul(cos(angle))
    .add(cross(axis, v).mul(sin(angle)))
    .add(axis.mul(dot(axis, v)).mul(float(1).sub(cos(angle))));
/** Turns vector `v` by the unit quaternion `q`. */
const byQuat = (v: TslNode, q: TslNode) => v.add(cross(q.xyz, cross(q.xyz, v).add(v.mul(q.w))).mul(2));

/** What the vertex stage knows about a species. */
interface Anatomy {
  look: Look;
  meta: Meta;
  /** x of the snout. */
  nose: number;
  /** Per-fish data; writePose() lists what each row holds. */
  rows: TslNode;
  /** Where the left and right pectoral point at rest: the length axis, about which they twist. */
  blades: TslNode[];
}

/** One fish's rows for one frame, named after what they hold; see writePose(). */
interface PoseRows {
  place: TslNode;
  turn: TslNode;
  timing: TslNode;
  bend: TslNode;
  stroke: TslNode;
  extra: TslNode;
}

/** The vertex being moved. The steps below change `p` and `dirs` in place, one after another. */
interface Vertex {
  p: TslNode;
  /** Normal, and tangent if there is one: turned along with the skin. */
  dirs: TslNode[];
  fin: TslNode;
  flex: TslNode;
  id: TslNode;
  /** Height above the line where a dorsal or anal fin meets the body; see foldHeights(). */
  lift: TslNode;
  /** True on the fin with this part id. */
  is: (part: number) => TslNode;
}

function readRows(rows: TslNode, frames: number): PoseRows {
  const row = (k: number): TslNode =>
    rows
      .element(
        int(instanceIndex)
          .mul(ROWS_PER_FISH)
          .add(ROWS * frames + k),
      )
      .toVar();
  return { place: row(0), turn: row(1), timing: row(2), bend: row(3), stroke: row(4), extra: row(5) };
}

function readVertex(startDirs: TslNode[]): Vertex {
  const part: TslNode = attribute('color', 'vec4');
  const fin = part.x;
  const flex = part.y;
  const id = floor(part.z.mul(7).add(0.5)).toVar();
  const is = (k: number) =>
    id
      .greaterThan(k - 0.5)
      .and(id.lessThan(k + 0.5))
      .and(fin.greaterThan(0.5));
  const lift: TslNode = attribute('lift', 'float');
  const p = vec3(positionGeometry).toVar();
  const dirs = startDirs.map((d) => vec3(d).toVar());
  return { p, dirs, fin, flex, id, lift, is };
}

const pivotOf = (meta: Meta, name: string): TslNode =>
  vec3(...(meta.pivots[name] as [number, number, number]));

/**
 * Paired fins: sweep about the base line, blade twisting a quarter beat ahead, tip and trailing
 * rays late.
 */
function beatPectorals({ p, dirs, flex, is }: Vertex, { timing, stroke }: PoseRows, anatomy: Anatomy) {
  const { meta, blades } = anatomy;
  for (const left of [true, false]) {
    const pivot = pivotOf(meta, left ? 'pectoralL' : 'pectoralR');
    const axis: TslNode = normalize(pivotOf(meta, left ? 'axisL' : 'axisR'));
    const side = left ? -1 : 1;
    const on = select(is(left ? PART.pectoralL : PART.pectoralR), 1, 0);
    const offset = p.sub(pivot);
    const late = flex.mul(0.12).add(dot(offset, axis).div(meta.length).mul(-0.5));
    const beat = (left ? timing.z : timing.w).sub(late).mul(TAU).toVar();
    // the added sine makes one half of the stroke quicker than the other
    const phase = beat.add(sin(beat).mul(0.3));
    const sweep = left ? stroke.x : stroke.y;
    const flare = left ? stroke.z : stroke.w;
    const twist = cos(phase)
      .mul(sweep)
      .mul(0.75)
      .add(flare.max(0).mul(0.5))
      .mul(flex.mul(0.6).add(0.4))
      .mul(on)
      .mul(side)
      .toVar();
    const open = sin(phase).mul(sweep).add(flare);
    // the joint stops a fin from folding forward over the eye
    const angle = open.sub(open.sub(0.45).max(0).mul(0.65)).mul(on).mul(side).toVar();
    const blade = blades[left ? 0 : 1];
    p.assign(pivot.add(turnBy(turnBy(offset, blade, twist), axis, angle)));
    for (const d of dirs) d.assign(turnBy(turnBy(d, blade, twist), axis, angle));
  }
}

/** Upright fins lie back when folded; every free edge ripples. */
function foldAndRipple({ p, fin, flex, lift, is }: Vertex, { bend, extra }: PoseRows, anatomy: Anatomy) {
  const L = anatomy.meta.length;
  const along = float(anatomy.nose).sub(p.x).div(L).toVar(); // 0 at the snout, 1 at the tail
  const soft = flex.mul(flex);
  const fold = float(1).sub(bend.w);
  const upright = select(is(PART.dorsal).or(is(PART.anal)), 1, 0);
  p.y.subAssign(lift.mul(fold).mul(0.55).mul(upright));
  p.x.subAssign(lift.abs().mul(fold).mul(0.55).mul(upright));
  const tail = select(is(PART.tail), 1, 0);
  const high = p.y.div(L).abs();
  p.y.mulAssign(tail.mul(flex).mul(fold).mul(-0.22).add(1));
  p.z.addAssign(
    sin(extra.x.sub(along.mul(2.2)).add(p.y.div(L).mul(2)).mul(TAU))
      .mul(soft)
      .mul(0.012 * L)
      .mul(select(is(PART.pectoralL).or(is(PART.pectoralR)), 0.4, fin)),
  );
  // the two pelvic fins wave out of step with each other, and spread apart with the upright fins
  p.z.addAssign(
    select(
      is(PART.pelvic),
      sin(extra.x.mul(TAU).mul(0.7).add(p.z.sign()))
        .mul(soft)
        .mul(0.02 * L)
        .add(
          p.z
            .sign()
            .mul(soft)
            .mul(bend.w.sub(0.5))
            .mul(0.05 * L),
        ),
      0,
    ),
  );
  return { tail, high };
}

/** Each eye turns about its own upright axis. */
function turnEyes({ p, dirs, id }: Vertex, { extra }: PoseRows, { meta }: Anatomy) {
  for (const side of [-1, 1]) {
    const on = select(id.greaterThan(PART.eye - 0.5).and(p.z.mul(side).greaterThan(0)), 1, 0);
    const pivot: TslNode = vec3(meta.eye[0], meta.eye[1], side * Math.abs(meta.eye[2]));
    const angle = extra.z.mul(on);
    const up: TslNode = vec3(0, 1, 0);
    p.assign(pivot.add(turnBy(p.sub(pivot), up, angle)));
    for (const d of dirs) d.assign(turnBy(d, up, angle));
  }
}

/**
 * Spine: an arc for turning (rear follows the front late) plus a travelling wave that grows towards
 * the tail.
 *
 * Letters: X is the place along the body, 0 at the snout and 1 at the tail; L the body length; K
 * the species' looks; T the timing row (tail phase, tail effort). Sideways offsets are in body
 * lengths until multiplied by L. The wave is the one in docs/m0/FISH.md section 5. Returns X.
 */
function bendSpine(
  { p, dirs, flex }: Vertex,
  { turn, timing: T, bend, extra }: PoseRows,
  { look: K, meta, nose }: Anatomy,
  { tail, high }: { tail: TslNode; high: TslNode },
) {
  const L = meta.length;
  const PIVOT = 0.36; // the place along the body that stays put when it bends
  const SHIVER = 0.018; // size of the clownfish's shiver, in body lengths
  const SHIVER_WAVES = 0.6; // shiver waves along the body

  const X: TslNode = float(nose).sub(p.x).div(L).toVar();
  const s = X.sub(PIVOT).toVar();
  const amp = X.mul(X)
      .mul(0.28)
      .sub(X.mul(0.13))
      .add(0.05)
      .mul(mix(1, K.curl, X))
      .mul(0.5),
    lag = tail.mul(flex).mul(0.08).sub(tail.mul(high).mul(flex).mul(0.2)),
    ph = T.x.sub(X.div(K.wave)).sub(lag).mul(TAU).toVar();
  const shiverPhase = extra.w.fract().sub(X.mul(SHIVER_WAVES)).mul(TAU);
  const side = sin(ph).mul(amp).mul(T.y).add(sin(shiverPhase).mul(SHIVER).mul(extra.y));
  // how fast `side` changes along the body
  const slope = cos(ph)
    .mul(-TAU / K.wave)
    .mul(amp)
    .add(sin(ph).mul(X.mul(0.28).sub(0.065)))
    .mul(T.y)
    .add(
      cos(shiverPhase)
        .mul(-SHIVER * SHIVER_WAVES * TAU)
        .mul(extra.y),
    );

  // sin and 1-cos over curvature, safe at zero
  const curvature = mix(bend.x, bend.y, smoothstep(0.1, 0.8, X))
    .mul(1.25)
    .toVar();
  const phi = curvature.mul(s).toVar();
  const phi2 = phi.mul(phi);
  const along = s.mul(float(1).sub(phi2.div(6)));
  const across = s.mul(phi.mul(0.5).sub(phi.mul(phi2).div(24)));

  // sides: -z is the fish's left, and a left turn curls both ends left
  const heading = phi.sub(slope).toVar();
  const cosHeading = cos(heading);
  const sinHeading = sin(heading);
  const wide = p.z.toVar();
  const lean: TslNode = bend.z.mul(s).mul(s).mul(1.2);
  const px: TslNode = float(nose)
    .sub(along.add(PIVOT).mul(L))
    .sub(side.mul(sin(phi)).mul(L))
    .sub(wide.mul(sinHeading));
  const pz: TslNode = across
    .negate()
    .mul(L)
    .add(side.mul(cos(phi)).mul(L))
    .add(wide.mul(cosHeading));
  p.assign(vec3(px, p.y.add(lean.mul(L)), pz));
  const swing = (d: TslNode) =>
    vec3(d.x.mul(cosHeading).sub(d.z.mul(sinHeading)), d.y, d.z.mul(cosHeading).add(d.x.mul(sinHeading)));
  for (const d of dirs) d.assign(byQuat(swing(d), turn));
  return X;
}

/**
 * One vertex in one pose. `frames`: 0 this frame, 1 the last one. `startDirs` are directions to
 * turn along with the skin.
 */
function swim(anatomy: Anatomy, frames: number, startDirs: TslNode[]) {
  const pose = readRows(anatomy.rows, frames);
  const vertex = readVertex(startDirs);
  beatPectorals(vertex, pose, anatomy);
  const tailFin = foldAndRipple(vertex, pose, anatomy);
  turnEyes(vertex, pose, anatomy);
  const X = bendSpine(vertex, pose, anatomy, tailFin);
  const { place, turn } = pose;
  return { p: place.xyz.add(byQuat(vertex.p, turn).mul(place.w)), dirs: vertex.dirs, X };
}

/** Values the vertex stage hands to the fragment stage. */
interface Passed {
  /** Number of the fish within its draw. */
  who: TslNode;
  /** x along the body from the snout, y height, z fin flex, w sideways; lengths in body lengths. */
  at: TslNode;
}

/**
 * The whole vertex stage. It also places the vertex as it was one frame ago, for motion vectors.
 */
function positionNode(anatomy: Anatomy, geometry: THREE.BufferGeometry, passed: Passed) {
  const L = anatomy.meta.length;
  return Fn(() => {
    const hasTangent = geometry.hasAttribute('tangent');
    const startDirs = hasTangent ? [normalGeometry, tangentGeometry.xyz] : [normalGeometry];
    const now = swim(anatomy, 0, startDirs);
    normalLocal.assign(normalize(now.dirs[0]));
    if (hasTangent) tangentLocal.assign(normalize(now.dirs[1]));
    positionPrevious.assign(swim(anatomy, 1, []).p);
    passed.who.assign(float(instanceIndex));
    passed.at.assign(
      vec4(
        now.X,
        positionGeometry.y.div(L),
        (attribute('color', 'vec4') as TslNode).y,
        positionGeometry.z.div(L),
      ),
    );
    return now.p;
  })();
}

/** Direction in which one pectoral points at rest: from its joint to the middle of its vertices. */
function restDirection(geometry: THREE.BufferGeometry, meta: Meta, id: number): TslNode {
  const position = geometry.getAttribute('position');
  const color = geometry.getAttribute('color');
  const middle = new THREE.Vector3();
  let count = 0;
  for (let i = 0; i < position.count; i++)
    if (color.getX(i) > 0.5 && Math.round(color.getZ(i) * 7) === id) {
      middle.x += position.getX(i);
      middle.y += position.getY(i);
      middle.z += position.getZ(i);
      count++;
    }
  const joint = meta.pivots[id === PART.pectoralL ? 'pectoralL' : 'pectoralR'] as [number, number, number];
  middle
    .multiplyScalar(1 / Math.max(count, 1))
    .sub(new THREE.Vector3(...joint))
    .normalize();
  return vec3(middle.x || -1, middle.y, middle.z);
}

/**
 * Height of each dorsal and anal vertex above the line where that fin meets the body, so the shader
 * can fold it down.
 */
function foldHeights(geometry: THREE.BufferGeometry) {
  const position = geometry.getAttribute('position');
  const color = geometry.getAttribute('color');
  const heights = new Float32Array(position.count);
  for (const id of [PART.dorsal, PART.anal]) {
    const vertices: number[] = [];
    const root: [x: number, y: number][] = [];
    for (let i = 0; i < position.count; i++)
      if (color.getX(i) > 0.5 && Math.round(color.getZ(i) * 7) === id) {
        vertices.push(i);
        if (color.getY(i) < 0.02) root.push([position.getX(i), position.getY(i)]);
      }
    if (!root.length) continue;
    root.sort((a, b) => a[0] - b[0]);
    for (const i of vertices) {
      const x = position.getX(i);
      // the two neighbours on the root line, by bisection
      let low = 0;
      let high = root.length - 1;
      while (high - low > 1) {
        const middle = (low + high) >> 1;
        if (root[middle][0] < x) low = middle;
        else high = middle;
      }
      const [x0, y0] = root[low];
      const [x1, y1] = root[high];
      const t = Math.min(Math.max((x - x0) / Math.max(x1 - x0, 1e-6), 0), 1);
      heights[i] = position.getY(i) - (y0 + (y1 - y0) * t);
    }
  }
  return heights;
}

// ---- colour, in the fragment stage

interface Maps {
  map: THREE.Texture;
  normal?: THREE.Texture | null;
  /** Red: ambient occlusion. Green: roughness. */
  arm?: THREE.Texture | null;
}

/** Yellow tang. `night` is 0 by day and 1 at night, less on the fins. */
function tangSkin(
  base: TslNode,
  map: TslNode,
  at: TslNode,
  fin: TslNode,
  eye: TslNode,
  own: TslNode,
  random: TslNode,
) {
  // At night the yellow goes dull, and a brown patch with a pale band shows on the flank.
  const patch = smoothstep(0.24, 0.36, at.x)
    .mul(smoothstep(0.68, 0.56, at.x))
    .mul(smoothstep(-0.1, -0.04, at.y))
    .mul(smoothstep(0.15, 0.08, at.y));
  const band = smoothstep(
    0.022,
    0.002,
    at.y
      .sub(0.03)
      .add(sin(at.x.mul(9)).mul(0.006))
      .abs(),
  )
    .mul(smoothstep(0.26, 0.42, at.x))
    .mul(smoothstep(0.86, 0.66, at.x))
    .mul(fin.oneMinus())
    .mul(random.mul(0.3).add(0.7));
  const night = own.w.mul(fin.mul(0.5).oneMinus());
  const dull = mix(base, mix(base.mul(0.7), vec3(0.24, 0.21, 0.13), 0.5), night);
  const patched = mix(dull, vec3(0.25, 0.17, 0.05), patch.mul(night).mul(0.8));
  const skin = mix(patched, vec3(0.84, 0.8, 0.6), band.mul(night).mul(0.38));
  // lemon: the pigment takes nearly all the blue, and under full lamps it must stay clear of white
  return skin.mul(mix(vec3(1.02, 0.96, 0.02), vec3(1), max(eye, smoothstep(0.3, 0.55, map.b))));
}

/**
 * Chromis: the colour is mostly reflected by platelets, so the pigment below is darker than the
 * fish looks; each scale has a thin dark rim. `real` models have that rim in their texture already.
 */
function chromisSkin(
  base: TslNode,
  scales: TslNode,
  scaleRow: TslNode,
  at: TslNode,
  fin: TslNode,
  eye: TslNode,
  real: boolean,
) {
  const inScale = vec2(fract(scales.x.add(scaleRow.mod(2).mul(0.5))).sub(0.35), fract(scales.y).sub(0.5));
  const rim = smoothstep(0.4, 0.56, length(inScale))
    .mul(smoothstep(0.24, 0.34, at.x))
    .mul(fin.oneMinus());
  return base.mul(mix(vec3(0.12, 0.34, 0.3), vec3(1), eye)).mul(rim.mul(real ? 0 : -0.35).add(1));
}

/** The skin of one species, from texture to light. */
function skinMaterial(
  kind: Kind,
  maps: Maps,
  real: boolean,
  lights: ReefLights,
  rows: TslNode,
  { who, at }: Passed,
) {
  const look = LOOK[kind];
  const part: TslNode = varying(attribute('color', 'vec4'), `vPart${kind}`);
  const isFin = smoothstep(0.35, 0.65, part.x);
  // flesh runs out along the rays: the light changes gradually, not at the seam
  const fin: TslNode = isFin.mul(smoothstep(0.0, 0.35, part.y));
  const eye: TslNode = smoothstep(0.97, 0.99, part.z).mul(float(1).sub(isFin));
  // this fish's own look: x tint, z shift of the shine when alarmed, w night
  const own: TslNode = rows.element(int(who.add(0.5)).mul(ROWS_PER_FISH).add(6));
  const mapColour = texture(maps.map, uv()).rgb;
  // place on the flank, counted in scales
  const scales = vec2(at.x.mul(1 / look.scalePitch), at.y.mul(1 / look.scalePitch));
  const scaleRow = floor(scales.y);
  const seed = at.w.sign().mul(1301).add(own.x.mul(97)); // differs by side and by fish

  // Neighbouring scales differ a little, but the change runs smoothly across them: hard-edged cells
  // would show as squares wherever they miss the scales of the texture.
  const patchy = (salt: number): TslNode => {
    const q = scales.mul(0.7);
    const cell = floor(q);
    const f0 = fract(q);
    const f = f0.mul(f0).mul(float(3).sub(f0.mul(2)));
    const corner = (x: number, y: number) =>
      hash(cell.x.add(x).add(cell.y.add(y).mul(57)).add(seed).add(salt));
    return mix(mix(corner(0, 0), corner(1, 0), f.x), mix(corner(0, 1), corner(1, 1), f.x), f.y);
  };
  const random1 = patchy(0);
  const random2 = patchy(7001);
  const vary = own.x.mul(0.05).add(random1.sub(0.5).mul(0.05).mul(fin.oneMinus())).add(1);
  let skin: TslNode = mapColour.mul(mix(vary, 1, eye));
  if (kind === 'tang') skin = tangSkin(skin, mapColour, at, fin, eye, own, random1);
  else skin = skin.mul(own.w.mul(-0.25).add(1)); // a little darker at night
  if (kind === 'chromis') skin = chromisSkin(skin, scales, scaleRow, at, fin, eye, real);

  const arm: TslNode = maps.arm ? texture(maps.arm, uv()) : vec3(1, look.roughness, 0);
  const translucency = part.w.mul(look.translucency).mul(fin);
  // 0 within 30 cm of the lens, 1 beyond 50 cm
  const far = smoothstep(0.3, 0.5, positionWorld.sub(cameraPosition).length());
  if (look.clearness) skin = skin.mul(translucency.mul(look.clearness).mul(far).mul(0.55).oneMinus());

  const material: any = new (FishMaterial as any)();
  material.side = THREE.DoubleSide;
  material.colorNode = skin;
  material.glowNode = skin.mul(lights.lost);
  material.spillNode = lights.lost;
  material.metalness = 0;
  material.ior = 1.05;
  material.iorNode = mix(float(1.05), float(1.22), eye);
  if (kind === 'chromis') skin = skin.mul(vec3(0.62, 1.0, 0.66)); // the lamp already adds the blue
  material.roughnessNode = mix(maps.arm ? arm.y : float(look.roughness), 0.09, eye);
  material.aoNode = maps.arm ? arm.x : float(1);
  material.wrapNode = float(look.wrap).add(fin.mul(0.35));
  material.tissueNode = skin.mul(mix(float(1), translucency.mul(1.9), fin));
  // light wandering inside the flesh lifts the shaded side
  material.scatterNode = fin.oneMinus().mul(eye.oneMinus()).mul(look.fill);
  material.thicknessMM = mix(float(9), float(0.12), fin);
  // The body shadows itself in ribs where the lamp grazes it; asking for shadow a little nearer the
  // lamp clears them, and flesh lets that much light in anyway.
  material.receivedShadowPositionNode = positionWorld
    .add(normalWorldGeometry.mul(0.0012))
    .add(vec3(0, 0.0022, 0));
  // Where the flank turns away from the lamp the light fades by angle alone; the shadow map would
  // cut it off along a hard line.
  material.receivedShadowNode = (shadow: TslNode) =>
    mix(float(kind === 'tang' ? 0.42 : 0.72), shadow, smoothstep(0.02, 0.6, normalWorldGeometry.y.abs()));
  if (maps.normal) {
    material.normalNode = normalMap(texture(maps.normal, uv()), vec2(look.normalStrength));
    material.bumpy = true;
  }
  material.platelet = plateletNodes(look, fin, eye, own, random1, random2);

  // Clear membrane: a different set of pixels each frame lets the background through; temporal
  // anti-aliasing turns that into real transparency. The pattern is interleaved gradient noise,
  // moved by the frame number.
  const pixel = screenCoordinate.xy;
  const shifted = pixel.add(frame.mod(64).mul(5.588238));
  const grain = fract(fract(shifted.x.mul(0.06711056).add(shifted.y.mul(0.00583715))).mul(52.9829189));
  // Over a bright, moving background the averaging fails and grain shows, so only the chromis has
  // it, and only near the lens; from afar its fins just darken towards the water behind (above).
  if (look.clearness)
    material.maskNode = grain.greaterThanEqual(translucency.mul(look.clearness).mul(far.oneMinus()));
  return material;
}

/** What FishMaterial needs for the shine. */
function plateletNodes(
  look: Look,
  fin: TslNode,
  eye: TslNode,
  own: TslNode,
  random1: TslNode,
  random2: TslNode,
) {
  const colour = (hex: string) => {
    const c = new THREE.Color(hex);
    return vec3(c.r, c.g, c.b);
  };
  return {
    front: colour(look.sheen.facing),
    tilted: colour(look.sheen.tilted),
    strength: layer('float', float(look.sheen.strength), 'paint')
      .mul(mix(1, 0.35, fin))
      .mul(eye.oneMinus()),
    rough: float(look.sheen.roughness),
    shift: own.z.mul(0.12).add(random2.sub(0.5).mul(0.14)),
    tilt: vec3(random1.sub(0.5), random2.sub(0.5), 0)
      .mul(2 * look.plateletTilt)
      .mul(fin.oneMinus()),
    sparkle: random1.mul(0.5).add(0.75),
  };
}

/** Clear dome over the eye: only the lamp's glint, added on top. */
function corneaMaterial() {
  const material: any = new (InTank(THREE.MeshPhysicalNodeMaterial) as any)({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    roughness: 0.1,
  });
  material.fog = false;
  material.colorNode = vec3(0);
  material.ior = 1.22;
  return material;
}

// ---- one species in one draw

/**
 * Fills one fish's rows for this frame:
 *   0 place, scale (makes the model as long as this fish)
 *   1 turn, a quaternion
 *   2 tail phase and effort, phase of the left and right pectoral; phases in turns, 0 to 1
 *   3 bend of the front and rear, bend up or down, spread of the fins (0 folded, 1 open)
 *   4 sweep of the left and right pectoral, then how far each is held out
 *   5 ripple phase, shiver size, eye angle, shiver phase
 *   6 tint, mouth (not used by the shader yet), shift of the shine, night
 */
function writePose(
  data: THREE.Vector4[],
  first: number,
  pose: Pose,
  fish: Fish,
  scale: number,
  turn: THREE.Quaternion,
) {
  const fraction = (x: number) => x - Math.floor(x);
  data[first].set(pose.x, pose.y, pose.z, scale);
  data[first + 1].set(turn.x, turn.y, turn.z, turn.w);
  data[first + 2].set(
    fraction(pose.tailPhase),
    pose.tailGain * tune.swim,
    fraction(pose.pecL),
    fraction(pose.pecR),
  );
  data[first + 3].set(pose.bendFront * tune.swim, pose.bendRear * tune.swim, pose.bendPitch, pose.spread);
  data[first + 4].set(pose.sweepL, pose.sweepR, pose.flareL, pose.flareR);
  data[first + 5].set(pose.ripple % 10, pose.shiver, pose.eyeYaw, pose.shiverPhase % 10);
  data[first + 6].set(fish.tint, pose.mouth, pose.alarm - 0.3 + 0.3 * fish.tint, pose.night);
}

/**
 * All fish of one species in one draw. Shape and motion live in the vertex stage; the CPU sends 7
 * vec4 per fish.
 */
function shoal(kind: Kind, ids: number[], model: Model, mind: Mind, lights: ReefLights) {
  const { geometry, meta, maps, cornea, real } = model;
  const count = ids.length;
  const data = Array.from({ length: count * ROWS_PER_FISH }, () => new THREE.Vector4());
  const rows: TslNode = uniformArray(data, 'vec4');
  geometry.setAttribute('lift', new THREE.BufferAttribute(foldHeights(geometry), 1));
  geometry.computeBoundingBox();
  const passed: Passed = {
    who: varying(float(0), `vWho${kind}`),
    at: varying(vec4(0), `vAt${kind}`),
  };
  const anatomy: Anatomy = {
    look: LOOK[kind],
    meta,
    nose: geometry.boundingBox!.max.x,
    rows,
    blades: [PART.pectoralL, PART.pectoralR].map((id) => restDirection(geometry, meta, id)),
  };

  const material = skinMaterial(kind, maps, real, lights, rows, passed);
  material.positionNode = positionNode(anatomy, geometry, passed);

  const group = new THREE.Group();
  const addMesh = (shape: THREE.BufferGeometry, meshMaterial: any, shadow: boolean) => {
    const mesh: any = new THREE.Mesh(shape, meshMaterial);
    mesh.count = count;
    // the shader moves the fish, so three.js cannot tell from the mesh whether they are in view
    mesh.frustumCulled = false;
    mesh.castShadow = mesh.receiveShadow = shadow;
    group.add(mesh);
  };
  addMesh(geometry, material, true);
  if (cornea) {
    // it runs the body's vertex stage, which reads this attribute; nothing on an eye folds
    const noLift = new Float32Array(cornea.getAttribute('position').count);
    cornea.setAttribute('lift', new THREE.BufferAttribute(noLift, 1));
    const glint = corneaMaterial();
    glint.positionNode = positionNode(anatomy, cornea, passed);
    addMesh(cornea, glint, false);
  }

  const pose = {} as Pose;
  const turn = new THREE.Quaternion();
  const euler = new THREE.Euler();
  let fresh = true; // nothing written yet, so there is no last frame to keep
  const write = () => {
    ids.forEach((id, i) => {
      const first = i * ROWS_PER_FISH;
      const keepAsLastFrame = () => {
        for (let k = 0; k < ROWS; k++) data[first + ROWS + k].copy(data[first + k]);
      };
      mind.pose(id, pose);
      const fish = mind.fish[id];
      if (!fresh) keepAsLastFrame();
      turn.setFromEuler(euler.set(pose.roll, pose.yaw, pose.pitch, 'YZX'));
      writePose(data, first, pose, fish, fish.TL / meta.length, turn);
      if (fresh) keepAsLastFrame();
    });
    fresh = false;
  };
  return { group, material, write, triangles: (geometry.index!.count / 3) * count };
}

// ---- loading

/** One species' files, ready to draw. */
interface Model {
  geometry: THREE.BufferGeometry;
  meta: Meta;
  maps: Maps;
  cornea?: THREE.BufferGeometry;
  /** False for the plain fish of standin.ts. */
  real: boolean;
}

/**
 * The first mesh of a GLB. Throws if the file is missing; a dev server answers with a web page
 * instead of a 404.
 */
async function firstMesh(url: string) {
  const response = await fetch(url);
  if (!response.ok || (response.headers.get('content-type') ?? '').includes('html'))
    throw new Error(`${url}: not found`);
  let mesh: any = null;
  (await loader.parseAsync(await response.arrayBuffer(), '')).scene.traverse((o: any) => {
    if (o.isMesh) mesh ??= o;
  });
  if (!mesh) throw new Error(`${url}: no mesh`);
  return mesh as THREE.Mesh;
}

/** The modelled fish, or a plain stand-in if any of its files is missing or unusable. */
async function loadModel(kind: Kind): Promise<Model> {
  try {
    const base = `assets/fish/${kind}`;
    const response = await fetch(`${base}.json`);
    if (!response.ok || !(response.headers.get('content-type') ?? '').includes('json'))
      throw new Error(`${base}.json: not found`);
    const meta = (await response.json()) as Meta;
    const mesh = await firstMesh(`${base}.glb`);
    const material: any = mesh.material;
    if (!material.map || !mesh.geometry.getAttribute('color'))
      throw new Error(`${base}.glb: no texture or no vertex data`);
    const cornea = await firstMesh(`${base}-cornea.glb`).then(
      (o) => o.geometry,
      () => undefined,
    );
    for (const map of [material.map, material.normalMap, material.roughnessMap]) if (map) map.anisotropy = 8;
    return {
      geometry: mesh.geometry,
      meta,
      maps: { map: material.map, normal: material.normalMap, arm: material.roughnessMap },
      cornea,
      real: true,
    };
  } catch {
    const { geometry, meta, map } = standIn(kind);
    return { geometry, meta, maps: { map }, cornea: undefined, real: false };
  }
}

// ---- food

const FLAKES = 128; // the most that src/fish/food.ts keeps
const FLAKE_LIFE = 14; // seconds a flake lies on the ground, as in src/fish/food.ts
const FLAKE_FADE = 3; // seconds it takes to shrink away at the end
const HIDDEN_Y = -9; // metres; far below the tank

/**
 * Food flakes in one draw. Two vec4 each, this frame and the last: place, and size * 100 + share of
 * a turn.
 */
function flakes(mind: Mind) {
  const data = Array.from({ length: FLAKES * 2 }, () => new THREE.Vector4(0, HIDDEN_Y, 0, 0));
  const rows: TslNode = uniformArray(data, 'vec4');
  const geometry = flakeGeometry();
  const material: any = new (InTank(THREE.MeshStandardNodeMaterial) as any)({
    roughness: 0.8,
    side: THREE.DoubleSide,
  });
  const id: TslNode = varying(float(0), 'vFlake');
  const random = hash(id.add(0.5).floor().add(11));
  /** Tumbles `v` as this flake lies in this frame (0) or the last (1). */
  const place = (frames: number, v: TslNode) => {
    const row = rows.element(int(instanceIndex).mul(2).add(frames));
    const angle = row.w.fract().mul(TAU).toVar();
    const own = instanceIndex.toFloat().mul(2.4).toVar(); // sets each flake's axis and start
    const turned = turnBy(
      turnBy(v, vec3(1, 0, 0), angle.add(own)),
      normalize(vec3(sin(own), 0.6, cos(own))),
      angle.mul(2),
    );
    return { turned, at: row.xyz, size: row.w.floor().div(100) };
  };
  material.positionNode = Fn(() => {
    const now = place(0, positionGeometry);
    const before = place(1, positionGeometry);
    normalLocal.assign(place(0, normalGeometry).turned);
    id.assign(instanceIndex.toFloat());
    positionPrevious.assign(before.at.add(before.turned.mul(before.size)));
    return now.at.add(now.turned.mul(now.size));
  })();
  // red-brown, ochre and green flakes
  material.colorNode = mix(
    mix(vec3(0.42, 0.13, 0.04), vec3(0.5, 0.32, 0.07), smoothstep(0.3, 0.5, random)),
    vec3(0.16, 0.2, 0.05),
    smoothstep(0.75, 0.85, random),
  );
  const mesh: any = new THREE.Mesh(geometry, material);
  mesh.count = FLAKES;
  mesh.frustumCulled = false;
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.visible = false;

  const write = () => {
    let anyAlive = false;
    for (let i = 0; i < FLAKES; i++) {
      const flake = mind.flakes[i];
      const now = data[i * 2];
      const before = data[i * 2 + 1];
      const wasShown = now.w > 0;
      before.copy(now);
      if (flake?.alive) {
        anyAlive = true;
        const turn = (flake.spin + (flake.settled ? 0 : mind.time * 0.07 * (1 + (flake.spin % 1)))) % 1;
        const fade = flake.settled ? Math.min((FLAKE_LIFE - flake.settled) / FLAKE_FADE, 1) : 1;
        const size = Math.max(Math.floor(flake.size * fade * 100), 1);
        now.set(flake.p[0], flake.p[1], flake.p[2], size + turn);
        if (!wasShown) before.copy(now);
      } else now.set(0, HIDDEN_Y, 0, 0);
    }
    mesh.visible = anyAlive;
  };
  return { mesh, write };
}

/** A small disc with a wavy outline, slightly crumpled. */
function flakeGeometry() {
  const geometry = new THREE.CircleGeometry(0.0016, 7).toNonIndexed();
  const position = geometry.getAttribute('position');
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const y = position.getY(i);
    const stretch = 1 + 0.35 * Math.sin(Math.atan2(y, x) * 3 + 1);
    position.setXYZ(i, x * stretch * 1.25, y * stretch * 0.8, Math.sin(x * 2600) * 0.0003);
  }
  geometry.computeVertexNormals();
  return geometry;
}

// ---- everything together

const KINDS: Kind[] = ['clownfish', 'tang', 'chromis'];
const NAMES: Record<Kind, string> = {
  clownfish: 'Ocellaris clownfish',
  tang: 'Yellow tang',
  chromis: 'Blue-green chromis',
};
// Steps of 1/60 s that the fish swim unseen.
const SETTLE_STEPS = 1500; // 25 s, so they are already spread out when the light comes on
const BEDTIME_STEPS = 5400; // 90 s, enough to find their places when the tank opens at night

/** One spot per fish that the camera can lean in on and follow. */
function fishSpots(mind: Mind): Spot[] {
  const pose = {} as Pose;
  return mind.fish.map((fish) => {
    const at = new THREE.Vector3(...fish.p);
    return {
      name: NAMES[fish.kind],
      at,
      radius: fish.TL * 0.6,
      close: fish.kind === 'tang' ? 0.24 : 0.14,
      moving: () => {
        mind.pose(fish.id, pose);
        return at.set(pose.x, pose.y, pose.z);
      },
    };
  });
}

/**
 * Loads the models, lets the fish settle, and returns what the tank needs to show and disturb them.
 */
export async function loadFish(world: FishWorld): Promise<{
  group: THREE.Group;
  /**
   * Moves the fish on by `dt` seconds and sends their poses to the GPU; `t` is the water's clock.
   */
  update(dt: number, t: number): void;
  /**
   * Fills `out` with the spheres (xyz, radius) of fish near the torch coral at `at`; unused ones
   * are zero.
   */
  bodiesNear(at: THREE.Vector3, out: THREE.Vector4[]): void;
  spots: Spot[];
  /** Drops food on the water at this place. */
  feed(x: number, z: number): void;
  /** 0 day, 1 night. */
  setNight(k: number): void;
  startle(at: THREE.Vector3): void;
  mind: Mind;
  /** Species whose model was missing. */
  standIns: Kind[];
  materials: THREE.Material[];
  triangles: number;
}> {
  const { host } = world;
  const mind = new Mind(
    {
      solids: world.solids,
      host: { at: [host.at.x, host.at.y, host.at.z], radius: host.radius, top: host.top },
    },
    7, // random seed
  );
  for (let i = 0; i < SETTLE_STEPS; i++) mind.step();

  const group = new THREE.Group();
  const models = await Promise.all(KINDS.map(loadModel));
  const shoals = KINDS.map((kind, i) => {
    const ids = mind.fish.filter((fish) => fish.kind === kind).map((fish) => fish.id);
    return shoal(kind, ids, models[i], mind, world.lights);
  });
  const food = flakes(mind);
  for (const s of shoals) {
    group.add(s.group);
    s.write();
  }
  group.add(food.mesh);

  let started = false;
  return {
    group,
    spots: fishSpots(mind),
    mind,
    standIns: KINDS.filter((_, i) => !models[i].real),
    materials: shoals.map((s) => s.material),
    triangles: shoals.reduce((sum, s) => sum + s.triangles, 0),
    update(dt, t) {
      started = true;
      if (Math.abs(t - mind.time - mind.waterLead) > 0.1) mind.waterLead = t - mind.time;
      mind.advance(dt);
      frame.value = (frame.value + 1) % 64;
      for (const s of shoals) s.write();
      food.write();
    },
    bodiesNear(at, out) {
      const bodies = mind.bodies([at.x, at.y, at.z], host.radius + 0.12);
      out.forEach((v, i) => (bodies[i] ? v.set(...bodies[i]) : v.set(0, 0, 0, 0)));
    },
    feed: (x, z) => mind.feed(x, z),
    startle: (at) => mind.startle([at.x, at.y, at.z]),
    setNight(k) {
      mind.setNight(k);
      if (!started && k > 0.5) for (let i = 0; i < BEDTIME_STEPS; i++) mind.step();
    },
  };
}
