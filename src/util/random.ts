// Repeatable random numbers for building the scene: the same seed gives the same sequence, so sand, waves
// and polyps are the same on every visit. (The fish have a generator of their own, in fish/vec.ts.)

/** A prime, 2^31 - 1. All numbers of the generator lie between 0 and this. */
const MODULUS = 2147483647;

/** Whole numbers from 1 to 2147483646, by the Park-Miller generator. */
export function randomIntegers(seed: number) {
  let state = seed;
  return () => (state = (state * 16807) % MODULUS);
}

/** Numbers between 0 and 1, from the same generator. */
export function randomShares(seed: number) {
  const next = randomIntegers(seed);
  return () => next() / MODULUS;
}
