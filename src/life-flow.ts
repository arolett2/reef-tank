// The moving water that corals and fish feel, as shader code.
import type { Node } from 'three/webgpu';
import { Fn, float, sin, uniform, vec3 } from 'three/tsl';

/** One clock (seconds) and one overall strength for everything that moves with the water. */
export const flow = { time: uniform(0), strength: uniform(1) };

/**
 * Water velocity in m/s at a point in metres: a steady drift, a slow swell, and moving patches
 * about 10 cm across, so neighbours move alike but not in step.
 */
export const waterVelocity = Fn(([p, t]: [Node<'vec3'>, Node<'float'>]) => {
  const x = p.x.mul(38);
  const y = p.y.mul(31);
  const z = p.z.mul(43);
  const swell = sin(t.mul(2.1).add(p.x.mul(5)))
    .mul(0.055)
    .add(sin(t.mul(1.27).add(p.z.mul(4)).add(1.3)).mul(0.035));
  const patchX = sin(x.add(t.mul(1.9)).add(sin(z.add(t.mul(0.8))).mul(1.4)));
  const patchZ = sin(z.sub(t.mul(1.5)).add(sin(y.add(t.mul(1.1))).mul(1.3)));
  const patchY = sin(y.add(x.mul(0.6)).sub(t.mul(2.3)));
  return vec3(
    float(0.03).add(swell).add(patchX.mul(0.022)),
    patchY.mul(0.014),
    swell.mul(0.35).add(patchZ.mul(0.024)),
  ).mul(flow.strength);
});
