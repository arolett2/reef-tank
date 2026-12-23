import { max, mix, sin, smoothstep, vec3 } from 'three/tsl';
import type { ShaderNode } from '../../render/tsl';
import { roam } from '../lives/grazing';
import { RAD } from '../vec';
import type { FishSpecies, SkinParts } from './species';

/** Swims laps of the whole tank and stops to pick at the rock. */
export const tang: FishSpecies = {
  name: 'Yellow tang',
  model: 'tang',
  close: 0.24,
  body: {
    cruise: 0.7,
    hurry: 2.5,
    burst: 8,
    dash: 1.7,
    chewing: 0.6,
    sideFinBeat: { atRest: 0.9, perSpeed: 1.0, max: 3 },
    sweep: 40 * RAD,
    alternate: false,
    tail: [1.2, 2.2],
    coast: 1.2,
    glide: 0.4,
    bend: 20 * RAD,
    bank: 12 * RAD,
    pitch: 18 * RAD,
    steepExtra: 0.5,
    // on the way to bed it may tilt as far as it needs to
    bedTilt: 1.6,
    bedExtra: 0.8,
    weave: 0.17,
    waddles: false,
    surge: 0.1,
    clear: 0.03,
    wall: 0.06,
    girth: 0.2,
    parts: 1,
  },
  habits: {
    home: 'rock',
    notice: [1, 2],
    appetite: [4, 7],
    surfaceShy: 0.08,
    bedtime: [20, 40],
    bedGap: 0.045,
    bedRoll: 7 * RAD,
    asleepBeat: 0.33,
  },
  day: roam,
  look: {
    wave: 1.0,
    curl: 1,
    translucency: 1,
    clearness: 0,
    sheen: { facing: '#ffe98a', tilted: '#fff3c8', strength: 0.07, roughness: 0.32 },
    plateletTilt: 0.03,
    scalePitch: 1 / 130,
    normalStrength: 0.7,
    wrap: 0.24,
    fill: 0.16,
    flankLight: 0.42,
    mark: [1, 0.82, 0.1],
    skin: yellowSkin,
  },
};

/** At night the yellow goes dull, and a brown patch with a pale band shows on the flank. */
function yellowSkin({ base, picture, at, fin, eye, night, random }: SkinParts): ShaderNode {
  const patch = smoothstep(0.24, 0.36, at.x)
    .mul(smoothstep(0.68, 0.56, at.x))
    .mul(smoothstep(-0.1, -0.04, at.y))
    .mul(smoothstep(0.15, 0.08, at.y));
  const wavy = at.y
    .sub(0.03)
    .add(sin(at.x.mul(9)).mul(0.006))
    .abs();
  const band = smoothstep(0.022, 0.002, wavy)
    .mul(smoothstep(0.26, 0.42, at.x))
    .mul(smoothstep(0.86, 0.66, at.x))
    .mul(fin.oneMinus())
    .mul(random.mul(0.3).add(0.7));
  // less on the fins
  const change = night.mul(fin.mul(0.5).oneMinus());
  const dull = mix(base, mix(base.mul(0.7), vec3(0.24, 0.21, 0.13), 0.5), change) as ShaderNode;
  const patched = mix(dull, vec3(0.25, 0.17, 0.05), patch.mul(change).mul(0.8));
  const skin = mix(patched, vec3(0.84, 0.8, 0.6), band.mul(change).mul(0.38));
  // lemon: the pigment takes nearly all the blue, and under full lamps it must stay clear of white
  return skin.mul(mix(vec3(1.02, 0.96, 0.02), vec3(1), max(eye, smoothstep(0.3, 0.55, picture.b))));
}
