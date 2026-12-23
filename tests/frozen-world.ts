// A tank for the fish tests that never changes: the home reef as it stood when the fish trace was recorded,
// with its size, its fish, and the balls of its rocks and corals. So the home reef itself can be rearranged
// and stocked freely.
import type { MindWorld } from '../src/fish/field';
import { stockFor, type FishGroup } from '../src/fish/species';
import frozen from './frozen-world.json';

const { size, current, fish, solids, host } = frozen;

export const frozenWorld = {
  size,
  current,
  stock: stockFor(fish as FishGroup[]),
  solids,
  host,
} as unknown as MindWorld;
