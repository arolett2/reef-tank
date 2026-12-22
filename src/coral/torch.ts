import * as THREE from 'three/webgpu';
import { Fn as FnTyped, If, Loop as LoopTyped, attribute, attributeArray, clamp, cos, cross, float, instanceIndex, int, length as lengthOf, max, min, normalize, positionLocal, select, sin, storage, transformNormalToView, uniform, uniformArray, varying, vec3, vec4 } from 'three/tsl';
import { waterVelocity } from '../life-flow';
import { loadBlob } from '../util/blob';
import { KNOB, tentacleGeometry } from './tentacle';

// three's TSL types do not cover nested loops or typed Fn arguments; the shader compiler checks these instead.
const Fn = FnTyped as any, Loop = LoopTyped as any;
const STEP = 1 / 60;

export async function loadTorch() {
  const { meta, array } = await loadBlob<{ tentacles: number; points: number; layout: any }>('/assets/torch/torch');
  const { tentacles: N, points: K } = meta;
  const g = tentacleGeometry();
  g.instanceCount = N;
  g.setAttribute('shape', new THREE.InstancedBufferAttribute(array('tentacles'), 4));
  g.setAttribute('bendPlane', new THREE.InstancedBufferAttribute(array('refs'), 4));

  const restData = array('chains');
  const rest = storage(new THREE.StorageBufferAttribute(restData, 4), 'vec4', N * K).toReadOnly();
  const now = attributeArray(new Float32Array(restData), 'vec4') as any, before = attributeArray(new Float32Array(restData), 'vec4') as any;
  const stepTime = uniform(0), origin = uniform(new THREE.Vector3());
  /** Spheres that push tentacles aside (fish). xyz in coral space, w radius; radius 0 is unused. */
  const bodies = Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, 0, 0)), bodyNode = uniformArray(bodies, 'vec4') as any;

  // One invocation moves one whole tentacle, root to tip, so every link can hold its length.
  const step = Fn(() => {
    const first = int(instanceIndex).mul(K).toVar();
    const prevNew = rest.element(first).xyz.toVar(), prevRest = vec3(prevNew).toVar();
    Loop({ start: int(1), end: int(K), type: 'int' }, ({ i }: any) => {
      const id = first.add(i), here = now.element(id).xyz.toVar(), old = before.element(id).xyz, r = rest.element(id).xyz.toVar();
      const s = float(i).div(K - 1), link = r.sub(prevRest).toVar(), len = lengthOf(link);
      const vel = here.sub(old).toVar(), water = (waterVelocity as any)(here.add(origin), stepTime).mul(STEP);
      const goal = prevNew.add(link);
      const next = here.add(vel.mul(0.9)).add(water.sub(vel).mul(0.16)).add(goal.sub(here).mul(float(0.055).mul(float(1.6).sub(s)))).toVar();
      Loop({ start: int(0), end: int(8), type: 'int', name: 'b' }, ({ b }: any) => {
        const body = bodyNode.element(b), d = next.sub(body.xyz), q = max(lengthOf(d), 1e-5), reach = body.w.add(0.0025);
        If(body.w.greaterThan(0).and(q.lessThan(reach)), () => { next.addAssign(d.div(q).mul(reach.sub(q)).mul(0.5)); });
      });
      const dir = next.sub(prevNew); next.assign(prevNew.add(dir.div(max(lengthOf(dir), 1e-6)).mul(len)));
      before.element(id).assign(vec4(here, s)); now.element(id).assign(vec4(next, s));
      prevNew.assign(next); prevRest.assign(r);
    });
  })().compute(N);

  const chain = storage(now.value, 'vec4', N * K).toReadOnly();
  const vAlong = varying(vec3(0), 'vAlong'), vNormal = varying(vec3(0, 1, 0), 'vTentacleNormal');
  const m = new THREE.MeshPhysicalNodeMaterial({ color: 0xb9b4ad, roughness: 0.6 });
  m.positionNode = Fn(() => {
    const shape = attribute('shape', 'vec4') as any, plane = attribute('bendPlane', 'vec4') as any, prof = attribute('profile', 'vec4') as any;
    const size = shape.x.div(KNOB.belly * 1e-3), len = plane.w, knob = size.mul(KNOB.length);
    const isKnob = prof.y.greaterThanEqual(0);
    const z = select(isKnob, len.sub(prof.y.mul(size)), prof.x.mul(len.sub(knob))), s = clamp(z.div(len), 0, 1).toVar();
    const f = s.mul(K - 1).toVar(), cell = min(f.floor(), K - 2).toVar(), t = f.sub(cell).toVar(), t2 = t.mul(t);
    const at = (o: number): any => chain.element(int(instanceIndex).mul(K).add(int(clamp(cell.add(o), 0, K - 1)))).xyz;
    const a = at(-1).toVar(), b = at(0).toVar(), c = at(1).toVar(), d = at(2).toVar();
    const c1 = c.sub(a).mul(0.5), c2 = a.sub(b.mul(2.5)).add(c.mul(2)).sub(d.mul(0.5)), c3 = d.sub(a).mul(0.5).add(b.sub(c).mul(1.5));
    const centre = b.add(c1.mul(t)).add(c2.mul(t2)).add(c3.mul(t2).mul(t));
    const T: any = normalize(c1.add(c2.mul(t.mul(2))).add(c3.mul(t2.mul(3)))).toVar();
    const N1: any = normalize(plane.xyz.sub(T.mul(plane.xyz.dot(T)))).toVar(), B: any = cross(T as any, N1 as any);
    const radial = N1.mul(positionLocal.x).add(B.mul(positionLocal.y)).toVar();
    vNormal.assign(normalize(radial.mul(cos(prof.w)).add(T.mul(sin(prof.w)))));
    vAlong.assign(vec3(s, select(isKnob, prof.y.div(KNOB.length).oneMinus(), 0), shape.z));
    return centre.add(radial.mul(prof.z.mul(size)));
  })();
  m.normalNode = transformNormalToView(normalize(vNormal));
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = true;

  let clock = 0;
  /** Advance to time t in fixed steps, so sway is the same at any frame rate. */
  const update = (renderer: THREE.WebGPURenderer, t: number) => {
    origin.value.copy(mesh.position);
    if (t - clock > 0.25) clock = t - 4 * STEP; // after a pause, do not replay the gap
    while (clock + STEP <= t) { clock += STEP; stepTime.value = clock; renderer.compute(step); }
  };
  const warm = (renderer: THREE.WebGPURenderer, t: number, steps = 240) => { origin.value.copy(mesh.position); for (let i = steps; i--; ) { stepTime.value = t - i * STEP; renderer.compute(step); } clock = t; };
  return { mesh, material: m, along: vAlong, bodies, update, warm, count: N, triangles: (N * g.index!.count) / 3 };
}
