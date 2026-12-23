import { stony } from '../stony';
import type { CoralSpecies } from './species';

/** Short purple branches with pale tips. */
export const secale: CoralSpecies = {
  name: 'Purple Acropora',
  close: 0.16,
  load: stony('secale', {
    body: [0.19, 0.075, 0.2],
    edge: [0.46, 0.27, 0.48],
    valley: [0.1, 0.04, 0.1],
    tissue: [0.4, 0.17, 0.36],
    glowBody: ['red', 0.1],
    glowEdge: ['cyan', 0.25],
    cups: true,
    polyp: { color: [0.5, 0.42, 0.34], glow: ['green', 0.5] },
  }),
};
