// A small second tank, 60 x 45 x 45 cm, with a pair of clownfish: ?tank=nano. It is the right half
// of the home reef, moved 21 cm to the left with its rocks, so every coral still fits the rock its
// foot was made for.
import type { TankDefinition } from './definition';

export const nano: TankDefinition = {
  size: { width: 0.6, depth: 0.45, height: 0.45, water: 0.41, glass: 0.008 },
  start: 'day',
  lamp: { xs: [0], bar: 0.4 },

  rocks: [
    { id: 3, x: 0.12, z: -0.32, turn: -0.35, sink: 0.022 },
    { id: 4, x: -0.16, z: -0.222, turn: 0.3 + Math.PI, sink: 0.018 },
    { id: 5, x: -0.07, z: -0.1, turn: 1.1, sink: 0.025 },
  ],

  host: { species: 'torch', x: -0.16, z: -0.25, turn: 0, scale: 1, sink: -0.012, lean: 0 },
  corals: [
    { species: 'goniastrea', x: 0.033, z: -0.3, turn: 0.2, scale: 0.75, sink: 0.007, lean: 0.8 },
    { species: 'secale', x: 0.15, z: -0.33, turn: 1.0, scale: 0.8, sink: 0.006, lean: 0.35 },
    { species: 'pavona', x: 0.192, z: -0.258, turn: 0.8, scale: 0.45, sink: 0.008, lean: 0.5 },
    { species: 'mushroom', x: -0.07, z: -0.088, turn: 0, scale: 0.72, sink: 0.007, lean: 0.8 },
  ],

  fish: [{ species: 'clownfish', lengths: [0.08, 0.06] }],

  equipment: [
    { model: 'wavemaker', wall: 'right', along: -0.3, height: 0.3 },
    { model: 'nozzle', wall: 'back', along: 0.18, height: 0.45 },
    { model: 'weir', wall: 'back', along: -0.18, height: 0.38 },
    { model: 'probe', wall: 'back', along: 0.24, height: 0.24 },
  ],

  views: {
    wide: { eye: [0, 0.25, 0.68], target: [0, 0.215, -0.225], fov: 38 },
  },
};
