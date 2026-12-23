// Moves the layers of the picture, the pieces of the set and the waves gently to where the tour wants
// them. The shaders read the result from render/stage.ts.
import { LAYERS, LAYER_NAMES, stage } from '../render/stage';
import { ripple } from '../render/water';
import type { buildTakeApart } from './take-apart';

/** How fast things glide: what is left of the way shrinks to a third (1/e) this many times a second. */
const SPEED = 6;
/** Differences smaller than this are too small to see. */
const CLOSE_ENOUGH = 0.002;

/** Glide a value towards its target, and land on it at the end. */
const glide = (now: number, target: number, ease: number) =>
  Math.abs(target - now) < CLOSE_ENOUGH ? target : now + (target - now) * ease;

/** The tank as nobody has touched it. */
const untouched = () => ({ layers: { ...LAYERS }, apart: 0, waves: 1 });

export function buildGlide(takeApart: ReturnType<typeof buildTakeApart>) {
  const wanted = untouched();
  const moveBy = (ease: number) => {
    for (const layer of LAYER_NAMES)
      stage[layer].value = glide(stage[layer].value, wanted.layers[layer], ease);
    ripple.value = glide(ripple.value, wanted.waves, ease);
    takeApart.update(wanted.apart, ease);
  };
  return {
    /** Where everything is going: strength of each layer, how far apart the set is, and the waves. */
    wanted,
    /** Head back for the finished tank. */
    reset() {
      Object.assign(wanted, untouched());
    },
    update(dt: number) {
      moveBy(1 - Math.exp(-dt * SPEED));
    },
    /** Go the rest of the way at once. */
    finish() {
      moveBy(1);
    },
  };
}
export type Wanted = ReturnType<typeof buildGlide>['wanted'];
