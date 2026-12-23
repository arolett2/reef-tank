// The list of fish species. To add one, write its file and add it here.
import { chromis } from './chromis';
import { clownfish } from './clownfish';
import type { FishSpecies, Lengths, StockGroup } from './species';
import { tang } from './tang';

export const FISH = { clownfish, tang, chromis } satisfies Record<string, FishSpecies>;

/** Key of a species in the list. */
export type FishId = keyof typeof FISH;

/** Fish of one species, as a tank definition asks for them. */
export interface FishGroup {
  species: FishId;
  /** Total lengths in metres: one for each fish, or a number of fish between two lengths. */
  lengths: Lengths;
}

/** Looks up the species of every group, so that the simulation need not know the list. */
export const stockFor = (groups: readonly FishGroup[]): StockGroup[] =>
  groups.map(({ species, lengths }) => ({ kind: species, species: FISH[species], lengths }));
