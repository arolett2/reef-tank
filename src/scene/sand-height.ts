// Reads how high the sand lies at any point, from the bed itself as it is now. The top of the bed is a
// net: its corners stand in columns along x and in rows along z, the same rows in every column.
import type * as THREE from 'three/webgpu';

/** Metres of sand at x, z: up to the surface, or only what is heaped on the bed. */
export type SandHeight = (x: number, z: number) => number;

/** Corners of one column agree in x to within this many metres; columns lie further apart. */
const SAME_COLUMN = 0.0005;

/** Sorts the corners of a net: one list of corner numbers for each column, z ascending. */
function sortColumns(position: THREE.BufferAttribute | THREE.InterleavedBufferAttribute) {
  const corners = Array.from({ length: position.count }, (_, corner) => corner);
  corners.sort((a, b) => position.getX(a) - position.getX(b));
  const columns: number[][] = [];
  let lastX = -Infinity;
  for (const corner of corners) {
    const x = position.getX(corner);
    if (x - lastX > SAME_COLUMN) columns.push([]);
    columns[columns.length - 1].push(corner);
    lastX = x;
  }
  for (const column of columns) column.sort((a, b) => position.getZ(a) - position.getZ(b));
  return columns;
}

/** Where `value` lies in an ascending list: between `at` and `at + 1`, this share of the way. */
function locate(list: readonly number[], value: number) {
  let at = 0;
  let end = list.length - 1;
  while (end - at > 1) {
    const middle = (at + end) >> 1;
    if (list[middle] <= value) at = middle;
    else end = middle;
  }
  const share = (value - list[at]) / (list[at + 1] - list[at]);
  return { at, share: Math.min(Math.max(share, 0), 1) };
}

/**
 * Makes the function that reads the height of this net. It blends between the four nearest corners, and
 * beyond the edge it gives the height at the edge. Corners may be raised later, but not moved sideways.
 */
export function readHeights(net: THREE.BufferGeometry): SandHeight {
  const position = net.getAttribute('position');
  const columns = sortColumns(position);
  const columnX = columns.map((column) => position.getX(column[0]));
  const rowZ = columns[0].map((corner) => position.getZ(corner));
  return (x, z) => {
    const column = locate(columnX, x);
    const row = locate(rowZ, z);
    const heightIn = (corners: readonly number[]) => {
      const back = position.getY(corners[row.at]);
      const front = position.getY(corners[row.at + 1]);
      return back + (front - back) * row.share;
    };
    const left = heightIn(columns[column.at]);
    const right = heightIn(columns[column.at + 1]);
    return left + (right - left) * column.share;
  };
}
