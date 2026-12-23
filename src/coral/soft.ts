import * as THREE from 'three/webgpu';
import {
  Fn as FnT,
  attribute,
  float,
  mix,
  modelWorldMatrix,
  normalMap,
  positionGeometry,
  positionPrevious,
  sin,
  smoothstep,
  texture,
  uniform,
  varying,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import { flow, waterVelocity } from '../life-flow';
import { living, pigment } from '../render/living-material';
import { tune } from '../render/stage';
import type { ReefLights } from '../render/water';
import { loadBlob } from '../util/blob';
import { loadPair, type Piece } from '../util/glb';
import { night } from './polyps';
const Fn = FnT as any;

export type SoftKind = 'zoanthid' | 'mushroom';
/** Lays a colony over uneven rock: heights are taken on a grid, smoothed, and added to the mesh. Polyps ride along upright. */
function drape(
  first: THREE.BufferGeometry,
  o: THREE.Object3D,
  under: (x: number, z: number) => number,
  n = 29,
) {
  first.computeBoundingBox();
  const box = first.boundingBox!.clone(); // measuring the rock takes over a second, so it is done once and used for both versions
  const wx = box.max.x - box.min.x,
    wz = box.max.z - box.min.z,
    H = new Float32Array(n * n),
    v = new THREE.Vector3(),
    scale = o.getWorldScale(new THREE.Vector3()).x;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      v.set(box.min.x + (wx * i) / (n - 1), 0, box.min.z + (wz * j) / (n - 1));
      o.localToWorld(v);
      H[j * n + i] = THREE.MathUtils.clamp((under(v.x, v.z) - v.y) / scale, -0.03, 0.012);
    }
  for (let pass = 0; pass < 3; pass++) {
    const S = H.slice();
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        let a = 0,
          w = 0;
        for (let q = -1; q <= 1; q++)
          for (let r = -1; r <= 1; r++) {
            const y = j + q,
              x = i + r;
            if (y < 0 || x < 0 || y >= n || x >= n) continue;
            const k = q || r ? 1 : 2;
            a += S[y * n + x] * k;
            w += k;
          }
        H[j * n + i] = a / w;
      }
  }
  const h = (x: number, z: number) => {
    const u = THREE.MathUtils.clamp((x - box.min.x) / wx, 0, 0.9999) * (n - 1),
      t = THREE.MathUtils.clamp((z - box.min.z) / wz, 0, 0.9999) * (n - 1),
      i = u | 0,
      j = t | 0,
      a = u - i,
      b = t - j;
    return (
      (H[j * n + i] * (1 - a) + H[j * n + i + 1] * a) * (1 - b) +
      (H[(j + 1) * n + i] * (1 - a) + H[(j + 1) * n + i + 1] * a) * b
    );
  };
  const lay = (g: THREE.BufferGeometry) => {
    const P = g.getAttribute('position'),
      N = g.getAttribute('normal'),
      Q = g.getAttribute('home'),
      e = 0.001;
    for (let i = 0; i < P.count; i++) {
      const own = Q.getW(i) > 0.5,
        x = own ? Q.getX(i) : P.getX(i),
        z = own ? Q.getZ(i) : P.getZ(i),
        y = h(x, z);
      if (!own) {
        const gx = (h(x + e, z) - h(x - e, z)) / (2 * e),
          gz = (h(x, z + e) - h(x, z - e)) / (2 * e);
        v.set(N.getX(i) - gx * N.getY(i), N.getY(i), N.getZ(i) - gz * N.getY(i)).normalize();
        N.setXYZ(i, v.x, v.y, v.z);
      }
      P.setY(i, P.getY(i) + y);
      Q.setY(i, Q.getY(i) + y);
    }
    P.needsUpdate = N.needsUpdate = Q.needsUpdate = true;
  };
  lay(first);
  return lay;
}

