// The numbers that describe how one fish looks at one moment, for the drawing side.

/** What the drawing side reads, blended between two steps. */
export const POSE_CHANNELS = [
  'x',
  'y',
  'z',
  'yaw',
  'pitch',
  'roll',
  'tailPhase',
  'tailGain',
  'finPhaseL',
  'finPhaseR',
  'bendFront',
  'bendRear',
  'bendPitch',
  'spread',
  'sweepL',
  'sweepR',
  'flareL',
  'flareR',
  'ripple',
  'mouth',
  'eyeYaw',
  'shiver',
  'shiverPhase',
  'night',
  'alarm',
] as const;

export type Pose = Record<(typeof POSE_CHANNELS)[number], number>;
