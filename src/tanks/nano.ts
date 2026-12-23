// A small second tank, 60 x 45 x 45 cm, with a pair of clownfish: ?tank=nano. It holds the right half
// of the home reef, moved to the left: the tall rock by 19 cm, the two low ones by 21 cm. Each coral
// moved with its rock, because its foot was made for that rock.
import type { TankDefinition } from './definition';

export const nano: TankDefinition = {
  size: { width: 0.6, depth: 0.45, height: 0.45, water: 0.41, glass: 0.008 },
  start: 'day',
  // One lamp is enough: it hangs nearer the sand than the two of the home reef and lights it as brightly.
  lamp: { xs: [0], bar: 0.4 },

  rocks: [
    { id: 3, x: 0.14, z: -0.32, turn: -0.35, sink: 0.022 },
    { id: 4, x: -0.16, z: -0.222, turn: 0.3 + Math.PI, sink: 0.018 },
    { id: 5, x: -0.07, z: -0.1, turn: 1.1, sink: 0.025 },
  ],

  // The torch has clear water on both sides. Its tentacles sting what they touch.
  host: { species: 'torch', x: -0.16, z: -0.25, turn: 0, scale: 1, sink: -0.012, lean: 0 },
  corals: [
    { species: 'goniastrea', x: 0.053, z: -0.3, turn: 0.2, scale: 0.75, sink: 0.007, lean: 0.8 },
    { species: 'secale', x: 0.17, z: -0.33, turn: 1.0, scale: 0.8, sink: 0.012, lean: 0.35 },
    { species: 'pavona', x: 0.212, z: -0.258, turn: 0.8, scale: 0.45, sink: 0.008, lean: 0.5 },
    { species: 'mushroom', x: -0.07, z: -0.088, turn: 0, scale: 0.72, sink: 0.007, lean: 0.8 },
  ],

  fish: [{ species: 'clownfish', lengths: [0.08, 0.06] }],

  // The pump hangs on the left, because the current in src/life-flow.ts comes from there. Fish do not
  // steer round equipment, so it hangs in the back corner, behind the water the clownfish use.
  equipment: [
    { model: 'wavemaker', wall: 'left', along: -0.4, height: 0.33 },
    { model: 'nozzle', wall: 'back', along: -0.19, height: 0.45 },
    { model: 'weir', wall: 'back', along: 0.17, height: 0.38 },
    { model: 'probe', wall: 'back', along: 0.265, height: 0.22 },
  ],

  views: {
    wide: { eye: [0, 0.25, 0.75], target: [0, 0.22, -0.225], fov: 38 },
  },
};