/** Fleshy corals with no skeleton. color_1: r = per-polyp random, g = centre 0 to rim and lashes 1, b = how freely it moves, a = 1 on the side facing the light (disc and lashes), 0 on columns. */
export async function loadSoft(name: SoftKind, lights: ReefLights, renderer: THREE.WebGPURenderer) {
  const base = `assets/${name}/${name}`,
    where = new THREE.Vector3(),
    [{ close, mid, whenFull }, blob] = await Promise.all([
      loadPair(base, renderer, where),
      loadBlob<any>(base),
    ]);
  const tPrev = uniform(0);
  // Every vertex learns which polyp it belongs to: xz of the polyp's middle and the height of its disc. The mat between them (no "top side", no sway) stays on its own.
  const settle = (geometry: THREE.BufferGeometry) => {
    const P = geometry.getAttribute('position'),
      who = geometry.getAttribute('color_1'),
      sum = new Map<number, number[]>(),
      key = (i: number) => Math.round(who.getX(i) * 65535);
    for (let i = 0; i < P.count; i++)
      if (who.getW(i) > 0.5 && who.getY(i) < 0.62) {
        const q = sum.get(key(i)) ?? [0, 0, 0, 0];
        q[0] += P.getX(i);
        q[1] += P.getY(i);
        q[2] += P.getZ(i);
        q[3]++;
        sum.set(key(i), q);
      }
    const home = new Float32Array(P.count * 4);
    for (let i = 0; i < P.count; i++) {
      const q = sum.get(key(i)),
        own = q && (who.getZ(i) > 0.002 || who.getW(i) > 0.5);
      home.set(
        own ? [q[0] / q[3], q[1] / q[3], q[2] / q[3], 1] : [P.getX(i), P.getY(i), P.getZ(i), 0],
        i * 4,
      );
    }
    geometry.setAttribute('home', new THREE.BufferAttribute(home, 4));
  };
  settle(mid.geometry);
  const make = (p: Piece) => {
    const mask = varying(attribute('mask', 'vec4')) as any,
      own = varying(attribute('color_1', 'vec4')) as any,
      mm = mask.r.mul(10),
      who = own.r,
      r = own.g,
      d = p.map ? (texture(p.map).r as any).sub(0.5) : float(0);
    let color: any, glow: any, tissue: any;
    if (name === 'zoanthid') {
      const g = r.add(d.mul(0.24)),
        lash = smoothstep(0.555, 0.615, g),
        ring = smoothstep(0.41, 0.5, g).mul(lash.oneMinus()),
        mouth = smoothstep(0.16, 0.08, r),
        stalk = smoothstep(0.65, 0.35, own.a);
      const disc = mix(vec3(0.62, 0.13, 0.05), vec3(0.58, 0.1, 0.15), smoothstep(0.3, 0.8, who)),
        skirt = mix(vec3(0.05, 0.34, 0.07), vec3(0.09, 0.3, 0.1), who);
      color = mix(mix(mix(disc, vec3(0.035, 0.012, 0.03), ring), skirt, lash), vec3(0.42, 0.4, 0.1), mouth);
      color = mix(
        color,
        mix(
          mix(vec3(0.1, 0.045, 0.075), vec3(0.055, 0.045, 0.03), smoothstep(-0.12, 0.1, d)),
          vec3(0.13, 0.1, 0.09),
          smoothstep(0.0, 0.06, own.b),
        ),
        stalk,
      );
      glow = pigment(lights, 'green')
        .mul(lash.mul(1.1).add(mouth.mul(0.6)))
        .add(pigment(lights, 'orange').mul(lash.oneMinus().mul(ring.oneMinus()).mul(0.9)))
        .mul(stalk.oneMinus());
      tissue = color.mul(1.6).min(0.9);
    } else {
      // Dark velvet disc, paler ribs from the mouth, scattered blisters, a thin bright rim. Each disc has its own hue.
      const vein = smoothstep(0.02, 0.22, d),
        rim = smoothstep(0.9, 0.99, r),
        mouth = smoothstep(0.14, 0.05, r),
        bump = smoothstep(0.24, 0.4, d);
      color = mix(
        mix(vec3(0.02, 0.055, 0.11), vec3(0.055, 0.03, 0.115), smoothstep(0.35, 0.75, who)),
        vec3(0.03, 0.095, 0.075),
        smoothstep(0.8, 0.95, who),
      );
      color = mix(color, vec3(0.1, 0.24, 0.3), vein.mul(0.55).add(bump.mul(0.35)).min(1));
      color = mix(color.mul(mix(float(0.75), float(1.15), r)), vec3(0.22, 0.17, 0.3), rim.mul(0.6));
      color = mix(color, vec3(0.16, 0.24, 0.2), mouth);
      glow = pigment(lights, 'cyan')
        .mul(vein.mul(0.22).add(bump.mul(0.25)).add(0.03))
        .add(pigment(lights, 'green').mul(mouth.mul(0.4).add(rim.mul(0.15))));
      tissue = color.mul(1.5);
    }
    const blotch = d.mul(0.9).add(1),
      m: any = living({
        color: color.mul(blotch),
        glow: glow.mul(blotch),
        tissue,
        thicknessMM: mm.mul(0.6).add(0.3),
        ao: mask.a,
        scatter: float(0.24).mul(mask.a),
        seep: vec3(0.16, 0.12, 0.09),
        roughness: float(0.36),
        wrap: 0.5,
        normal: p.normalMap ? normalMap(texture(p.normalMap), vec2(1, 1)) : undefined,
      });
    // Slow, heavy flesh: rims lift and settle, lashes tremble. At night discs draw in.
    m.positionNode = Fn(() => {
      const soft = attribute('color_1', 'vec4') as any,
        w = soft.b.pow(1.6),
        P = (modelWorldMatrix as any).mul(vec4(positionGeometry, 1)).xyz;
      const at = (t: any) => {
        const v = (waterVelocity as any)(P, t.sub(soft.r.mul(0.7))),
          breathe = sin(t.mul(0.35).add(soft.r.mul(40))).mul(0.0004),
          tremble = sin(t.mul(7).add(P.x.mul(900)).add(P.z.mul(700))).mul(0.00012);
        // Closing at night: the skirt folds up and in over the mouth, and the column shortens a little. Polyps do not all keep the same hours.
        const home = attribute('home', 'vec4') as any,
          shut = home.w.mul(night).mul(name === 'zoanthid' ? soft.r.mul(0.35).add(0.65) : float(0.25)),
          fold = smoothstep(0.3, 0.95, soft.g).mul(shut),
          arm = positionGeometry.xz.sub(home.xz);
        const shape: any = (vec3 as any)(
          arm.x.mul(fold.mul(0.74).oneMinus()),
          arm.length().mul(fold).mul(0.55).sub(shut.mul(soft.b).mul(0.0022)),
          arm.y.mul(fold.mul(0.74).oneMinus()),
        ).add(vec3(home.x, positionGeometry.y, home.z));
        return shape
          .add(
            vec3(v.x, v.x.abs().mul(-0.3).add(v.y), v.z)
              .mul(w)
              .mul(name === 'zoanthid' ? 0.022 : 0.045),
          )
          .add(vec3(tremble, breathe, tremble.negate()).mul(w));
      };
      positionPrevious.assign(at(tPrev));
      return at(flow.time);
    })();
    return m;
  };
  const mats = [make(close), make(mid)];
  let time = 0;
  const tick = () => {
    if (flow.time.value !== time) {
      tPrev.value = time;
      time = flow.time.value;
    }
  };
  /** `under(x, z)`, if given, is the height of the rock there: the mat is laid over it instead of hanging in the water. */
  const place = (
    at: THREE.Vector3,
    turn = new THREE.Euler(),
    scale = 1,
    under?: (x: number, z: number) => number,
  ) => {
    const o = new THREE.Group();
    o.position.copy(at);
    o.rotation.copy(turn);
    o.scale.setScalar(scale);
    const near = new THREE.Mesh(close.geometry, mats[0]),
      far = new THREE.Mesh(mid.geometry, mats[1]);
    for (const m of [near, far]) {
      m.castShadow = m.receiveShadow = true;
      m.frustumCulled = false;
      o.add(m);
    }
    near.layers.set(1);
    o.updateMatrixWorld(true);
    const lay = under ? drape(mid.geometry, o, under) : null;
    where.copy(at);
    whenFull((g) => {
      settle(g);
      lay?.(g);
      near.geometry = g;
    });
    const box = new THREE.Box3().setFromObject(far),
      c = box.getCenter(new THREE.Vector3()),
      R = box.getSize(new THREE.Vector3()).length() / 2;
    return {
      object: o,
      centre: c,
      radius: R,
      solids: ((blob.meta as any).spheres as number[][]).map(([x, y, z, r]) => {
        const v = o.localToWorld(new THREE.Vector3(x, y, z));
        return [v.x, v.y, v.z, r * scale] as [number, number, number, number];
      }),
      update: (cam: THREE.Camera) => {
        tick();
        const near_ = !tune.light && cam.position.distanceTo(c) < R + 0.75;
        near.visible = near_;
        far.layers.set(near_ ? 2 : 0);
      },
    };
  };
  return { place };
}
