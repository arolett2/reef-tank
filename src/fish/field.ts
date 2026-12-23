// The solid things in the tank as the fish know them: balls standing in for rock and coral, and
// the flat walls.
import type { Ball } from '../scene/part';
import { SAND_DEPTH, type TankSize } from '../tank';
import type { StockGroup } from './species/species';
import { add, clamp, len, sub, type V3 } from './vec';

/** The tank as the fish find it, and who is in it. */
export interface MindWorld {
  size: TankSize;
  /** Order matters: it decides the random numbers each fish gets. */
  stock: readonly StockGroup[];
  solids: readonly Ball[];
  /** The coral that the clownfish live in; `top` is the height of the tentacle tips in the tank. */
  host: { at: V3; radius: number; top: number };
}

/** Edge length of a grid cell, in metres. */
const CELL = 0.05;
/** Distances are only known up to this far from a surface, in metres. */
const RANGE = 0.13;
/** Half the diagonal of a cell, a little over sqrt(3) / 2 of its edge. */
const HALF_DIAGONAL = CELL * 0.8661;
/** Cells along x, y and z: enough to cover the tank with a margin. */
const CELLS_X = 26;
const CELLS_Y = 14;
const CELLS_Z = 12;

/** Distance to the nearest of many balls, from a coarse grid of short lists. */
export class Field {
  /** For each cell, the indices of the balls that can matter inside it. */
  private cells: Int32Array[] = [];

  constructor(readonly balls: readonly Ball[]) {
    for (let k = 0; k < CELLS_Z; k++)
      for (let j = 0; j < CELLS_Y; j++)
        for (let i = 0; i < CELLS_X; i++) {
          const centre: V3 = [-0.65 + (i + 0.5) * CELL, (j + 0.5) * CELL - 0.05, -0.55 + (k + 0.5) * CELL];
          const nearby: number[] = [];
          balls.forEach((ball, index) => {
            const gap = Math.hypot(ball[0] - centre[0], ball[1] - centre[1], ball[2] - centre[2]) - ball[3];
            if (gap < RANGE + HALF_DIAGONAL) nearby.push(index);
          });
          this.cells.push(Int32Array.from(nearby));
        }
  }

  /** Clear distance d (at most 0.13) and the direction n away from the surface. */
  at(p: V3): { d: number; n: V3 } {
    const i = clamp(Math.floor((p[0] + 0.65) / CELL), 0, CELLS_X - 1);
    const j = clamp(Math.floor((p[1] + 0.05) / CELL), 0, CELLS_Y - 1);
    const k = clamp(Math.floor((p[2] + 0.55) / CELL), 0, CELLS_Z - 1);
    let nearest = RANGE;
    let normal: V3 = [0, 1, 0];
    for (const index of this.cells[(k * CELLS_Y + j) * CELLS_X + i]) {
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
    return { d: nearest, n: normal };
  }

  /** True if a body of this radius can swim straight from a to b. */
  open(a: V3, b: V3, radius: number) {
    const path = sub(b, a);
    const length = len(path);
    let travelled = 0;
    for (let i = 0; i < 80 && travelled < length; i++) {
      const gap = this.at(add(a, path, travelled / length)).d - radius;
      // a tight start is forgiven
      if (gap < 0 && travelled > radius) return false;
      travelled += Math.max(gap, 0.004);
    }
    return true;
  }
}

/** A flat limit of the water: inside the tank, dot(p, n) is larger than `at`. */
export interface Wall {
  n: V3;
  at: number;
}

/** Glass, sand and surface. */
export const wallsOf = ({ width, depth, water }: TankSize): Wall[] => [
  { n: [1, 0, 0], at: -width / 2 },
  { n: [-1, 0, 0], at: -width / 2 },
  { n: [0, 1, 0], at: SAND_DEPTH },
  { n: [0, -1, 0], at: -water },
  { n: [0, 0, 1], at: -depth },
  { n: [0, 0, -1], at: 0 },
];
