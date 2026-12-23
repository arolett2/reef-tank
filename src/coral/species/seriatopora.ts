import { stony } from '../stony';
import type { CoralSpecies } from './species';

/** Thin pink branches with needle tips. */
export const seriatopora: CoralSpecies = {
  name: "Bird's nest coral",
  close: 0.16,
  load: stony('seriatopora', {
    body: [0.36, 0.115, 0.15],
    edge: [0.66, 0.4, 0.38],
    valley: [0.2, 0.06, 0.08],
    tissue: [0.62, 0.2, 0.21],
    glowBody: ['orange', 0.1],
    glowEdge: ['orange', 0.1],
    polyp: { color: [0.27, 0.13, 0.1], open: 0.8, reach: 1.7, thick: 0.2, lift: 0.45 },
    crust: 'rock',
  }),
};
