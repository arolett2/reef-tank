// The veil of water between the glass and what you look at.
import {
  cameraPosition,
  exp,
  float,
  length,
  mix,
  output,
  positionWorld,
  smoothstep,
  varying,
  vec3,
  vec4,
} from 'three/tsl';
import { apparentWorld } from '../render/glass';
import { layer } from '../render/stage';
import type { ShaderNode } from '../render/tsl';
import type { TankContext } from './part';

/**
 * Goes over everything in the water: red fades first with the way the light has come, and fine particles
 * add a faint blue.
 */
export function waterVeil({ size, lights }: TankContext) {
  const seen: ShaderNode = varying(apparentWorld(positionWorld, cameraPosition), 'vSeen');
  // How far along the line of sight the front pane (z = 0) lies, and the point where it is crossed.
  const share = cameraPosition.z.div(cameraPosition.z.sub(seen.z).max(1e-3));
  const entry = mix(cameraPosition, seen, share);
  const path = layer('float', length(positionWorld.sub(entry)), 'haze').toVar();
  const lampPath = layer('float', float(size.water).sub(positionWorld.y).max(0), 'haze');
  // Absorption of red, green and blue per metre.
  const keep = exp(vec3(0.264, 0.05, 0.01).negate().mul(path.add(lampPath)));
  const veil = exp(path.mul(-0.1)).oneMinus();
  const glow = lights.glowRGB
    .mul(vec3(0.045, 0.085, 0.12))
    .mul(smoothstep(0, size.water, positionWorld.y).mul(0.6).add(0.4));
  return vec4(output.rgb.mul(keep).mul(veil.oneMinus()).add(glow.mul(veil)), output.a);
}
