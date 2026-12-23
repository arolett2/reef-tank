import * as THREE from 'three/webgpu';
import {
  attribute,
  cross,
  dot,
  float,
  hash,
  instanceIndex,
  mix,
  normalLocal,
  normalMap,
  normalView,
  normalize,
  positionLocal,
  positionView,
  positionWorld,
  smoothstep,
  texture,
  triplanarTexture,
  varying,
  vec2,
  vec3,
} from 'three/tsl';
import { living, pigment } from '../render/living-material';
import { tune } from '../render/stage';
import type { ReefLights } from '../render/water';
import { TANK } from '../tank';
import { exists, loadPair, loadPieces, type Piece } from '../util/glb';

export type Ball = [number, number, number, number];
/** Where each rock stands: x, z, turn, and what it rests on. Order matters: later rocks may lie on earlier ones. */
export const ROCKS: { id: number; x: number; z: number; turn: number; sink: number }[] = [
  { id: 1, x: -0.3, z: -0.31, turn: 0.15, sink: 0.022 },
  { id: 3, x: 0.33, z: -0.32, turn: -0.35, sink: 0.022 },
  { id: 2, x: -0.24, z: -0.33, turn: 0.5, sink: 0.012 },
  { id: 4, x: 0.05, z: -0.222, turn: 0.3 + Math.PI, sink: 0.018 },
  { id: 5, x: 0.14, z: -0.1, turn: 1.1, sink: 0.025 },
];
/** Corals by place on the reef. Light lovers high, torch low with 15 cm of clear water round it. `lean` = how far the colony tilts with the rock. */
export const CORALS: {
  kind: string;
  label: string;
  x: number;
  z: number;
  turn: number;
  scale: number;
  sink: number;
  lean: number;
  close: number;
}[] = [
  {
    kind: 'hyacinthus',
    label: 'Table Acropora',
    x: -0.215,
    z: -0.3,
    turn: 0.4,
    scale: 1,
    sink: 0.01,
    lean: 0.12,
    close: 0.16,
  },
  {
    kind: 'secale',
    label: 'Purple Acropora',
    x: 0.36,
    z: -0.33,
    turn: 1.0,
    scale: 0.8,
    sink: 0.006,
    lean: 0.35,
    close: 0.16,
  },
  {
    kind: 'seriatopora',
    label: "Bird's nest coral",
    x: -0.45,
    z: -0.27,
    turn: 2.0,
    scale: 0.75,
    sink: 0.006,
    lean: 0.4,
    close: 0.16,
  },
  {
    kind: 'goniastrea',
    label: 'Brain coral',
    x: 0.243,
    z: -0.3,
    turn: 0.2,
    scale: 0.75,
    sink: 0.007,
    lean: 0.8,
    close: 0.15,
  },
  {
    kind: 'pavona',
    label: 'Cactus coral',
    x: 0.402,
    z: -0.258,
    turn: 0.8,
    scale: 0.45,
    sink: 0.008,
    lean: 0.5,
    close: 0.16,
  },
  {
    kind: 'mussa',
    label: 'Meat coral',
    x: -0.14,
    z: -0.13,
    turn: 0,
    scale: 0.6,
    sink: 0.018,
    lean: 0.4,
    close: 0.16,
  },
  {
    kind: 'zoanthid',
    label: 'Zoanthids',
    x: -0.202,
    z: -0.236,
    turn: 0,
    scale: 0.7,
    sink: 0.004,
    lean: 0,
    close: 0.13,
  },
  {
    kind: 'mushroom',
    label: 'Mushroom corals',
    x: 0.14,
    z: -0.088,
    turn: 0,
    scale: 0.72,
    sink: 0.007,
    lean: 0.8,
    close: 0.13,
  },
];
/** The torch's stalks reach 105 mm below its origin; `rise` leaves the lower part inside the rock. */
export const TORCH = { x: 0.05, z: -0.25, rise: 0.012 };

