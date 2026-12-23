// What differs between the three species, and the limits no fish may exceed.
// Speeds are in body lengths (TL) per second.
import { RAD } from './vec';

export type Kind = 'clownfish' | 'tang' | 'chromis';

export interface Species {
  /** Usual speeds, in TL per second. */
  cruise: number;
  hurry: number;
  burst: number;
  /** Side fins, [a, b, max]: beats per second = a + b * speed, up to max. */
  pec: [number, number, number];
  /** Half the angle a side fin swings through, in radians. */
  sweep: number;
  /** True if the two side fins beat in turn at low speed, not together. */
  alternate: boolean;
  /** Speeds at which the tail starts to work and is in full use. */
  tail: [number, number];
  /** Time constant of slowing down in a glide, in seconds. */
  coast: number;
  /** Share of travel spent gliding. */
  glide: number;
  /** Largest body bend, bank in a turn, and climb or dive angle, in radians. */
  bend: number;
  bank: number;
  pitch: number;
  /** Share of the water's movement the fish gives in to. */
  surge: number;
  /** Distance it likes to keep from rock and from the glass, in metres. */
  clear: number;
  wall: number;
  /** Radius of the body as a share of TL. */
  girth: number;
  /** Shortest and longest delay before it notices food, in seconds. */
  notice: [number, number];
  /** Fewest and most flakes eaten at one feeding. */
  appetite: [number, number];
}

export const SPECIES: Record<Kind, Species> = {
  clownfish: {
    cruise: 0.6,
    hurry: 2.5,
    burst: 8,
    pec: [1.6, 1.6, 5],
    sweep: 35 * RAD,
    alternate: true,
    tail: [0.3, 1.5],
    coast: 0.8,
    glide: 0.08,
    bend: 35 * RAD,
    bank: 8 * RAD,
    pitch: 32 * RAD,
    surge: 0.2,
    clear: 0.015,
    wall: 0.03,
    girth: 0.15,
    notice: [0.4, 1.0],
    appetite: [3, 5],
  },
  tang: {
    cruise: 0.7,
    hurry: 2.5,
    burst: 8,
    pec: [0.9, 1.0, 3],
    sweep: 40 * RAD,
    alternate: false,
    tail: [1.2, 2.2],
    coast: 1.2,
    glide: 0.4,
    bend: 20 * RAD,
    bank: 12 * RAD,
    pitch: 18 * RAD,
    surge: 0.1,
    clear: 0.03,
    wall: 0.06,
    girth: 0.2,
    notice: [1, 2],
    appetite: [4, 7],
  },
  chromis: {
    cruise: 1.0,
    hurry: 3.5,
    burst: 10,
    pec: [2.0, 1.5, 5.5],
    sweep: 40 * RAD,
    alternate: false,
    tail: [1.5, 2.5],
    coast: 0.8,
    glide: 0.25,
    bend: 32 * RAD,
    bank: 8 * RAD,
    pitch: 34 * RAD,
    surge: 0.22,
    clear: 0.02,
    wall: 0.05,
    girth: 0.17,
    notice: [0.2, 0.5],
    appetite: [3, 5],
  },
};

/**
 * By urgency: 0 calm, 1 hurry, 2 escape. Turn rates (radians per second) are from
 * docs/m0/FISH.md section 5; accelerations (TL per second squared) are ours, it gives none.
 */
export const LIMITS = {
  turn: [90 * RAD, 300 * RAD, 1500 * RAD],
  pitchRate: [70 * RAD, 200 * RAD, 700 * RAD],
  accel: [4, 14, 90],
} as const;
