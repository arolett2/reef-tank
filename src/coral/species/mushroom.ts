import { float, mix, smoothstep, vec3 } from 'three/tsl';
import { pigment } from '../../render/living-material';
import type { ShaderNode } from '../../render/tsl';
import type { ReefLights } from '../../render/water';
import { soft, type SkinInputs } from '../soft';
import type { CoralSpecies } from './species';

/** Broad soft discs that lift and settle in the current. */
export const mushroom: CoralSpecies = {
  name: 'Mushroom corals',
  close: 0.13,
  load: soft('mushroom', {
    colours,
    sway: 0.045,
    shutsAtNight: { least: 0.25 },
  }),
};

/**
 * Dark velvet disc, paler ribs from the mouth, scattered blisters, a thin bright rim. Each disc
 * has its own hue.
 */
function colours(lights: ReefLights, { who, r, detail }: SkinInputs) {
  const vein = smoothstep(0.02, 0.22, detail);
  const rim = smoothstep(0.9, 0.99, r);
  const mouth = smoothstep(0.14, 0.05, r);
  const bump = smoothstep(0.24, 0.4, detail);
  let color: ShaderNode = mix(
    mix(vec3(0.02, 0.055, 0.11), vec3(0.055, 0.03, 0.115), smoothstep(0.35, 0.75, who)),
    vec3(0.03, 0.095, 0.075),
    smoothstep(0.8, 0.95, who),
  );
  color = mix(color, vec3(0.1, 0.24, 0.3), vein.mul(0.55).add(bump.mul(0.35)).min(1));
  color = mix(color.mul(mix(float(0.75), float(1.15), r)), vec3(0.22, 0.17, 0.3), rim.mul(0.6));
  color = mix(color, vec3(0.16, 0.24, 0.2), mouth);
  const glow: ShaderNode = pigment(lights, 'cyan')
    .mul(vein.mul(0.22).add(bump.mul(0.25)).add(0.03))
    .add(pigment(lights, 'green').mul(mouth.mul(0.4).add(rim.mul(0.15))));
  const tissue: ShaderNode = color.mul(1.5);
  return { color, glow, tissue };
}
