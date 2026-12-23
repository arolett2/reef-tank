// Where a rock or coral passes through the surface of the sand. The balls that stand in for it are only
// good to a few millimetres, which is enough for fish but not for sand that has to meet the model
// without a gap. So this looks at the corners of the model itself.
import * as THREE from 'three/webgpu';
import { VIEWER } from '../render/layers';
import type { SandHeight } from './sand-height';

/** A corner of the model that lies in the surface of the sand. */
interface FootPoint {
  x: number;
  z: number;
  /** Which way the model faces there, seen from above: an angle in radians, 0 along x, a quarter turn along z. */
  outward: number;
}

export interface Footprint {
  points: readonly FootPoint[];
  /** Metres from x, z to the nearest point; Infinity if there is none within `REACH`. */
  distance(x: number, z: number): number;
}

/** A corner counts as lying in the surface if it is this near to it, in metres. */
const NEAR_SURFACE = 0.0025;

/** Of all corners in a square of this width, one is enough. */
const SPACING = 0.003;

/** Nothing further away than this from a foot takes notice of it, in metres. */
const REACH = 0.08;

const cellName = (column: number, row: number) => `${column},${row}`;

/** The points where these meshes pass through sand of the given height, at most one per square. */
function findPoints(meshes: readonly THREE.Mesh[], sandHeight: SandHeight) {
  const points = new Map<string, FootPoint>();
  const at = new THREE.Vector3();
  const facing = new THREE.Vector3();
  for (const mesh of meshes) {
    mesh.updateWorldMatrix(true, false);
    const position = mesh.geometry.getAttribute('position');
    const normal = mesh.geometry.getAttribute('normal');
    for (let i = 0; i < position.count; i++) {
      at.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
      if (Math.abs(at.y - sandHeight(at.x, at.z)) > NEAR_SURFACE) continue;
      const square = cellName(Math.floor(at.x / SPACING), Math.floor(at.z / SPACING));
      if (points.has(square)) continue;
      facing.fromBufferAttribute(normal, i).transformDirection(mesh.matrixWorld);
      points.set(square, { x: at.x, z: at.z, outward: Math.atan2(facing.z, facing.x) });
    }
  }
  return [...points.values()];
}

/**
 * Measures the distance to the nearest point. The points are sorted into cells as wide as `REACH`, so
 * only the nine cells around a place have to be searched.
 */
function distanceTo(points: readonly FootPoint[]) {
  const cells = new Map<string, FootPoint[]>();
  for (const point of points) {
    const name = cellName(Math.floor(point.x / REACH), Math.floor(point.z / REACH));
    const cell = cells.get(name);
    if (cell) cell.push(point);
    else cells.set(name, [point]);
  }
  return (x: number, z: number) => {
    const column = Math.floor(x / REACH);
    const row = Math.floor(z / REACH);
    let nearest = Infinity;
    for (let i = column - 1; i <= column + 1; i++) {
      for (let j = row - 1; j <= row + 1; j++) {
        for (const point of cells.get(cellName(i, j)) ?? []) {
          nearest = Math.min(nearest, (x - point.x) ** 2 + (z - point.z) ** 2);
        }
      }
    }
    return nearest < REACH ** 2 ? Math.sqrt(nearest) : Infinity;
  };
}

/** Finds where the meshes of `bodies` stand in sand of this height. */
export function findFootprint(bodies: readonly THREE.Object3D[], sandHeight: SandHeight): Footprint {
  const meshes: THREE.Mesh[] = [];
  for (const body of bodies) {
    body.traverse((part) => {
      // Only the light model: the full one, for the viewer alone, arrives at no fixed moment, and the sand
      // should be the same on every visit.
      if (part instanceof THREE.Mesh && !part.layers.isEnabled(VIEWER)) meshes.push(part);
    });
  }
  const points = findPoints(meshes, sandHeight);
  return { points, distance: distanceTo(points) };
}
