/** Living tissue: skin, flesh and glowing pigments. Used by the corals and, extended, by the fish. */
import * as THREE from 'three/webgpu';
import {
  If,
  cameraViewMatrix,
  diffuseColor,
  exp,
  float,
  mix,
  normalView,
  normalViewGeometry,
  positionWorld,
  sin,
  uniform,
  vec3,
} from 'three/tsl';
import { InTank } from './glass';
import { PIGMENT } from './reef-light';
import { extra, kit, on, stage, swap, type Layer } from './stage';
import { extendLighting } from './three-private';
import { Fn, type ShaderNode } from './tsl';
import type { ReefLights } from './water';

type Pigment = keyof typeof PIGMENT;
/** Radiant re-emission per unit absorbed, docs/m0/CORAL.md 4.3. */
const EFFICIENCY = 0.05;
/** Artistic: 1 is the physical estimate, 3 is the limit set in CORAL.md (efficiency 0.15). */
const GLOW_GAIN = 3;
/** Share of the arriving light a matt surface sends in any one direction, per unit of its colour. */
const LAMBERT = 1 / Math.PI;

/** What a skin looks like in the tour once its paint is taken off. */
const CLAY = vec3(0.36, 0.345, 0.33);
/** Direction a triangle really faces, in the world: every pixel of one triangle agrees. */
const facet = () => (positionWorld.dFdx() as ShaderNode).cross(positionWorld.dFdy()).normalize();

/**
 * Changes how much light a shadow lets through. three.js always passes the shadow, but its types say that
 * it passes nothing, hence the question mark.
 */
type ShadowFilter = (shadow?: ShaderNode) => ShaderNode;

/** What `LivingMaterial` adds to the stock lighting. Nodes are null where a surface lacks that part. */
interface Tissue {
  glow: ShaderNode;
  flesh: ShaderNode;
  thicknessMM: ShaderNode;
  wrap: ShaderNode;
  scatter: ShaderNode;
  /** Gives light back the red and green that the lamp's screen colour leaves out. */
  fullColour: (light: ShaderNode) => ShaderNode;
}

/**
 * Share of the glow at a point whose skin faces the lamp by the cosine `facing`. Pigment also glows a
 * little beyond the edge of the light, and on the far side of thin parts.
 */
function glowReach(facing: ShaderNode, { wrap, thicknessMM }: Tissue): ShaderNode {
  if (!wrap) return facing.saturate();
  const throughThin = thicknessMM ? (exp(thicknessMM.negate().div(1.0)) as ShaderNode).mul(0.35) : 0;
  return facing.add(wrap).div(wrap.add(1)).saturate().add(throughThin);
}

/** Adds glow and light through the flesh to what each lamp does. */
function addToDirect(model: THREE.LightingModel, tissue: Tissue) {
  const { glow, flesh, thicknessMM, scatter, fullColour } = tissue;
  extendLighting(model, 'direct', (light: any) => {
    const facing = normalView.dot(light.lightDirection).toVar();
    const out = light.reflectedLight.directDiffuse;
    if (glow) out.addAssign(glow.mul(light.lightColor.b).mul(glowReach(facing, tissue)).mul(LAMBERT));
    if (flesh && thicknessMM) {
      // Light arriving on the far side, reddened by the depth of flesh it crossed. The divisor is how far
      // red, green and blue get, in mm.
      const through = exp(
        vec3(thicknessMM)
          .negate()
          .div(vec3(1.5, 1.0, 0.7)),
      );
      const fromBehind = facing.negate().mul(0.75).add(0.4).saturate();
      out.addAssign(
        flesh
          .mul(through)
          .mul(fromBehind)
          .mul(fullColour(light.lightColor))
          .mul(0.55 / Math.PI),
      );
    }
    // Light that has bounced between and through neighbouring fingers arrives from all sides: soft, and
    // coloured by the flesh.
    if (scatter && flesh) out.addAssign(flesh.mul(scatter).mul(fullColour(light.lightColor)).mul(LAMBERT));
  });
}

