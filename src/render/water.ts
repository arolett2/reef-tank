import * as THREE from 'three/webgpu';
import {
  Discard,
  Fn as FnT,
  cos,
  dFdx,
  dFdy,
  instanceIndex,
  mix,
  positionWorld,
  refract,
  select,
  sin,
  smoothstep,
  texture,
  uniform,
  uniformArray,
  uv,
  varying,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import { TANK } from '../tank';
import { WATER_N } from './glass';
import { MIXES, resolveMix, type Setting } from './reef-light';
import { layer } from './stage';
const Fn = FnT as any;

const LAMP_HEIGHT = 0.2; // above the water
const LAYERS = [0.08, 0.24, 0.46]; // depths at which the ripple pattern is computed; blended between
const LEDS = [
  [-0.022, -0.01],
  [0.02, -0.014],
  [-0.012, 0.017],
  [0.024, 0.012],
]; // emitters in one fixture, metres from its centre
const SIZE = [TANK.width, TANK.depth] as const;

export const waterTime = uniform(0);
export const ripple = uniform(1);

// Pump-stirred surface: many small crossing waves that obey the real speed of water waves (gravity plus surface tension).
const rnd = (() => {
  let s = 12345;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
})();
const WAVES = Array.from({ length: 22 }, (_, i) => {
  const len = i < 5 ? 0.13 + 0.16 * rnd() : 0.028 + 0.062 * rnd() ** 1.2,
    k = (2 * Math.PI) / len,
    a = rnd() * Math.PI * 2;
  return {
    kx: Math.cos(a) * k,
    kz: Math.sin(a) * k,
    w: Math.sqrt(9.81 * k + 7.2e-5 * k ** 3),
    p: rnd() * 6.283,
    slope: i < 5 ? 0.012 : 0.017 + 0.012 * rnd(),
    k,
  };
});
/** Water surface at tank position q (metres): height, dh/dx, dh/dz. */
export const surface = (q: any): any => {
  let h: any = null,
    sx: any = null,
    sz: any = null;
  for (const w of WAVES) {
    const ph = q.x
        .mul(w.kx)
        .add(q.y.mul(w.kz))
        .sub(waterTime.mul(w.w * 0.75))
        .add(w.p)
        .toVar(),
      c = cos(ph).mul(w.slope);
    const H = sin(ph).mul(w.slope / w.k),
      X = c.mul(w.kx / w.k),
      Z = c.mul(w.kz / w.k);
    h = h ? h.add(H) : H;
    sx = sx ? sx.add(X) : X;
    sz = sz ? sz.add(Z) : Z;
  }
  return vec3(h, sx, sz).mul(ripple);
};

export class ReefLights {
  readonly lamps: THREE.SpotLight[] = [];
  readonly group = new THREE.Group();
  /** Lamp colour as delivered at unit intensity, and how strongly it drives each pigment band. */
  readonly rgb = uniform(new THREE.Color(1, 1, 1));
  glow = 1;
  readonly eye = uniform(new THREE.Vector3(1, 1, 1));
  readonly band = new THREE.Vector4();
  readonly ambient = new THREE.HemisphereLight(0xffffff, 0xffffff, 1);
  readonly intensity = 2.3; // puts pale sand just under white at exposure 1
  onMix: (() => void)[] = [];
  private atlas = new THREE.RenderTarget(1024, 672, { type: THREE.HalfFloatType, depthBuffer: false });
  private scene = new THREE.Scene();
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private ledRGB = Array.from({ length: 4 }, () => new THREE.Vector4(1, 1, 1, 1));

  constructor(
    readonly xs = [-0.29, 0.29],
    shadowSize = 4096,
  ) {
    this.buildCaustics();
    xs.forEach((x, i) => {
      // Straight shadow rays stand in for refracted ones when the lamp is raised by the refractive index.
      const top = TANK.water + LAMP_HEIGHT * WATER_N,
        l = new THREE.SpotLight(0xffffff, this.intensity, 0, 1.02, 0.55, 2);
      l.position.set(x, top, -TANK.depth / 2 + 0.03);
      l.target.position.set(x, 0, -TANK.depth / 2 + 0.02);
      l.castShadow = true;
      l.shadow.mapSize.set(shadowSize, shadowSize);
      l.shadow.camera.near = 0.24;
      l.shadow.camera.far = 0.95;
      l.shadow.bias = -0.0004;
      l.shadow.normalBias = 0.0006;
      l.shadow.radius = 2.2;
      l.shadow.autoUpdate = false;
      l.shadow.camera.layers.mask = 0b11; // full models cast shadows, never the mirrors' light versions
      (l as any).colorNode = Fn(() => this.caustic(positionWorld, i));
      this.lamps.push(l);
      this.group.add(l, l.target);
    });
    this.group.add(this.ambient);
    this.setMix(MIXES.day);
  }

  /** Red and green the screen colour of the lamp leaves out, per unit of its blue. */
  readonly lost = uniform(new THREE.Vector3());
  setMix(m: Setting) {
    const { level } = m;
    this.now = { ...m };
    this.glow = m.glow;
    this.eye.value.set(m.eyeR, m.eyeG, m.eyeB);
    const { rgb, band, lost } = resolveMix(m);
    this.lost.value.copy(lost).multiplyScalar(0.35 + 0.65 * THREE.MathUtils.smoothstep(level, 0.1, 0.5)); // eyes lose colour in moonlight
    this.rgb.value.copy(rgb);
    this.band.copy(band);
    for (const l of this.lamps) {
      l.color.copy(rgb);
      l.intensity = this.intensity * level;
    }
    // From above: light scattered by water and surface. From below: the lamp's light off pale sand, which is what fills the shaded side of rock.
    // The lamps put about 5 units on the bed; pale sand returns half, and the reef hides part of the bed from any one spot.
    this.ambient.color.copy(rgb).multiplyScalar(0.6);
    this.ambient.groundColor.copy(rgb).multiply(new THREE.Color(1.5, 1.32, 1.08));
    this.ambient.intensity = 1.0 * level;
    const part = [
      { violet: m.violet, royal: m.royal * 0.7 },
      { blue: m.blue, cyan: m.cyan, royal: m.royal * 0.3 },
      { white: m.white * 0.55 },
      { white: m.white * 0.45, warm: m.warm },
    ].map((p) => resolveMix({ violet: 0, royal: 0, blue: 0, cyan: 0, white: 0, warm: 0, ...p }).rgb);
    const sum = part.reduce((a, c) => a.add(c), new THREE.Color(0, 0, 0));
    part.forEach((c, i) => this.ledRGB[i].set(c.r / sum.r, c.g / sum.g, c.b / sum.b, 1)); // each channel averages exactly 1
    this.onMix.forEach((f) => f());
  }

  /** Slide from the present lamp setting to another, the way tank controllers ramp. */
  fadeTo(name: keyof typeof MIXES, seconds = 6) {
    this.ramp = { from: { ...this.now }, to: { ...MIXES[name] }, t: 0, seconds };
  }
  private ramp: { from: Setting; to: Setting; t: number; seconds: number } | null = null;
  private now: Setting = { ...MIXES.day };
  step(dt: number) {
    const r = this.ramp;
    if (!r) return;
    r.t = Math.min(r.t + dt / r.seconds, 1);
    const k = r.t * r.t * (3 - 2 * r.t),
      o = { ...r.to };
    for (const c of Object.keys(o) as (keyof typeof o)[])
      o[c] = r.from[c] ** (1 - k) * r.to[c] ** k || r.from[c] + (r.to[c] - r.from[c]) * k; // even steps to the eye, not to a meter
    this.setMix(o);
    if (r.t === 1) this.ramp = null;
  }

  /** Light multiplier at a point under water for one lamp; averages 1 over the tank. */
  caustic(P: any, lamp: number): any {
    const na = LAMP_HEIGHT * WATER_N,
      L = vec2(this.xs[lamp], -TANK.depth / 2 + 0.03);
    const h = P.y
      .oneMinus()
      .add(TANK.water - 1)
      .max(0)
      .toVar();
    const q = L.add(P.xz.sub(L).mul(vec2(na).div(h.add(na)))).toVar(); // where the undisturbed ray entered the water
    const u = vec2(q.x.div(SIZE[0]).add(0.5), q.y.negate().div(SIZE[1])).clamp(0.004, 0.996).toVar();
    const tile = (k: number): any =>
      texture(this.atlas.texture, vec2(u.x.add(lamp).div(2), u.y.add(k).div(3))).rgb;
    const [a, b, c] = LAYERS;
    const near = mix(vec3(1), tile(0), h.div(a).clamp(0, 1)),
      mid = mix(
        tile(0),
        tile(1),
        h
          .sub(a)
          .div(b - a)
          .clamp(0, 1),
      ),
      deep = mix(
        tile(1),
        tile(2),
        h
          .sub(b)
          .div(c - b)
          .clamp(0, 1),
      );
    const c1 = select(h.lessThan(a), near, select(h.lessThan(b), mid, deep)) as any;
    return mix(
      vec3(1),
      c1,
      layer('float', smoothstep(0.004, 0.03, P.z.add(TANK.depth)).mul(0.88).add(0.12), 'ripples'),
    ); // on the upright back pane the pattern would smear into long streaks; photos show almost none
  }

  private buildCaustics() {
    const g = new THREE.PlaneGeometry(1, 1, 200, 84),
      m: any = new THREE.NodeMaterial();
    const leds = uniformArray(
        LEDS.map(([x, z]) => new THREE.Vector4(x, z, 0, 0)),
        'vec4',
      ) as any,
      tint = uniformArray(this.ledRGB, 'vec4') as any;
    const lampX = uniformArray(
        this.xs.map((x) => new THREE.Vector4(x, 0, 0, 0)),
        'vec4',
      ) as any,
      depths = uniformArray(
        LAYERS.map((d) => new THREE.Vector4(d, 0, 0, 0)),
        'vec4',
      ) as any;
    const p0 = varying(vec2(0), 'cP0') as any,
      p1 = varying(vec2(0), 'cP1') as any,
      col = varying(vec3(1), 'cTint') as any;
    m.vertexNode = Fn(() => {
      const id = instanceIndex,
        led = id.mod(4),
        layer = id.div(4).mod(3),
        lamp = id.div(12);
      const q01 = uv().mul(1.24).sub(0.12).toVar(); // overscan, so light from outside a tile still lands in it
      const q = vec2(q01.x.sub(0.5).mul(SIZE[0]), q01.y.negate().mul(SIZE[1])).toVar(),
        d = depths.element(layer).x;
      const L = vec2(lampX.element(lamp).x, -TANK.depth / 2 + 0.03),
        s = (surface(q) as any).toVar() as any;
      const eta = 1 / WATER_N,
        flat = vec3(0, 1, 0),
        nrm = vec3((s as any).y.negate(), 1, (s as any).z.negate()).normalize();
      const ray = (o: any) => vec3(q.x.sub(o.x), -LAMP_HEIGHT, q.y.sub(o.y)).normalize();
      const drift = (r: any) => r.xz.div(r.y.negate()).mul(d);
      const moved = drift(refract(ray(L.add(leds.element(led).xy)), nrm, eta))
        .sub(drift(refract(ray(L), flat, eta)))
        .div(d.div(LAMP_HEIGHT * WATER_N).add(1));
      const q1 = q01.add(vec2(moved.x.div(SIZE[0]), moved.y.negate().div(SIZE[1]))).toVar();
      p0.assign(q01);
      p1.assign(q1);
      col.assign(tint.element(led).xyz);
      const at = vec2(q1.x.add(lamp.toFloat()).div(2), q1.y.add(layer.toFloat()).div(3));
      return vec4(at.x.mul(2).sub(1), at.y.mul(-2).add(1), 0, 1);
    })();
    const area = (p: any) => {
      const a: any = dFdx(p),
        b: any = dFdy(p);
      return a.x.mul(b.y).sub(a.y.mul(b.x)).abs();
    };
    m.fragmentNode = Fn(() => {
      const gain = area(p0).div(area(p1).max(1e-9)).min(24).toVar();
      Discard(p1.x.lessThan(0).or(p1.x.greaterThan(1)).or(p1.y.lessThan(0)).or(p1.y.greaterThan(1)));
      return vec4(col.mul(gain), 1);
    })();
    Object.assign(m, {
      blending: THREE.AdditiveBlending,
      transparent: true,
      side: THREE.DoubleSide,
      forceSinglePass: true,
      depthTest: false,
      depthWrite: false,
    });
    const mesh: any = new THREE.Mesh(g, m);
    mesh.count = LEDS.length * LAYERS.length * this.xs.length;
    mesh.frustumCulled = false;
    this.scene.add(mesh);
    this.atlas.texture.wrapS = this.atlas.texture.wrapT = THREE.ClampToEdgeWrapping;
  }

  /** Once per frame, before the main render. */
  update(renderer: THREE.WebGPURenderer, t: number) {
    waterTime.value = t;
    const old = renderer.getRenderTarget(),
      clear = renderer.getClearColor(new THREE.Color() as any) as any,
      alpha = renderer.getClearAlpha();
    renderer.setRenderTarget(this.atlas);
    renderer.setClearColor(0x000000, 1);
    renderer.render(this.scene, this.cam);
    renderer.setRenderTarget(old);
    renderer.setClearColor(clear, alpha);
    for (const l of this.lamps) l.shadow.needsUpdate = true;
  }
  get atlasTexture() {
    return this.atlas.texture;
  }
}
