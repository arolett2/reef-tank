import * as THREE from 'three/webgpu';
import {
  Fn as FnT,
  attribute,
  cameraPosition,
  cos,
  cross,
  float,
  hash,
  instanceIndex,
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
const Fn = FnT as any;

/** One polyp: 12 blunt tentacles in a ring. Attributes: x = tentacle, y = along 0-1, z = around, w = end cap. */
function starGeometry(arms = 12, along = 3, around = 4) {
  const v: number[] = [],
    ix: number[] = [];
  for (let a = 0; a < arms; a++) {
    const base = v.length / 4;
    for (let i = 0; i <= along; i++)
      for (let k = 0; k < around; k++) v.push(a, i / along, (k / around) * Math.PI * 2, i === along ? 1 : 0);
    for (let i = 0; i < along; i++)
      for (let k = 0; k < around; k++) {
        const p = base + i * around + k,
          q = base + i * around + ((k + 1) % around);
        ix.push(p, q, p + around, q, q + around, p + around);
      }
    const top = v.length / 4;
    v.push(a, 1.08, 0, 2);
    for (let k = 0; k < around; k++)
      ix.push(base + along * around + k, base + along * around + ((k + 1) % around), top);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('star', new THREE.Float32BufferAttribute(v, 4));
  g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array((v.length / 4) * 3), 3));
  g.setIndex(ix);
  return g;
}
const STAR = starGeometry();

export interface PolypLook {
  color: any;
  glow: any;
  tissue: any;
  reach?: number;
  thick?: number;
  open?: number;
  near?: number;
  /** Raises the polyp off the skin, in polyp radii: scans smooth their cups away and would swallow it. */ lift?: number;
}
export const night = uniform(0);

/** Fixed random order, so that hitting the instance cap thins polyps evenly instead of dropping one side of the coral. */
export function shuffled(rows: Float32Array) {
  const n = rows.length / 8,
    out = new Float32Array(rows.length),
    order = Uint32Array.from({ length: n }, (_, i) => i);
  let s = 99;
  for (let i = n - 1; i > 0; i--) {
    s = (s * 16807) % 2147483647;
    const j = s % (i + 1),
      t = order[i];
    order[i] = order[j];
    order[j] = t;
  }
  order.forEach((k, i) => out.set(rows.subarray(k * 8, k * 8 + 8), i * 8));
  return out;
}

