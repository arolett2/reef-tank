// The steps in which the simulation moves on. They have a fixed length, so a life does not depend on
// how fast the computer draws.

/** Length of one simulation step, in seconds. */
export const STEP = 1 / 60;
/** A fish thinks and steers on every third step, 20 times a second. */
export const THINK_EVERY = 3;
export const THINK_STEP = THINK_EVERY * STEP;
