/** Light channels and coral pigments, docs/m0/CORAL.md section 4. Values are linear sRGB. */
import * as THREE from 'three/webgpu';

/** Strength of each lamp channel. */
export interface Mix {
  violet: number;
  royal: number;
  blue: number;
  cyan: number;
  white: number;
  warm: number;
}
const CHANNELS = ['violet', 'royal', 'blue', 'cyan', 'white', 'warm'] as const;

// Each lamp channel is split into what the eye sees and what excites pigments.
/** What the eye sees: linear sRGB per unit, not yet fitted to the screen's gamut (hence the negatives). */
const RAW = {
  violet: [0.183, -0.177, 1.374],
  royal: [0.143, -0.176, 1.825],
  blue: [-0.154, 0.051, 1.307],
  cyan: [-0.3, 0.46, 0.66],
  white: [0.98, 1.0, 1.12],
  warm: [1.62, 0.92, 0.36],
};
/** What excites pigments: share in V violet, B blue, C cyan-green and W orange-red. */
const BANDS = {
  violet: [1, 0, 0, 0],
  royal: [0, 1, 0, 0],
  blue: [0, 0.85, 0.15, 0],
  cyan: [0, 0.3, 0.7, 0],
  white: [0.02, 0.22, 0.4, 0.36],
  warm: [0.01, 0.08, 0.35, 0.56],
};

/**
 * A whole lamp setting. `level` is the overall brightness. `eyeR`, `eyeG` and `eyeB` are what adaptation
 * does to the picture: in blue light we (and cameras) discount the blue and open up. `glow` scales coral
 * glow to match how it then stands out.
 */
export type Setting = Mix & { level: number; glow: number; eyeR: number; eyeG: number; eyeB: number };
export const MIXES: Record<'day' | 'evening' | 'moon', Setting> = {
  // crisp white-blue
  day: {
    violet: 0.04,
    royal: 0.18,
    blue: 0.34,
    cyan: 0.12,
    white: 0.72,
    warm: 0.03,
    level: 1,
    glow: 1,
    eyeR: 1,
    eyeG: 1,
    eyeB: 1,
  },
  evening: {
    violet: 0.2,
    royal: 0.55,
    blue: 0.6,
    cyan: 0.1,
    white: 0.05,
    warm: 0.0,
    level: 0.75,
    glow: 3.2,
    eyeR: 1.9,
    eyeG: 1.75,
    eyeB: 0.62,
  },
  moon: {
    violet: 0.01,
    royal: 0.09,
    blue: 0.12,
    cyan: 0.02,
    white: 0.014,
    warm: 0,
    level: 0.1,
    glow: 2.2,
    eyeR: 15,
    eyeG: 14,
    eyeB: 9,
  },
};

/** Name of a lamp setting. */
export type Hour = keyof typeof MIXES;

/**
 * Adds up the lamp channels: `rgb` is the screen colour, `band` the strength in each pigment band, and
 * `lost` the red and green that the screen colour leaves out, per unit of its blue.
 */
export function resolveMix(m: Mix) {
  const rgb = [0, 0, 0];
  const band = [0, 0, 0, 0];
  for (const channel of CHANNELS) {
    RAW[channel].forEach((v, i) => (rgb[i] += v * m[channel]));
    BANDS[channel].forEach((v, i) => (band[i] += v * m[channel]));
  }
  // Into gamut after summing, never per channel: that would shift the hue.
  const low = Math.min(...rgb);
  if (low < 0) {
    const luminance = 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
    const saturation = luminance / (luminance - low);
    rgb.forEach((v, i) => (rgb[i] = luminance + (v - luminance) * saturation));
  }
  // Squeezing a deep blue lamp into screen colours can wipe out the red and green that its white and cyan
  // parts really carry, and a yellow fish would turn red. `lost` is that light per unit of the lamp's
  // blue, for skins that reflect rather than glow.
  // Half the cyan: yellow and orange pigments still absorb much of it.
  const real = [
    RAW.white[0] * m.white + RAW.warm[0] * m.warm,
    RAW.white[1] * m.white + RAW.warm[1] * m.warm + RAW.cyan[1] * m.cyan * 0.5,
  ];
  const lost = real.map((v, i) => Math.max(v - Math.max(rgb[i], 0), 0) / Math.max(rgb[2], 1e-3));
  return {
    lost: new THREE.Vector3(lost[0], lost[1], 0),
    rgb: new THREE.Color(...(rgb.map((v) => Math.max(v, 0)) as [number, number, number])),
    band: new THREE.Vector4(...(band as [number, number, number, number])),
  };
}

/** Coral pigments: `em` emission hue (gamut-fitted), `ex` excitation weights over the bands V, B, C, W. */
export const PIGMENT = {
  cyan: { em: [0.05, 0.85, 0.72], ex: [0.6, 0.9, 0.1, 0] },
  green: { em: [0.04, 1.16, 0.4], ex: [0.1, 0.4, 0.8, 0] },
  gold: { em: [0.62, 1.05, 0.05], ex: [0.1, 0.3, 0.9, 0] },
  orange: { em: [1.8, 0.5, 0.02], ex: [0.1, 0.15, 0.8, 0.1] },
  red: { em: [2.12, 0.22, 0.05], ex: [0.1, 0.12, 0.8, 0.2] },
} as const;
