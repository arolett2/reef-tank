// Where rock and coral meet the sand. The current heaps the sand a few millimetres against their foot,
// and chips off the rock collect there. A clean cut line would look like a model set down on a table.
import * as THREE from 'three/webgpu';
import { SAND_DEPTH, type TankSize } from '../tank';
import { chipMaterial } from './ground-materials';
import type { Ball } from './part';
import { grainMesh, loadGrains, type SandHeight, type Sand } from './sand';

/** How sand gathers round something that stands in it. */
export interface Drift {
  /** How high it is heaped, in metres. */
  high: number;
  /** Whether chips of rock collect there too. */
  chips: boolean;
}

/** The circle in which a solid ball cuts the sand surface. */
interface Foot {
  x: number;
  z: number;
  radius: number;
}

/** Chips keep this far from the glass, in metres. */
const CHIP_GAP = 0.004;

/** Where the balls stand in the sand; those that only just touch it are left out. */
const findFeet = (balls: readonly Ball[]): Foot[] =>
  balls
    .map(([x, y, z, radius]) => ({
      x,
      z,
      radius: Math.sqrt(Math.max(radius * radius - (y - SAND_DEPTH) ** 2, 0)),
    }))
    .filter((foot) => foot.radius > 0.004);

/** Distance to the nearest foot in metres, at most 1; negative inside one. */
const distanceToFeet = (feet: readonly Foot[], x: number, z: number) => {
  let distance = 1;
  for (const foot of feet) {
    distance = Math.min(distance, Math.hypot(x - foot.x, z - foot.z) - foot.radius);
  }
  return distance;
};

/** Height of the heaped sand above the bed: falls off over 13 mm from the nearest foot. */
const heapAround =
  (feet: readonly Foot[], high: number): SandHeight =>
  (x, z) => {
    const nearness = Math.exp(-Math.max(distanceToFeet(feet, x, z), 0) / 0.013);
    // the sines make some stretches higher than others
    return nearness * high * (0.62 + 0.38 * Math.sin(x * 71 + Math.sin(z * 53) * 1.7) * Math.cos(z * 64));
  };

/** Whether a chip at x, z would touch the glass, or lie beyond it. */
const atGlass = ({ width, depth }: TankSize, x: number, z: number) =>
  Math.abs(x) > width / 2 - CHIP_GAP || z > -CHIP_GAP || z < CHIP_GAP - depth;

/**
 * Poses for chips of rock gathered round the feet, one list per chip model. `surface(x, z)` is the
 * height of the heaped sand. The random draws come from a fixed seed, so their order decides the
 * picture.
 */
const scatterChips = (feet: readonly Foot[], kinds: number, size: TankSize, surface: SandHeight) => {
  const pose = new THREE.Object3D();
  const places: THREE.Matrix4[][] = Array.from({ length: kinds }, () => []);
  let seed = 9;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  for (let i = 0; i < 6000 && feet.length; i++) {
    const foot = feet[Math.floor(random() * feet.length)];
    const angle = random() * Math.PI * 2;
    const offset = -Math.log(1 - random() * 0.98) * 0.0085;
    const x = foot.x + Math.cos(angle) * (foot.radius + offset);
    const z = foot.z + Math.sin(angle) * (foot.radius + offset);
    const big = random() ** 5;
    // Chips inside another foot or at the glass are dropped.
    if (Math.abs(distanceToFeet(feet, x, z) - offset) > 0.0015 || atGlass(size, x, z)) continue;
    // Gathered in drifts, not a tidy ring.
    if (Math.sin(x * 47 + 1) * Math.sin(z * 59) < random() * 1.6 - 1.1) continue;
    pose.position.set(x, surface(x, z) + 0.0001, z);
    pose.rotation.set(random() * 6, random() * 6, random() * 6);
    pose.scale.setScalar(0.8 + big * 2.1);
    pose.updateMatrix();
    places[Math.floor(random() * kinds)].push(pose.matrix.clone());
  }
  return places;
};

/** Heaps the sand against these balls. Returns the chips that lie on it, if any were asked for. */
export async function heapSand(sand: Sand, size: TankSize, balls: readonly Ball[], { high, chips }: Drift) {
  const feet = findFeet(balls);
  const heap = heapAround(feet, high);
  sand.raise(heap);
  if (!chips) return [];
  const models = await loadGrains();
  const places = scatterChips(feet, models.length, size, (x, z) => sand.heightAt(x, z) + heap(x, z));
  return models.flatMap((chip, kind) =>
    places[kind].length ? [grainMesh(chip.geometry, chipMaterial(chip, kind), places[kind])] : [],
  );
}
