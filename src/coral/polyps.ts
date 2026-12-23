/**
 * Coral polyps: small animals of twelve tentacles each, drawn as instances of one mesh near the
 * lens.
 */
import * as THREE from 'three/webgpu';
import {
  Fn as FnTyped,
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
import { flow } from '../life-flow';
import { living } from '../render/living-material';
import { density } from '../render/density';
import { stage, swap } from '../render/stage';
import { VIEWER_ONLY } from '../scene/shell';

// three's types for TSL are incomplete, so shader nodes are `any` here; the shader compiler checks
// them.
const Fn = FnTyped as any;

/** Numbers per polyp in the baked data: position, radius, normal, seed. Lengths in metres. */
const ROW = 8;
const TENTACLES = 12;
/** Polyps are drawn up to this distance from the lens, in metres. */
const DEFAULT_NEAR = 0.62;

/**
 * One polyp: 12 blunt tentacles in a ring. Attributes: x = tentacle, y = along 0-1, z = around,
 * w = end cap.
 */
function starGeometry(arms = TENTACLES, along = 3, around = 4) {
  const star: number[] = [];
  const index: number[] = [];
  for (let arm = 0; arm < arms; arm++) {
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
  color: any;
  glow: any;
  tissue: any;
  /** Tentacle length, in polyp radii. */
  reach?: number;
  /** Tentacle thickness, in polyp radii. */
  thick?: number;
  /** How far the polyp opens by day, 0-1. */
  open?: number;
  /** Greatest distance from the lens at which polyps are drawn, in metres. */
  near?: number;
  /**
   * Raises the polyp off the skin, in polyp radii: scans smooth their cups away and would
   * swallow it.
   */
  lift?: number;
}

/** 0 by day, 1 at night: stony polyps open wide, soft corals draw in. */
export const night = uniform(0);

/**
 * Fixed random order, so that hitting the instance cap thins polyps evenly instead of dropping
 * one side of the coral.
 */
export function shuffled(rows: Float32Array) {
  const count = rows.length / ROW;
  const out = new Float32Array(rows.length);
  const order = Uint32Array.from({ length: count }, (_, i) => i);
  // Fisher-Yates, driven by the Park-Miller generator
  let seed = 99;
  for (let i = count - 1; i > 0; i--) {
    seed = (seed * 16807) % 2147483647;
    const j = seed % (i + 1);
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
  root: any;
  /** xyz direction the polyp faces, w seed. */
  axis: any;
  /** Water time of the frame before, for motion vectors. */
  previousTime: any;
  /** Distance at which polyps have shrunk to nothing. */
  limit: any;
}

/** The vertex shader grows each tentacle from the skin, bends it outwards and lets it sway. */
function polypMaterial(look: PolypLook, { root, axis, previousTime, limit }: PolypInputs) {
  const vNormal = varying(vec3(0, 1, 0), 'vPolypN');
  const vAlong = varying(float(0), 'vPolypS');
  const vSeed = varying(float(0), 'vPolypR');
  const material: any = living({
    color: mix(look.color.mul(0.8), look.color.mul(1.25).add(0.05), vAlong),
    glow: look.glow.mul(vAlong.mul(0.7).add(0.3)),
    tissue: look.tissue,
    thicknessMM: float(0.35),
    scatter: float(0.3),
    seep: vec3(0.3, 0.27, 0.22),
    roughness: float(0.4),
    wrap: 0.6,
  });
  material.positionNode = Fn(() => {
    const star = attribute('star', 'vec4') as any;
    const s = star.y; // 0 at the foot of the tentacle, 1 at its tip
    const seed = axis.w;
    const radius = root.w;
    // N, U, V: a frame standing on the skin, N outwards
    const N: any = normalize(axis.xyz);
    const U: any = normalize(cross(N, vec3(0.31, 0.17, 0.93)));
    const V: any = cross(N, U);
    const angle = star.x.mul((Math.PI * 2) / TENTACLES).add(seed.mul(6.28));
    const random = hash(star.x.add(seed.mul(9973).floor())) as any;

    // Shrinks to nothing over the last 30% of the distance.
    const world = (modelWorldMatrix as any).mul(vec4(root.xyz, 1)).xyz;
    const nearness = smoothstep(limit, limit.mul(0.7), world.sub(cameraPosition).length());
    const fade = swap('float', nearness, nearness.mul(stage.polyps));
    const open = mix(float(look.open ?? 0.55), float(1), night)
      .add(sin(flow.time.mul(0.11).add(seed.mul(40))).mul(0.18))
      .mul(hash(seed.mul(7919).floor()).mul(0.7).add(0.5))
      .clamp(0.12, 1)
      .mul(fade);
    const tentacleLength = radius
      .mul(look.reach ?? 1.15)
      .mul(open)
      .mul(random.mul(0.35).add(0.8))
      .mul(star.x.equal(0).select(1.35, 1));
    const splay = mix(float(0.25), float(1.15), open).add(random.sub(0.5).mul(0.35));
    const out = U.mul(cos(angle))
      .add(V.mul(sin(angle)))
      .toVar();
    const curl = splay.add(s.mul(0.55)); // lean away from N, in radians

    /** Centre line of the tentacle at a moment in time. */
    const spine = (time: any) => {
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

    const tangent: any = normalize(N.mul(cos(curl)).add(out.mul(sin(curl))));
    const side: any = normalize(cross(tangent, out.add(N.mul(0.01))));
    const up: any = cross(side, tangent);
    // Thinner towards the tip; the last ring is drawn in and the closing point has no width.
    const width = radius
      .mul(look.thick ?? 0.24)
      .mul(mix(float(1.15), float(0.72), s))
      .mul(star.w.greaterThan(1.5).select(0, star.w.greaterThan(0.5).select(0.8, 1)))
      .mul(fade);
    const radial = side
      .mul(cos(star.z))
      .add(up.mul(sin(star.z)))
      .toVar();
    vNormal.assign(normalize(radial.add(tangent.mul(smoothstep(0.85, 1.05, s).mul(1.5)))));
    vAlong.assign(s.clamp(0, 1));
    vSeed.assign(seed);
    positionPrevious.assign(spine(previousTime).add(radial.mul(width)));
    return spine(flow.time).add(radial.mul(width));
  })();
  material.normalNode = transformNormalToView(normalize(vNormal));
  return material;
}

/**
 * Polyps on a coral, drawn only close to the lens. They shrink into the skeleton with distance,
 * so nothing pops. `cap` is the most polyps drawn at once. Call `update` every frame while the
 * coral is near.
 */
export function polypField(source: Float32Array, parent: THREE.Object3D, look: PolypLook, cap = 3200) {
  const rows = shuffled(source);
  const count = rows.length / ROW;
  const near = look.near ?? DEFAULT_NEAR;
  const roots = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4);
  const axes = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4);
  roots.setUsage(THREE.DynamicDrawUsage);
  axes.setUsage(THREE.DynamicDrawUsage);
  const root = instancedBufferAttribute(roots) as any;
  const axis = instancedBufferAttribute(axes) as any;
  const previousTime = uniform(0);
  const limit = uniform(near);

  const material = polypMaterial(look, { root, axis, previousTime, limit });
  const mesh: any = new THREE.Mesh(STAR.clone(), material);
  mesh.frustumCulled = false;
  mesh.count = 0;
  mesh.receiveShadow = true;
  mesh.layers.set(VIEWER_ONLY);
  parent.add(mesh);

  /**
   * Lists the polyps in view for drawing. `eye` and `look0` (where the camera looks) are in the
   * coral's space.
   */
  const cull = (eye: THREE.Vector3, look0: THREE.Vector3, reach: number, cosHalf: number) => {
    const rootArray = roots.array as Float32Array;
    const axisArray = axes.array as Float32Array;
    let shown = 0;
    for (let i = 0; i < count && shown < cap; i++) {
      const k = i * ROW;
      const dx = eye.x - rows[k];
      const dy = eye.y - rows[k + 1];
      const dz = eye.z - rows[k + 2];
      const d2 = dx * dx + dy * dy + dz * dz;
      // Skipped: too far, facing away, or outside the view cone (with 4 mm to spare).
      if (d2 > reach * reach || dx * rows[k + 4] + dy * rows[k + 5] + dz * rows[k + 6] < -0.1 * Math.sqrt(d2))
        continue;
      if (-(dx * look0.x + dy * look0.y + dz * look0.z) < cosHalf * Math.sqrt(d2) - 0.004) continue;
      rootArray.set(rows.subarray(k, k + 4), shown * 4);
      axisArray.set(rows.subarray(k + 4, k + 8), shown * 4);
      shown++;
    }
    mesh.count = shown;
    mesh.visible = shown > 0;
    roots.needsUpdate = axes.needsUpdate = true;
  };

  const eye = new THREE.Vector3();
  const look0 = new THREE.Vector3();
  const lastView = new THREE.Vector4(1e9, 0, 0, 0);
  const direction = new THREE.Vector3();
  const view = new THREE.Vector4();
  const toLocal = new THREE.Matrix4();
  const scale = new THREE.Vector3();
  let time = 0;
  const update = (camera: THREE.Camera) => {
    previousTime.value = time;
    time = flow.time.value;
    toLocal.copy(parent.matrixWorld).invert();
    eye.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(toLocal);
    const cam = camera as THREE.PerspectiveCamera;
    camera.getWorldDirection(direction);
    look0.copy(direction).transformDirection(toLocal);

    // The list is only made again once the camera has moved, turned or zoomed a little.
    view.set(
      eye.x + direction.x * 0.2,
      eye.y + direction.y * 0.2,
      eye.z + direction.z * 0.2,
      cam.fov * 0.002,
    );
    if (lastView.sub(view).length() < 0.003) {
      lastView.add(view);
      return;
    }
    lastView.copy(view);

    // Cone around the view, widened because water magnifies what is near its edge; the glass bends
    // rays inwards, never out.
    const half = Math.atan(Math.tan((cam.fov * Math.PI) / 360) * Math.hypot(1, cam.aspect)) + 0.06;
    const cosHalf = Math.cos(Math.min(half, 1.4));
    // Distance at which a 1.2 mm polyp covers 9 pixels: under that it is only shimmer.
    const seen = (0.0012 * innerHeight * density()) / (2 * Math.tan((cam.fov * Math.PI) / 360) * 9);
    const reach = Math.min(near + 0.01, seen) / scale.setFromMatrixScale(parent.matrixWorld).x;
    limit.value = Math.min(near, seen);
    cull(eye, look0, reach, cosHalf);
  };
  return { mesh, update };
}
