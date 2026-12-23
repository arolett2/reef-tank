import { stony } from '../stony';
import type { CoralSpecies } from './species';

/** Large fleshy polyps. It stands on the sand, which drifts against it. */
export const mussa: CoralSpecies = {
  name: 'Meat coral',
  close: 0.16,
  sandDrift: 0.007,
  load: stony('mussa', {
    body: [0.24, 0.03, 0.028],
    edge: [0.3, 0.1, 0.09],
    valley: [0.07, 0.2, 0.12],
    tissue: [0.46, 0.075, 0.05],
    glowBody: ['red', 0.2],
    glowValley: ['green', 1.0],
    pit: [0.05, 0.5],
    rough: 0.36,
    scatter: 0.4,
    wine: 0.85,
  }),
};
