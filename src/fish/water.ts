// The moving water, as the fish feel it.
import type { Vec3 } from '../tank';

/** Speed of the steady drift along the tank, in m/s. */
export const DRIFT = 0.03;

/**
 * Water velocity in m/s: the water of src/life-flow.ts on the CPU. Keep the two in step;
 * tests/water.test.ts compares them. `current` is the way of the steady drift: 1 to the right, -1 to the left.
 */
export function water(place: Vec3, time: number, current: number): Vec3 {
  const x = place[0] * 38;
  const y = place[1] * 31;
  const z = place[2] * 43;
  const { sin } = Math;
  const swell = sin(time * 2.1 + place[0] * 5) * 0.055 + sin(time * 1.27 + place[2] * 4 + 1.3) * 0.035;
  const a = sin(x + time * 1.9 + sin(z + time * 0.8) * 1.4);
  const b = sin(z - time * 1.5 + sin(y + time * 1.1) * 1.3);
  const c = sin(y + x * 0.6 - time * 2.3);
  return [DRIFT * current + swell + a * 0.022, c * 0.014, swell * 0.35 + b * 0.024];
}
