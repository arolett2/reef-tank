// The fragment stage of the fish: the colour of the skin, the shine of the platelets under it, and
// the clear dome over the eye.
import * as THREE from 'three/webgpu';
import {
  cameraPosition,
  float,
  floor,
  fract,
  frontFacing,
  hash,
  mix,
  normalMap,
  normalView,
  normalWorldGeometry,
  normalize,
  positionViewDirection,
  positionWorld,
  screenCoordinate,
  smoothstep,
  texture,
  uniform,
  uv,
  vec2,
  vec3,
} from 'three/tsl';
import { InTank } from '../../render/glass';
import { LivingMaterial } from '../../render/living-material';
import { layer } from '../../render/stage';
import { extendLighting } from '../../render/three-private';
import { select, type ShaderNode } from '../../render/tsl';
import type { ReefLights } from '../../render/water';
import type { Look } from '../species/species';
import type { Maps } from './model';
import { readLook } from './pose-rows';
import type { Passed } from './swim';

// ---- the shine

/** Tiny mirrors under the skin: colours, strength and lean of their shine. */
interface Platelets {
  /** Colour facing the eye, and tilted away from it. */
  front: ShaderNode;
  tilted: ShaderNode;
  strength: ShaderNode;
  /** Roughness of the narrower of the two lobes. */
  rough: ShaderNode;
  /** Moves the change from one colour to the other. */
  shift: ShaderNode;
  /** Added to the normal, so that patches differ. */
  tilt: ShaderNode;
  /** How brightly this patch answers the light from all around. */
  sparkle: ShaderNode;
}

/**
 * Living skin plus the shine of the platelets under it: a coloured lobe, not a wet gloss (skin in
 * water hardly reflects).
 */
class FishMaterial extends LivingMaterial {
  static override get type() {
    return 'FishMaterial';
  }
  platelets: Platelets | null = null;
  override setupLightingModel() {
    const model = super.setupLightingModel();
    if (this.platelets) {
      shineInLamps(model, this.platelets);
      shineFromAround(model, this.platelets);
    }
    return model;
  }
}

/** Colour of the shine, by the cosine of the angle between the platelets and the eye. */
const hueAt = (cosine: ShaderNode, { front, tilted, shift }: Platelets): ShaderNode =>
  mix(front, tilted, smoothstep(0.02, 0.32, float(1).sub(cosine).add(shift)));

/** Adds the shine to what each lamp does. */
function shineInLamps(model: THREE.LightingModel, platelets: Platelets) {
  const { tilt, strength, rough } = platelets;
  extendLighting(model, 'direct', (light: any) => {
    const normal = normalize(normalView.add(tilt)).toVar();
    const view = positionViewDirection;
    const halfway: ShaderNode = normalize(light.lightDirection.add(view)).toVar();
    const normalDotLight = normal.dot(light.lightDirection).clamp().toVar();
    const normalDotView = normal.dot(view).abs().add(0.05).toVar();
    const normalDotHalf = normal.dot(halfway).clamp().toVar();
    /** GGX highlight with a cheap stand-in for its shadowing term. */
    const lobe = (roughness: ShaderNode) => {
      const alpha = roughness.mul(roughness);
      const alpha2 = alpha.mul(alpha);
      const spread = normalDotHalf.mul(normalDotHalf).mul(alpha2.sub(1)).add(1);
      return alpha2
        .div(spread.mul(spread).mul(Math.PI))
        .mul(float(0.5).div(normalDotLight.add(normalDotView)));
    };
    const lobes = lobe(rough)
      .mul(0.5)
      .add(lobe(rough.add(0.35)).mul(0.9));
    light.reflectedLight.directSpecular.addAssign(
      hueAt(halfway.dot(view).clamp(), platelets)
        .mul(strength)
        .mul(lobes)
        .mul(normalDotLight)
        .mul(light.lightColor),
    );
  });
}

/** The same for the light that comes from all around. */
function shineFromAround(model: THREE.LightingModel, platelets: Platelets) {
  const { tilt, tilted, strength, sparkle } = platelets;
  extendLighting(model, 'indirectDiffuse', (builder: any) => {
    const { irradiance, reflectedLight } = builder.context;
    const normal = normalize(normalView.add(tilt));
    const normalDotView = normal.dot(positionViewDirection).abs();
    const hue = mix(
      tilted.mul(0.8).add(0.06),
      hueAt(normalDotView, platelets),
      smoothstep(0.05, 0.5, normalDotView),
    );
    reflectedLight.indirectSpecular.addAssign(
      hue
        .mul(strength)
        .mul(irradiance)
        .mul(1 / Math.PI)
        .mul(sparkle),
    );
  });
}

