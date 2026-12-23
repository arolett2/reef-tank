import { mix, smoothstep, vec3 } from 'three/tsl';
import { pigment } from '../../render/living-material';
import type { ShaderNode } from '../../render/tsl';
import type { ReefLights } from '../../render/water';
import { soft, type SkinInputs } from '../soft';
import type { CoralSpecies } from './species';

/** A mat of button polyps that creeps over the rock and closes at night. */
export const zoanthid: CoralSpecies = {
  name: 'Zoanthids',
  close: 0.13,
  load: soft('zoanthid', {
    colours,
    sway: 0.022,
    shutsAtNight: { least: 0.65, varies: 0.35 },
    drape: true,
  }),
};

/** Orange-red disc, dark ring, green skirt of lashes, pale mouth, dull purple-brown stalk. */
function colours(lights: ReefLights, { own, who, r, detail }: SkinInputs) {
  const uneven = r.add(detail.mul(0.24));
  const lash = smoothstep(0.555, 0.615, uneven);
  const ring = smoothstep(0.41, 0.5, uneven).mul(lash.oneMinus());
  const mouth = smoothstep(0.16, 0.08, r);
  const stalk = smoothstep(0.65, 0.35, own.a);
  const disc = mix(vec3(0.62, 0.13, 0.05), vec3(0.58, 0.1, 0.15), smoothstep(0.3, 0.8, who));
  const skirt = mix(vec3(0.05, 0.34, 0.07), vec3(0.09, 0.3, 0.1), who);
  const top = mix(mix(mix(disc, vec3(0.035, 0.012, 0.03), ring), skirt, lash), vec3(0.42, 0.4, 0.1), mouth);
  const color: ShaderNode = mix(
    top,
    mix(
      mix(vec3(0.1, 0.045, 0.075), vec3(0.055, 0.045, 0.03), smoothstep(-0.12, 0.1, detail)),
      vec3(0.13, 0.1, 0.09),
      smoothstep(0.0, 0.06, own.b),
    ),
    stalk,
  );
  const glow: ShaderNode = pigment(lights, 'green')
    .mul(lash.mul(1.1).add(mouth.mul(0.6)))
    .add(pigment(lights, 'orange').mul(lash.oneMinus().mul(ring.oneMinus()).mul(0.9)))
    .mul(stalk.oneMinus());
  const tissue: ShaderNode = color.mul(1.6).min(0.9);
  return { color, glow, tissue };
}
