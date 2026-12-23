import { tentacled } from '../torch';
import type { CoralSpecies } from './species';

/**
 * Hundreds of long tentacles that sway in the water; clownfish live among them. Its stalks reach
 * 105 mm below its origin, so give it a `sink` a little below 0: that lifts the origin off the rock
 * and leaves only the lower part of the stalks inside it.
 */
export const torch: CoralSpecies = {
  name: 'Torch coral',
  close: 0.2,
  load: tentacled({
    middle: 0.085,
    radius: 0.12,
    home: { height: 0.075, radius: 0.07, top: 0.1 },
  }),
};