// ---- the skin

/** What a species' skin is made from. */
interface SkinSource {
  look: Look;
  maps: Maps;
  lights: ReefLights;
  /** The rows of all fish in the draw; see pose-rows.ts. */
  rows: ShaderNode;
  passed: Passed;
}

/** One point of the skin, seen from the fragment stage. Shares run from 0 to 1. */
interface SkinPoint {
  /** Where on the fish; see Passed. */
  at: ShaderNode;
  /** 1 on the fins. */
  fin: ShaderNode;
  /** 1 on the eye. */
  eye: ShaderNode;
  /** Share of the light that a fin lets through, 0 on the body. */
  clear: ShaderNode;
  /** 0 within 30 cm of the lens, 1 beyond 50 cm. */
  far: ShaderNode;
  /** The row that sets this fish apart: x tint, z shift of the shine, w night. */
  own: ShaderNode;
  /** Two random numbers; see patches(). */
  random: [ShaderNode, ShaderNode];
}

/** The skin of one species, from picture to light. */
export function skinMaterial({ look, maps, lights, rows, passed }: SkinSource) {
  const point = skinPoint(look, rows, passed);
  const { fin, eye, clear, far } = point;
  const paint = skinColour(look, maps, point);
  const flesh = look.fleshTint ? paint.mul(vec3(...look.fleshTint)) : paint;
  const shadeAndRoughness: ShaderNode = texture(maps.shadeAndRoughness, uv());

  const material = new FishMaterial();
  material.side = THREE.DoubleSide;
  material.colorNode = paint;
  // Skin throws back the red and green that the lamp's screen colour leaves out. They must land where the
  // rest of the lamp's light does, or a yellow fish turns green wherever only they reach.
  material.glowNode = paint.mul(lights.lost);
  material.glowLayer = 'paint';
  material.wrapNode = null;
  material.spillNode = lights.lost;
  material.metalness = 0;
  material.iorNode = mix(float(1.05), float(1.22), eye);
  material.roughnessNode = mix(shadeAndRoughness.y, 0.09, eye);
  material.aoNode = shadeAndRoughness.x;
  material.tissueNode = flesh.mul(mix(float(1), clear.mul(1.9), fin));
  // light wandering inside the flesh lifts the shaded side
  material.scatterNode = fin.oneMinus().mul(eye.oneMinus()).mul(look.fill);
  material.thicknessMM = mix(float(9), float(0.12), fin);
  material.normalNode = normalMap(texture(maps.normal, uv()), vec2(look.normalStrength));
  material.bumpy = true;
  material.platelets = plateletsOf(look, point);
  softenShadows(material, look.flankLight);
  // Clear fins have holes only near the lens; from afar skinColour() darkens them instead.
  if (look.clearness) material.maskNode = seeThrough(clear.mul(look.clearness).mul(far.oneMinus()));
  return material;
}

function skinPoint(look: Look, rows: ShaderNode, { who, at, part }: Passed): SkinPoint {
  const isFin = smoothstep(0.35, 0.65, part.x);
  // flesh runs out along the rays: the light changes gradually, not at the seam
  const fin: ShaderNode = isFin.mul(smoothstep(0.0, 0.35, part.y));
  const own = readLook(rows, who);
  return {
    at,
    fin,
    eye: smoothstep(0.97, 0.99, part.z).mul(float(1).sub(isFin)),
    clear: part.w.mul(look.translucency).mul(fin),
    far: smoothstep(0.3, 0.5, positionWorld.sub(cameraPosition).length()),
    own,
    random: patches(at, own.x, look.scalePitch),
  };
}

/**
 * Two random numbers, 0 to 1, that differ a little from scale to scale, by side and by fish. They
 * run smoothly across the scales: hard-edged cells would show as squares wherever they miss the
 * scales of the picture.
 */
