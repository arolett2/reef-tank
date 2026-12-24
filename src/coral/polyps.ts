/**
 * Coral polyps: small animals of twelve tentacles each, drawn as instances of one mesh near the
 * lens.
 */
import * as THREE from 'three/webgpu';
import {
  attribute,
  cameraPosition,
  cos,
  cross,
  float,
  hash,
  instancedBufferAttribute,
  mix,
  modelWorldMatrix,
  normalize,
  positionPrevious,
  sin,
  smoothstep,
  transformNormalToView,
  uniform,
  varying,
  vec3,
  vec4,
} from 'three/tsl';
import { flow, night } from '../life-flow';
import { living } from '../render/living-material';
import { VIEWER } from '../render/layers';
import { stage, swap } from '../render/stage';
import { Fn, type ShaderNode } from '../render/tsl';
import type { TableReader } from '../util/blob';
import type { Arriving } from '../util/detail';
import { randomIntegers } from '../util/random';
import { distanceAtPixels, NearView } from './near-view';

/** Numbers per polyp in the baked data: position, radius, normal, seed. Lengths in metres. */
const ROW = 8;
const TENTACLES = 12;
/** Polyps are drawn up to this distance from the lens, in metres. */
const DRAWN_WITHIN = 0.62;
/** Most polyps drawn at once on one coral. */
const CAP = 3200;
/**
 * Width of a polyp in metres on a coral at scale 1. Where that covers fewer pixels than this, polyps are
 * only shimmer. A smaller coral has smaller ones, but shows them from just as far: from there its bare
 * skin looks worse than tiny polyps do.
 */
const POLYP_WIDTH = 0.0012;
const FEWEST_PIXELS = 9;
/** Polyps lie flat on the skin, so they show hardly beyond the coral's outline (see NearView). */
const TURNED_AWAY = -0.1;

/**
 * One polyp: 12 blunt tentacles in a ring. Attributes: x = tentacle, y = along 0-1, z = around,
 * w = end cap.
 */
function starGeometry() {
  const along = 3; // rings along a tentacle, not counting its foot
  const around = 4; // points in each ring
  const star: number[] = [];
  const index: number[] = [];
  for (let arm = 0; arm < TENTACLES; arm++) {
    const base = star.length / 4;
    for (let i = 0; i <= along; i++)
      for (let k = 0; k < around; k++)
        star.push(arm, i / along, (k / around) * Math.PI * 2, i === along ? 1 : 0);
    for (let i = 0; i < along; i++)
      for (let k = 0; k < around; k++) {
        const p = base + i * around + k;
        const q = base + i * around + ((k + 1) % around);
        index.push(p, q, p + around, q, q + around, p + around);
      }
    // one point just past the end closes the tip
    const top = star.length / 4;
    star.push(arm, 1.08, 0, 2);
    for (let k = 0; k < around; k++)
      index.push(base + along * around + k, base + along * around + ((k + 1) % around), top);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('star', new THREE.Float32BufferAttribute(star, 4));
  // three needs a position attribute; the shader works the real one out
  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(new Float32Array((star.length / 4) * 3), 3),
  );
  geometry.setIndex(index);
  return geometry;
}
const STAR = starGeometry();

export interface PolypLook {
  color: ShaderNode;
  glow: ShaderNode;
  tissue: ShaderNode;
  /** Tentacle length, in polyp radii. */
  reach?: number;
  /** Tentacle thickness, in polyp radii. */
  thick?: number;
  /** How far the polyp opens by day, 0-1. */
  open?: number;
  /**
   * Raises the polyp off the skin, in polyp radii: scans smooth their cups away and would
   * swallow it.
   */
  lift?: number;
}

/**
 * Fixed random order, so that hitting the instance cap thins polyps evenly instead of dropping
 * one side of the coral.
 */
function shuffled(rows: Float32Array) {
  const count = rows.length / ROW;
  const out = new Float32Array(rows.length);
  const order = Uint32Array.from({ length: count }, (_, i) => i);
  // Fisher-Yates
  const random = randomIntegers(99);
  for (let i = count - 1; i > 0; i--) {
    const j = random() % (i + 1);
    const held = order[i];
    order[i] = order[j];
    order[j] = held;
  }
  order.forEach((from, to) => out.set(rows.subarray(from * ROW, from * ROW + ROW), to * ROW));
  return out;
}

