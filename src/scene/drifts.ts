// Where rock and coral meet the sand. The current heaps the sand a few millimetres against their foot,
// and chips off the rock collect there. A clean cut line would look like a model set down on a table.
import * as THREE from 'three/webgpu';
import type { TankSize } from '../tank';
import { randomShares } from '../util/random';
import { findFootprint, type Footprint } from './footprint';
import { chipMaterial } from './ground-materials';
import { grainMesh, type Sand, type SandContact } from './sand';
import type { SandHeight } from './sand-height';

/** Chips keep this far from the glass, in metres. */
const CHIP_GAP = 0.004;

/** Radius of a usual chip before it is scaled, in metres. */
const CHIP_RADIUS = 0.0013;

/** Chips tried for each point of a footprint. Many are dropped, see `scatterChips`. */
const CHIPS_PER_POINT = 3;

/** Height of the heaped sand above the bed: falls off over 13 mm from the foot. */
const heapAround =
  (foot: Footprint, high: number): SandHeight =>
  (x, z) => {
    const nearness = Math.exp(-foot.distance(x, z) / 0.013);
    // the sines make some stretches higher than others
    return nearness * high * (0.62 + 0.38 * Math.sin(x * 71 + Math.sin(z * 53) * 1.7) * Math.cos(z * 64));
  };

/** Where the sand is shaded by what stands on it: most at the foot, and no more from 7 mm on. */
const contactAround =
  (foot: Footprint): SandContact =>
  (x, z) =>
    1 - THREE.MathUtils.smoothstep(foot.distance(x, z), 0, 0.007);

/** Whether a chip at x, z would touch the glass, or lie beyond it. */
const atGlass = ({ width, depth }: TankSize, x: number, z: number) =>
  Math.abs(x) > width / 2 - CHIP_GAP || z > -CHIP_GAP || z < CHIP_GAP - depth;

/**
 * Poses for chips of rock gathered round a foot, one list per chip model. They lie on the sand as it
 * is now. The random draws come from a fixed seed, so their order decides the picture.
 */
const scatterChips = (sand: Sand, size: TankSize, { points, distance }: Footprint) => {
  const kinds = sand.grainModels.length;
  const pose = new THREE.Object3D();
  const places: THREE.Matrix4[][] = Array.from({ length: kinds }, () => []);
  const random = randomShares(9);
  for (let i = 0; i < points.length * CHIPS_PER_POINT; i++) {
    const from = points[Math.floor(random() * points.length)];
    const angle = from.outward + (random() - 0.5) * Math.PI;
    const chipScale = 0.8 + random() ** 5 * 2.1; // most are small
    // Its middle keeps its own radius away, so that it lies beside the foot and does not stick in it.
    const offset = CHIP_RADIUS * chipScale - Math.log(1 - random() * 0.98) * 0.0085;
    const x = from.x + Math.cos(angle) * offset;
    const z = from.z + Math.sin(angle) * offset;
    // Chips that come too near to another part of the foot, or to the glass, are dropped.
    if (Math.abs(distance(x, z) - offset) > 0.0015 || atGlass(size, x, z)) continue;
    // Gathered in drifts, not a tidy ring.
    if (Math.sin(x * 47 + 1) * Math.sin(z * 59) < random() * 1.6 - 1.1) continue;
    pose.position.set(x, sand.heightAt(x, z) + 0.0001, z);
    pose.rotation.set(random() * 6, random() * 6, random() * 6);
    pose.scale.setScalar(chipScale);
    pose.updateMatrix();
    places[Math.floor(random() * kinds)].push(pose.matrix.clone());
  }
  return places;
};

/** Heaps the sand up to `high` metres against these bodies. Returns the chips that lie on it. */
export function heapSand(sand: Sand, size: TankSize, bodies: readonly THREE.Object3D[], high: number) {
  sand.raise(heapAround(findFootprint(bodies, sand.heightAt), high));
  // The heap buries the foot, so the sand now ends higher up, where a rock or coral is often wider.
  const foot = findFootprint(bodies, sand.heightAt);
  sand.shade(contactAround(foot));
  const places = scatterChips(sand, size, foot);
  return sand.grainModels.flatMap((chip, kind) =>
    places[kind].length ? [grainMesh(chip.geometry, chipMaterial(chip, kind), places[kind])] : [],
  );
}