function patches(at: ShaderNode, tint: ShaderNode, scalePitch: number): [ShaderNode, ShaderNode] {
  const scales = vec2(at.x.mul(1 / scalePitch), at.y.mul(1 / scalePitch));
  const seed = at.w.sign().mul(1301).add(tint.mul(97));
  const patchy = (salt: number): ShaderNode => {
    const place = scales.mul(0.7);
    const cell = floor(place);
    const inCell = fract(place);
    const share = inCell.mul(inCell).mul(float(3).sub(inCell.mul(2)));
    const corner = (x: number, y: number) =>
      hash(cell.x.add(x).add(cell.y.add(y).mul(57)).add(seed).add(salt));
    return mix(mix(corner(0, 0), corner(1, 0), share.x), mix(corner(0, 1), corner(1, 1), share.x), share.y);
  };
  return [patchy(0), patchy(7001)];
}

/** The picture, varied from fish to fish and patch to patch, then changed as the species asks. */
function skinColour(look: Look, maps: Maps, point: SkinPoint): ShaderNode {
  const { at, fin, eye, clear, far, own } = point;
  const [random] = point.random;
  const picture = texture(maps.colour, uv()).rgb;
  const vary = own.x.mul(0.05).add(random.sub(0.5).mul(0.05).mul(fin.oneMinus())).add(1);
  const base: ShaderNode = picture.mul(mix(vary, 1, eye));
  const night = own.w;
  const outside: ShaderNode = look.skin
    ? look.skin({ base, picture, at, fin, eye, night, random })
    : base.mul(night.mul(-0.25).add(1)); // a little darker at night
  // the inside of the body only shows through the open mouth, and no light gets in there
  const paint: ShaderNode = select(frontFacing, outside, outside.mul(fin));
  if (!look.clearness) return paint;
  // from afar a clear fin darkens towards the water behind it
  return paint.mul(clear.mul(look.clearness).mul(far).mul(0.55).oneMinus());
}

function plateletsOf({ sheen, plateletTilt }: Look, { fin, eye, own, random }: SkinPoint): Platelets {
  const [random1, random2] = random;
  return {
    front: colourNode(sheen.facing),
    tilted: colourNode(sheen.tilted),
    strength: layer('float', float(sheen.strength), 'paint')
      .mul(mix(1, 0.35, fin))
      .mul(eye.oneMinus()),
    rough: float(sheen.roughness),
    shift: own.z.mul(0.12).add(random2.sub(0.5).mul(0.14)),
    tilt: vec3(random1.sub(0.5), random2.sub(0.5), 0)
      .mul(2 * plateletTilt)
      .mul(fin.oneMinus()),
    sparkle: random1.mul(0.5).add(0.75),
  };
}

const colourNode = (hex: string): ShaderNode => vec3(...new THREE.Color(hex).toArray());

/** Keeps the fish's shadow on itself from drawing hard lines. */
function softenShadows(material: FishMaterial, flankLight: number) {
  // The body shadows itself in ribs where the lamp grazes it; asking for shadow a little nearer the
  // lamp clears them, and flesh lets that much light in anyway.
  material.receivedShadowPositionNode = positionWorld
    .add(normalWorldGeometry.mul(0.0012))
    .add(vec3(0, 0.0022, 0));
  // Where the flank turns away from the lamp the light fades by angle alone; the shadow map would
  // cut it off along a hard line.
  material.receivedShadowNode = (shadow: ShaderNode) =>
    mix(float(flankLight), shadow, smoothstep(0.02, 0.6, normalWorldGeometry.y.abs()));
}

// ---- clear fins

const GRAIN_FRAMES = 64;
/** Frame counter that moves the grain of clear fins. */
const grainFrame = uniform(0);

/** Moves the grain of clear fins on; call it once in every frame. */
export function moveGrain() {
  grainFrame.value = (grainFrame.value + 1) % GRAIN_FRAMES;
}

/**
 * Leaves out this share of the pixels, others in every frame, so the background comes through;
 * temporal anti-aliasing turns that into real transparency. Over a bright, moving background the
 * averaging fails and grain shows, so use it sparingly. The pattern is interleaved gradient noise.
 */
function seeThrough(share: ShaderNode): ShaderNode {
  const shifted = screenCoordinate.xy.add(grainFrame.mod(GRAIN_FRAMES).mul(5.588238));
  const grain = fract(fract(shifted.x.mul(0.06711056).add(shifted.y.mul(0.00583715))).mul(52.9829189));
  return grain.greaterThanEqual(share);
}

// ---- the eye

/** Clear dome over the eye: only the lamp's glint, added on top. */
export function corneaMaterial() {
  const material = new (InTank(THREE.MeshPhysicalNodeMaterial))({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    roughness: 0.1,
  });
  material.fog = false;
  material.colorNode = vec3(0);
  material.ior = 1.22;
  return material;
}
