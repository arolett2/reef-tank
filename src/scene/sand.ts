// The sand bed: loads the model, lays it in the tank, and knows how high the sand lies at any point.
import * as THREE from 'three/webgpu';
import { VIEWER } from '../render/layers';
import type { TankSize } from '../tank';
import { fetchFile } from '../util/fetch-file';
import { loadPieces, type Piece } from '../util/glb';
import { fitSand, stretchTo, type Stretch } from './fit-sand';
import { sandMaterial } from './ground-materials';
import { readHeights, type SandHeight } from './sand-height';

/** How near something stands to the sand at x, z: 1 where they touch, 0 from a few millimetres on. */
export type SandContact = (x: number, z: number) => number;

/** One loose grain: x, y, z, yaw, tilt, roll, scale, and which grain model. */
type GrainRow = [number, number, number, number, number, number, number, number];

/** The parts of assets/sand/sand.json used here. */
interface SandInfo {
  /** Width and depth of the bed as it was modelled, in metres. */
  size: [number, number];
  lipGrains: { rows: GrainRow[] };
}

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

/** Darkens the sand surface where something touches it. The shade itself is in ground-materials.ts. */
const shadeSand = (geometry: THREE.BufferGeometry, contactAt: SandContact) => {
  const position = geometry.getAttribute('position');
  const deep = geometry.getAttribute('deep');
  const contact = geometry.getAttribute('contact');
  for (let i = 0; i < position.count; i++) {
    if (deep.getX(i) >= 0) continue; // a cut face against the glass
    contact.setX(i, Math.max(contact.getX(i), contactAt(position.getX(i), position.getZ(i))));
  }
  contact.needsUpdate = true;
};

/** One piece of the sand bed. */
const bedMesh = (piece: Piece) => {
  const bed = new THREE.Mesh(piece.geometry, sandMaterial(piece));
  bed.receiveShadow = true;
  bed.frustumCulled = false;
  bed.updateMatrixWorld(true);
  return bed;
};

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
function lipGrains(models: readonly Piece[], rows: readonly GrainRow[], stretch: Stretch) {
  const pose = new THREE.Object3D();
  return models.flatMap((grain, kind) => {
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
  const [pieces, grainModels, info] = await Promise.all([
    loadPieces('assets/sand/sand.glb'),
    loadPieces('assets/sand/sand-grains.glb'),
    fetchFile('assets/sand/sand.json').then((response) => response.json() as Promise<SandInfo>),
  ]);
  const shapes = pieces.map((piece) => piece.geometry);
  const stretch = stretchTo(size, info.size);
  fitSand(shapes, stretch);
  const heightAt = readHeights(shapes[0]);
  for (const shape of shapes) {
    measureDepth(shape, heightAt);
    const { count } = shape.getAttribute('position');
    shape.setAttribute('contact', new THREE.BufferAttribute(new Float32Array(count), 1));
  }
  return {
    beds: pieces.map(bedMesh),
    grains: lipGrains(grainModels, info.lipGrains.rows, stretch),
    /** The models of single grains; chips of rock use the same shapes. */
    grainModels,
    /** Height of the bed with everything heaped on it so far. */
    heightAt,
    /** Heaps `heap(x, z)` metres of sand on the bed. */
    raise(heap: SandHeight) {
      for (const shape of shapes) raiseSand(shape, heap);
    },
    /** Darkens the bed where something touches it. */
    shade(contactAt: SandContact) {
      for (const shape of shapes) shadeSand(shape, contactAt);
    },
  };
}

export type Sand = Awaited<ReturnType<typeof buildSand>>;
