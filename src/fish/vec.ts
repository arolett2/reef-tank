// Small maths helpers shared by the fish simulation: vectors as plain arrays, easing, angles, and
// a seeded random generator.

/** x, y, z in metres (or a direction). */
export type V3 = [number, number, number];

/** Radians in one degree. */
export const RAD = Math.PI / 180;
/** Radians in one full turn. */
export const TAU = Math.PI * 2;

/** a + b * scale. */
export const add = (a: V3, b: V3, scale = 1): V3 => [
  a[0] + b[0] * scale,
  a[1] + b[1] * scale,
  a[2] + b[2] * scale,
];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
/** The same direction at length 1. A zero vector stays zero. */
export const unit = (a: V3): V3 => {
  const length = len(a) || 1;
  return [a[0] / length, a[1] / length, a[2] / length];
};
export const dist = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

export const clamp = (x: number, low: number, high: number) => (x < low ? low : x > high ? high : x);
export const mix = (a: number, b: number, share: number) => a + (b - a) * share;
/** 0 at `from`, 1 at `to`, with a soft start and end. `from` may be the larger of the two. */
export const smooth = (from: number, to: number, x: number) => {
  const t = clamp((x - from) / (to - from), 0, 1);
  return t * t * (3 - 2 * t);
};
/** One time step of `value` following `target` with a lag of `lag` seconds. */
export const follow = (value: number, target: number, dt: number, lag: number) =>
  value + ((target - value) * dt) / lag;

/** The same angle within half a turn either side of zero. */
export const wrap = (angle: number) => angle - TAU * Math.round(angle / TAU);
/** The yaw that faces along a direction. */
export const yawOf = (direction: V3) => Math.atan2(-direction[2], direction[0]);
/** The direction a fish with this yaw and pitch points in. */
export const forward = (yaw: number, pitch: number): V3 => {
  const level = Math.cos(pitch);
  return [level * Math.cos(yaw), Math.sin(pitch), -level * Math.sin(yaw)];
};

/** Repeatable random numbers in 0..1 (mulberry32): the same seed gives the same sequence. */
export const random = (seed: number) => {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
