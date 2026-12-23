// Heights measured on a grid, read at any point between.

/** Numbers on a regular grid, one row after another. */
interface Grid {
  columns: number;
  rows: number;
  values: ArrayLike<number>;
}

/** Keeps the last point just inside the last cell. */
const LAST_SHARE = 0.9999;

/** Value at a share of the way across (`u`) and along (`v`), blended between the four nearest points. */
export function readGrid({ columns, rows, values }: Grid, u: number, v: number) {
  const x = Math.min(Math.max(u, 0), LAST_SHARE) * (columns - 1);
  const y = Math.min(Math.max(v, 0), LAST_SHARE) * (rows - 1);
  const column = Math.floor(x);
  const row = Math.floor(y);
  const a = x - column;
  const b = y - row;
  const at = (i: number, j: number) => values[j * columns + i];
  const near = at(column, row) * (1 - a) + at(column + 1, row) * a;
  const far = at(column, row + 1) * (1 - a) + at(column + 1, row + 1) * a;
  return near * (1 - b) + far * b;
}
