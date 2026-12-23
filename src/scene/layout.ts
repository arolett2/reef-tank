// The reef's floor plan: where every rock and coral stands. This is the file to edit for a
// different layout.
//
// Units and axes are those of src/tank.ts: metres, x to the right, z towards the viewer (0 at the
// front glass, -0.5 at the back pane). Angles are in radians.
//
// Heights are never given. Each piece is lowered onto the sand and rock below its (x, z). The rocks
// are set down in the order of the list, so a later one may lie on an earlier one. The solid shapes
// the fish steer round, and the sand heaped against the rocks, follow from the positions by
// themselves.
//
// To rearrange the reef, change x, z and turn. Then look at every piece from close up: if it
// floats, raise `sink`; if it sticks out at an odd angle, lower `lean`. The behind-the-scenes tour
// points at the second rock and the first coral and finds corals by their label, so check the tour
// after removing or renaming one.

export interface RockPlace {
  /** Which scanned rock: assets/rock/rock-<id>.glb. */
  id: number;
  x: number;
  z: number;
  /** Rotation about the vertical. */
  turn: number;
  /** How far the rock is pushed down into what it stands on. */
  sink: number;
}

export interface CoralPlace {
  /**
   * Which model: assets/<kind>/<kind>.glb. Its colours are in src/coral/stony.ts or
   * src/coral/soft.ts.
   */
  kind: string;
  /** Name shown when a visitor leans in. */
  label: string;
  x: number;
  z: number;
  /** Rotation about the colony's own axis. */
  turn: number;
  /** Size relative to the model. */
  scale: number;
  /** How deep the foot is buried, in metres at scale 1. */
  sink: number;
  /**
   * How far the colony tilts with the rock under it: 0 stays upright, 1 follows the slope fully.
   */
  lean: number;
  /** How near the eye comes when leaning in: metres in front of the glass. */
  close: number;
}

/** Where each rock stands. Order matters: later rocks may lie on earlier ones. */
export const ROCKS: RockPlace[] = [
  { id: 1, x: -0.3, z: -0.31, turn: 0.15, sink: 0.022 },
  { id: 3, x: 0.33, z: -0.32, turn: -0.35, sink: 0.022 },
  { id: 2, x: -0.24, z: -0.33, turn: 0.5, sink: 0.012 },
  { id: 4, x: 0.05, z: -0.222, turn: 0.3 + Math.PI, sink: 0.018 },
  { id: 5, x: 0.14, z: -0.1, turn: 1.1, sink: 0.025 },
];

/** Corals by place on the reef. Light lovers high, torch low with 15 cm of clear water round it. */
export const CORALS: CoralPlace[] = [
  {
    kind: 'hyacinthus',
    label: 'Table Acropora',
    x: -0.215,
    z: -0.3,
    turn: 0.4,
    scale: 1,
    sink: 0.01,
    lean: 0.12,
    close: 0.16,
  },
  {
    kind: 'secale',
    label: 'Purple Acropora',
    x: 0.36,
    z: -0.33,
    turn: 1.0,
    scale: 0.8,
    sink: 0.006,
    lean: 0.35,
    close: 0.16,
  },
  {
    kind: 'seriatopora',
    label: "Bird's nest coral",
    x: -0.45,
    z: -0.27,
    turn: 2.0,
    scale: 0.75,
    sink: 0.006,
    lean: 0.4,
    close: 0.16,
  },
  {
    kind: 'goniastrea',
    label: 'Brain coral',
    x: 0.243,
    z: -0.3,
    turn: 0.2,
    scale: 0.75,
    sink: 0.007,
    lean: 0.8,
    close: 0.15,
  },
  {
    kind: 'pavona',
    label: 'Cactus coral',
    x: 0.402,
    z: -0.258,
    turn: 0.8,
    scale: 0.45,
    sink: 0.008,
    lean: 0.5,
    close: 0.16,
  },
  {
    kind: 'mussa',
    label: 'Meat coral',
    x: -0.14,
    z: -0.13,
    turn: 0,
    scale: 0.6,
    sink: 0.018,
    lean: 0.4,
    close: 0.16,
  },
  {
    kind: 'zoanthid',
    label: 'Zoanthids',
    x: -0.202,
    z: -0.236,
    turn: 0,
    scale: 0.7,
    sink: 0.004,
    lean: 0,
    close: 0.13,
  },
  {
    kind: 'mushroom',
    label: 'Mushroom corals',
    x: 0.14,
    z: -0.088,
    turn: 0,
    scale: 0.72,
    sink: 0.007,
    lean: 0.8,
    close: 0.13,
  },
];

/**
 * The torch coral stands apart because its tentacles are simulated, not placed as a finished model.
 * Its stalks reach 105 mm below its origin; `rise` lifts the origin this far above the rock, which
 * leaves the lower part of the stalks inside it.
 */
export const TORCH = { x: 0.05, z: -0.25, rise: 0.012 };