/** The same for the light that comes from all around. */
function addToIndirect(model: THREE.LightingModel, tissue: Tissue) {
  const { glow, flesh, scatter, fullColour } = tissue;
  extendLighting(model, 'indirectDiffuse', (builder: any) => {
    const { irradiance, reflectedLight } = builder.context;
    if (glow) reflectedLight.indirectDiffuse.addAssign(glow.mul(irradiance.b).mul(LAMBERT));
    if (scatter && flesh)
      reflectedLight.indirectDiffuse.addAssign(
        flesh.mul(scatter).mul(2).mul(fullColour(irradiance)).mul(LAMBERT),
      );
  });
}

/**
 * Living tissue: diffuse skin, light carried through thin parts, and pigments that turn the lamp's blue
 * into their own colour. Glow uses the light that really arrives (shadow, ripples, falloff), so it is
 * never painted-on brightness.
 */
export class LivingMaterial extends InTank(THREE.MeshPhysicalNodeMaterial) {
  static override get type() {
    return 'LivingMaterial';
  }
  /** Tells the tour that this is something alive. */
  readonly isLiving = true;
  /** Colour given off per unit of blue light that arrives. */
  glowNode: ShaderNode = null;
  /** The tour's switch for `glowNode`. */
  glowLayer: Layer = 'glow';
  /** Colour of the flesh, for light that passes through it. */
  tissueNode: ShaderNode = null;
  /** Thickness of the flesh in millimetres. */
  thicknessMM: ShaderNode = null;
  /**
   * How far the glow reaches round to the side that faces away from the lamp. Null if `glowNode` stands
   * for light that is thrown back, not given off: it then falls exactly where the lamp's own light does.
   */
  wrapNode: ShaderNode = float(0.35);
  /** Strength of light that has wandered between neighbouring parts and arrives from all sides. */
  scatterNode: ShaderNode = null;
  /** Red and green of the lamp that its screen colour leaves out, per unit of blue (see resolveMix). */
  spillNode: ShaderNode = null;
  /**
   * For the behind-the-scenes view: `hintNode` shows the numbers a skin is coloured from; `bumpy` says
   * the normal comes from a picture and can be left out.
   */
  hintNode: ShaderNode = null;
  bumpy = false;
  private ownShadow: ShadowFilter | null = null;
  override get receivedShadowNode() {
    const own = this.ownShadow;
    return kit.in
      ? (shadow: ShaderNode) => (own ? own(shadow) : shadow).sub(1).mul(on('shadow')).add(1)
      : own;
  }
  override set receivedShadowNode(filter: ShadowFilter | null) {
    this.ownShadow = filter;
  }
  override setupDiffuseColor(builder: any) {
    super.setupDiffuseColor(builder);
    if (!kit.in) return;
    const colour = (diffuseColor as ShaderNode).rgb;
    If(stage.paint.lessThan(1).or(stage.hint.greaterThan(0)), () => {
      colour.assign(mix(mix(CLAY, colour, on('paint')), this.hintNode ?? CLAY.mul(0.25), extra('hint')));
    });
    If(stage.facets.greaterThan(0), () => {
      // each triangle a little lighter or darker, by an arbitrary function of its direction
      colour.mulAssign(
        mix(
          float(1),
          sin(facet().dot(vec3(31, 47, 59)))
            .mul(0.3)
            .add(1),
          extra('facets'),
        ),
      );
    });
  }
  override setupNormal() {
    const full: ShaderNode = super.setupNormal();
    const bumpy = this.bumpy;
    if (!kit.in) return full;
    return Fn(() => {
      const normal = full.toVar();
      if (bumpy)
        If(stage.bump.lessThan(1), () => {
          normal.assign((mix(normalViewGeometry, normal, on('bump')) as ShaderNode).normalize());
        });
      If(stage.facets.greaterThan(0), () => {
        const flat = (cameraViewMatrix as ShaderNode).transformDirection(facet());
        normal.assign(
          (
            mix(normal, flat.mul(flat.dot(normalViewGeometry).sign()), extra('facets')) as ShaderNode
          ).normalize(),
        );
      });
      return normal;
    })();
  }
  override setupLightingModel() {
    const model = super.setupLightingModel();
    const glow = this.glowNode;
    const flesh = this.tissueNode;
    const spill = this.spillNode;
    const tissue: Tissue = {
      glow: glow && kit.in ? glow.mul(on(this.glowLayer)) : glow,
      flesh: flesh && kit.in ? flesh.mul(on('flesh')) : flesh,
      thicknessMM: this.thicknessMM,
      wrap: this.wrapNode,
      scatter: this.scatterNode,
      fullColour: (light: ShaderNode) => (spill ? light.add(spill.mul(light.b)) : light),
    };
    addToDirect(model, tissue);
    addToIndirect(model, tissue);
    return model;
  }
}

