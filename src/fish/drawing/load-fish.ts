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
import { InTank } from '../../render/glass';
import { LivingMaterial } from '../../render/living-material';
import { layer, tune } from '../../render/stage';
import { Fn, select, type ShaderNode } from '../../render/tsl';
import type { ReefLights } from '../../render/water';
import type { Ball, Frame, ScenePart, Spot, TankContext } from '../../scene/part';
import { fetchFile } from '../../util/fetch-file';
import { loadScene } from '../../util/glb';
import { MAX_FLAKES, SETTLED_SECONDS } from '../food';
import { Mind, type Fish, type Pose } from '../mind';
import type { FishSpecies, Look, StockGroup } from '../species/species';

const TAU = Math.PI * 2;

/** The coral that the clownfish live in. */
interface HostCoral {
  at: THREE.Vector3;
  radius: number;
  /** Height of the tentacle tips. */
  top: number;
  /** Makes room for these balls, given in tank position. */
  part(bodies: readonly Ball[]): void;
}

/** What the fish live among, and who they are. */
interface FishWorld {
  stock: readonly StockGroup[];
  solids: readonly Ball[];
  host: HostCoral;
}

/** The fish as the rest of the app sees them. */
export interface FishPart extends ScenePart {
  spots: Spot[];
  mind: Mind;
  /** Moves the fish on and sends their poses to the graphics card. */
  update(frame: Frame): void;
  /** Drops food on the water at this place. */
  feed(x: number, z: number): void;
  /** 0 day, 1 night. */
  setNight(share: number): void;
  startle(at: THREE.Vector3): void;
  triangles: number;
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
  platelet: ShaderNode = null;
  setupLightingModel(builder: any) {
    const model = (super.setupLightingModel as any)(builder);
    const platelet = this.platelet;
    if (!platelet) return model;
    const direct = model.direct;
    const indirect = model.indirectDiffuse;
    /** Colour of the shine, by the cosine of the angle between the platelets and the eye. */
    const hue = (cosine: ShaderNode) =>
      mix(platelet.front, platelet.tilted, smoothstep(0.02, 0.32, float(1).sub(cosine).add(platelet.shift)));

    model.direct = function (light: any, lightBuilder: any) {
      const normal = normalize(normalView.add(platelet.tilt)).toVar();
      const view = positionViewDirection;
      const halfway: ShaderNode = normalize(light.lightDirection.add(view)).toVar();
      const normalDotLight = normal.dot(light.lightDirection).clamp().toVar();
      const normalDotView = normal.dot(view).abs().add(0.05).toVar();
      const normalDotHalf = normal.dot(halfway).clamp().toVar();
      /** GGX highlight with a cheap stand-in for its shadowing term. */
      const lobe = (roughness: ShaderNode) => {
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
const turnBy = (v: ShaderNode, axis: ShaderNode, angle: ShaderNode) =>
  v
    .mul(cos(angle))
    .add(cross(axis, v).mul(sin(angle)))
    .add(axis.mul(dot(axis, v)).mul(float(1).sub(cos(angle))));
/** Turns vector `v` by the unit quaternion `q`. */
const byQuat = (v: ShaderNode, q: ShaderNode) => v.add(cross(q.xyz, cross(q.xyz, v).add(v.mul(q.w))).mul(2));

/** What the vertex stage knows about a species. */
interface Anatomy {
  look: Look;
  meta: Meta;
  /** x of the snout. */
  nose: number;
  /** Per-fish data; writePose() lists what each row holds. */
  rows: ShaderNode;
  /** Where the left and right pectoral point at rest: the length axis, about which they twist. */
  blades: ShaderNode[];
}

/** One fish's rows for one frame, named after what they hold; see writePose(). */
interface PoseRows {
  place: ShaderNode;
  turn: ShaderNode;
  timing: ShaderNode;
  bend: ShaderNode;
  stroke: ShaderNode;
  extra: ShaderNode;
}

/** The vertex being moved. The steps below change `p` and `dirs` in place, one after another. */
interface Vertex {
  p: ShaderNode;
  /** Normal, and tangent if there is one: turned along with the skin. */
  dirs: ShaderNode[];
  fin: ShaderNode;
  flex: ShaderNode;
  id: ShaderNode;
  /** Height above the line where a dorsal or anal fin meets the body; see foldHeights(). */
  lift: ShaderNode;
  /** True on the fin with this part id. */
  is: (part: number) => ShaderNode;
}

function readRows(rows: ShaderNode, frames: number): PoseRows {
  const row = (k: number): ShaderNode =>
    rows
      .element(
        int(instanceIndex)
          .mul(ROWS_PER_FISH)
          .add(ROWS * frames + k),
      )
      .toVar();
  return { place: row(0), turn: row(1), timing: row(2), bend: row(3), stroke: row(4), extra: row(5) };
}

function readVertex(startDirs: ShaderNode[]): Vertex {
  const part: ShaderNode = attribute('color', 'vec4');
  const fin = part.x;
  const flex = part.y;
  const id = floor(part.z.mul(7).add(0.5)).toVar();
  const is = (k: number) =>
    id
      .greaterThan(k - 0.5)
      .and(id.lessThan(k + 0.5))
      .and(fin.greaterThan(0.5));
  const lift: ShaderNode = attribute('lift', 'float');
  const p = vec3(positionGeometry).toVar();
  const dirs = startDirs.map((d) => vec3(d).toVar());
  return { p, dirs, fin, flex, id, lift, is };
}

const pivotOf = (meta: Meta, name: string): ShaderNode =>
  vec3(...(meta.pivots[name] as [number, number, number]));

/**
 * Paired fins: sweep about the base line, blade twisting a quarter beat ahead, tip and trailing
 * rays late.
 */
function beatPectorals({ p, dirs, flex, is }: Vertex, { timing, stroke }: PoseRows, anatomy: Anatomy) {
  const { meta, blades } = anatomy;
  for (const left of [true, false]) {
    const pivot = pivotOf(meta, left ? 'pectoralL' : 'pectoralR');
    const axis: ShaderNode = normalize(pivotOf(meta, left ? 'axisL' : 'axisR'));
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
    const pivot: ShaderNode = vec3(meta.eye[0], meta.eye[1], side * Math.abs(meta.eye[2]));
    const angle = extra.z.mul(on);
    const up: ShaderNode = vec3(0, 1, 0);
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
  { tail, high }: { tail: ShaderNode; high: ShaderNode },
) {
  const L = meta.length;
  const PIVOT = 0.36; // the place along the body that stays put when it bends
  const SHIVER = 0.018; // size of the clownfish's shiver, in body lengths
  const SHIVER_WAVES = 0.6; // shiver waves along the body

  const X: ShaderNode = float(nose).sub(p.x).div(L).toVar();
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
  const lean: ShaderNode = bend.z.mul(s).mul(s).mul(1.2);
  const px: ShaderNode = float(nose)
    .sub(along.add(PIVOT).mul(L))
    .sub(side.mul(sin(phi)).mul(L))
    .sub(wide.mul(sinHeading));
  const pz: ShaderNode = across
    .negate()
    .mul(L)
    .add(side.mul(cos(phi)).mul(L))
    .add(wide.mul(cosHeading));
  p.assign(vec3(px, p.y.add(lean.mul(L)), pz));
  const swing = (d: ShaderNode) =>
    vec3(d.x.mul(cosHeading).sub(d.z.mul(sinHeading)), d.y, d.z.mul(cosHeading).add(d.x.mul(sinHeading)));
  for (const d of dirs) d.assign(byQuat(swing(d), turn));
  return X;
}

/**
 * One vertex in one pose. `frames`: 0 this frame, 1 the last one. `startDirs` are directions to
 * turn along with the skin.
 */
function swim(anatomy: Anatomy, frames: number, startDirs: ShaderNode[]) {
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
  who: ShaderNode;
  /** x along the body from the snout, y height, z fin flex, w sideways; lengths in body lengths. */
  at: ShaderNode;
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
        (attribute('color', 'vec4') as ShaderNode).y,
        positionGeometry.z.div(L),
      ),
    );
    return now.p;
  })();
}

/** Direction in which one pectoral points at rest: from its joint to the middle of its vertices. */
function restDirection(geometry: THREE.BufferGeometry, meta: Meta, id: number): ShaderNode {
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
  normal: THREE.Texture;
  /** Red: ambient occlusion. Green: roughness. */
  arm: THREE.Texture;
}

/** The skin of one species, from texture to light. */
function skinMaterial(
  kind: string,
  look: Look,
  maps: Maps,
  lights: ReefLights,
  rows: ShaderNode,
  { who, at }: Passed,
) {
  const part: ShaderNode = varying(attribute('color', 'vec4'), `vPart${kind}`);
  const isFin = smoothstep(0.35, 0.65, part.x);
  // flesh runs out along the rays: the light changes gradually, not at the seam
  const fin: ShaderNode = isFin.mul(smoothstep(0.0, 0.35, part.y));
  const eye: ShaderNode = smoothstep(0.97, 0.99, part.z).mul(float(1).sub(isFin));
  // this fish's own look: x tint, z shift of the shine when alarmed, w night
  const own: ShaderNode = rows.element(int(who.add(0.5)).mul(ROWS_PER_FISH).add(6));
  const mapColour = texture(maps.map, uv()).rgb;
  // place on the flank, counted in scales
  const scales = vec2(at.x.mul(1 / look.scalePitch), at.y.mul(1 / look.scalePitch));
  const seed = at.w.sign().mul(1301).add(own.x.mul(97)); // differs by side and by fish

  // Neighbouring scales differ a little, but the change runs smoothly across them: hard-edged cells
  // would show as squares wherever they miss the scales of the texture.
  const patchy = (salt: number): ShaderNode => {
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
  const base: ShaderNode = mapColour.mul(mix(vary, 1, eye));
  const night = own.w;
  let skin: ShaderNode = look.skin
    ? look.skin({ base, picture: mapColour, at, fin, eye, night, random: random1 })
    : base.mul(night.mul(-0.25).add(1)); // a little darker at night

  const arm: ShaderNode = texture(maps.arm, uv());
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
  if (look.fleshTint) skin = skin.mul(vec3(...look.fleshTint));
  material.roughnessNode = mix(arm.y, 0.09, eye);
  material.aoNode = arm.x;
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
  material.receivedShadowNode = (shadow: ShaderNode) =>
    mix(float(look.flankLight), shadow, smoothstep(0.02, 0.6, normalWorldGeometry.y.abs()));
  material.normalNode = normalMap(texture(maps.normal, uv()), vec2(look.normalStrength));
  material.bumpy = true;
  material.platelet = plateletNodes(look, fin, eye, own, random1, random2);

  // Clear membrane: a different set of pixels each frame lets the background through; temporal
  // anti-aliasing turns that into real transparency. The pattern is interleaved gradient noise,
  // moved by the frame number.
  const pixel = screenCoordinate.xy;
  const shifted = pixel.add(frame.mod(64).mul(5.588238));
  const grain = fract(fract(shifted.x.mul(0.06711056).add(shifted.y.mul(0.00583715))).mul(52.9829189));
  // Over a bright, moving background the averaging fails and grain shows, so only clear fins have
  // it, and only near the lens; from afar its fins just darken towards the water behind (above).
  if (look.clearness)
    material.maskNode = grain.greaterThanEqual(translucency.mul(look.clearness).mul(far.oneMinus()));
  return material;
}

/** What FishMaterial needs for the shine. */
function plateletNodes(
  look: Look,
  fin: ShaderNode,
  eye: ShaderNode,
  own: ShaderNode,
  random1: ShaderNode,
  random2: ShaderNode,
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
function shoal({ kind, species }: StockGroup, model: Model, mind: Mind, lights: ReefLights) {
  const { geometry, meta, maps, cornea } = model;
  const { look } = species;
  const ids = mind.fish.filter((fish) => fish.kind === kind).map((fish) => fish.id);
  const count = ids.length;
  const data = Array.from({ length: count * ROWS_PER_FISH }, () => new THREE.Vector4());
  const rows: ShaderNode = uniformArray(data, 'vec4');
  geometry.setAttribute('lift', new THREE.BufferAttribute(foldHeights(geometry), 1));
  geometry.computeBoundingBox();
  const passed: Passed = {
    who: varying(float(0), `vWho${kind}`),
    at: varying(vec4(0), `vAt${kind}`),
  };
  const anatomy: Anatomy = {
    look,
    meta,
    nose: geometry.boundingBox!.max.x,
    rows,
    blades: [PART.pectoralL, PART.pectoralR].map((id) => restDirection(geometry, meta, id)),
  };

  const material = skinMaterial(kind, look, maps, lights, rows, passed);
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
  // The eye runs the body's vertex stage, which reads this attribute; nothing on an eye folds.
  const noLift = new Float32Array(cornea.getAttribute('position').count);
  cornea.setAttribute('lift', new THREE.BufferAttribute(noLift, 1));
  const glint = corneaMaterial();
  glint.positionNode = positionNode(anatomy, cornea, passed);
  addMesh(cornea, glint, false);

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
  return { group, write, triangles: (geometry.index!.count / 3) * count };
}

// ---- loading

/** One species' files, ready to draw. */
interface Model {
  geometry: THREE.BufferGeometry;
  meta: Meta;
  maps: Maps;
  /** The clear dome over the eyes. */
  cornea: THREE.BufferGeometry;
}

/** The first mesh of a GLB. */
async function firstMesh(url: string) {
  let mesh: THREE.Mesh | null = null;
  (await loadScene(url)).traverse((object) => {
    if ((object as THREE.Mesh).isMesh) mesh ??= object as THREE.Mesh;
  });
  if (!mesh) throw new Error(`${url}: no mesh`);
  return mesh as THREE.Mesh;
}

/** Loads the three files of a species' model. */
async function loadModel({ model }: FishSpecies): Promise<Model> {
  const base = `assets/fish/${model}`;
  const [meta, body, cornea] = await Promise.all([
    fetchFile(`${base}.json`).then((response) => response.json() as Promise<Meta>),
    firstMesh(`${base}.glb`),
    firstMesh(`${base}-cornea.glb`),
  ]);
  const { map, normalMap, roughnessMap } = body.material as THREE.MeshStandardMaterial;
  if (!map || !normalMap || !roughnessMap) throw new Error(`${base}.glb: a picture is missing`);
  if (!body.geometry.hasAttribute('color')) throw new Error(`${base}.glb: no vertex data`);
  for (const picture of [map, normalMap, roughnessMap]) picture.anisotropy = 8;
  return {
    geometry: body.geometry,
    meta,
    maps: { map, normal: normalMap, arm: roughnessMap },
    cornea: cornea.geometry,
  };
}

// ---- food

const FLAKE_FADE = 3; // seconds it takes to shrink away at the end
const HIDDEN_Y = -9; // metres; far below the tank

/**
 * Food flakes in one draw. Two vec4 each, this frame and the last: place, and size * 100 + share of
 * a turn.
 */
function flakes(mind: Mind) {
  const data = Array.from({ length: MAX_FLAKES * 2 }, () => new THREE.Vector4(0, HIDDEN_Y, 0, 0));
  const rows: ShaderNode = uniformArray(data, 'vec4');
  const geometry = flakeGeometry();
  const material: any = new (InTank(THREE.MeshStandardNodeMaterial) as any)({
    roughness: 0.8,
    side: THREE.DoubleSide,
  });
  const id: ShaderNode = varying(float(0), 'vFlake');
  const random = hash(id.add(0.5).floor().add(11));
  /** Tumbles `v` as this flake lies in this frame (0) or the last (1). */
  const place = (frames: number, v: ShaderNode) => {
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
  mesh.count = MAX_FLAKES;
  mesh.frustumCulled = false;
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.visible = false;

  const write = () => {
    let anyAlive = false;
    for (let i = 0; i < MAX_FLAKES; i++) {
      const flake = mind.flakes[i];
      const now = data[i * 2];
      const before = data[i * 2 + 1];
      const wasShown = now.w > 0;
      before.copy(now);
      if (flake?.alive) {
        anyAlive = true;
        const turn = (flake.spin + (flake.settled ? 0 : mind.time * 0.07 * (1 + (flake.spin % 1)))) % 1;
        const fade = flake.settled ? Math.min((SETTLED_SECONDS - flake.settled) / FLAKE_FADE, 1) : 1;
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

// Steps of 1/60 s that the fish swim unseen.
const SETTLE_STEPS = 1500; // 25 s, so they are already spread out when the light comes on
const BEDTIME_STEPS = 5400; // 90 s, enough to find their places when the tank opens at night

/** Which life the fish live: the same number gives the same one. */
const SEED = 7;
/** Fish push the host's tentacles aside from this far outside it, in metres. */
const REACH_ROUND_HOST = 0.12;

/** One spot per fish that the camera can lean in on and follow. */
function fishSpots(mind: Mind): Spot[] {
  const pose = {} as Pose;
  return mind.fish.map(({ id, kind, species, p, TL }) => {
    const at = new THREE.Vector3(...p);
    return {
      kind,
      name: species.name,
      at,
      radius: TL * 0.6,
      close: species.close,
      moving: () => {
        mind.pose(id, pose);
        return at.set(pose.x, pose.y, pose.z);
      },
    };
  });
}

/** Loads the models, lets the fish settle, and returns what the tank needs to show and disturb them. */
export async function loadFish(
  { size, lights }: TankContext,
  { stock, solids, host }: FishWorld,
): Promise<FishPart> {
  const at = host.at.toArray();
  const mind = new Mind({ size, stock, solids, host: { at, radius: host.radius, top: host.top } }, SEED);
  for (let i = 0; i < SETTLE_STEPS; i++) mind.step();

  // two groups of one species are drawn together
  const kinds = [...new Map(stock.map((group) => [group.kind, group])).values()];
  const models = await Promise.all(kinds.map(({ species }) => loadModel(species)));
  const shoals = kinds.map((group, i) => shoal(group, models[i], mind, lights));
  const food = flakes(mind);
  const object = new THREE.Group();
  for (const { group, write } of shoals) {
    object.add(group);
    write();
  }
  object.add(food.mesh);

  let started = false;
  return {
    object,
    spots: fishSpots(mind),
    mind,
    triangles: shoals.reduce((sum, { triangles }) => sum + triangles, 0),
    update({ time, dt }) {
      started = true;
      if (Math.abs(time - mind.time - mind.waterLead) > 0.1) mind.waterLead = time - mind.time;
      mind.advance(dt);
      frame.value = (frame.value + 1) % 64;
      for (const { write } of shoals) write();
      food.write();
      host.part(mind.bodies(at, host.radius + REACH_ROUND_HOST));
    },
    feed: (x, z) => mind.feed(x, z),
    startle: (point) => mind.startle(point.toArray()),
    setNight(share) {
      mind.setNight(share);
      if (!started && share > 0.5) for (let i = 0; i < BEDTIME_STEPS; i++) mind.step();
    },
  };
}
