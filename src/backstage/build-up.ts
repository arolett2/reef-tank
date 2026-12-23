// The stops of the last step's slider: from bare triangles to the finished tank, a few layers at a time.
import type { Layer } from '../render/stage';

type Look = Partial<Record<Layer, number>>;

interface Stop {
  name: string;
  /** What it adds, on top of the stops before. */
  adds: Look;
  /** Whether the surface and side panes start to mirror here. */
  mirrors?: boolean;
}

/**
 * Where the slider starts. Every layer of the finished picture is either off here, for a stop to add, or
 * named in FROM_THE_START.
 */
const TRIANGLES: Look = {
  paint: 0,
  bump: 0,
  shadow: 0,
  ripples: 0,
  glow: 0,
  flesh: 0,
  shade: 0,
  haze: 0,
  bend: 0,
  lens: 0,
  grade: 0,
  facets: 1,
};

/** Layers that are there from the first stop on: small shapes, and the blending of earlier frames. */
export const FROM_THE_START: readonly Layer[] = ['cups', 'polyps', 'tentacles', 'smooth'];

export const BUILD: Stop[] = [
  { name: 'Triangles', adds: {} },
  { name: 'Smooth surfaces', adds: { facets: 0 } },
  { name: 'Shadows', adds: { shadow: 1 } },
  { name: 'Colour', adds: { paint: 1 } },
  { name: 'Fine bumps', adds: { bump: 1 } },
  { name: 'Ripples', adds: { ripples: 1 } },
  { name: 'Glow and light through flesh', adds: { glow: 1, flesh: 1 } },
  { name: 'Crevice shade', adds: { shade: 1 } },
  { name: 'Water: bending, haze, mirrors', adds: { haze: 1, bend: 1 }, mirrors: true },
  { name: 'Lens and film colour: finished', adds: { lens: 1, grade: 1 } },
];

/** Everything the stops up to and including `stop` have added. */
export function buildAt(stop: number) {
  const reached = BUILD.slice(0, stop + 1);
  const look: Look = { ...TRIANGLES };
  for (const { adds } of reached) Object.assign(look, adds);
  return { look, mirrors: reached.some(({ mirrors }) => mirrors) };
}
