import * as THREE from 'three/webgpu';
import {
  Fn as FnT,
  attribute,
  cameraPosition,
  cross,
  float,
  instancedBufferAttribute,
  int,
  mix,
  modelWorldMatrix,
  normalGeometry,
  normalLocal,
  normalMap,
  normalize,
  positionGeometry,
  positionPrevious,
  smoothstep,
  storage,
  texture,
  varying,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import { VIEWER_ONLY } from '../scene/shell';
import { loadBlob } from '../util/blob';
import { density } from '../render/density';
import { stage, swap } from '../render/stage';
import { loadPieces } from '../util/glb';
const Fn = FnT as any,
  ROW = 20;
const KINDS = ['radial-a', 'radial-b', 'radial-c', 'radial-d', 'axial-a', 'axial-b'];

/** Cups of a branching coral as baked by assets/corallite/colony.py: every cup placed on the real skin, its foot bent to fit. */
export async function loadCups(name: string) {
  const [blob, tex, pieces] = await Promise.all([
    loadBlob<any>(`assets/${name}/cups`),
    new THREE.TextureLoader().loadAsync('assets/corallite/corallite-normal.png'),
    Promise.all(
      [...KINDS, ...KINDS.map((k) => `${k}-low`)].map(
        async (k) => (await loadPieces(`assets/corallite/${k}.glb`))[0].geometry,
      ),
    ),
  ]);
  tex.flipY = false;
  tex.anisotropy = 4;
  for (const g of pieces) g.deleteAttribute('tangent');
  return {
    rows: blob.array('cups'),
    polyps: blob.array('polyps'),
    skinY: ((blob.meta as any).skinY * 1e3) as number,
    bend: (blob.meta as any).conform as { radialRadius: number; axialRadius: number },
    tex,
    pieces,
  };
}
export type Cups = Awaited<ReturnType<typeof loadCups>>;

/** Draws the cups near the lens. The scan is too coarse to hold them: its triangles are wider than a cup. */
export function cupField(
  data: Cups,
  parent: THREE.Object3D,
  makeMaterial: (mask: any, tip: any, seed: any, foot: any, shade: any) => any,
  o = { near: 0.62, cap: 14000 },
) {
  const { rows, skinY: SK } = data,
    n = rows.length / ROW,
    store = storage(new THREE.StorageBufferAttribute(rows, 4), 'vec4', n * 5).toReadOnly() as any;
  const kinds = data.pieces.map((shape, id) => {
    const low = id >= 6,
      axial = id % 6 >= 4,
      cap = Math.min(low ? o.cap : 1600, n),
      g = shape.clone(),
      I = new THREE.InstancedBufferAttribute(new Float32Array(cap), 1);
    I.setUsage(THREE.DynamicDrawUsage);
    const at = int(instancedBufferAttribute(I) as any).mul(5),
      row = (k: number) => store.element(at.add(k)),
      seed = varying(float(0)) as any,
      foot = varying(float(0)) as any,
      under = varying(vec2(0)) as any;
    const m = makeMaterial(varying(attribute('mask', 'vec4')) as any, under.x, seed, foot, under.y);
    m.positionNode = Fn(() => {
      const A = row(0).toVar(),
        B = row(1).toVar(),
        C = row(2).toVar(),
        D = row(3).toVar(),
        E = row(4).toVar(),
        Y: any = normalize(B.xyz),
        Z: any = normalize(C.xyz),
        X: any = cross(Y, Z).mul(E.w.fract().mul(2));
      const Q = (positionGeometry as any).mul(1e3).toVar(),
        x = Q.x,
        h = Q.y,
        z = Q.z,
        ax = axial ? 1 : 0,
        k = 0.5 / (axial ? data.bend.axialRadius : data.bend.radialRadius);
      // corallite.json "conform": near the foot, swap the skin the piece was modelled on for the skin it stands on
      const h0 = x.mul(x).add(z.mul(z).mul(ax)).mul(-k),
        q = h.sub(SK).sub(h0).toVar(),
        w = smoothstep(0, 0.5, q).oneMinus().toVar();
      const hs = D.x
          .mul(x)
          .add(D.y.mul(z))
          .add(D.z.mul(x).mul(x))
          .add(D.w.mul(x).mul(z))
          .add(E.x.mul(z).mul(z))
          .add(E.y),
        gx = D.x.add(D.z.mul(x).mul(2)).add(D.w.mul(z)).toVar(),
        gz = D.y.add(D.w.mul(x)).add(E.x.mul(z).mul(2)).toVar();
      const N = normalGeometry as any,
        bent = normalize(
          vec3(
            N.x.sub(N.y.mul(w).mul(gx.add(x.mul(2 * k)))),
            N.y,
            N.z.sub(N.y.mul(w).mul(gz.add(z.mul(2 * k * ax)))),
          ),
        ),
        skin = normalize(vec3(gx.negate(), 1, gz.negate())),
        nn = normalize(mix(bent, skin, smoothstep(0, 0.2, q).oneMinus())) as any;
      const world = (modelWorldMatrix as any).mul(vec4(A.xyz, 1)).xyz,
        big = A.w.mul(smoothstep(o.near, o.near * 0.7, world.sub(cameraPosition).length())),
        s = swap('float', big, big.mul(stage.cups)).mul(1e-3);
      under.assign(vec2(E.z.floor().div(255), E.w.floor().div(255)));
      seed.assign(E.z.fract());
      foot.assign(smoothstep(0.05, 0.45, q).oneMinus());
      (normalLocal as any).assign(normalize(X.mul(nn.x).add(Y.mul(nn.y)).add(Z.mul(nn.z))));
      const out = A.xyz.add(
        X.mul(x)
          .add(Y.mul(h.add(w.mul(hs.sub(h0))).sub(SK)))
          .add(Z.mul(z))
          .mul(s),
      );
      positionPrevious.assign(out);
      return out;
    })();
    m.normalNode = normalMap(texture(data.tex), vec2(1, 1).mul(foot.oneMinus()) as any);
    const mesh: any = new THREE.Mesh(g, m);
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    mesh.layers.set(VIEWER_ONLY);
    parent.add(mesh);
    return { mesh, I, c: 0, cap };
  });
  const eye = new THREE.Vector3(),
    dir = new THREE.Vector3(),
    key = new THREE.Vector4(),
    last = new THREE.Vector4(1e9, 0, 0, 0),
    diff = new THREE.Vector4(),
    inv = new THREE.Matrix4(),
    sc = new THREE.Vector3();
  const update = (cam: THREE.PerspectiveCamera) => {
    inv.copy(parent.matrixWorld).invert();
    eye.setFromMatrixPosition(cam.matrixWorld).applyMatrix4(inv);
    cam.getWorldDirection(dir).transformDirection(inv);
    key.set(eye.x + dir.x * 0.2, eye.y + dir.y * 0.2, eye.z + dir.z * 0.2, cam.fov * 0.002);
    if (diff.copy(last).sub(key).length() < 0.003) return;
    last.copy(key);
    const reach = o.near / sc.setFromMatrixScale(parent.matrixWorld).x,
      half = Math.cos(
        Math.min(Math.atan(Math.tan((cam.fov * Math.PI) / 360) * Math.hypot(1, cam.aspect)) + 0.06, 1.4),
      );
    for (const k of kinds) k.c = 0;
    const big = (0.0014 * innerHeight * density()) / (2 * Math.tan((cam.fov * Math.PI) / 360) * 20); // full detail only where a cup is over 20 pixels
    for (let i = 0; i < n; i++) {
      const q = i * ROW,
        dx = eye.x - rows[q],
        dy = eye.y - rows[q + 1],
        dz = eye.z - rows[q + 2],
        d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (
        d > reach ||
        dx * rows[q + 4] + dy * rows[q + 5] + dz * rows[q + 6] < -0.45 * d ||
        -(dx * dir.x + dy * dir.y + dz * dir.z) < half * d - 0.004
      )
        continue;
      const id = rows[q + 7];
      let k = kinds[id];
      if (d > big || k.c >= k.cap) k = kinds[id + 6];
      if (k.c < k.cap) (k.I.array as Float32Array)[k.c++] = i;
    }
    for (const k of kinds) {
      k.mesh.count = k.c;
      k.mesh.visible = k.c > 0;
      k.I.needsUpdate = true;
    }
  };
  return {
    update,
    hide: () => {
      for (const k of kinds) k.mesh.visible = false;
      last.set(1e9, 0, 0, 0);
    },
    count: n,
    kinds,
  };
}