/** The per-polyp inputs of the shader. */
interface PolypInputs {
  /** xyz position, w radius. */
  root: ShaderNode;
  /** xyz direction the polyp faces, w seed. */
  axis: ShaderNode;
  /** Distance at which polyps have shrunk to nothing. */
  limit: ShaderNode;
}

/** What the vertex shader hands to the colours. */
interface PolypVaryings {
  normal: ShaderNode;
  /** 0 at the foot of a tentacle, 1 at its tip. */
  along: ShaderNode;
}

/**
 * How far one polyp is open, 0-1: by day and night, with slow changes of its own. `fade` closes it with
 * distance.
 */
const openness = (look: PolypLook, seed: ShaderNode, fade: ShaderNode) =>
  mix(float(look.open ?? 0.55), float(1), night)
    .add(sin(flow.time.mul(0.11).add(seed.mul(40))).mul(0.18))
    .mul(hash(seed.mul(7919).floor()).mul(0.7).add(0.5))
    .clamp(0.12, 1)
    .mul(fade) as ShaderNode;

/** Radius of a tentacle: thinner towards the tip, where the last ring is drawn in and the end is a point. */
const tentacleWidth = (look: PolypLook, radius: ShaderNode, star: ShaderNode) =>
  radius
    .mul(look.thick ?? 0.24)
    .mul(mix(float(1.15), float(0.72), star.y))
    .mul(star.w.greaterThan(1.5).select(0, star.w.greaterThan(0.5).select(0.8, 1)));

/**
 * The vertex shader grows each tentacle from the skin, bends it outwards and lets it sway. `star` is
 * explained at starGeometry.
 */
function polypPosition(look: PolypLook, inputs: PolypInputs, varyings: PolypVaryings) {
  const { root, axis, limit } = inputs;
  return Fn(() => {
    const star = attribute('star', 'vec4') as ShaderNode;
    const s = star.y; // 0 at the foot of the tentacle, 1 at its tip
    const seed = axis.w;
    const radius = root.w;
    // N, U, V: a frame standing on the skin, N outwards
    const N: ShaderNode = normalize(axis.xyz);
    const U: ShaderNode = normalize(cross(N, vec3(0.31, 0.17, 0.93)));
    const V: ShaderNode = cross(N, U);
    const angle = star.x.mul((Math.PI * 2) / TENTACLES).add(seed.mul(6.28));
    const random = hash(star.x.add(seed.mul(9973).floor())) as ShaderNode;

    // Shrinks to nothing over the last 30% of the distance.
    const world = (modelWorldMatrix as ShaderNode).mul(vec4(root.xyz, 1)).xyz;
    const nearness = smoothstep(limit, limit.mul(0.7), world.sub(cameraPosition).length());
    const fade = swap('float', nearness, nearness.mul(stage.polyps));
    const open = openness(look, seed, fade);
    const tentacleLength = radius
      .mul(look.reach ?? 1.15)
      .mul(open)
      .mul(random.mul(0.35).add(0.8))
      .mul(star.x.equal(0).select(1.35, 1));
    const out = U.mul(cos(angle))
      .add(V.mul(sin(angle)))
      .toVar();
    const splay = mix(float(0.25), float(1.15), open).add(random.sub(0.5).mul(0.35));
    const curl = splay.add(s.mul(0.55)); // lean away from N, in radians

    /** Centre line of the tentacle at a moment in time. */
    const spine = (time: ShaderNode) => {
      const sway = sin(time.mul(2.3).add(root.x.mul(90)).add(root.z.mul(70)).add(random.mul(1.5)))
        .mul(0.16)
        .add(sin(time.mul(1.3).add(root.y.mul(80))).mul(0.1));
      const direction = N.mul(cos(curl))
        .add(out.mul(sin(curl)))
        .add(vec3(1, 0.1, 0.35).mul(sway.mul(s)));
      return root.xyz
        .add(N.mul(radius.mul(look.lift ?? -0.12)))
        .add(out.mul(radius.mul(0.42)))
        .add(direction.mul(tentacleLength.mul(s)));
    };

    const tangent: ShaderNode = normalize(N.mul(cos(curl)).add(out.mul(sin(curl))));
    const side: ShaderNode = normalize(cross(tangent, out.add(N.mul(0.01))));
    const up: ShaderNode = cross(side, tangent);
    const radial = side
      .mul(cos(star.z))
      .add(up.mul(sin(star.z)))
      .toVar();
    const width = tentacleWidth(look, radius, star).mul(fade);
    varyings.normal.assign(normalize(radial.add(tangent.mul(smoothstep(0.85, 1.05, s).mul(1.5)))));
    varyings.along.assign(s.clamp(0, 1));
    positionPrevious.assign(spine(flow.previousTime).add(radial.mul(width)));
    return spine(flow.time).add(radial.mul(width));
  })();
}

