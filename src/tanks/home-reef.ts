// The tank you see when you open the page: 1.2 m wide, with eight corals, a torch coral, and ten
// fish of three species.
//
// To rearrange it, change x, z and turn. Then look at every piece from close up: if it floats, raise
// `sink`; if it sticks out at an odd angle, lower `lean`. Heights are never given: each piece is
// lowered onto what is below it. Afterwards refresh the reef that the fish tests use, with
// `npm run dev` running:
//   node tools/fish-track.mjs 10 --save
import type { TankDefinition } from './definition';

export const homeReef: TankDefinition = {
  size: { width: 1.2, depth: 0.5, height: 0.6, water: 0.55, glass: 0.012 },
  start: 'day',
  lamp: { xs: [-0.29, 0.29], bar: 0.98 },
  current: 1,

  rocks: [
    { id: 1, x: -0.3, z: -0.31, turn: 0.15, sink: 0.022 },
    { id: 3, x: 0.33, z: -0.32, turn: -0.35, sink: 0.022 },
    { id: 2, x: -0.24, z: -0.33, turn: 0.5, sink: 0.012 },
    { id: 4, x: 0.05, z: -0.222, turn: 0.3 + Math.PI, sink: 0.018 },
    { id: 5, x: 0.14, z: -0.1, turn: 1.1, sink: 0.025 },
  ],

  // Light lovers stand high; the torch stands low, with 15 cm of clear water round it.
  host: { species: 'torch', x: 0.05, z: -0.25, turn: 0, scale: 1, sink: -0.012, lean: 0 },
  corals: [
    { species: 'hyacinthus', x: -0.215, z: -0.3, turn: 0.4, scale: 1, sink: 0.01, lean: 0.12 },
    { species: 'secale', x: 0.36, z: -0.33, turn: 1.0, scale: 0.8, sink: 0.012, lean: 0.35 },
    { species: 'seriatopora', x: -0.45, z: -0.27, turn: 2.0, scale: 0.75, sink: 0.006, lean: 0.4 },
    { species: 'goniastrea', x: 0.243, z: -0.3, turn: 0.2, scale: 0.75, sink: 0.007, lean: 0.8 },
    { species: 'pavona', x: 0.402, z: -0.258, turn: 0.8, scale: 0.45, sink: 0.008, lean: 0.5 },
    { species: 'mussa', x: -0.14, z: -0.13, turn: 0, scale: 0.6, sink: 0.018, lean: 0.4 },
    { species: 'zoanthid', x: -0.202, z: -0.236, turn: 0, scale: 0.7, sink: 0.004, lean: 0 },
    { species: 'mushroom', x: 0.14, z: -0.088, turn: 0, scale: 0.72, sink: 0.007, lean: 0.8 },
  ],

  fish: [
    { species: 'clownfish', lengths: [0.08, 0.06] },
    { species: 'tang', lengths: [0.14] },
    { species: 'chromis', lengths: { count: 7, from: 0.055, to: 0.07 } },
  ],

  equipment: [
    { model: 'wavemaker', wall: 'left', along: -0.36, height: 0.4 },
    { model: 'wavemaker', wall: 'right', along: -0.4, height: 0.4 },
    { model: 'nozzle', wall: 'back', along: 0.42, height: 0.6 },
    { model: 'weir', wall: 'back', along: -0.36, height: 0.52 },
    { model: 'probe', wall: 'back', along: 0.5, height: 0.34 },
  ],

  views: {
    wide: { eye: [0, 0.34, 1.12], target: [0, 0.292, -0.25], fov: 38 },
    corner: { eye: [0.12, 0.26, 0.42], target: [0.1, 0.2, -0.2], fov: 34 },
    torch: { eye: [0.05, 0.22, 0.14], target: [0.06, 0.19, -0.16], fov: 26 },
    hyacinthus: { eye: [-0.18, 0.45, 0.1], target: [-0.2, 0.4, -0.29], fov: 26 },
    'hyacinthus-close': { eye: [-0.18, 0.46, 0.05], target: [-0.2, 0.41, -0.26], fov: 11 },
    zoanthid: { eye: [-0.19, 0.2, 0.06], target: [-0.2, 0.128, -0.22], fov: 16 },
  },
};
