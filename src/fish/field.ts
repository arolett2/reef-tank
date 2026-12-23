// The solid things in the tank as the fish know them: balls standing in for rock and coral, and
// the flat walls.
import type { Ball } from '../scene/part';
import { SAND_DEPTH, tidy, type TankSize, type Vec3 } from '../tank';
import type { StockGroup } from './species/species';
import { add, clamp, len, sub } from './vec';

/** The tank as the fish find it, and who is in it. */
export interface MindWorld {
  size: TankSize;
  /** Which way the water drifts along the tank: 1 to the right, -1 to the left. */
  current: 1 | -1;
  /** Order matters: it decides the random numbers each fish gets. */
  stock: readonly StockGroup[];
  solids: readonly Ball[];
  /** The coral that some fish live in. */
  host: SoftCrown;
  /** Further corals with tentacles. Nobody lives in these; all fish swim round them. */
  otherHosts?: readonly SoftCrown[];
}

/** The tentacles of a coral; `top` is the height of their tips in the tank. */
export interface SoftCrown {
  at: Vec3;
  radius: number;
  top: number;
}

/** A crown as one ball for fish to swim round. */
export const crownBall = ({ at, radius, top }: SoftCrown): Ball => [
  at[0],
  top - radius * 0.5,
  at[2],
  radius + 0.025,
];

/** Edge length of a grid cell, in metres. */
const CELL = 0.05;
/** Distances are only known up to this far from a surface, in metres. */
const RANGE = 0.13;
/** Half the diagonal of a cell, a little over sqrt(3) / 2 of its edge. */
const HALF_DIAGONAL = CELL * 0.8661;

/** How many cells cover this length, with one to spare at either end. */
const cellsAlong = (metres: number) => Math.ceil(tidy(metres / CELL)) + 2;

/** Distance to the nearest of many balls, from a coarse grid of short lists. */
export class Field {
  /** For each cell, the indices of the balls that can matter inside it. */
  private readonly cells: Int32Array[] = [];
  /** Cells along x, y and z: enough to cover the tank with a margin. */
  private readonly counts: Vec3;
  /** How far the grid's lowest corner lies to the left of, below and behind the tank's origin. */
  private readonly offset: Vec3;

  constructor(
    readonly balls: readonly Ball[],
    { width, height, depth }: TankSize,
  ) {
    this.counts = [cellsAlong(width), cellsAlong(height), cellsAlong(depth)];
    this.offset = [tidy(width / 2 + CELL), CELL, tidy(depth + CELL)];
    const [countX, countY, countZ] = this.counts;
    const [left, below, behind] = this.offset;
    for (let k = 0; k < countZ; k++)
      for (let j = 0; j < countY; j++)
        for (let i = 0; i < countX; i++) {
          const centre: Vec3 = [(i + 0.5) * CELL - left, (j + 0.5) * CELL - below, (k + 0.5) * CELL - behind];
          const nearby: number[] = [];
          balls.forEach((ball, index) => {
            const gap = Math.hypot(ball[0] - centre[0], ball[1] - centre[1], ball[2] - centre[2]) - ball[3];
            if (gap < RANGE + HALF_DIAGONAL) nearby.push(index);
          });
          this.cells.push(Int32Array.from(nearby));
        }
  }

  /** Clear distance to the nearest surface, at most RANGE, and the direction away from it. */
  at(p: Vec3): { distance: number; normal: Vec3 } {
    const [countX, countY, countZ] = this.counts;
    const [left, below, behind] = this.offset;
    const i = clamp(Math.floor((p[0] + left) / CELL), 0, countX - 1);
    const j = clamp(Math.floor((p[1] + below) / CELL), 0, countY - 1);
    const k = clamp(Math.floor((p[2] + behind) / CELL), 0, countZ - 1);
    let nearest = RANGE;
    let normal: Vec3 = [0, 1, 0];
    for (const index of this.cells[(k * countY + j) * countX + i]) {
      const ball = this.balls[index];
      const x = p[0] - ball[0];
      const y = p[1] - ball[1];
      const z = p[2] - ball[2];
      const toCentre = Math.hypot(x, y, z);
      const gap = toCentre - ball[3];
      if (gap < nearest) {
        nearest = gap;
        normal = toCentre > 1e-6 ? [x / toCentre, y / toCentre, z / toCentre] : [0, 1, 0];
      }
    }
    return { distance: nearest, normal };
  }

  /** True if a body of this radius can swim straight from a to b. */
  open(a: Vec3, b: Vec3, radius: number) {
    const path = sub(b, a);
    const length = len(path);
    let travelled = 0;
    for (let i = 0; i < 80 && travelled < length; i++) {
      const gap = this.at(add(a, path, travelled / length)).distance - radius;
      // a tight start is forgiven
      if (gap < 0 && travelled > radius) return false;
      travelled += Math.max(gap, 0.004);
    }
    return true;
  }
}

/** A flat limit of the water: inside the tank, dot(p, n) is larger than `at`. */
export interface Wall {
  normal: Vec3;
  at: number;
}

/** Glass, sand and surface. */
export const wallsOf = ({ width, depth, water }: TankSize): Wall[] => [
  { normal: [1, 0, 0], at: -width / 2 },
  { normal: [-1, 0, 0], at: -width / 2 },
  { normal: [0, 1, 0], at: SAND_DEPTH },
  { normal: [0, -1, 0], at: -water },
  { normal: [0, 0, 1], at: -depth },
  { normal: [0, 0, -1], at: 0 },
];
