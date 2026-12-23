import * as THREE from 'three/webgpu';
import {
  Fn as FnTyped,
  If,
  Loop as LoopTyped,
  attribute,
  attributeArray,
  clamp,
  cos,
  cross,
  float,
  instanceIndex,
  int,
  length as lengthOf,
  mx_noise_float,
  mx_noise_vec3,
  max,
  min,
  mix,
  normalize,
  normalView,
  positionLocal,
  positionViewDirection,
  positionPrevious,
  select,
  smoothstep,
  sin,
  storage,
  normalMap,
  texture,
  vec2,
  transformNormalToView,
  uniform,
  uniformArray,
  varying,
  vec3,
  vec4,
} from 'three/tsl';
import { waterVelocity } from '../life-flow';
import { loadBlob } from '../util/blob';
import { loadPieces } from '../util/glb';
import { living, pigment } from '../render/living-material';
import { stage, swap } from '../render/stage';
import type { ReefLights } from '../render/water';
import { KNOB, tentacleGeometry } from './tentacle';

// three's TSL types do not cover nested loops or typed Fn arguments; the shader compiler checks these instead.
const Fn = FnTyped as any,
  Loop = LoopTyped as any;
const STEP = 1 / 60,
  SLIM = 0.8; // drawn thinner than settled: photos show fingers about ten times longer than wide

