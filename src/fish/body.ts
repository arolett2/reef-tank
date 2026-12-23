import * as THREE from 'three/webgpu';
import {
  Fn as FnT,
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
  normalWorldGeometry,
  positionWorld,
  normalGeometry,
  normalLocal,
  normalMap,
  normalView,
  normalize,
  positionGeometry,
  positionLocal,
  positionPrevious,
  positionViewDirection,
  screenCoordinate,
  select as selectT,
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
import { loader } from '../util/glb';
import type { Spot } from '../controls';
import { InTank } from '../render/glass';
import { LivingMaterial } from '../render/living-material';
import { layer, tune } from '../render/stage';
import type { ReefLights } from '../render/water';
import { CH, Mind, type Ball, type Kind, type Pose } from './mind';
import { standIn } from './standin';
const Fn = FnT as any,
  sel = selectT as any,
  TAU = Math.PI * 2;

export interface FishWorld {
  lights: ReefLights;
  solids: Ball[];
  /** torch crown: centre, radius, and world height of the tentacle tips */ host: {
    at: THREE.Vector3;
    radius: number;
    top: number;
  };
}
interface Meta {
  length: number;
  pivots: Record<string, number[]>;
  eye: number[];
  eyeR?: number[];
}
interface Look {
  wave: number;
  curl: number;
  trans: number;
  clear: number;
  rough: number;
  sheen: [string, string, number, number];
  tilt: number;
  pitch: number;
  normal: number;
  wrap: number;
  fill: number;
}
// FISH.md section 4, "Surface response". sheen: facing colour, tilted colour, strength, lobe roughness.
const LOOK: Record<Kind, Look> = {
  clownfish: {
    wave: 0.95,
    curl: 1.3,
    trans: 1,
    clear: 0,
    rough: 0.5,
    sheen: ['#ffd9a0', '#ffd9a0', 0.05, 0.45],
    tilt: 0.02,
    pitch: 0.0185,
    normal: 0.6,
    wrap: 0.15,
    fill: 0.1,
  },
  tang: {
    wave: 1.0,
    curl: 1,
    trans: 1,
    clear: 0,
    rough: 0.5,
    sheen: ['#ffe98a', '#fff3c8', 0.07, 0.32],
    tilt: 0.03,
    pitch: 1 / 130,
    normal: 0.7,
    wrap: 0.24,
    fill: 0.16,
  },
  chromis: {
    wave: 0.95,
    curl: 1,
    trans: 1,
    clear: 0.5,
    rough: 0.38,
    sheen: ['#22C98A', '#1E93C4', 0.34, 0.24],
    tilt: 0.16,
    pitch: 1 / 27,
    normal: 1.0,
    wrap: 0.05,
    fill: 0.03,
  },
};
const ROWS = 7; // vec4 per fish and frame
const frame = uniform(0);

/** Living skin plus the shine of the platelets under it: a coloured lobe, not a wet gloss (skin in water hardly reflects). */
class FishMaterial extends (LivingMaterial as any) {
  static get type() {
    return 'FishMaterial';
  }
  platelet: any = null;
  setupLightingModel(builder: any) {
    const model = (super.setupLightingModel as any)(builder),
      P = this.platelet;
    if (!P) return model;
    const direct = model.direct,
      indirect = model.indirectDiffuse;
    const hue = (c: any) => mix(P.front, P.tilted, smoothstep(0.02, 0.32, float(1).sub(c).add(P.shift)));
    model.direct = function (d: any, b: any) {
      const N = normalize(normalView.add(P.tilt)).toVar(),
        V = positionViewDirection,
        H = normalize(d.lightDirection.add(V)).toVar(),
        nl = N.dot(d.lightDirection).clamp().toVar(),
        nv = N.dot(V).abs().add(0.05).toVar(),
        nh = N.dot(H).clamp().toVar();
      const lobe = (r: any) => {
        const a = r.mul(r),
          a2 = a.mul(a),
          q = nh.mul(nh).mul(a2.sub(1)).add(1);
        return a2.div(q.mul(q).mul(Math.PI)).mul(float(0.5).div(nl.add(nv)));
      };
      d.reflectedLight.directSpecular.addAssign(
        hue(H.dot(V).clamp())
          .mul(P.strength)
          .mul(
            lobe(P.rough)
              .mul(0.5)
              .add(lobe(P.rough.add(0.35)).mul(0.9)),
          )
          .mul(nl)
          .mul(d.lightColor),
      );
      direct.call(this, d, b);
    };
    model.indirectDiffuse = function (b: any) {
      const N = normalize(normalView.add(P.tilt)),
        nv = N.dot(positionViewDirection).abs();
      b.context.reflectedLight.indirectSpecular.addAssign(
        mix(P.tilted.mul(0.8).add(0.06), hue(nv), smoothstep(0.05, 0.5, nv))
          .mul(P.strength)
          .mul(b.context.irradiance)
          .mul(1 / Math.PI)
          .mul(P.sparkle),
      );
      indirect.call(this, b);
    };
    return model;
  }
}

const turnBy = (v: any, k: any, a: any) =>
  v
    .mul(cos(a))
    .add(cross(k, v).mul(sin(a)))
    .add(k.mul(dot(k, v)).mul(float(1).sub(cos(a))));
const byQuat = (v: any, q: any) => v.add(cross(q.xyz, cross(q.xyz, v).add(v.mul(q.w))).mul(2));

/** All fish of one species in one draw. Shape and motion live in the vertex stage; the CPU sends 7 vec4 per fish. */
function shoal(
  kind: Kind,
  ids: number[],
  geometry: THREE.BufferGeometry,
  meta: Meta,
  mats: { map: THREE.Texture; normal?: THREE.Texture | null; arm?: THREE.Texture | null },
  mind: Mind,
  real: boolean,
  lights: ReefLights,
  cornea?: THREE.BufferGeometry,
) {
  const n = ids.length,
    L = meta.length,
    K = LOOK[kind],
    data = Array.from({ length: n * ROWS * 2 }, () => new THREE.Vector4()),
    rows = uniformArray(data, 'vec4') as any;
  const lift = foldHeights(geometry);
  geometry.setAttribute('lift', new THREE.BufferAttribute(lift.data, 1));
  geometry.computeBoundingBox();
  const nose = geometry.boundingBox!.max.x;
  const who = varying(float(0), `vWho${kind}`) as any,
    at = varying(vec4(0), `vAt${kind}`) as any;
  const pv = (name: string) => vec3(...(meta.pivots[name] as [number, number, number])) as any,
    eyeAt = (s: number) => vec3(meta.eye[0], meta.eye[1], s * Math.abs(meta.eye[2])) as any;
  const blade = [4, 5].map((id) => {
    // where each pectoral points at rest: its length axis, about which it twists
    const p = geometry.getAttribute('position'),
      c = geometry.getAttribute('color'),
      m = new THREE.Vector3();
    let k = 0;
    for (let i = 0; i < p.count; i++)
      if (c.getX(i) > 0.5 && Math.round(c.getZ(i) * 7) === id) {
        m.x += p.getX(i);
        m.y += p.getY(i);
        m.z += p.getZ(i);
        k++;
      }
    m.multiplyScalar(1 / Math.max(k, 1))
      .sub(
        new THREE.Vector3(...(meta.pivots[id === 4 ? 'pectoralL' : 'pectoralR'] as [number, number, number])),
      )
      .normalize();
    return vec3(m.x || -1, m.y, m.z) as any;
  });

  /** One vertex in one pose. `frames`: 0 this frame, 1 the last one. dirs are turned along with the skin. */
  const swim = (frames: number, dirs: any[]) => {
    const row = (k: number) =>
        rows
          .element(
            int(instanceIndex)
              .mul(ROWS * 2)
              .add(ROWS * frames + k),
          )
          .toVar() as any,
      A = row(0),
      Q = row(1),
      T = row(2),
      B = row(3),
      S = row(4),
      E = row(5);
    const c = attribute('color', 'vec4') as any,
      fin = c.x,
      flex = c.y,
      id = floor(c.z.mul(7).add(0.5)).toVar(),
      is = (k: number) =>
        id
          .greaterThan(k - 0.5)
          .and(id.lessThan(k + 0.5))
          .and(fin.greaterThan(0.5)),
      h = cornea && geometry === cornea ? float(0) : (attribute('lift', 'float') as any);
    const p = vec3(positionGeometry).toVar() as any,
      D = dirs.map((d) => vec3(d).toVar()) as any[];
    // paired fins: sweep about the base line, blade twisting a quarter beat ahead, tip and trailing rays late
    for (const [k, left] of [
      [4, true],
      [5, false],
    ] as [number, boolean][]) {
      const pivot = pv(left ? 'pectoralL' : 'pectoralR'),
        axis = normalize(pv(left ? 'axisL' : 'axisR')) as any,
        sgn = left ? -1 : 1,
        on = sel(is(k), 1, 0) as any;
      const off = p.sub(pivot),
        late = flex.mul(0.12).add(dot(off, axis).div(L).mul(-0.5)),
        beat = (left ? T.z : T.w).sub(late).mul(TAU).toVar(),
        th = beat.add(sin(beat).mul(0.3)),
        sw = left ? S.x : S.y,
        fl = left ? S.z : S.w;
      const twist = cos(th)
          .mul(sw)
          .mul(0.75)
          .add(fl.max(0).mul(0.5))
          .mul(flex.mul(0.6).add(0.4))
          .mul(on)
          .mul(sgn)
          .toVar(),
        open = sin(th).mul(sw).add(fl),
        a = open.sub(open.sub(0.45).max(0).mul(0.65)).mul(on).mul(sgn).toVar(),
        b = blade[k - 4]; // the joint stops a fin from folding forward over the eye
      p.assign(pivot.add(turnBy(turnBy(off, b, twist), axis, a)));
      for (const d of D) d.assign(turnBy(turnBy(d, b, twist), axis, a));
    }
    const X0 = float(nose).sub(p.x).div(L).toVar(),
      soft = flex.mul(flex),
      fold = float(1).sub(B.w);
    // upright fins lie back when folded; every free edge ripples
    const upright = sel(is(1).or(is(2)), 1, 0) as any;
    p.y.subAssign(h.mul(fold).mul(0.55).mul(upright));
    p.x.subAssign(h.abs().mul(fold).mul(0.55).mul(upright));
    const tail = sel(is(3), 1, 0) as any,
      high = p.y.div(L).abs();
    p.y.mulAssign(tail.mul(flex).mul(fold).mul(-0.22).add(1));
    p.z.addAssign(
      sin(E.x.sub(X0.mul(2.2)).add(p.y.div(L).mul(2)).mul(TAU))
        .mul(soft)
        .mul(0.012 * L)
        .mul(sel(is(4).or(is(5)), 0.4, fin)),
    );
    p.z.addAssign(
      sel(
        is(6),
        sin(E.x.mul(TAU).mul(0.7).add(p.z.sign()))
          .mul(soft)
          .mul(0.02 * L)
          .add(
            p.z
              .sign()
              .mul(soft)
              .mul(B.w.sub(0.5))
              .mul(0.05 * L),
          ),
        0,
      ),
    );
    for (const s of [-1, 1]) {
      const on = sel(id.greaterThan(6.5).and(p.z.mul(s).greaterThan(0)), 1, 0) as any,
        piv = eyeAt(s),
        a = E.z.mul(on),
        up: any = vec3(0, 1, 0);
      p.assign(piv.add(turnBy(p.sub(piv), up, a)));
      for (const d of D) d.assign(turnBy(d, up, a));
    }
    // spine: an arc for turning (rear follows the front late) plus a travelling wave that grows towards the tail
    const X = float(nose).sub(p.x).div(L).toVar(),
      s = X.sub(0.36).toVar(),
      amp = X.mul(X)
        .mul(0.28)
        .sub(X.mul(0.13))
        .add(0.05)
        .mul(mix(1, K.curl, X))
        .mul(0.5),
      lag = tail.mul(flex).mul(0.08).sub(tail.mul(high).mul(flex).mul(0.2)),
      ph = T.x.sub(X.div(K.wave)).sub(lag).mul(TAU).toVar();
    const shPh = E.w.fract().sub(X.mul(0.6)).mul(TAU),
      side = sin(ph).mul(amp).mul(T.y).add(sin(shPh).mul(0.018).mul(E.y));
    const slope = cos(ph)
      .mul(-TAU / K.wave)
      .mul(amp)
      .add(sin(ph).mul(X.mul(0.28).sub(0.065)))
      .mul(T.y)
      .add(
        cos(shPh)
          .mul(-0.018 * 0.6 * TAU)
          .mul(E.y),
      );
    const k = mix(B.x, B.y, smoothstep(0.1, 0.8, X))
        .mul(1.25)
        .toVar(),
      phi = k.mul(s).toVar(),
      p2 = phi.mul(phi);
    const along = s.mul(float(1).sub(p2.div(6))),
      across = s.mul(phi.mul(0.5).sub(phi.mul(p2).div(24))); // sin and 1-cos over curvature, safe at zero
    const th = phi.sub(slope).toVar(),
      ct = cos(th),
      st = sin(th),
      wide = p.z.toVar(); // sides: -z is the fish's left, and a left turn curls both ends left
    const lean: any = B.z.mul(s).mul(s).mul(1.2),
      px: any = float(nose)
        .sub(along.add(0.36).mul(L))
        .sub(side.mul(sin(phi)).mul(L))
        .sub(wide.mul(st)),
      pz: any = across
        .negate()
        .mul(L)
        .add(side.mul(cos(phi)).mul(L))
        .add(wide.mul(ct));
    p.assign(vec3(px, p.y.add(lean.mul(L)), pz));
    const swing = (d: any) => vec3(d.x.mul(ct).sub(d.z.mul(st)), d.y, d.z.mul(ct).add(d.x.mul(st)));
    for (const d of D) d.assign(byQuat(swing(d), Q));
    return { p: A.xyz.add(byQuat(p, Q).mul(A.w)), D, X };
  };
  const position = (g: THREE.BufferGeometry) =>
    Fn(() => {
      const tan = g.hasAttribute('tangent'),
        now = swim(0, tan ? [normalGeometry, tangentGeometry.xyz] : [normalGeometry]);
      normalLocal.assign(normalize(now.D[0]));
      if (tan) tangentLocal.assign(normalize(now.D[1]));
      positionPrevious.assign(swim(1, []).p);
      who.assign(float(instanceIndex));
      at.assign(
        vec4(
          now.X,
          positionGeometry.y.div(L),
          (attribute('color', 'vec4') as any).y,
          positionGeometry.z.div(L),
        ),
      );
      return now.p;
    })();

  const c = varying(attribute('color', 'vec4'), `vPart${kind}`) as any,
    isFin = smoothstep(0.35, 0.65, c.x),
    fin = isFin.mul(
      smoothstep(0.0, 0.35, c.y),
    ) /* flesh runs out along the rays: the light changes gradually, not at the seam */,
    eye = smoothstep(0.97, 0.99, c.z).mul(float(1).sub(isFin)),
    own = rows.element(
      int(who.add(0.5))
        .mul(ROWS * 2)
        .add(6),
    ) as any;
  const skin0 = texture(mats.map, uv()).rgb,
    body = vec2(at.x.mul(1 / K.pitch), at.y.mul(1 / K.pitch)),
    scaleRow = floor(body.y),
    seedOf = at.w.sign().mul(1301).add(own.x.mul(97));
  // Neighbouring scales differ a little, but the change runs smoothly across them: hard-edged cells would show as squares wherever they miss the scales of the texture.
  const patchy = (salt: number) => {
    const q = body.mul(0.7),
      i = floor(q),
      f0 = fract(q),
      f = f0.mul(f0).mul(float(3).sub(f0.mul(2))),
      h = (x: number, y: number) => hash(i.x.add(x).add(i.y.add(y).mul(57)).add(seedOf).add(salt));
    return mix(mix(h(0, 0), h(1, 0), f.x), mix(h(0, 1), h(1, 1), f.x), f.y);
  };
  const r1 = patchy(0) as any,
    r2 = patchy(7001) as any;
  const vary = own.x.mul(0.05).add(r1.sub(0.5).mul(0.05).mul(fin.oneMinus())).add(1);
  let skin: any = skin0.mul(mix(vary, 1, eye));
  if (kind === 'tang') {
    const patch = smoothstep(0.24, 0.36, at.x)
        .mul(smoothstep(0.68, 0.56, at.x))
        .mul(smoothstep(-0.1, -0.04, at.y))
        .mul(smoothstep(0.15, 0.08, at.y)),
      band = smoothstep(
        0.022,
        0.002,
        at.y
          .sub(0.03)
          .add(sin(at.x.mul(9)).mul(0.006))
          .abs(),
      )
        .mul(smoothstep(0.26, 0.42, at.x))
        .mul(smoothstep(0.86, 0.66, at.x))
        .mul(fin.oneMinus())
        .mul(r1.mul(0.3).add(0.7)),
      dim = own.w.mul(fin.mul(0.5).oneMinus());
    skin = mix(
      mix(
        mix(skin, mix(skin.mul(0.7), vec3(0.24, 0.21, 0.13), 0.5), dim),
        vec3(0.25, 0.17, 0.05),
        patch.mul(dim).mul(0.8),
      ),
      vec3(0.84, 0.8, 0.6),
      band.mul(dim).mul(0.38),
    );
  } else skin = skin.mul(own.w.mul(-0.25).add(1));
  if (kind === 'tang')
    skin = skin.mul(mix(vec3(1.02, 0.96, 0.02), vec3(1), max(eye, smoothstep(0.3, 0.55, skin0.b)))); // lemon: the pigment takes nearly all the blue, and under full lamps it must stay clear of white
  if (kind === 'chromis') {
    // the colour is mostly reflected by platelets, so the pigment below is darker than the fish looks; each scale has a thin dark rim
    const q = vec2(fract(body.x.add(scaleRow.mod(2).mul(0.5))).sub(0.35), fract(body.y).sub(0.5)),
      rim = smoothstep(0.4, 0.56, length(q))
        .mul(smoothstep(0.24, 0.34, at.x))
        .mul(fin.oneMinus());
    skin = skin.mul(mix(vec3(0.12, 0.34, 0.3), vec3(1), eye)).mul(rim.mul(real ? 0 : -0.35).add(1));
  }
  const arm = mats.arm ? (texture(mats.arm, uv()) as any) : vec3(1, K.rough, 0),
    trans = c.w.mul(K.trans).mul(fin);
  const far = smoothstep(0.3, 0.5, positionWorld.sub(cameraPosition).length());
  if (K.clear) skin = skin.mul(trans.mul(K.clear).mul(far).mul(0.55).oneMinus());
  const m: any = new (FishMaterial as any)();
  m.side = THREE.DoubleSide;
  m.colorNode = skin;
  m.glowNode = skin.mul(lights.lost);
  m.spillNode = lights.lost;
  m.metalness = 0;
  m.ior = 1.05;
  m.iorNode = mix(float(1.05), float(1.22), eye);
  if (kind === 'chromis') skin = skin.mul(vec3(0.62, 1.0, 0.66)); // the lamp already adds the blue
  m.roughnessNode = mix(mats.arm ? arm.y : float(K.rough), 0.09, eye);
  m.aoNode = mats.arm ? arm.x : float(1);
  m.wrapNode = float(K.wrap).add(fin.mul(0.35));
  m.tissueNode = skin.mul(mix(float(1), trans.mul(1.9), fin));
  m.scatterNode = fin.oneMinus().mul(eye.oneMinus()).mul(K.fill); // light wandering inside the flesh lifts the shaded side
  m.thicknessMM = mix(float(9), float(0.12), fin);
  // The body shadows itself in ribs where the lamp grazes it; asking for shadow a little nearer the lamp clears them, and flesh lets that much light in anyway.
  m.receivedShadowPositionNode = positionWorld.add(normalWorldGeometry.mul(0.0012)).add(vec3(0, 0.0022, 0));
  // Where the flank turns away from the lamp the light fades by angle alone; the shadow map would cut it off along a hard line.
  m.receivedShadowNode = (sh: any) =>
    mix(float(kind === 'tang' ? 0.42 : 0.72), sh, smoothstep(0.02, 0.6, normalWorldGeometry.y.abs()));
  if (mats.normal) {
    m.normalNode = normalMap(texture(mats.normal, uv()), vec2(K.normal));
    m.bumpy = true;
  }
  const col = (h: string) => {
    const q = new THREE.Color(h);
    return vec3(q.r, q.g, q.b);
  };
  m.platelet = {
    front: col(K.sheen[0]),
    tilted: col(K.sheen[1]),
    strength: layer('float', float(K.sheen[2]), 'paint')
      .mul(mix(1, 0.35, fin))
      .mul(eye.oneMinus()),
    rough: float(K.sheen[3]),
    shift: own.z.mul(0.12).add(r2.sub(0.5).mul(0.14)),
    tilt: vec3(r1.sub(0.5), r2.sub(0.5), 0)
      .mul(2 * K.tilt)
      .mul(fin.oneMinus()),
    sparkle: r1.mul(0.5).add(0.75),
  };
  // Clear membrane: a different set of pixels each frame lets the background through; temporal anti-aliasing turns that into real transparency.
  const px = screenCoordinate.xy,
    shift = px.add(frame.mod(64).mul(5.588238)),
    grain = fract(fract(shift.x.mul(0.06711056).add(shift.y.mul(0.00583715))).mul(52.9829189));
  // Over a bright, moving background the averaging fails and grain shows, so only the chromis has it, and only near the lens; from afar its fins just darken towards the water behind (above).
  if (K.clear) m.maskNode = grain.greaterThanEqual(trans.mul(K.clear).mul(far.oneMinus()));
  m.positionNode = position(geometry);

  const group = new THREE.Group(),
    put = (g: THREE.BufferGeometry, mat: any, shadow: boolean) => {
      const o: any = new THREE.Mesh(g, mat);
      o.count = n;
      o.frustumCulled = false;
      o.castShadow = o.receiveShadow = shadow;
      group.add(o);
      return o;
    };
  put(geometry, m, true);
  if (cornea) {
    cornea.setAttribute(
      'lift',
      new THREE.BufferAttribute(new Float32Array(cornea.getAttribute('position').count), 1),
    );
    const w: any = new (InTank(THREE.MeshPhysicalNodeMaterial) as any)({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      roughness: 0.1,
    });
    w.fog = false;
    w.colorNode = vec3(0);
    /* only the lamp's glint, added on top */ w.ior = 1.22;
    w.positionNode = position(cornea);
    put(cornea, w, false);
  }

  const P = {} as Pose,
    q = new THREE.Quaternion(),
    e = new THREE.Euler();
  let fresh = true;
  const write = () =>
    ids.forEach((id, i) => {
      const o = i * ROWS * 2;
      mind.pose(id, P);
      const f = mind.fish[id];
      if (!fresh) for (let k = 0; k < ROWS; k++) data[o + ROWS + k].copy(data[o + k]);
      q.setFromEuler(e.set(P.roll, P.yaw, P.pitch, 'YZX'));
      const fr = (x: number) => x - Math.floor(x);
      data[o].set(P.x, P.y, P.z, f.TL / L);
      data[o + 1].set(q.x, q.y, q.z, q.w);
      data[o + 2].set(fr(P.tailPhase), P.tailGain * tune.swim, fr(P.pecL), fr(P.pecR));
      data[o + 3].set(P.bendFront * tune.swim, P.bendRear * tune.swim, P.bendPitch, P.spread);
      data[o + 4].set(P.sweepL, P.sweepR, P.flareL, P.flareR);
      data[o + 5].set(P.ripple % 10, P.shiver, P.eyeYaw, P.shiverPhase % 10);
      data[o + 6].set(f.tint, P.mouth, P.alarm - 0.3 + 0.3 * f.tint, P.night);
      if (fresh) for (let k = 0; k < ROWS; k++) data[o + ROWS + k].copy(data[o + k]);
    });
  return {
    group,
    material: m,
    write: () => {
      write();
      fresh = false;
    },
    triangles: (geometry.index!.count / 3) * n,
  };
}

/** Height of each dorsal and anal vertex above the line where that fin meets the body, so the shader can fold it down. */
function foldHeights(g: THREE.BufferGeometry) {
  const p = g.getAttribute('position'),
    c = g.getAttribute('color'),
    data = new Float32Array(p.count);
  for (const id of [1, 2]) {
    const mine: number[] = [],
      root: [number, number][] = [];
    for (let i = 0; i < p.count; i++)
      if (c.getX(i) > 0.5 && Math.round(c.getZ(i) * 7) === id) {
        mine.push(i);
        if (c.getY(i) < 0.02) root.push([p.getX(i), p.getY(i)]);
      }
    if (!root.length) continue;
    root.sort((a, b) => a[0] - b[0]);
    for (const i of mine) {
      const x = p.getX(i);
      let a = 0,
        b = root.length - 1;
      while (b - a > 1) {
        const m = (a + b) >> 1;
        if (root[m][0] < x) a = m;
        else b = m;
      }
      const t = Math.min(Math.max((x - root[a][0]) / Math.max(root[b][0] - root[a][0], 1e-6), 0), 1);
      data[i] = p.getY(i) - (root[a][1] + (root[b][1] - root[a][1]) * t);
    }
  }
  return { data };
}

async function model(kind: Kind) {
  try {
    const base = `assets/fish/${kind}`,
      r = await fetch(`${base}.json`);
    if (!r.ok || !(r.headers.get('content-type') ?? '').includes('json')) throw 0;
    const meta = (await r.json()) as Meta;
    const first = async (u: string) => {
      const h = await fetch(u);
      if (!h.ok || (h.headers.get('content-type') ?? '').includes('html')) throw 0;
      let m: any = null;
      (await loader.parseAsync(await h.arrayBuffer(), '')).scene.traverse((o: any) => {
        if (o.isMesh) m ??= o;
      });
      if (!m) throw 0;
      return m as THREE.Mesh;
    };
    const mesh = await first(`${base}.glb`),
      m: any = mesh.material;
    if (!m.map || !mesh.geometry.getAttribute('color')) throw 0;
    const cornea = await first(`${base}-cornea.glb`).then(
      (o) => o.geometry,
      () => undefined,
    );
    for (const t of [m.map, m.normalMap, m.roughnessMap]) if (t) t.anisotropy = 8;
    return {
      geometry: mesh.geometry,
      meta,
      mats: { map: m.map as THREE.Texture, normal: m.normalMap, arm: m.roughnessMap },
      cornea,
      real: true,
    };
  } catch {
    const s = standIn(kind);
    return {
      geometry: s.geometry,
      meta: s.meta as Meta,
      mats: { map: s.map as THREE.Texture },
      cornea: undefined,
      real: false,
    };
  }
}

function flakes(mind: Mind) {
  const N = 128,
    data = Array.from({ length: N * 2 }, () => new THREE.Vector4(0, -9, 0, 0)),
    rows = uniformArray(data, 'vec4') as any,
    g = new THREE.CircleGeometry(0.0016, 7).toNonIndexed(),
    p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      k = 1 + 0.35 * Math.sin(Math.atan2(y, x) * 3 + 1);
    p.setXYZ(i, x * k * 1.25, y * k * 0.8, Math.sin(x * 2600) * 0.0003);
  }
  g.computeVertexNormals();
  const m: any = new (InTank(THREE.MeshStandardNodeMaterial) as any)({
      roughness: 0.8,
      side: THREE.DoubleSide,
    }),
    id = varying(float(0), 'vFlake') as any,
    r = hash(id.add(0.5).floor().add(11)) as any;
  const place = (o: number, v: any) => {
    const d = rows.element(int(instanceIndex).mul(2).add(o)),
      a = d.w.fract().mul(TAU).toVar(),
      b = instanceIndex.toFloat().mul(2.4).toVar(),
      q = turnBy(
        turnBy(v, vec3(1, 0, 0) as any, a.add(b)),
        normalize(vec3(sin(b), 0.6, cos(b))) as any,
        a.mul(2),
      );
    return { q, at: d.xyz, s: d.w.floor().div(100) };
  };
  m.positionNode = Fn(() => {
    const a = place(0, positionGeometry),
      b = place(1, positionGeometry);
    normalLocal.assign(place(0, normalGeometry).q);
    id.assign(instanceIndex.toFloat());
    positionPrevious.assign(b.at.add(b.q.mul(b.s)));
    return a.at.add(a.q.mul(a.s));
  })();
  m.colorNode = mix(
    mix(vec3(0.42, 0.13, 0.04), vec3(0.5, 0.32, 0.07), smoothstep(0.3, 0.5, r)),
    vec3(0.16, 0.2, 0.05),
    smoothstep(0.75, 0.85, r),
  );
  const mesh: any = new THREE.Mesh(g, m);
  mesh.count = N;
  mesh.frustumCulled = false;
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.visible = false;
  const write = () => {
    let any = false;
    for (let i = 0; i < N; i++) {
      const l = mind.flakes[i],
        a = data[i * 2],
        b = data[i * 2 + 1],
        was = a.w > 0;
      b.copy(a);
      if (l?.alive) {
        any = true;
        const t = (l.spin + (l.settled ? 0 : mind.time * 0.07 * (1 + (l.spin % 1)))) % 1,
          fade = l.settled ? Math.min((14 - l.settled) / 3, 1) : 1;
        a.set(l.p[0], l.p[1], l.p[2], Math.max(Math.floor(l.size * fade * 100), 1) + t);
        if (!was) b.copy(a);
      } else a.set(0, -9, 0, 0);
    }
    mesh.visible = any;
  };
  return { mesh, write };
}

