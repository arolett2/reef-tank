// The sand bed: loads the model, lays it in the tank, and knows how high the sand lies at any point.
import * as THREE from 'three/webgpu';
import { VIEWER } from '../render/layers';
import type { TankSize } from '../tank';
import { fetchFile } from '../util/fetch-file';
import { loadPieces, type Piece } from '../util/glb';
import { fitSand, stretchTo, type Stretch } from './fit-sand';
import { sandMaterial } from './ground-materials';

/** Metres of sand at x, z: up to the surface, or only what is heaped on the bed. */
export type SandHeight = (x: number, z: number) => number;

/** Sand heights on a regular grid over the whole bed, rows from front to back, x ascending. */
interface HeightGrid {
  nx: number;
  nz: number;
  values: number[];
}

/** One loose grain: x, y, z, yaw, tilt, roll, scale, and which grain model. */
type GrainRow = [number, number, number, number, number, number, number, number];

/** The parts of assets/sand/sand.json used here. */
interface SandInfo {
  /** Width and depth of the bed as it was modelled, in metres. */
  size: [number, number];
  height: HeightGrid;
  lipGrains: { rows: GrainRow[] };
}

/** Height of the sand surface as modelled, blended between the four nearest grid values. */
const sandHeight = ({ nx, nz, values }: HeightGrid, size: TankSize, x: number, z: number) => {
  // The grid is read by the share of the width and depth, so it stretches with the bed.
  const u = Math.min(Math.max(x / size.width + 0.5, 0), 0.9999) * (nx - 1);
  const v = Math.min(Math.max(-z / size.depth, 0), 0.9999) * (nz - 1);
  const i = Math.floor(u);
  const j = Math.floor(v);
  const a = u - i;
  const b = v - j;
  const at = (column: number, row: number) => values[row * nx + column];
  const front = at(i, j) * (1 - a) + at(i + 1, j) * a;
  const back = at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a;
  return front * (1 - b) + back * b;
};

/** Gives every vertex its depth below the sand surface in mm; -1 for those that belong to the top. */
const measureDepth = (geometry: THREE.BufferGeometry, heightAt: SandHeight) => {
  const position = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  const depth = new Float32Array(position.count);
  for (let i = 0; i < position.count; i++) {
    const upright = Math.abs(normal.getY(i)) < 0.3;
    depth[i] = upright
      ? Math.max(heightAt(position.getX(i), position.getZ(i)) - position.getY(i), 0) * 1e3
      : -1;
  }
  geometry.setAttribute('deep', new THREE.BufferAttribute(depth, 1));
};

/** Raises the sand surface by `heap(x, z)` metres and tilts its normals to match. */
const raiseSand = (geometry: THREE.BufferGeometry, heap: SandHeight) => {
  const position = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  const deep = geometry.getAttribute('deep');
  const step = 0.002; // metres either side, for the slope
  const tilted = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    if (deep.getX(i) >= 0) continue; // a cut face against the glass
    const x = position.getX(i);
    const z = position.getZ(i);
    const raise = heap(x, z);
    if (raise < 1e-4) continue;
    position.setY(i, position.getY(i) + raise);
    tilted
      .set(
        normal.getX(i) - (heap(x + step, z) - heap(x - step, z)) / (2 * step),
        normal.getY(i),
        normal.getZ(i) - (heap(x, z + step) - heap(x, z - step)) / (2 * step),
      )
      .normalize();
    normal.setXYZ(i, tilted.x, tilted.y, tilted.z);
  }
  position.needsUpdate = true;
  normal.needsUpdate = true;
};

/** One piece of the sand bed. */
const bedMesh = (piece: Piece) => {
  const bed = new THREE.Mesh(piece.geometry, sandMaterial(piece));
  bed.receiveShadow = true;
  bed.frustumCulled = false;
  bed.updateMatrixWorld(true);
  return bed;
};

/** The models of single grains, and of the chips that lie among them. */
export const loadGrains = () => loadPieces('assets/sand/sand-grains.glb');

/** Many copies of one small grain, seen by the viewer only. */
export const grainMesh = (
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  places: readonly THREE.Matrix4[],
) => {
  const mesh = new THREE.InstancedMesh(geometry, material, places.length);
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  mesh.layers.set(VIEWER);
  places.forEach((place, i) => mesh.setMatrixAt(i, place));
  return mesh;
};

/**
 * Loose grains along the front lip, where the eye is nearest the sand. Their places move with the bed;
 * the grains themselves keep their size.
 */
async function lipGrains(rows: readonly GrainRow[], stretch: Stretch) {
  const grains = await loadGrains();
  const pose = new THREE.Object3D();
  return grains.flatMap((grain, kind) => {
    const own = rows.filter((row) => row[7] === kind);
    if (!own.length) return [];
    const places = own.map(([x, y, z, yaw, tilt, roll, scale]) => {
      pose.position.set(x * stretch.x, y, z * stretch.z);
      pose.rotation.set(tilt, yaw, roll, 'YXZ');
      pose.scale.setScalar(scale);
      pose.updateMatrix();
      return pose.matrix.clone();
    });
    return [grainMesh(grain.geometry, sandMaterial(grain), places)];
  });
}

/** Loads the sand and lays the bed, with loose grains along the front. */
export async function buildSand(size: TankSize) {
  // Two pieces: the top, and the cut faces against the glass with their own layered texture.
  const pieces = await loadPieces('assets/sand/sand.glb');
  const info: SandInfo = await (await fetchFile('assets/sand/sand.json')).json();
  const heightAt: SandHeight = (x, z) => sandHeight(info.height, size, x, z);
  const shapes = pieces.map((piece) => piece.geometry);
  const stretch = stretchTo(size, info.size);
  fitSand(shapes, stretch);
  for (const shape of shapes) measureDepth(shape, heightAt);
  return {
    beds: pieces.map(bedMesh),
    grains: await lipGrains(info.lipGrains.rows, stretch),
    /** Height of the bed before anything was heaped on it. */
    heightAt,
    /** Heaps `heap(x, z)` metres of sand on the bed. */
    raise(heap: SandHeight) {
      for (const shape of shapes) raiseSand(shape, heap);
    },
  };
}

export type Sand = Awaited<ReturnType<typeof buildSand>>;
