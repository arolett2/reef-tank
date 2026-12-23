import { stony } from '../stony';
import type { CoralSpecies } from './species';

/** A round head of walls and glowing green valleys. */
export const goniastrea: CoralSpecies = {
  name: 'Brain coral',
  close: 0.15,
  load: stony('goniastrea', {
    body: [0.2, 0.1, 0.045],
    edge: [0.26, 0.17, 0.09],
    valley: [0.05, 0.3, 0.1],
    tissue: [0.34, 0.2, 0.08],
    glowBody: ['orange', 0.05],
    glowValley: ['green', 1.6],
    pit: [0.02, 0.45],
    rough: 0.42,
    scatter: 0.3,
  }),
};
