import { stony } from '../stony';
import type { CoralSpecies } from './species';

/** Thin upright leaves with pale rims. */
export const pavona: CoralSpecies = {
  name: 'Cactus coral',
  close: 0.16,
  load: stony('pavona', {
    body: [0.13, 0.19, 0.09],
    edge: [0.52, 0.6, 0.42],
    valley: [0.1, 0.1, 0.05],
    tissue: [0.3, 0.42, 0.14],
    glowBody: ['green', 0.26],
    glowEdge: ['green', 0.2],
    glowValley: ['gold', 0.2],
    crust: 'rock',
  }),
};