export async function loadFish(
  w: FishWorld,
): Promise<{
  group: THREE.Group;
  update(dt: number, t: number): void;
  bodiesNear(at: THREE.Vector3, out: THREE.Vector4[]): void;
  spots: Spot[];
  feed(x: number, z: number): void;
  setNight(k: number): void;
  startle(at: THREE.Vector3): void;
  mind: Mind;
  standIns: Kind[];
  materials: THREE.Material[];
  triangles: number;
}> {
  const mind = new Mind(
    {
      solids: w.solids,
      host: { at: [w.host.at.x, w.host.at.y, w.host.at.z], radius: w.host.radius, top: w.host.top },
    },
    7,
  );
  for (let i = 0; i < 1500; i++) mind.step(); // already settled in when the light comes on
  const group = new THREE.Group(),
    kinds: Kind[] = ['clownfish', 'tang', 'chromis'],
    made = await Promise.all(kinds.map(model));
  const shoals = kinds.map((k, i) =>
      shoal(
        k,
        mind.fish.filter((f) => f.kind === k).map((f) => f.id),
        made[i].geometry,
        made[i].meta,
        made[i].mats,
        mind,
        made[i].real,
        w.lights,
        made[i].cornea,
      ),
    ),
    food = flakes(mind);
  for (const s of shoals) {
    group.add(s.group);
    s.write();
  }
  group.add(food.mesh);
  const names: Record<Kind, string> = {
      clownfish: 'Ocellaris clownfish',
      tang: 'Yellow tang',
      chromis: 'Blue-green chromis',
    },
    P = {} as Pose;
  let started = false;
  const spots: Spot[] = mind.fish.map((f) => {
    const v = new THREE.Vector3(...f.p);
    return {
      name: names[f.kind],
      at: v,
      radius: f.TL * 0.6,
      close: f.kind === 'tang' ? 0.24 : 0.14,
      moving: () => {
        mind.pose(f.id, P);
        return v.set(P.x, P.y, P.z);
      },
    };
  });
  return {
    group,
    spots,
    mind,
    standIns: kinds.filter((_, i) => !made[i].real),
    materials: shoals.map((s) => s.material),
    triangles: shoals.reduce((a, s) => a + s.triangles, 0),
    update(dt, t) {
      started = true;
      if (Math.abs(t - mind.time - mind.waterLead) > 0.1) mind.waterLead = t - mind.time;
      mind.advance(dt);
      frame.value = (frame.value + 1) % 64;
      for (const s of shoals) s.write();
      food.write();
    },
    bodiesNear(at, out) {
      const b = mind.bodies([at.x, at.y, at.z], w.host.radius + 0.12);
      out.forEach((v, i) => (b[i] ? v.set(...b[i]) : v.set(0, 0, 0, 0)));
    },
    feed: (x, z) => mind.feed(x, z),
    startle: (at) => mind.startle([at.x, at.y, at.z]),
    setNight(k) {
      mind.setNight(k);
      if (!started && k > 0.5) for (let i = 0; i < 5400; i++) mind.step();
    },
  };
}