/**
 * Pigment colour as a uniform that follows the lamp mix: emission per unit of the lamp's blue, the one
 * channel every setting has.
 */
export function pigment(lights: ReefLights, name: Pigment, strength = 1) {
  const colour = uniform(new THREE.Vector3());
  const { em, ex } = PIGMENT[name];
  const update = () => {
    const { band } = lights;
    const absorbed = ex[0] * band.x + ex[1] * band.y + ex[2] * band.z + ex[3] * band.w;
    const gain =
      (absorbed * EFFICIENCY * GLOW_GAIN * lights.glow * strength) / Math.max(lights.rgb.value.b, 1e-3);
    colour.value.set(em[0] * gain, em[1] * gain, em[2] * gain);
  };
  update();
  lights.onMix.push(update);
  return colour as ShaderNode;
}

/**
 * Lets light into thin tissue instead of having the near skin shadow the far skin: shadows are looked up
 * one tissue thickness higher.
 */
const shadowInside = (thicknessMM: ShaderNode) => positionWorld.add(vec3(0, 1, 0).mul(thicknessMM.mul(1e-3)));

/** Makes a coral skin. See `LivingMaterial` for the parts that share a name. */
export function living(options: {
  color: ShaderNode;
  glow?: ShaderNode;
  tissue?: ShaderNode;
  thicknessMM?: ShaderNode;
  normal?: ShaderNode;
  roughness?: ShaderNode;
  ao?: ShaderNode;
  wrap?: number;
  scatter?: ShaderNode;
  /** Thickness to use for shadows only, where it differs from `thicknessMM`. */
  softShadowMM?: ShaderNode;
  /** Colour of the light that still arrives in full shadow. */
  seep?: ShaderNode;
  hint?: ShaderNode;
}) {
  const material = new LivingMaterial();
  material.colorNode = options.color;
  material.glowNode = options.glow ?? null;
  material.tissueNode = options.tissue ?? null;
  material.thicknessMM = options.thicknessMM ?? null;
  material.scatterNode = options.scatter ?? null;
  if (options.wrap !== undefined) material.wrapNode = float(options.wrap);
  if (options.normal) {
    material.normalNode = options.normal;
    material.bumpy = true;
  }
  if (options.ao) material.aoNode = swap('float', options.ao, mix(float(1), options.ao, on('shade')));
  material.hintNode = options.hint ?? null;
  material.roughnessNode = options.roughness ?? float(0.5);
  material.metalness = 0;
  // Wet skin against water, not air: anything shinier looks like plastic.
  material.ior = 1.13;
  if (options.thicknessMM)
    material.receivedShadowPositionNode = shadowInside(options.softShadowMM ?? options.thicknessMM);
  // Flesh in the way dims and warms the light instead of blocking it.
  if (options.seep)
    material.receivedShadowNode = (shadow: ShaderNode) => mix(options.seep, vec3(1), vec3(shadow));
  return material;
}
