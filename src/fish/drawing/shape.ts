// The shape of a fish model: how its parts are marked, and what the shaders need to know about them.
//
// A model (docs/ASSETS.md) has its nose towards +x and y up, in metres. Its vertex colour is data,
// not a colour:
//   x  0 body, 1 fin        y  fin flex, 0 at its base to 1 at its free edge
//   z  part id / 7          w  translucency
import * as THREE from 'three/webgpu';
import type { Triple } from '../../tank';

/** Part ids, as stored in the vertex colour. */
export const PART = { dorsal: 1, anal: 2, tail: 3, pectoralL: 4, pectoralR: 5, pelvic: 6, eye: 7 };
/** What a part id is divided by to fit into a colour. */
export const PART_IDS = 7;

/** Numbers of the vertices that belong to the fin with this part id. */
function verticesOf(geometry: THREE.BufferGeometry, part: number): number[] {
  const data = geometry.getAttribute('color');
  const vertices: number[] = [];
  for (let i = 0; i < data.count; i++) {
    const isFin = data.getX(i) > 0.5;
    if (isFin && Math.round(data.getZ(i) * PART_IDS) === part) vertices.push(i);
  }
  return vertices;
}

/** Direction in which a pectoral points at rest: from its joint to the middle of its vertices. */
export function restDirection(geometry: THREE.BufferGeometry, part: number, joint: Triple): Triple {
  const position = geometry.getAttribute('position');
  const vertices = verticesOf(geometry, part);
  if (!vertices.length) return [-1, 0, 0]; // no such fin, so nothing will turn about this
  const vertex = new THREE.Vector3();
  const middle = new THREE.Vector3();
  for (const i of vertices) middle.add(vertex.fromBufferAttribute(position, i));
  middle.divideScalar(vertices.length);
  return middle
    .sub(new THREE.Vector3(...joint))
    .normalize()
    .toArray();
}

/**
 * Height of each dorsal and anal vertex above the line where that fin meets the body, so the shader
 * can fold it down. 0 for every other vertex.
 */
export function foldHeights(geometry: THREE.BufferGeometry): Float32Array {
  const position = geometry.getAttribute('position');
  const data = geometry.getAttribute('color');
  const heights = new Float32Array(position.count);
  for (const part of [PART.dorsal, PART.anal]) {
    const vertices = verticesOf(geometry, part);
    const root = vertices
      .filter((i) => data.getY(i) < 0.02) // the fin's base
      .map((i): Point => [position.getX(i), position.getY(i)])
      .sort((a, b) => a[0] - b[0]);
    if (!root.length) continue;
    for (const i of vertices) heights[i] = position.getY(i) - heightAt(root, position.getX(i));
  }
  return heights;
}

type Point = [x: number, y: number];

/** Height at `x` of the line through these points, which are sorted by x. It runs on level at both ends. */
function heightAt(line: readonly Point[], x: number): number {
  // the two neighbours of x, by halving
  let low = 0;
  let high = line.length - 1;
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (line[middle][0] < x) low = middle;
    else high = middle;
  }
  const [x0, y0] = line[low];
  const [x1, y1] = line[high];
  const share = THREE.MathUtils.clamp((x - x0) / Math.max(x1 - x0, 1e-6), 0, 1);
  return y0 + (y1 - y0) * share;
}
