// The list of coral species. To add one, write its file and add it here.
import { goniastrea } from './goniastrea';
import { hyacinthus } from './hyacinthus';
import { mushroom } from './mushroom';
import { mussa } from './mussa';
import { pavona } from './pavona';
import { secale } from './secale';
import { seriatopora } from './seriatopora';
import type { CoralSpecies } from './species';
import { torch } from './torch';
import { zoanthid } from './zoanthid';

export const CORALS = {
  hyacinthus,
  secale,
  seriatopora,
  pavona,
  goniastrea,
  mussa,
  zoanthid,
  mushroom,
  torch,
} satisfies Record<string, CoralSpecies>;

/** Key of a species in the list. */
export type CoralId = keyof typeof CORALS;

/**
 * Where a coral stands. Its height is never given: it is lowered onto what is below it. The torch coral
 * cannot be turned, tilted or resized: give it turn 0, scale 1 and lean 0.
 */
export interface CoralPlace {
  species: CoralId;
  x: number;
  z: number;
  /** Rotation about the colony's own axis, in radians. */
  turn: number;
  /** Size relative to the model. */
  scale: number;
  /** How deep the foot is buried, in metres at scale 1. */
  sink: number;
  /** How far the colony tilts with the rock under it: 0 stays upright, 1 follows the slope fully. */
  lean: number;
  /** Only to differ from the species' own name and distance. */
  name?: string;
  close?: number;
}
