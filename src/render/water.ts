/**
 * The water surface, the lamps above it, and the ripple light (caustics) the two throw on the reef.
 *
 * Caustics: a flat grid stands for the water surface. Each corner is moved to where its bent ray lands,
 * and a cell gets brighter by as much as it shrinks. That is drawn for every lamp and for three depths
 * into one picture, the atlas, which the lamps then use as a colour filter.
 */
import * as THREE from 'three/webgpu';
import {
  Discard,
  cos,
  dFdx,
  dFdy,
  instanceIndex,
  mix,
  positionWorld,
  refract,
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
import { tidy, type TankSize } from '../tank';
import { randomShares } from '../util/random';
import { WATER_N } from './glass';
import { EVERYONE, VIEWER } from './layers';
import { LIGHTS, type LightId, type Setting } from './lights';
import { resolveMix } from './reef-light';
import { layer } from './stage';
import { Fn, select, type ShaderNode } from './tsl';

/** Lamp height above the water, metres. */
export const LAMP_HEIGHT = 0.2;
/** The same height as straight rays under water would have it. */
const LAMP_APPARENT_HEIGHT = LAMP_HEIGHT * WATER_N;
/** Width and height of each lamp's shadow picture, in pixels. */
const SHADOW_SIZE = 4096;
/**
 * The depths a shadow picture covers, in metres from the lamp that casts it. That lamp hangs at the
 * apparent height, so the near end lies 3 cm above the water; SHADOW_SPARE puts the far end 13 cm under
 * the floor.
 */
const SHADOW_NEAR = tidy(LAMP_HEIGHT + 0.04);
const SHADOW_SPARE = 0.16;
/** Depths in metres at which the ripple pattern is computed; blended between. */
const RIPPLE_DEPTHS = [0.08, 0.24, 0.46];
/** Share of the ripple pattern that is left on the back pane, and on what stands against the front pane. */
const RIPPLES_ON_BACK = 0.04;
const RIPPLES_ON_FRONT = 0.25;
/** Emitters in one fixture, metres from its centre. */
const LEDS = [
  [-0.022, -0.01],
  [0.02, -0.014],
  [-0.012, 0.017],
  [0.024, 0.012],
];
/** Width in pixels of the atlas's column for one lamp, and its height. */
const ATLAS_COLUMN = 512;
const ATLAS_HEIGHT = 672;

/** What hangs over the tank. */
export interface LampSetup {
  /** x of each lamp, in metres. */
  xs: number[];
  /** Length of the bar that carries them, in metres. */
  bar: number;
  /** Brightness as a multiple of the usual; 1 if left out. */
  strength?: number;
}

/** Clock of the waves, in seconds. */
const waterTime = uniform(0);
/** Height of the waves: 1 normal, 0 flat water. */
export const ripple = uniform(1);

/** Sets the waves; the same seed makes the same water on every visit. */
const random = randomShares(12345);

const GRAVITY = 9.81; // m/s^2
const SURFACE_TENSION = 7.2e-5; // of water, divided by its density: m^3/s^2
/** The waves run at this share of their real speed. */
const WAVE_SPEED = 0.75;
const LONG_WAVES = 5; // the first few are long and gentle, the rest short and steeper

// Pump-stirred surface: many small crossing waves that obey the real speed of water waves (gravity plus
// surface tension).
const WAVES = Array.from({ length: 22 }, (_, i) => {
  const long = i < LONG_WAVES;
  const wavelength = long ? 0.13 + 0.16 * random() : 0.028 + 0.062 * random() ** 1.2; // metres
  const k = (2 * Math.PI) / wavelength;
  const heading = random() * Math.PI * 2;
  return {
    kx: Math.cos(heading) * k,
    kz: Math.sin(heading) * k,
    frequency: Math.sqrt(GRAVITY * k + SURFACE_TENSION * k ** 3), // radians per second
    phase: random() * 6.283,
    slope: long ? 0.012 : 0.017 + 0.012 * random(),
    k,
  };
});

/** Water surface at tank position q (metres): height, dh/dx, dh/dz. */
export const surface = (q: ShaderNode): ShaderNode => {
  let height: ShaderNode = null;
  let slopeX: ShaderNode = null;
  let slopeZ: ShaderNode = null;
  for (const wave of WAVES) {
    const phase = q.x
      .mul(wave.kx)
      .add(q.y.mul(wave.kz))
      .sub(waterTime.mul(wave.frequency * WAVE_SPEED))
      .add(wave.phase)
      .toVar();
    const slope = cos(phase).mul(wave.slope);
    const h = sin(phase).mul(wave.slope / wave.k);
    const dx = slope.mul(wave.kx / wave.k);
    const dz = slope.mul(wave.kz / wave.k);
    height = height ? height.add(h) : h;
    slopeX = slopeX ? slopeX.add(dx) : dx;
    slopeZ = slopeZ ? slopeZ.add(dz) : dz;
  }
  return vec3(height, slopeX, slopeZ).mul(ripple);
};

/** Area covered by one pixel, measured in p. */
const pixelArea = (p: ShaderNode) => {
  const alongX: ShaderNode = dFdx(p);
  const alongY: ShaderNode = dFdy(p);
  return alongX.x.mul(alongY.y).sub(alongX.y.mul(alongY.x)).abs();
};

/** The lamps over the tank, their colour setting, and the ripple light they cast. */
export class ReefLights {
  readonly lamps: THREE.SpotLight[] = [];
  readonly group = new THREE.Group();
  /** Lamp colour at full strength, whatever the setting's level. For pigments, which need only the hue. */
  readonly rgb: ShaderNode = uniform(new THREE.Color(1, 1, 1));
  /** Lamp colour times level: the light there really is. For things that glow or are lit without lamps. */
  readonly glowRGB: ShaderNode = uniform(new THREE.Color(1, 1, 1));
  /** Extra strength of coral glow in the present setting. */
  glow = 1;
  /** What eye adaptation multiplies the picture by in the present setting. */
  readonly eye = uniform(new THREE.Vector3(1, 1, 1));
  /** Lamp strength in each pigment band: violet, blue, cyan-green, orange-red. */
  readonly band = new THREE.Vector4();
  readonly ambient = new THREE.HemisphereLight(0xffffff, 0xffffff, 1);
  /** The usual strength puts pale sand just under white at exposure 1. */
  readonly intensity: number;
  /** Called after every change of the lamp setting. */
  onMix: (() => void)[] = [];
  /** x of each lamp. */
  readonly xs: readonly number[];
  /** Lamps hang a little in front of the middle of the tank. */
  private readonly lampZ: number;
  /** The ripple light: one column for each lamp and one row for each of RIPPLE_DEPTHS. */
  private atlas: THREE.RenderTarget;
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  /** Colour of each emitter relative to the whole lamp. */
  private ledRGB = Array.from({ length: LEDS.length }, () => new THREE.Vector4(1, 1, 1, 1));
  /** Red and green the screen colour of the lamp leaves out, per unit of its blue. */
  readonly lost = uniform(new THREE.Vector3());
  private ramp: { from: Setting; to: Setting; t: number; seconds: number } | null = null;
  private now: Setting = { ...LIGHTS.day.setting };

  constructor(
    private readonly size: TankSize,
    { xs, strength = 1 }: LampSetup,
  ) {
    this.xs = xs;
    this.lampZ = -size.depth / 2 + 0.03;
    this.intensity = 2.3 * strength;
    this.atlas = new THREE.RenderTarget(ATLAS_COLUMN * xs.length, ATLAS_HEIGHT, {
      type: THREE.HalfFloatType,
      depthBuffer: false,
    });
    this.buildCaustics();
    xs.forEach((x, i) => {
      const lamp = this.createLamp(x, i);
      this.lamps.push(lamp);
      this.group.add(lamp, lamp.target);
    });
    this.group.add(this.ambient);
    this.setMix(LIGHTS.day.setting);
  }

  private createLamp(x: number, index: number) {
    const { size } = this;
    // Straight shadow rays stand in for refracted ones when the lamp is raised by the refractive index.
    const top = size.water + LAMP_APPARENT_HEIGHT;
    const lamp = new THREE.SpotLight(0xffffff, this.intensity, 0, 1.02, 0.55, 2);
    lamp.position.set(x, top, this.lampZ);
    lamp.target.position.set(x, 0, -size.depth / 2 + 0.02);
    lamp.castShadow = true;
    lamp.shadow.mapSize.set(SHADOW_SIZE, SHADOW_SIZE);
    lamp.shadow.camera.near = SHADOW_NEAR;
    lamp.shadow.camera.far = tidy(SHADOW_NEAR + size.water + SHADOW_SPARE);
    lamp.shadow.bias = -0.0004;
    lamp.shadow.normalBias = 0.0006;
    lamp.shadow.radius = 2.2;
    lamp.shadow.autoUpdate = false;
    // Full models cast shadows, never the mirrors' light versions.
    lamp.shadow.camera.layers.set(EVERYONE);
    lamp.shadow.camera.layers.enable(VIEWER);
    Object.assign(lamp, { colorNode: Fn(() => this.caustic(positionWorld, index)) });
    return lamp;
  }

  /** Changes to a lamp setting at once. */
  setMix(setting: Setting) {
    const { level } = setting;
    this.now = { ...setting };
    this.glow = setting.glow;
    this.eye.value.set(setting.eyeR, setting.eyeG, setting.eyeB);
    const { rgb, band, lost } = resolveMix(setting);
    // eyes lose colour in moonlight
    this.lost.value.copy(lost).multiplyScalar(0.35 + 0.65 * THREE.MathUtils.smoothstep(level, 0.1, 0.5));
    this.rgb.value.copy(rgb);
    this.glowRGB.value.copy(rgb).multiplyScalar(level);
    this.band.copy(band);
    for (const lamp of this.lamps) {
      lamp.color.copy(rgb);
      lamp.intensity = this.intensity * level;
    }
    // From above: light scattered by water and surface. From below: the lamp's light off pale sand, which
    // is what fills the shaded side of rock. The lamps put about 5 units on the bed; pale sand returns
    // half, and the reef hides part of the bed from any one spot.
    this.ambient.color.copy(rgb).multiplyScalar(0.6);
    this.ambient.groundColor.copy(rgb).multiply(new THREE.Color(1.5, 1.32, 1.08));
    this.ambient.intensity = 1.0 * level;
    this.colourLeds(setting);
    this.onMix.forEach((listener) => listener());
  }

  /** Shares the lamp's channels out over the emitters, which gives the ripples their coloured edges. */
  private colourLeds(setting: Setting) {
    const dark = { violet: 0, royal: 0, blue: 0, cyan: 0, white: 0, warm: 0 };
    const colours = [
      { violet: setting.violet, royal: setting.royal * 0.7 },
      { blue: setting.blue, cyan: setting.cyan, royal: setting.royal * 0.3 },
      { white: setting.white * 0.55 },
      { white: setting.white * 0.45, warm: setting.warm },
    ].map((channels) => resolveMix({ ...dark, ...channels }).rgb);
    const sum = colours.reduce((total, colour) => total.add(colour), new THREE.Color(0, 0, 0));
    // each channel averages exactly 1
    colours.forEach((c, i) => this.ledRGB[i].set(c.r / sum.r, c.g / sum.g, c.b / sum.b, 1));
  }

  /** Slides from the present lamp setting to that of another light, the way tank controllers ramp. */
  fadeTo(light: LightId, seconds = 6) {
    this.ramp = { from: { ...this.now }, to: { ...LIGHTS[light].setting }, t: 0, seconds };
  }

  /** Moves a running fade on by dt seconds. */
  step(dt: number) {
    const ramp = this.ramp;
    if (!ramp) return;
    ramp.t = Math.min(ramp.t + dt / ramp.seconds, 1);
    const k = ramp.t * ramp.t * (3 - 2 * ramp.t); // smooth start and stop
    const setting = { ...ramp.to };
    // Even steps to the eye, not to a meter: a geometric fade, or a linear one where either end is 0.
    for (const key of Object.keys(setting) as (keyof Setting)[])
      setting[key] =
        ramp.from[key] ** (1 - k) * ramp.to[key] ** k || ramp.from[key] + (ramp.to[key] - ramp.from[key]) * k;
    this.setMix(setting);
    if (ramp.t === 1) this.ramp = null;
  }

  /** Light multiplier at a point under water for one lamp; averages 1 over the tank. */
  caustic(P: ShaderNode, lamp: number): ShaderNode {
    const { size } = this;
    const lampAt = vec2(this.xs[lamp], this.lampZ);
    const depth = P.y
      .oneMinus()
      .add(size.water - 1)
      .max(0)
      .toVar();
    // where the undisturbed ray entered the water
    const entry = lampAt
      .add(P.xz.sub(lampAt).mul(vec2(LAMP_APPARENT_HEIGHT).div(depth.add(LAMP_APPARENT_HEIGHT))))
      .toVar();
    const at = vec2(entry.x.div(size.width).add(0.5), entry.y.negate().div(size.depth))
      .clamp(0.004, 0.996)
      .toVar();
    const tile = (row: number): ShaderNode =>
      texture(
        this.atlas.texture,
        vec2(at.x.add(lamp).div(this.xs.length), at.y.add(row).div(RIPPLE_DEPTHS.length)),
      ).rgb;
    /** 0 at one depth, 1 at another. */
    const between = (from: number, to: number): ShaderNode =>
      depth
        .sub(from)
        .div(to - from)
        .clamp(0, 1);
    const [a, b, c] = RIPPLE_DEPTHS;
    const shallow = mix(vec3(1), tile(0), depth.div(a).clamp(0, 1));
    const middle = mix(tile(0), tile(1), between(a, b));
    const deep = mix(tile(1), tile(2), between(b, c));
    const pattern = select(depth.lessThan(a), shallow, select(depth.lessThan(b), middle, deep));
    // On upright faces the pattern smears into long streaks, and photos show almost none: neither on the
    // back pane, nor where the cut edge of the sand stands against the front pane.
    const awayFromBack = mix(RIPPLES_ON_BACK, 1, smoothstep(0.004, 0.03, P.z.add(size.depth)));
    const awayFromFront = mix(RIPPLES_ON_FRONT, 1, smoothstep(0, 0.003, P.z.negate()));
    return mix(vec3(1), pattern, layer('float', awayFromBack.mul(awayFromFront), 'ripples'));
  }

  private buildCaustics() {
    const geometry = new THREE.PlaneGeometry(1, 1, 200, 84);
    const material = this.createCausticMaterial();
    const mesh: THREE.Mesh & { count?: number } = new THREE.Mesh(geometry, material);
    mesh.count = LEDS.length * RIPPLE_DEPTHS.length * this.xs.length;
    mesh.frustumCulled = false;
    this.scene.add(mesh);
    this.atlas.texture.wrapS = this.atlas.texture.wrapT = THREE.ClampToEdgeWrapping;
  }

  /** Draws one copy of the grid for each emitter, depth and lamp, all added together in the atlas. */
  private createCausticMaterial() {
    const { size, lampZ } = this;
    const material = new THREE.NodeMaterial();
    const list = (values: THREE.Vector4[]): ShaderNode => uniformArray(values, 'vec4');
    const leds = list(LEDS.map(([x, z]) => new THREE.Vector4(x, z, 0, 0)));
    const tints = list(this.ledRGB);
    const lampXs = list(this.xs.map((x) => new THREE.Vector4(x, 0, 0, 0)));
    const depths = list(RIPPLE_DEPTHS.map((depth) => new THREE.Vector4(depth, 0, 0, 0)));
    // place in the tile: of the undisturbed ray, and of the ray bent by the waves
    const flatAt: ShaderNode = varying(vec2(0), 'cP0');
    const bentAt: ShaderNode = varying(vec2(0), 'cP1');
    const tint: ShaderNode = varying(vec3(1), 'cTint');

    material.vertexNode = Fn(() => {
      const led = instanceIndex.mod(LEDS.length);
      const row = instanceIndex.div(LEDS.length).mod(RIPPLE_DEPTHS.length);
      const lamp = instanceIndex.div(LEDS.length * RIPPLE_DEPTHS.length);
      // overscan, so light from outside a tile still lands in it
      const start = uv().mul(1.24).sub(0.12).toVar();
      const q = vec2(start.x.sub(0.5).mul(size.width), start.y.negate().mul(size.depth)).toVar(); // metres
      const depth = depths.element(row).x;
      const lampAt = vec2(lampXs.element(lamp).x, lampZ);
      const water = surface(q).toVar();
      const eta = 1 / WATER_N;
      const flat = vec3(0, 1, 0);
      const normal = vec3(water.y.negate(), 1, water.z.negate()).normalize();
      const rayFrom = (source: ShaderNode) =>
        vec3(q.x.sub(source.x), -LAMP_HEIGHT, q.y.sub(source.y)).normalize();
      /** How far sideways a ray travels on its way down to this depth. */
      const drift = (ray: ShaderNode) => ray.xz.div(ray.y.negate()).mul(depth);
      const moved = drift(refract(rayFrom(lampAt.add(leds.element(led).xy)), normal, eta))
        .sub(drift(refract(rayFrom(lampAt), flat, eta)))
        .div(depth.div(LAMP_APPARENT_HEIGHT).add(1));
      const end = start.add(vec2(moved.x.div(size.width), moved.y.negate().div(size.depth))).toVar();
      flatAt.assign(start);
      bentAt.assign(end);
      tint.assign(tints.element(led).xyz);
      const inAtlas = vec2(
        end.x.add(lamp.toFloat()).div(this.xs.length),
        end.y.add(row.toFloat()).div(RIPPLE_DEPTHS.length),
      );
      return vec4(inAtlas.x.mul(2).sub(1), inAtlas.y.mul(-2).add(1), 0, 1);
    })();
    material.fragmentNode = Fn(() => {
      const gain = pixelArea(flatAt).div(pixelArea(bentAt).max(1e-9)).min(24).toVar();
      Discard(
        bentAt.x.lessThan(0).or(bentAt.x.greaterThan(1)).or(bentAt.y.lessThan(0)).or(bentAt.y.greaterThan(1)),
      );
      return vec4(tint.mul(gain), 1);
    })();
    Object.assign(material, {
      blending: THREE.AdditiveBlending,
      transparent: true,
      side: THREE.DoubleSide,
      forceSinglePass: true,
      depthTest: false,
      depthWrite: false,
    });
    return material;
  }

  /** Once per frame, before the main render: draws the ripple light for time t. */
  update(renderer: THREE.WebGPURenderer, t: number) {
    waterTime.value = t;
    const oldTarget = renderer.getRenderTarget();
    const oldClear = renderer.getClearColor(new THREE.Color());
    const oldAlpha = renderer.getClearAlpha();
    renderer.setRenderTarget(this.atlas);
    renderer.setClearColor(0x000000, 1);
    renderer.render(this.scene, this.camera);
    renderer.setRenderTarget(oldTarget);
    renderer.setClearColor(oldClear, oldAlpha);
    for (const lamp of this.lamps) lamp.shadow.needsUpdate = true;
  }

  /** The ripple light picture itself, for the tour. */
  get atlasTexture() {
    return this.atlas.texture;
  }
}