/** Colours and shape of the polyps on one coral. */
function polypMaterial(look: PolypLook, inputs: PolypInputs) {
  const normal = varying(vec3(0, 1, 0), 'vPolypN');
  const along = varying(float(0), 'vPolypS');
  const material = living({
    color: mix(look.color.mul(0.8), look.color.mul(1.25).add(0.05), along),
    glow: look.glow.mul(along.mul(0.7).add(0.3)),
    tissue: look.tissue,
    thicknessMM: float(0.35),
    scatter: float(0.3),
    seep: vec3(0.3, 0.27, 0.22),
    roughness: float(0.4),
    wrap: 0.6,
  });
  material.positionNode = polypPosition(look, inputs, { normal, along });
  material.normalNode = transformNormalToView(normalize(normal));
  return material;
}

/** Per-instance numbers that are written again whenever the view changes. */
function changingRows() {
  const rows = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 4), 4);
  rows.setUsage(THREE.DynamicDrawUsage);
  return rows;
}

/**
 * Polyps on one colony, drawn only close to the lens. They shrink into the skeleton with distance, so
 * nothing pops. Call `update` every frame while the coral is near. Until the rows arrive, one polyp without
 * size is drawn, so that the graphics program is built in time.
 */
export function polypField(tables: Arriving<TableReader>, colony: THREE.Object3D, look: PolypLook) {
  let rows: Float32Array | null = null;
  const roots = changingRows();
  const axes = changingRows();
  const limit = uniform(DRAWN_WITHIN);
  const root = instancedBufferAttribute(roots) as ShaderNode;
  const axis = instancedBufferAttribute(axes) as ShaderNode;
  const material = polypMaterial(look, { root, axis, limit });
  const mesh: THREE.Mesh & { count?: number } = new THREE.Mesh(STAR.clone(), material);
  mesh.frustumCulled = false;
  mesh.count = 0;
  mesh.receiveShadow = true;
  mesh.layers.set(VIEWER);
  colony.add(mesh);
  const nearView = new NearView(colony);
  tables.whenHere((table) => {
    rows = shuffled(table('polyps'));
    nearView.forget();
  });

  /** Lists the polyps in view for drawing. `reach` is in the coral's space. */
  const list = (reach: number) => {
    let shown = rows ? 0 : 1; // all numbers of this one are 0
    for (let at = 0; rows && at < rows.length && shown < CAP; at += ROW) {
      if (nearView.distanceTo(rows, at, TURNED_AWAY) > reach) continue;
      roots.array.set(rows.subarray(at, at + 4), shown * 4);
      axes.array.set(rows.subarray(at + 4, at + 8), shown * 4);
      shown++;
    }
    mesh.count = shown;
    mesh.visible = shown > 0;
    roots.needsUpdate = axes.needsUpdate = true;
  };

  return {
    update(camera: THREE.PerspectiveCamera) {
      if (!nearView.follow(camera)) return;
      const visible = distanceAtPixels(camera, POLYP_WIDTH, FEWEST_PIXELS);
      limit.value = Math.min(DRAWN_WITHIN, visible);
      list(nearView.inCoral(Math.min(DRAWN_WITHIN + 0.01, visible)));
    },
    /** Forgets the view as well, so that `update` brings them back even if the eye has not moved. */
    hide() {
      mesh.visible = false;
      nearView.forget();
    },
  };
}