/** Tilts a view-space normal by a height in metres, using screen derivatives (Mikkelsen's surface gradient). */
const carve = (n: any, h: any) => {
  const px = positionView.dFdx() as any,
    py = positionView.dFdy() as any,
    r1 = cross(py, n) as any,
    r2 = cross(n, px) as any,
    det = dot(px, r1).toVar() as any;
  return normalize(
    det
      .abs()
      .mul(n)
      .sub(det.sign().mul(r1.mul(h.dFdx()).add(r2.mul(h.dFdy())))),
  );
};

/** Builds rock and sand. `ground(x, z)` finds the surface by ray, so everything rests on what is really there. */
export async function buildReef(scene: THREE.Scene, lights: ReefLights, renderer: THREE.WebGPURenderer) {
  const root = new THREE.Group();
  scene.add(root);
  const hit: THREE.Mesh[] = [],
    solids: Ball[] = [],
    ray = new THREE.Raycaster(),
    missing: string[] = [];
  const srgb = (t: THREE.Texture) => (texture(t).rgb as any).pow(2.2);
  ray.layers.enableAll();
  /** Mean height and slope over a small patch: one ray would fall into a pore. */
  const ground = (x: number, z: number, spread = 0.012) => {
    const P: THREE.Vector3[] = [],
      N = new THREE.Vector3();
    for (let i = 0; i < 9; i++) {
      const r = i ? spread : 0,
        a = (i * Math.PI) / 4;
      ray.set(
        new THREE.Vector3(x + Math.cos(a) * r, TANK.water, z + Math.sin(a) * r),
        new THREE.Vector3(0, -1, 0),
      );
      const h = ray.intersectObjects(hit, false)[0];
      if (h) {
        P.push(h.point);
        N.add(h.face!.normal.clone().transformDirection(h.object.matrixWorld));
      }
    }
    if (!P.length) return { y: TANK.sand, normal: new THREE.Vector3(0, 1, 0) };
    const y = P.map((p) => p.y).sort((a, b) => a - b);
    return { y: y[y.length >> 1], normal: N.normalize() };
  };

  // --- sand
  const sandMat = (p: Piece | null) => {
    const uv = positionWorld.xz.div(0.3),
      m = p?.map ? srgb(p.map) : vec3(0.6, 0.55, 0.47);
    // Against the glass we see a cut through the bed: light soaks a few millimetres down between the grains and fades. `deep` = mm below the surface, -1 on top.
    const deep = varying(p?.geometry.hasAttribute('deep') ? attribute('deep', 'float') : float(-1)) as any,
      cut = smoothstep(-0.5, 0, deep) as any,
      soak = (
        deep
          .max(0)
          .mul(-1 / 4.5)
          .exp()
          .mul(0.62) as any
      ).add(
        deep
          .max(0)
          .mul(-1 / 22)
          .exp()
          .mul(0.26),
      );
    return living({
      color: m,
      tissue: m,
      thicknessMM: float(12),
      softShadowMM: mix(float(0.4), deep.add(3), cut),
      scatter: cut.mul(soak),
      wrap: 0.15,
      roughness: float(0.92),
      normal: p?.normalMap
        ? normalMap(texture(p.normalMap, p.geometry.hasAttribute('uv') ? undefined : uv), vec2(1, 1))
        : undefined,
    });
  };
  // The bed is two pieces: the top, and the cut faces against the glass with their own layered texture.
  const sand = (await exists('assets/sand/sand.glb'))
    ? await loadPieces('assets/sand/sand.glb')
    : (missing.push('sand'), []);
  const bedInfo = sand.length ? await fetch('assets/sand/sand.json').then((q) => q.json()) : null;
  for (const p of sand) {
    const P = p.geometry.getAttribute('position'),
      N = p.geometry.getAttribute('normal'),
      { nx, nz, values } = bedInfo.height as { nx: number; nz: number; values: number[] },
      side = new Float32Array(P.count);
    const top = (x: number, z: number) => {
      const u = Math.min(Math.max(x / TANK.width + 0.5, 0), 0.9999) * (nx - 1),
        v = Math.min(Math.max(-z / TANK.depth, 0), 0.9999) * (nz - 1),
        i = u | 0,
        j = v | 0,
        a = u - i,
        b = v - j,
        h = (q: number, w: number) => values[w * nx + q];
      return (
        (h(i, j) * (1 - a) + h(i + 1, j) * a) * (1 - b) + (h(i, j + 1) * (1 - a) + h(i + 1, j + 1) * a) * b
      );
    };
    for (let i = 0; i < P.count; i++)
      side[i] = Math.abs(N.getY(i)) < 0.3 ? Math.max(top(P.getX(i), P.getZ(i)) - P.getY(i), 0) * 1e3 : -1;
    p.geometry.setAttribute('deep', new THREE.BufferAttribute(side, 1));
  }
  for (const p of sand.length ? sand : [null]) {
    const bed = new THREE.Mesh(
      p?.geometry ??
        new THREE.BoxGeometry(TANK.width, TANK.sand, TANK.depth).translate(0, TANK.sand / 2, -TANK.depth / 2),
      sandMat(p) as any,
    );
    bed.receiveShadow = true;
    bed.frustumCulled = false;
    root.add(bed);
    bed.updateMatrixWorld(true);
    hit.push(bed);
  }
  // Loose grains along the front lip, where the eye is nearest the sand.
  if (bedInfo?.lipGrains && (await exists('assets/sand/sand-grains.glb'))) {
    const grains = await loadPieces('assets/sand/sand-grains.glb'),
      at = new THREE.Object3D();
    grains.forEach((g, k) => {
      const rows = (bedInfo.lipGrains.rows as number[][]).filter((r) => r[7] === k);
      if (!rows.length) return;
      const m = new THREE.InstancedMesh(g.geometry, sandMat(g) as any, rows.length);
      m.receiveShadow = true;
      m.frustumCulled = false;
      m.layers.set(1);
      root.add(m);
      rows.forEach(([x, y, z, yaw, tilt, roll, size], i) => {
        at.position.set(x, y, z);
        at.rotation.set(tilt, yaw, roll, 'YXZ');
        at.scale.setScalar(size);
        at.updateMatrix();
        m.setMatrixAt(i, at.matrix);
      });
    });
  }

  // --- rock
  // The baked maps hold about 0.15 mm per texel; a tiling grain carries the surface below that, fading out with distance.
  const grain = (await exists('assets/sand/sand-height.jpg'))
    ? await new THREE.TextureLoader().loadAsync('assets/sand/sand-height.jpg')
    : null;
  if (grain) {
    grain.wrapS = grain.wrapT = THREE.RepeatWrapping;
    grain.anisotropy = 8;
  }
  const rockMat = (p: Piece, fine: boolean) => {
    const k = varying(attribute('mask', 'vec4')) as any,
      base = p.map ? srgb(p.map) : vec3(0.3, 0.26, 0.2),
      g1 =
        fine && grain
          ? (triplanarTexture(texture(grain), null as any, null as any, float(11), positionLocal, normalLocal)
              .r as any)
          : float(0.5),
      g2 =
        fine && grain
          ? (triplanarTexture(
              texture(grain),
              null as any,
              null as any,
              float(3.2),
              positionLocal,
              normalLocal,
            ).r as any)
          : float(0.5),
      cut = g1.sub(0.55).mul(1.3).add(g2.sub(0.55).mul(1.0)).add(1).clamp(0.35, 1.6),
      algae = smoothstep(0.35, 0.7, k.r);
    const baked = p.normalMap ? (normalMap(texture(p.normalMap), vec2(1, 1)) as any) : (normalView as any);
    const dust = smoothstep(0.75, 1, k.g).mul(0.18),
      color = mix(base.mul(1.35), vec3(0.46, 0.41, 0.33), dust).mul(cut); // wet live rock photographs paler than the dry scan
    return living({
      color,
      glow: pigment(lights, 'orange').mul(algae).mul(0.06),
      tissue: base.mul(algae).mul(0.5),
      thicknessMM: float(6),
      softShadowMM: float(0.6),
      scatter: float(0.03),
      wrap: 0.1,
      ao: k.a.mul(cut.min(1)),
      roughness: mix(float(0.88), float(0.62), algae),
      normal: fine && grain ? carve(baked, g1.mul(0.0007).add(g2.mul(0.0016))) : baked,
    });
  };
  const meta: any = (await exists('assets/rock/rock.json'))
    ? await (await fetch('assets/rock/rock.json')).json()
    : null;
  const swaps: { near: THREE.Mesh; far: THREE.Mesh; c: THREE.Vector3; r: number }[] = [];
  const have = await Promise.all(
    ROCKS.map(async (r) =>
      (await exists(`assets/rock/rock-${r.id}.glb`))
        ? loadPair(`assets/rock/rock-${r.id}`, renderer, new THREE.Vector3(r.x, 0.15, r.z))
        : null,
    ),
  );
  ROCKS.forEach((r, i) => {
    const got = have[i];
    if (!got) {
      missing.push(`rock-${r.id}`);
      return;
    }
    const { close, mid, whenFull } = got,
      o = new THREE.Group(),
      near = new THREE.Mesh(close.geometry, rockMat(close, true) as any),
      far = new THREE.Mesh(mid.geometry, rockMat(mid, false) as any);
    const g = ground(r.x, r.z, 0.05);
    o.position.set(r.x, g.y - r.sink, r.z);
    o.rotation.y = r.turn;
    o.add(near, far);
    root.add(o);
    o.updateMatrixWorld(true);
    for (const m of [near, far]) {
      m.castShadow = m.receiveShadow = true;
      m.frustumCulled = false;
    }
    near.layers.set(1);
    whenFull((g) => {
      near.geometry = g;
    });
    hit.push(far);
    const box = new THREE.Box3().setFromObject(far);
    swaps.push({
      near,
      far,
      c: box.getCenter(new THREE.Vector3()),
      r: box.getSize(new THREE.Vector3()).length() / 2,
    });
    const balls: number[][] =
      meta?.[`rock-${r.id}`]?.spheres ??
      (meta?.pieces ?? meta?.rocks)?.find?.((q: any) => q.id === `rock-${r.id}`)?.spheres ??
      [];
    for (const [x, y, z, R] of balls) {
      const v = o.localToWorld(new THREE.Vector3(x, y, z));
      solids.push([v.x, v.y, v.z, R]);
    }
  });
  // Where rock meets sand: current heaps the sand a few millimetres against the foot, and chips off the rock collect there. A clean cut line looks like a model set down on a table.
  const bank = async (balls: Ball[], high = 0.0062, chipped = true) => {
    if (!bedInfo) return;
    const { nx, nz, values } = bedInfo.height as { nx: number; nz: number; values: number[] },
      S = TANK.sand;
    const top = (x: number, z: number) => {
      const u = Math.min(Math.max(x / TANK.width + 0.5, 0), 0.9999) * (nx - 1),
        v = Math.min(Math.max(-z / TANK.depth, 0), 0.9999) * (nz - 1),
        i = u | 0,
        j = v | 0,
        a = u - i,
        b = v - j,
        h = (q: number, w: number) => values[w * nx + q];
      return (
        (h(i, j) * (1 - a) + h(i + 1, j) * a) * (1 - b) + (h(i, j + 1) * (1 - a) + h(i + 1, j + 1) * a) * b
      );
    };
    const feet = balls
        .map(([x, y, z, R]) => [x, z, Math.sqrt(Math.max(R * R - (y - S) ** 2, 0))])
        .filter((f) => f[2] > 0.004),
      away = (x: number, z: number) => {
        let d = 1;
        for (const [fx, fz, r] of feet) d = Math.min(d, Math.hypot(x - fx, z - fz) - r);
        return d;
      };
    const heap = (x: number, z: number) =>
      Math.exp(-Math.max(away(x, z), 0) / 0.013) *
      high *
      (0.62 + 0.38 * Math.sin(x * 71 + Math.sin(z * 53) * 1.7) * Math.cos(z * 64));
    for (const p of sand) {
      const P = p.geometry.getAttribute('position'),
        N = p.geometry.getAttribute('normal'),
        D = p.geometry.getAttribute('deep'),
        e = 0.002,
        n = new THREE.Vector3();
      for (let i = 0; i < P.count; i++) {
        if (D.getX(i) >= 0) continue;
        const x = P.getX(i),
          z = P.getZ(i),
          h = heap(x, z);
        if (h < 1e-4) continue;
        P.setY(i, P.getY(i) + h);
        n.set(
          N.getX(i) - (heap(x + e, z) - heap(x - e, z)) / (2 * e),
          N.getY(i),
          N.getZ(i) - (heap(x, z + e) - heap(x, z - e)) / (2 * e),
        ).normalize();
        N.setXYZ(i, n.x, n.y, n.z);
      }
      P.needsUpdate = N.needsUpdate = true;
    }
    if (chipped && (await exists('assets/sand/sand-grains.glb'))) {
      const chips = await loadPieces('assets/sand/sand-grains.glb'),
        at = new THREE.Object3D(),
        rows: THREE.Matrix4[][] = chips.map(() => []);
      let seed = 9;
      const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      for (let i = 0; i < 6000 && feet.length; i++) {
        const [fx, fz, r] = feet[Math.floor(rnd() * feet.length)],
          a = rnd() * Math.PI * 2,
          off = -Math.log(1 - rnd() * 0.98) * 0.0085,
          x = fx + Math.cos(a) * (r + off),
          z = fz + Math.sin(a) * (r + off),
          big = rnd() ** 5;
        if (
          Math.abs(away(x, z) - off) > 0.0015 ||
          z > -0.004 ||
          Math.sin(x * 47 + 1) * Math.sin(z * 59) < rnd() * 1.6 - 1.1
        )
          continue; // gathered in drifts, not a tidy ring
        at.position.set(x, top(x, z) + heap(x, z) + 0.0001, z);
        at.rotation.set(rnd() * 6, rnd() * 6, rnd() * 6);
        at.scale.setScalar(0.8 + big * 2.1);
        at.updateMatrix();
        rows[Math.floor(rnd() * chips.length)].push(at.matrix.clone());
      }
      chips.forEach((g, k) => {
        if (!rows[k].length) return;
        const mat: any = sandMat(g),
          own = varying(hash(instanceIndex.add(k * 131))) as any;
        mat.colorNode = mat.colorNode.mul(mix(vec3(0.42, 0.35, 0.31), vec3(1.0, 0.98, 0.95), own.pow(0.7)));
        const m = new THREE.InstancedMesh(g.geometry, mat, rows[k].length);
        m.receiveShadow = true;
        m.frustumCulled = false;
        m.layers.set(1);
        rows[k].forEach((q, i) => m.setMatrixAt(i, q));
        root.add(m);
      });
    }
  };
  await bank(solids);
  /** Rock height at a point for something lying on the ledge at height `y`: looks down from just above, so an arch overhead does not count. */
  const under = (y: number) => (x: number, z: number) => {
    ray.set(new THREE.Vector3(x, y + 0.022, z), new THREE.Vector3(0, -1, 0));
    return ray.intersectObjects(hit, false)[0]?.point.y ?? y - 0.05;
  };
  /** Pose for a colony: seated on the ground, leaning partly with it. */
  const seat = (x: number, z: number, turn: number, lean: number, sink: number) => {
    const g = ground(x, z),
      up = new THREE.Vector3(0, 1, 0),
      n = up.clone().lerp(g.normal, lean).normalize(),
      q = new THREE.Quaternion()
        .setFromUnitVectors(up, n)
        .multiply(new THREE.Quaternion().setFromAxisAngle(up, turn));
    return {
      at: new THREE.Vector3(x, g.y, z).addScaledVector(n, -sink),
      turn: new THREE.Euler().setFromQuaternion(q),
    };
  };
  return {
    root,
    solids,
    ground,
    seat,
    under,
    bank,
    missing,
    rocks: swaps.map((s) => s.near.parent!),
    get bed() {
      return root.children.filter((o) => (o as any).isMesh);
    },
    update(cam: THREE.Camera) {
      for (const s of swaps) {
        const n = !tune.light && cam.position.distanceTo(s.c) < s.r + 0.7;
        s.near.visible = n;
        s.far.layers.set(n ? 2 : 0);
      }
    },
  };
}
