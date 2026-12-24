// The list of lights a visitor can choose from: by day, in the evening, by moonlight. To add one, add an
// entry here: the buttons, the tour, the address bar and the tools all read this list, in this order.

/** Strength of each lamp channel. */
export interface Channels {
  violet: number;
  royal: number;
  blue: number;
  cyan: number;
  white: number;
  warm: number;
}

/**
 * A whole lamp setting. `level` is the overall brightness. `eyeR`, `eyeG` and `eyeB` are what adaptation
 * does to the picture: in blue light we (and cameras) discount the blue and open up. `glow` scales coral
 * glow to match how it then stands out.
 */
export interface Setting extends Channels {
  level: number;
  glow: number;
  eyeR: number;
  eyeG: number;
  eyeB: number;
}

/** One light over the tank. */
export interface Light {
  /** What its button says. */
  label: string;
  /** 1 if everything alive takes it for the night: fish go to bed and corals change their shape. */
  night: 0 | 1;
  setting: Setting;
}

export const LIGHTS = {
  day: {
    label: 'Day',
    night: 0,
    // crisp white-blue
    setting: {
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
  },
  evening: {
    label: 'Evening blue',
    night: 0,
    setting: {
      violet: 0.2,
      royal: 0.55,
      blue: 0.6,
      cyan: 0.1,
      white: 0.05,
      warm: 0,
      level: 0.75,
      glow: 3.2,
      eyeR: 1.9,
      eyeG: 1.75,
      eyeB: 0.62,
    },
  },
  moon: {
    label: 'Moonlight',
    night: 1,
    setting: {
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
  },
} satisfies Record<string, Light>;

/** Key of a light in the list. */
export type LightId = keyof typeof LIGHTS;

/** Every light with its label, for a row of buttons. */
export const LIGHT_CHOICES = Object.entries(LIGHTS).map(([id, { label }]) => [id, label]) as [
  LightId,
  string,
][];
