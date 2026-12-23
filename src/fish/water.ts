// The moving water, as the fish feel it.
import type { V3 } from './vec';

/** Water velocity in m/s: the water of src/life-flow.ts on the CPU. Keep the two in step. */
export function water(p: V3, t: number): V3 {
  const x = p[0] * 38;
  const y = p[1] * 31;
  const z = p[2] * 43;
  const { sin } = Math;
  const swell = sin(t * 2.1 + p[0] * 5) * 0.055 + sin(t * 1.27 + p[2] * 4 + 1.3) * 0.035;
  const a = sin(x + t * 1.9 + sin(z + t * 0.8) * 1.4);
  const b = sin(z - t * 1.5 + sin(y + t * 1.1) * 1.3);
  const c = sin(y + x * 0.6 - t * 2.3);
  return [0.03 + swell + a * 0.022, c * 0.014, swell * 0.35 + b * 0.024];
}
