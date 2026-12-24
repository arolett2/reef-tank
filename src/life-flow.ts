// What the living things in the tank feel, for the shaders: the moving water and the night.
import type { Node } from 'three/webgpu';
import { Fn, sin, uniform, vec3 } from 'three/tsl';

/**
 * One clock (seconds) and one overall strength for everything that moves with the water.
 * `previousTime` is the clock of the frame before: shaders work out from it where a point was then,
 * which tells the edge smoothing how it moved.
 */
export const flow = {
  time: uniform(0),
  previousTime: uniform(0),
  strength: uniform(1),
  /** Which way the steady drift goes along the tank: 1 to the right, -1 to the left. */
  current: uniform(1),
};

/**
 * Sets the water's clock for the next picture. Call it once for every frame, also while time stands
 * still: then both times are the same, and nothing seems to move.
 */
export function moveFlowTo(time: number) {
  flow.previousTime.value = flow.time.value;
  flow.time.value = time;
}

/** 0 by day, 1 at night: stony polyps open wide, soft corals draw in. */
export const night = uniform(0);

/**
 * Water velocity in m/s at a point in metres: a steady drift, a slow swell, and moving patches
 * about 10 cm across, so neighbours move alike but not in step. The fish feel the same water from
 * src/fish/water.ts; tests/water.test.ts compares the two.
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
    flow.current.mul(0.03).add(swell).add(patchX.mul(0.022)),
    patchY.mul(0.014),
    swell.mul(0.35).add(patchZ.mul(0.024)),
  ).mul(flow.strength);
});