/** Polyps on a coral, drawn only close to the lens. They shrink into the skeleton with distance, so nothing pops. */
export function polypField(source: Float32Array, parent: THREE.Object3D, look: PolypLook, cap = 3200) {
  const rows = shuffled(source),
    n = rows.length / 8,
    near = look.near ?? 0.62;
  const A = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4),
    B = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4);
  A.setUsage(THREE.DynamicDrawUsage);
  B.setUsage(THREE.DynamicDrawUsage);
  const root = instancedBufferAttribute(A) as any,
    axis = instancedBufferAttribute(B) as any,
    tPrev = uniform(0),
    limit = uniform(near);
  const vN = varying(vec3(0, 1, 0), 'vPolypN'),
    vS = varying(float(0), 'vPolypS'),
    vR = varying(float(0), 'vPolypR');
  const m: any = living({
    color: mix(look.color.mul(0.8), look.color.mul(1.25).add(0.05), vS),
    glow: look.glow.mul(vS.mul(0.7).add(0.3)),
    tissue: look.tissue,
    thicknessMM: float(0.35),
    scatter: float(0.3),
    seep: vec3(0.3, 0.27, 0.22),
    roughness: float(0.4),
    wrap: 0.6,
  });
  m.positionNode = Fn(() => {
    const star = attribute('star', 'vec4') as any,
      s = star.y,
      seed = axis.w,
      r = root.w,
      N: any = normalize(axis.xyz);
    const U: any = normalize(cross(N, vec3(0.31, 0.17, 0.93))),
      V: any = cross(N, U);
    const ph = star.x.mul((Math.PI * 2) / 12).add(seed.mul(6.28)),
      rnd = hash(star.x.add(seed.mul(9973).floor())) as any;
    const world = (modelWorldMatrix as any).mul(vec4(root.xyz, 1)).xyz,
      near = smoothstep(limit, limit.mul(0.7), world.sub(cameraPosition).length()),
      fade = swap('float', near, near.mul(stage.polyps));
    const open = mix(float(look.open ?? 0.55), float(1), night)
      .add(sin(flow.time.mul(0.11).add(seed.mul(40))).mul(0.18))
      .mul(hash(seed.mul(7919).floor()).mul(0.7).add(0.5))
      .clamp(0.12, 1)
      .mul(fade);
    const len = r
        .mul(look.reach ?? 1.15)
        .mul(open)
        .mul(rnd.mul(0.35).add(0.8))
        .mul(star.x.equal(0).select(1.35, 1)),
      splay = mix(float(0.25), float(1.15), open).add(rnd.sub(0.5).mul(0.35));
    const out = U.mul(cos(ph))
        .add(V.mul(sin(ph)))
        .toVar(),
      curl = splay.add(s.mul(0.55));
    const spine = (time: any) => {
      const sway = sin(time.mul(2.3).add(root.x.mul(90)).add(root.z.mul(70)).add(rnd.mul(1.5)))
        .mul(0.16)
        .add(sin(time.mul(1.3).add(root.y.mul(80))).mul(0.1));
      const dir = N.mul(cos(curl))
        .add(out.mul(sin(curl)))
        .add(vec3(1, 0.1, 0.35).mul(sway.mul(s)));
      return root.xyz
        .add(N.mul(r.mul(look.lift ?? -0.12)))
        .add(out.mul(r.mul(0.42)))
        .add(dir.mul(len.mul(s)));
    };
    const T: any = normalize(N.mul(cos(curl)).add(out.mul(sin(curl)))),
      side: any = normalize(cross(T, out.add(N.mul(0.01)))),
      up: any = cross(side, T);
    const w = r
      .mul(look.thick ?? 0.24)
      .mul(mix(float(1.15), float(0.72), s))
      .mul(star.w.greaterThan(1.5).select(0, star.w.greaterThan(0.5).select(0.8, 1)))
      .mul(fade);
    const rad = side
      .mul(cos(star.z))
      .add(up.mul(sin(star.z)))
      .toVar();
    vN.assign(normalize(rad.add(T.mul(smoothstep(0.85, 1.05, s).mul(1.5)))));
    vS.assign(s.clamp(0, 1));
    vR.assign(seed);
    positionPrevious.assign(spine(tPrev).add(rad.mul(w)));
    return spine(flow.time).add(rad.mul(w));
  })();
  m.normalNode = transformNormalToView(normalize(vN));
  const mesh: any = new THREE.Mesh(STAR.clone(), m);
  mesh.frustumCulled = false;
  mesh.count = 0;
  mesh.receiveShadow = true;
  mesh.layers.set(VIEWER_ONLY);
  parent.add(mesh);

  const eye = new THREE.Vector3(),
    look0 = new THREE.Vector3(),
    last = new THREE.Vector4(1e9, 0, 0, 0),
    dir = new THREE.Vector3(),
    key = new THREE.Vector4(),
    inv = new THREE.Matrix4(),
    scale = new THREE.Vector3();
  let time = 0;
  const update = (camera: THREE.Camera) => {
    tPrev.value = time;
    time = flow.time.value;
    inv.copy(parent.matrixWorld).invert();
    eye.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(inv);
    const cam = camera as THREE.PerspectiveCamera;
    camera.getWorldDirection(dir);
    look0.copy(dir).transformDirection(inv);
    key.set(eye.x + dir.x * 0.2, eye.y + dir.y * 0.2, eye.z + dir.z * 0.2, cam.fov * 0.002);
    if (last.sub(key).length() < 0.003) {
      last.add(key);
      return;
    }
    last.copy(key);
    // Cone around the view, widened because water magnifies what is near its edge; the glass bends rays inwards, never out.
    const half = Math.atan(Math.tan((cam.fov * Math.PI) / 360) * Math.hypot(1, cam.aspect)) + 0.06,
      cosHalf = Math.cos(Math.min(half, 1.4));
    const seen = (0.0012 * innerHeight * density()) / (2 * Math.tan((cam.fov * Math.PI) / 360) * 9); // under 9 pixels a polyp is only shimmer
    const reach = Math.min(near + 0.01, seen) / scale.setFromMatrixScale(parent.matrixWorld).x;
    limit.value = Math.min(near, seen);
    const a = A.array as Float32Array,
      b = B.array as Float32Array;
    let c = 0;
    for (let i = 0; i < n && c < cap; i++) {
      const k = i * 8,
        dx = eye.x - rows[k],
        dy = eye.y - rows[k + 1],
        dz = eye.z - rows[k + 2],
        d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > reach * reach || dx * rows[k + 4] + dy * rows[k + 5] + dz * rows[k + 6] < -0.1 * Math.sqrt(d2))
        continue;
      if (-(dx * look0.x + dy * look0.y + dz * look0.z) < cosHalf * Math.sqrt(d2) - 0.004) continue;
      a.set(rows.subarray(k, k + 4), c * 4);
      b.set(rows.subarray(k + 4, k + 8), c * 4);
      c++;
    }
    mesh.count = c;
    mesh.visible = c > 0;
    A.needsUpdate = B.needsUpdate = true;
  };
  return { mesh, update, total: n };
}
