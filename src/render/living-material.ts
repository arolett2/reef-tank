import * as THREE from 'three/webgpu';
import {
  Fn,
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
import { extra, kit, on, stage, swap } from './stage';
import type { ReefLights } from './water';

type Pigment = keyof typeof PIGMENT;
const EFFICIENCY = 0.05; // radiant re-emission per unit absorbed, docs/m0/CORAL.md 4.3
export const GLOW_GAIN = 3; // artistic: 1 is the physical estimate, 3 is the limit set in CORAL.md (efficiency 0.15)

const CLAY = vec3(0.36, 0.345, 0.33);
/** Direction a triangle really faces, in the world: every pixel of one triangle agrees. */
const facet = () => (positionWorld.dFdx() as any).cross(positionWorld.dFdy()).normalize();

/** Living tissue: diffuse skin, light carried through thin parts, and pigments that turn the lamp's blue into their own colour.
 *  Glow uses the light that really arrives (shadow, ripples, falloff), so it is never painted-on brightness. */
export class LivingMaterial extends (InTank(THREE.MeshPhysicalNodeMaterial) as any) {
  static get type() {
    return 'LivingMaterial';
  }
  glowNode: any = null;
  tissueNode: any = null;
  thicknessMM: any = null;
  wrapNode: any = float(0.35);
  scatterNode: any = null;
  /** Red and green of the lamp that its screen colour leaves out, per unit of blue (see resolveMix). */
  spillNode: any = null;
  /** For the behind-the-scenes view: `hintNode` shows the numbers a skin is coloured from; `bumpy` says the normal comes from a picture and can be left out. */
  hintNode: any = null;
  bumpy = false;
  _shadow: any = null;
  get receivedShadowNode() {
    const f = this._shadow;
    return kit.in ? (shadow: any) => (f ? f(shadow) : shadow).sub(1).mul(on('shadow')).add(1) : f;
  }
  set receivedShadowNode(f: any) {
    this._shadow = f;
  }
  setupDiffuseColor(builder: any) {
    super.setupDiffuseColor(builder);
    if (!kit.in) return;
    const c = (diffuseColor as any).rgb;
    If(stage.paint.lessThan(1).or(stage.hint.greaterThan(0)), () => {
      c.assign(mix(mix(CLAY, c, on('paint')), this.hintNode ?? CLAY.mul(0.25), extra('hint')));
    });
    If(stage.facets.greaterThan(0), () => {
      c.mulAssign(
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
  setupNormal(builder: any) {
    const full = super.setupNormal(builder),
      bumpy = this.bumpy;
    if (!kit.in) return full;
    return (Fn as any)(() => {
      const n = (full as any).toVar();
      if (bumpy)
        If(stage.bump.lessThan(1), () => {
          n.assign((mix(normalViewGeometry, n, on('bump')) as any).normalize());
        });
      If(stage.facets.greaterThan(0), () => {
        const flat = (cameraViewMatrix as any).transformDirection(facet());
        n.assign((mix(n, flat.mul(flat.dot(normalViewGeometry).sign()), extra('facets')) as any).normalize());
      });
      return n;
    })();
  }
  setupLightingModel(builder: any) {
    const model = super.setupLightingModel(builder),
      glow = this.glowNode,
      tissue = this.tissueNode,
      mm = this.thicknessMM,
      w = this.wrapNode,
      scatter = this.scatterNode,
      spill = this.spillNode,
      full = (c: any) => (spill ? c.add(spill.mul(c.b)) : c);
    const direct = model.direct,
      indirect = model.indirectDiffuse,
      G = glow && kit.in ? glow.mul(on(spill ? 'paint' : 'glow')) : glow,
      F = tissue && kit.in ? tissue.mul(on('flesh')) : tissue; // a fish's `glow` is lamp colour, not pigment
    model.direct = function (d: any, b: any) {
      const nl = normalView.dot(d.lightDirection).toVar(),
        out = d.reflectedLight.directDiffuse;
      if (glow)
        out.addAssign(
          G.mul(d.lightColor.b)
            .mul(
              nl
                .add(w)
                .div(w.add(1))
                .saturate()
                .add(mm ? (exp(mm.negate().div(1.0)) as any).mul(0.35) : 0),
            )
            .mul(1 / Math.PI),
        );
      if (tissue && mm) {
        // light arriving on the far side, reddened by the depth of flesh it crossed
        const through = exp(
            vec3(mm)
              .negate()
              .div(vec3(1.5, 1.0, 0.7)),
          ),
          back = nl.negate().mul(0.75).add(0.4).saturate();
        out.addAssign(
          F.mul(through)
            .mul(back)
            .mul(full(d.lightColor))
            .mul(0.55 / Math.PI),
        );
      }
      // Light that has bounced between and through neighbouring fingers arrives from all sides: soft, and coloured by the flesh.
      if (scatter && tissue)
        out.addAssign(
          F.mul(scatter)
            .mul(full(d.lightColor))
            .mul(1 / Math.PI),
        );
      direct.call(this, d, b);
    };
    model.indirectDiffuse = function (b: any) {
      const { irradiance, reflectedLight } = b.context;
      if (glow) reflectedLight.indirectDiffuse.addAssign(G.mul(irradiance.b).mul(1 / Math.PI));
      if (scatter && tissue)
        reflectedLight.indirectDiffuse.addAssign(
          F.mul(scatter)
            .mul(2)
            .mul(full(irradiance))
            .mul(1 / Math.PI),
        );
      indirect.call(this, b);
    };
    return model;
  }
}

/** Pigment colour as a uniform that follows the lamp mix: emission per unit of the lamp's blue, the one channel every setting has. */
export function pigment(lights: ReefLights, name: Pigment, strength = 1) {
  const u = uniform(new THREE.Vector3()),
    p = PIGMENT[name];
  const set = () => {
    const b = lights.band,
      k =
        ((p.ex[0] * b.x + p.ex[1] * b.y + p.ex[2] * b.z + p.ex[3] * b.w) *
          EFFICIENCY *
          GLOW_GAIN *
          lights.glow *
          strength) /
        Math.max(lights.rgb.value.b, 1e-3);
    u.value.set(p.em[0] * k, p.em[1] * k, p.em[2] * k);
  };
  set();
  lights.onMix.push(set);
  return u as any;
}

/** Lets light into thin tissue instead of having the near skin shadow the far skin. */
export const shadowInside = (mm: any) => positionWorld.add(vec3(0, 1, 0).mul(mm.mul(1e-3)));

export function living(o: {
  color: any;
  glow?: any;
  tissue?: any;
  thicknessMM?: any;
  normal?: any;
  roughness?: any;
  ao?: any;
  wrap?: number;
  scatter?: any;
  softShadowMM?: any;
  seep?: any;
  hint?: any;
}) {
  const m: any = new (LivingMaterial as any)();
  m.colorNode = o.color;
  m.glowNode = o.glow ?? null;
  m.tissueNode = o.tissue ?? null;
  m.thicknessMM = o.thicknessMM ?? null;
  m.scatterNode = o.scatter ?? null;
  if (o.wrap !== undefined) m.wrapNode = float(o.wrap);
  if (o.normal) {
    m.normalNode = o.normal;
    m.bumpy = true;
  }
  if (o.ao) m.aoNode = swap('float', o.ao, mix(float(1), o.ao, on('shade')));
  m.hintNode = o.hint ?? null;
  m.roughnessNode = o.roughness ?? float(0.5);
  m.metalness = 0;
  m.ior = 1.13; // wet skin against water, not air: anything shinier looks like plastic
  if (o.thicknessMM) m.receivedShadowPositionNode = shadowInside(o.softShadowMM ?? o.thicknessMM);
  // Flesh in the way dims and warms the light instead of blocking it: `seep` is what still arrives in full shadow.
  if (o.seep) m.receivedShadowNode = (shadow: any) => mix(o.seep, vec3(1), vec3(shadow));
  return m as THREE.MeshPhysicalNodeMaterial;
}