export async function loadTorch(lights: ReefLights, clay = false) {
  const { meta, array } = await loadBlob<{ tentacles: number; points: number; layout: any }>(
    'assets/torch/torch',
  );
  const { tentacles: N, points: K } = meta;
  const g = tentacleGeometry();
  g.instanceCount = N;
  g.setAttribute('shape', new THREE.InstancedBufferAttribute(array('tentacles'), 4));
  g.setAttribute('bendPlane', new THREE.InstancedBufferAttribute(array('refs'), 4));

  const restData = array('chains');
  const rest = storage(new THREE.StorageBufferAttribute(restData, 4), 'vec4', N * K).toReadOnly();
  const now = attributeArray(new Float32Array(restData), 'vec4') as any,
    before = attributeArray(new Float32Array(restData), 'vec4') as any;
  const stepTime = uniform(0),
    blend = uniform(1),
    frameSteps = uniform(0),
    origin = uniform(new THREE.Vector3());
  /** Spheres that push tentacles aside (fish). xyz in coral space, w radius; radius 0 is unused. */
  const bodies = Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, 0, 0)),
    bodyNode = uniformArray(bodies, 'vec4') as any;

  // One invocation moves one whole tentacle, root to tip, so every link can hold its length.
  const step = Fn(() => {
    const first = int(instanceIndex).mul(K).toVar();
    const prevNew = rest.element(first).xyz.toVar(),
      prevRest = vec3(prevNew).toVar(),
      heading = vec3(0).toVar();
    Loop({ start: int(1), end: int(K), type: 'int' }, ({ i }: any) => {
      const id = first.add(i),
        here = now.element(id).xyz.toVar(),
        old = before.element(id).xyz,
        r = rest.element(id).xyz.toVar();
      const s = float(i).div(K - 1),
        link = r.sub(prevRest).toVar(),
        len = lengthOf(link);
      const vel = here.sub(old).toVar(),
        water = (waterVelocity as any)(here.add(origin), stepTime).mul(STEP);
      const goal = prevNew.add(link);
      const next = here
        .add(vel.mul(0.9))
        .add(water.sub(vel).mul(0.16))
        .add(goal.sub(here).mul(float(0.055).mul(float(1.6).sub(s))))
        .toVar();
      Loop({ start: int(0), end: int(8), type: 'int', name: 'b' }, ({ b }: any) => {
        const body = bodyNode.element(b),
          d = next.sub(body.xyz),
          q = max(lengthOf(d), 1e-5),
          reach = body.w.add(0.0025);
        If(body.w.greaterThan(0).and(q.lessThan(reach)), () => {
          next.addAssign(d.div(q).mul(reach.sub(q)).mul(0.85));
        });
      });
      const raw = next.sub(prevNew),
        dir0 = raw.div(max(lengthOf(raw), 1e-6)).toVar();
      // Flesh cannot fold flat: past about 40 degrees a link leans back towards the one before it.
      const dir = normalize(dir0.add(heading.mul(smoothstep(0.78, 0.0, dir0.dot(heading)).mul(1.4)))).toVar();
      If(i.equal(1), () => {
        dir.assign(dir0);
      });
      heading.assign(dir);
      next.assign(prevNew.add(dir.mul(len)));
      before.element(id).assign(vec4(here, s));
      now.element(id).assign(vec4(next, s));
      prevNew.assign(next);
      prevRest.assign(r);
    });
  })().compute(N);

  const chain = storage(now.value, 'vec4', N * K).toReadOnly(),
    older = storage(before.value, 'vec4', N * K).toReadOnly();
  const vAlong = varying(vec3(0), 'vAlong'),
    vNormal = varying(vec3(0, 1, 0), 'vTentacleNormal'),
    vSkin = varying(vec3(0), 'vTentacleSkin') as any;
  // Pale lavender-cream fingers with green tips (owner's pick, reference V1). Colour turns over about 3 mm, never at a line.
  const along = vAlong.x,
    knob = vAlong.y,
    own = vAlong.z;
  const tip = smoothstep(own.mul(0.5).add(0.05), 0.98, knob)
      .mul(own.mul(7).fract().mul(0.35).add(0.6))
      .add(smoothstep(0.66, 1, along).mul(0.1)),
    base = smoothstep(0.55, 0.0, along),
    vary = own.sub(0.5);
  // Living skin: faint streaks along the finger, fine brown specks of algae in it, and a surface that is never quite even. vSkin is in millimetres.
  const streak = (mx_noise_float as any)(vSkin.mul(vec3(1.5, 1.5, 0.1))),
    speck = smoothstep(0.18, 0.55, (mx_noise_float as any)(vSkin.mul(2.6))).mul(tip.oneMinus()),
    uneven = (mx_noise_vec3 as any)(vSkin.mul(vec3(0.9, 0.9, 0.45)));
  const skin = mix(vec3(0.34, 0.265, 0.21), vec3(0.17, 0.1, 0.055), base.mul(0.9)).mul(vary.mul(0.22).add(1)),
    tipSkin = vec3(0.17, 0.46, 0.29);
  // Deep in the crown the fingers shade each other; at the outline light comes round through the flesh.
  const depthShade = smoothstep(-0.05, 0.72, along).mul(0.8).add(0.2),
    rim = float(1).sub(normalView.dot(positionViewDirection).abs()).pow(2.2) as any;
  const mm = mix(float(3.0), float(3.6), tip);
  const m: any = clay
    ? new THREE.MeshPhysicalNodeMaterial({ color: 0xb9b4ad, roughness: 0.6 })
    : living({
        color: mix(skin, tipSkin, tip)
          .mul(streak.mul(0.28).add(1))
          .mul(mix(vec3(1), vec3(0.58, 0.46, 0.36), speck.mul(0.55)))
          .mul(depthShade)
          .mul(rim.mul(-0.3).add(1)),
        tissue: mix(mix(vec3(0.66, 0.46, 0.33), vec3(0.5, 0.28, 0.12), base), vec3(0.2, 0.72, 0.4), tip).mul(
          depthShade,
        ),
        scatter: mix(float(0.05), float(0.16), smoothstep(0.0, 0.8, along)).add(rim.mul(0.42)),
        softShadowMM: float(9),
        seep: vec3(0.36, 0.25, 0.17),
        wrap: 0.6,
        thicknessMM: mm,
        roughness: streak.mul(0.1).add(uneven.x.mul(0.12)).add(0.36),
        glow: pigment(lights, 'green')
          .mul(tip.mul(1.5).add(along.mul(0.05)))
          .add(pigment(lights, 'gold').mul(0.1)),
        ao: mix(float(0.12), float(1), smoothstep(0.0, 0.8, along)),
      });
  m.positionNode = Fn(() => {
    const shape = attribute('shape', 'vec4') as any,
      plane = attribute('bendPlane', 'vec4') as any,
      prof = attribute('profile', 'vec4') as any;
    const size = shape.x.mul(SLIM).div(KNOB.belly * 1e-3),
      len = plane.w,
      knob = size.mul(KNOB.length);
    const isKnob = prof.y.greaterThanEqual(0);
    const z = select(isKnob, len.sub(prof.y.mul(size)), prof.x.mul(len.sub(knob))),
      s = clamp(z.div(len), 0, 1).toVar();
    const f = s.mul(K - 1).toVar(),
      cell = min(f.floor(), K - 2).toVar(),
      t = f.sub(cell).toVar(),
      t2 = t.mul(t);
    const id = (o: number) =>
      int(instanceIndex)
        .mul(K)
        .add(int(clamp(cell.add(o), 0, K - 1)));
    const at = (o: number): any => mix(older.element(id(o)).xyz, chain.element(id(o)).xyz, blend);
    const a = at(-1).toVar(),
      b = at(0).toVar(),
      c = at(1).toVar(),
      d = at(2).toVar();
    const c1 = c.sub(a).mul(0.5),
      c2 = a.sub(b.mul(2.5)).add(c.mul(2)).sub(d.mul(0.5)),
      c3 = d.sub(a).mul(0.5).add(b.sub(c).mul(1.5));
    const centre = b.add(c1.mul(t)).add(c2.mul(t2)).add(c3.mul(t2).mul(t));
    const T: any = normalize(c1.add(c2.mul(t.mul(2))).add(c3.mul(t2.mul(3)))).toVar();
    const N1: any = normalize(plane.xyz.sub(T.mul(plane.xyz.dot(T)))).toVar(),
      B: any = cross(T as any, N1 as any);
    const radial = N1.mul(positionLocal.x).add(B.mul(positionLocal.y)).toVar();
    vNormal.assign(normalize(radial.mul(cos(prof.w)).add(T.mul(sin(prof.w)))));
    vSkin.assign(vec3(positionLocal.x.mul(1.6), positionLocal.y.mul(1.6), z.mul(1000)).add(shape.z.mul(311)));
    vAlong.assign(vec3(s, select(isKnob, prof.y.div(KNOB.length).oneMinus(), 0), shape.z));
    const swell = sin(z.mul(210).add(shape.z.mul(97)))
      .mul(0.055)
      .add(sin(z.mul(95).add(shape.z.mul(41))).mul(0.06))
      .add(1);
    const p = centre
        .add(
          radial.mul(
            swap('float', prof.z.mul(size).mul(swell), prof.z.mul(size).mul(swell).mul(stage.tentacles)),
          ),
        )
        .toVar(),
      move = (o: number): any => chain.element(id(o)).xyz.sub(older.element(id(o)).xyz);
    positionPrevious.assign(p.sub(mix(move(0), move(1), t).mul(frameSteps)));
    return p;
  })();
  m.normalNode = transformNormalToView(normalize(normalize(vNormal).add(clay ? vec3(0) : uneven.mul(0.1))));
  if (!clay) m.ior = 1.2;
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false;
  mesh.castShadow = mesh.receiveShadow = true;
  // The flesh the tentacles grow from, and the bare skeleton stalks under it.
  const mask = varying(attribute('mask', 'vec4'), 'vMask') as any;
  for (const [file, flesh] of [
    ['torch-disc', true],
    ['torch-skeleton', false],
  ] as const)
    for (const p of await loadPieces(`assets/torch/${file}.glb`)) {
      const d = p.map ? (texture(p.map).r as any).sub(0.5) : float(0),
        n = p.normalMap ? normalMap(texture(p.normalMap), vec2(1, 1)) : undefined;
      const pm: any = clay
        ? m
        : flesh
          ? living({
              color: mix(vec3(0.15, 0.095, 0.075), vec3(0.17, 0.15, 0.1), mask.b).mul(d.mul(0.8).add(1)),
              tissue: vec3(0.34, 0.2, 0.13),
              thicknessMM: float(2.2),
              glow: pigment(lights, 'gold').mul(0.12),
              scatter: float(0.12),
              seep: vec3(0.26, 0.17, 0.1),
              normal: n,
              ao: mask.a,
              roughness: float(0.38),
            })
          : living({
              color: mix(
                vec3(0.17, 0.14, 0.115),
                vec3(0.15, 0.07, 0.09),
                smoothstep(0.45, 0.62, d.mul(0.7).add(0.5)),
              ).mul(d.mul(1.2).add(1)),
              normal: n,
              ao: mask.a,
              roughness: float(0.85),
              wrap: 0.15,
            });
      const o = new THREE.Mesh(p.geometry, pm);
      o.castShadow = o.receiveShadow = true;
      o.frustumCulled = false;
      mesh.add(o);
    }

  let clock = 0,
    last = 0;
  /** Advance to time t in fixed steps, so sway is the same at any frame rate. */
  const update = (renderer: THREE.WebGPURenderer, t: number) => {
    origin.value.copy(mesh.position);
    if (t - clock > 0.25) clock = t - 4 * STEP; // after a pause, do not replay the gap
    frameSteps.value = Math.min(Math.max(t - last, 0) / STEP, 2);
    last = t;
    while (clock + STEP <= t) {
      clock += STEP;
      stepTime.value = clock;
      renderer.compute(step);
    }
    blend.value = Math.min((t - clock) / STEP, 1); // draw between steps, so motion is smooth above 60 Hz
  };
  const warm = (renderer: THREE.WebGPURenderer, t: number, steps = 240) => {
    origin.value.copy(mesh.position);
    for (let i = steps; i--;) {
      stepTime.value = t - i * STEP;
      renderer.compute(step);
    }
    clock = last = t;
  };
  return {
    mesh,
    chain,
    points: K,
    material: m,
    along: vAlong,
    bodies,
    update,
    warm,
    count: N,
    triangles: (N * g.index!.count) / 3,
  };
}
