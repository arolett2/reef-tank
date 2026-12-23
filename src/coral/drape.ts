/** Lays a flat, soft colony over uneven rock, like a cloth. Plain geometry: no shaders here. */
import * as THREE from 'three/webgpu';
import type { HeightAt, Seat } from '../scene/aquascape';

/** The rock is measured on a square grid of this many points a side. */
const GRID = 29;
/** The mat follows the rock at most this far down and up, in metres. */
const DEEPEST = -0.03;
const HIGHEST = 0.012;
/** Distance to either side at which the slope is measured, in metres. */
const SLOPE_STEP = 0.001;

/** Mean of a grid point and its neighbours, the point itself counting double. Edges use what is there. */
function meanAround(heights: Float32Array, column: number, row: number) {
  let sum = 0;
  let total = 0;
  for (let y = Math.max(row - 1, 0); y <= Math.min(row + 1, GRID - 1); y++)
    for (let x = Math.max(column - 1, 0); x <= Math.min(column + 1, GRID - 1); x++) {
      const weight = x === column && y === row ? 2 : 1;
      sum += heights[y * GRID + x] * weight;
      total += weight;
    }
  return sum / total;
}

/** Three passes of smoothing over the whole grid. */
function smoothGrid(heights: Float32Array) {
  for (let pass = 0; pass < 3; pass++) {
    const before = heights.slice();
    for (let row = 0; row < GRID; row++)
      for (let column = 0; column < GRID; column++)
        heights[row * GRID + column] = meanAround(before, column, row);
  }
}

/** Turns a grid that covers `box` into a height at any point: bilinear between the grid points. */
function between(heights: Float32Array, box: THREE.Box3): HeightAt {
  const { clamp } = THREE.MathUtils;
  const width = box.max.x - box.min.x;
  const depth = box.max.z - box.min.z;
  return (x, z) => {
    const u = clamp((x - box.min.x) / width, 0, 0.9999) * (GRID - 1);
    const v = clamp((z - box.min.z) / depth, 0, 0.9999) * (GRID - 1);
    const column = Math.floor(u);
    const row = Math.floor(v);
    const a = u - column;
    const b = v - row;
    const corner = row * GRID + column;
    return (
      (heights[corner] * (1 - a) + heights[corner + 1] * a) * (1 - b) +
      (heights[corner + GRID] * (1 - a) + heights[corner + GRID + 1] * a) * b
    );
  };
}

/**
 * Measures the rock under a shape's footprint. Returns its smoothed height above the coral's own
 * origin, in the coral's space.
 */
function rockUnder(shape: THREE.BufferGeometry, seat: Seat, scale: number, rockHeight: HeightAt): HeightAt {
  shape.computeBoundingBox();
  const box = shape.boundingBox!;
  const pose = new THREE.Matrix4().compose(
    seat.at,
    new THREE.Quaternion().setFromEuler(seat.turn),
    new THREE.Vector3(scale, scale, scale),
  );
  const width = box.max.x - box.min.x;
  const depth = box.max.z - box.min.z;
  const heights = new Float32Array(GRID * GRID);
  const point = new THREE.Vector3();
  for (let row = 0; row < GRID; row++)
    for (let column = 0; column < GRID; column++) {
      const x = box.min.x + (width * column) / (GRID - 1);
      const z = box.min.z + (depth * row) / (GRID - 1);
      point.set(x, 0, z).applyMatrix4(pose);
      const height = (rockHeight(point.x, point.z) - point.y) / scale;
      heights[row * GRID + column] = THREE.MathUtils.clamp(height, DEEPEST, HIGHEST);
    }
  smoothGrid(heights);
  return between(heights, box);
}

/**
 * Raises every point of a shape by the height of the rock under it and tilts the normals to match.
 * The attribute `home` tells polyps (w = 1) from the mat between them (w = 0).
 */
function raise(shape: THREE.BufferGeometry, height: HeightAt) {
  const positions = shape.getAttribute('position');
  const normals = shape.getAttribute('normal');
  const homes = shape.getAttribute('home');
  const normal = new THREE.Vector3();
  for (let i = 0; i < positions.count; i++) {
    // A polyp is lifted as a whole, by the height at its middle, and stays upright; the mat follows
    // the rock point by point.
    const onPolyp = homes.getW(i) > 0.5;
    const x = onPolyp ? homes.getX(i) : positions.getX(i);
    const z = onPolyp ? homes.getZ(i) : positions.getZ(i);
    if (!onPolyp) {
      const slopeX = (height(x + SLOPE_STEP, z) - height(x - SLOPE_STEP, z)) / (2 * SLOPE_STEP);
      const slopeZ = (height(x, z + SLOPE_STEP) - height(x, z - SLOPE_STEP)) / (2 * SLOPE_STEP);
      normal.fromBufferAttribute(normals, i);
      normal.set(normal.x - slopeX * normal.y, normal.y, normal.z - slopeZ * normal.y).normalize();
      normals.setXYZ(i, normal.x, normal.y, normal.z);
    }
    const y = height(x, z);
    positions.setY(i, positions.getY(i) + y);
    homes.setY(i, homes.getY(i) + y);
  }
}

/**
 * Prepares to lay a colony over the rock at its seat. Returns a function that gives a laid copy of
 * one version of the model and leaves the original as it is, for the next colony. Measuring the rock
 * takes over a second, so it is done once, with `shape`, for all versions.
 */
export function drape(shape: THREE.BufferGeometry, seat: Seat, scale: number, rockHeight: HeightAt) {
  const height = rockUnder(shape, seat, scale, rockHeight);
  return (version: THREE.BufferGeometry) => {
    const laid = version.clone();
    raise(laid, height);
    return laid;
  };
}
