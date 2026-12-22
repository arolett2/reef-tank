import * as THREE from 'three/webgpu';
import { Fn as FnT, attribute, cameraPosition, cross, instancedBufferAttribute, modelWorldMatrix, normalGeometry, normalLocal, normalMap, normalize, positionGeometry, positionPrevious, smoothstep, texture, varying, vec2, vec3, vec4 } from 'three/tsl';
import { VIEWER_ONLY } from '../scene/shell';
import { loadPieces } from '../util/glb';
import { branchAxes } from './branches';
import { shuffled } from './polyps';
const Fn = FnT as any;

/** Real cups on a branching coral, near the lens only. The scan is too coarse to hold them: its triangles are wider than a cup. */
export async function cupField(source: Float32Array, parent: THREE.Object3D, makeMaterial: (mask: any, seed: any) => any, o = { near: 0.62, size: 1, cap: 5200 }) {
  const rows = shuffled(source), n = rows.length / 8, axes = branchAxes(rows);
  // Tube cups stand on branch ends: where the skin faces along the branch and nothing on that branch lies further out.
  const tip = new Uint8Array(n), hot: number[] = [];
  for (let i = 0; i < n; i++) if (rows[i * 8 + 4] * axes[i * 3] + rows[i * 8 + 5] * axes[i * 3 + 1] + rows[i * 8 + 6] * axes[i * 3 + 2] > 0.72) hot.push(i);
  for (const i of hot) {
    let top = true; for (const j of hot) { if (j === i) continue; const d = [0, 1, 2].map((k) => rows[j * 8 + k] - rows[i * 8 + k]), q = Math.hypot(d[0], d[1], d[2]); if (q < 0.0034 && d[0] * axes[i * 3] + d[1] * axes[i * 3 + 1] + d[2] * axes[i * 3 + 2] > 1e-5) { top = false; break; } }
    if (top) tip[i] = 1;
  }
  const tex = await new THREE.TextureLoader().loadAsync('/assets/corallite/corallite-normal.png'); tex.flipY = false; tex.anisotropy = 4;
  const full = ['radial-a', 'radial-b', 'radial-c', 'radial-d', 'axial-a', 'axial-b'], names = [...full, ...full.map((k) => `${k}-low`)];
  const kinds = await Promise.all(names.map(async (name) => {
    const low = name.endsWith('-low'), cap = low ? o.cap : 700, [p] = await loadPieces(`/assets/corallite/${name}.glb`); const g = p.geometry; g.deleteAttribute('tangent');
    const A = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4), B = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); A.setUsage(THREE.DynamicDrawUsage); B.setUsage(THREE.DynamicDrawUsage);
    const root = instancedBufferAttribute(A) as any, turn = instancedBufferAttribute(B) as any;
    const m = makeMaterial(varying(attribute('mask', 'vec4')) as any, varying(root.w.mul(7.13).fract()) as any);
    m.positionNode = Fn(() => {
      // turn.xyz = skin normal, turn.w = angle of the branch direction about it; root.w = size
      const N: any = normalize(turn.xyz), R: any = normalize(cross(N, vec3(0.31, 0.17, 0.93))), Q: any = cross(N, R);
      const Z: any = R.mul(turn.w.cos()).add(Q.mul(turn.w.sin())), X: any = cross(N, Z);
      const world = (modelWorldMatrix as any).mul(vec4(root.xyz, 1)).xyz, k = root.w.mul(smoothstep(o.near, o.near * 0.7, world.sub(cameraPosition).length()));
      const spin = (v: any) => X.mul(v.x).add(N.mul(v.y)).add(Z.mul(v.z));
      (normalLocal as any).assign(normalize(spin(normalGeometry))); const out = root.xyz.add(spin(positionGeometry).mul(k)); positionPrevious.assign(out); return out;
    })();
    m.normalNode = normalMap(texture(tex), vec2(0.8, 0.8));
    const mesh: any = new THREE.Mesh(g, m); mesh.count = 0; mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.layers.set(VIEWER_ONLY); parent.add(mesh);
    return { mesh, A, B, c: 0, cap };
  }));
  // Angle of the branch direction about each normal, in the same frame the shader builds.
  const angle = new Float32Array(n), kind = new Uint8Array(n), size = new Float32Array(n);
  const N = new THREE.Vector3(), R = new THREE.Vector3(), Q = new THREE.Vector3(), Z = new THREE.Vector3(), ref = new THREE.Vector3(0.31, 0.17, 0.93);
  for (let i = 0; i < n; i++) {
    const s = rows[i * 8 + 7]; if (tip[i]) N.fromArray(axes, i * 3).toArray(rows, i * 8 + 4);
    N.fromArray(rows, i * 8 + 4); R.crossVectors(N, ref).normalize(); Q.crossVectors(N, R); Z.fromArray(axes, i * 3);
    angle[i] = tip[i] ? s * 6.28 : Math.atan2(Z.dot(Q), Z.dot(R)) + (s - 0.5) * 0.9; kind[i] = tip[i] ? 4 + (s > 0.5 ? 1 : 0) : Math.floor(s * 3.999); size[i] = o.size * (tip[i] ? 0.95 + 0.3 * s : 0.72 + 0.5 * ((s * 91.7) % 1));
  }
  const eye = new THREE.Vector3(), dir = new THREE.Vector3(), key = new THREE.Vector4(), last = new THREE.Vector4(1e9, 0, 0, 0), inv = new THREE.Matrix4(), sc = new THREE.Vector3();
  const update = (cam: THREE.PerspectiveCamera) => {
    inv.copy(parent.matrixWorld).invert(); eye.setFromMatrixPosition(cam.matrixWorld).applyMatrix4(inv); cam.getWorldDirection(dir).transformDirection(inv);
    key.set(eye.x + dir.x * 0.2, eye.y + dir.y * 0.2, eye.z + dir.z * 0.2, cam.fov * 0.002); if (last.sub(key).length() < 0.003) { last.add(key); return; } last.copy(key);
    const reach = o.near / sc.setFromMatrixScale(parent.matrixWorld).x, half = Math.cos(Math.min(Math.atan(Math.tan((cam.fov * Math.PI) / 360) * Math.hypot(1, cam.aspect)) + 0.06, 1.4)); for (const k of kinds) k.c = 0;
    const big = (0.0014 * innerHeight * devicePixelRatio) / (2 * Math.tan((cam.fov * Math.PI) / 360) * 26); // full detail only where a cup is over 26 pixels
    for (let i = 0; i < n; i++) {
      const q = i * 8, dx = eye.x - rows[q], dy = eye.y - rows[q + 1], dz = eye.z - rows[q + 2], d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d > reach || dx * rows[q + 4] + dy * rows[q + 5] + dz * rows[q + 6] < -0.25 * d || -(dx * dir.x + dy * dir.y + dz * dir.z) < half * d - 0.004) continue;
      let k = kinds[kind[i]]; if (d > big || k.c >= k.cap) k = kinds[kind[i] + 6]; if (k.c >= k.cap) continue; const a = k.A.array as Float32Array, b = k.B.array as Float32Array, w = k.c++ * 4;
      a[w] = rows[q]; a[w + 1] = rows[q + 1]; a[w + 2] = rows[q + 2]; a[w + 3] = size[i]; b[w] = rows[q + 4]; b[w + 1] = rows[q + 5]; b[w + 2] = rows[q + 6]; b[w + 3] = angle[i];
    }
    for (const k of kinds) { k.mesh.count = k.c; k.mesh.visible = k.c > 0; k.A.needsUpdate = k.B.needsUpdate = true; }
  };
  return { update, hide: () => { for (const k of kinds) k.mesh.visible = false; last.set(1e9, 0, 0, 0); }, tips: tip.reduce((a, b) => a + b, 0), kinds };
}
