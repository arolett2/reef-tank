import { mix, vec3 } from 'three/tsl';
import type { ShaderNode } from '../../render/tsl';
import { hang } from '../lives/school';
import { RAD } from '../vec';
import type { FishSpecies, SkinParts } from './species';

/** Hangs in midwater in a loose school and picks at what drifts by. */
export const chromis: FishSpecies = {
  name: 'Blue-green chromis',
  model: 'chromis',
  close: 0.14,
  body: {
    cruise: 1.0,
    hurry: 3.5,
    burst: 10,
    dash: 3,
    chewing: 0.6,
    sideFinBeat: { atRest: 2.0, perSpeed: 1.5, max: 5.5 },
    sweep: 40 * RAD,
    alternate: false,
    tail: [1.5, 2.5],
    coast: 0.8,
    glide: 0.25,
    bend: 32 * RAD,
    bank: 8 * RAD,
    pitch: 34 * RAD,
    steepExtra: 0.8,
    bedTilt: 1,
    bedExtra: 0.8,
    weave: 0.1,
    waddles: false,
    surge: 0.22,
    clear: 0.02,
    wall: 0.05,
    girth: 0.17,
    parts: 1,
  },
  habits: {
    home: 'school',
    notice: [0.2, 0.5],
    appetite: [3, 5],
    bedtime: [3, 25],
    bedGap: 0.02,
    bedRoll: 0,
    asleepFanning: 2,
  },
  day: hang,
  look: {
    wave: 0.95,
    curl: 1,
    translucency: 1,
    clearness: 0.5,
    sheen: { facing: '#22C98A', tilted: '#1E93C4', strength: 0.34, roughness: 0.24 },
    plateletTilt: 0.16,
    scalePitch: 1 / 27,
    normalStrength: 1.0,
    wrap: 0.05,
    fill: 0.03,
    flankLight: 0.72,
    // the lamp already adds the blue
    fleshTint: [0.62, 1.0, 0.66],
    mark: [0.25, 0.95, 0.85],
    skin: platedSkin,
  },
};

/**
 * The colour is mostly reflected by platelets, so the pigment below is darker than the fish looks.
 */
function platedSkin({ base, eye, night }: SkinParts): ShaderNode {
  const darkerAtNight = night.mul(-0.25).add(1);
  return base.mul(darkerAtNight).mul(mix(vec3(0.12, 0.34, 0.3), vec3(1), eye));
}
