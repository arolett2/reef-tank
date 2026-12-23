import { stony } from '../stony';
import type { CoralSpecies } from './species';

/** Grows as a flat table, close under the lamps. */
export const hyacinthus: CoralSpecies = {
  name: 'Table Acropora',
  close: 0.16,
  load: stony('hyacinthus', {
    body: [0.075, 0.115, 0.045],
    edge: [0.195, 0.11, 0.46],
    valley: [0.045, 0.055, 0.02],
    tissue: [0.2, 0.3, 0.09],
    glowBody: ['green', 0.22],
    glowEdge: ['cyan', 0.18],
    cups: true,
    polyp: { color: [0.36, 0.46, 0.2], glow: ['green', 0.9], reach: 1.5, open: 0.75 },
  }),
};
