// Builds the ground of the tank: the sand bed and the rocks on it. Where the rocks stand is given by
// the tank's definition in src/tanks. Whatever is placed later asks here where the surface is.
import * as THREE from 'three/webgpu';
import type { ReefLights } from '../render/water';
import { SAND_DEPTH, type TankSize } from '../tank';
import { fetchFile } from '../util/fetch-file';
import { loadPair, type Pair } from '../util/glb';
import { loadPicture } from '../util/picture';
import { heapSand } from './drifts';
import { rockMaterial } from './ground-materials';
import type { Ball, TankContext } from './part';
import { buildSand } from './sand';
import { toTank, twoModels } from './two-models';

/**
 * Where a rock stands. Its height is never given: it is lowered onto the sand and rock below. Rocks
 * are set down in the order of their list, so a later one may lie on an earlier one.
 */
export interface RockPlace {
  /** Which scanned rock: assets/rock/rock-<id>.glb. */
  id: number;
  x: number;
  z: number;
  /** Rotation about the vertical, in radians. */
  turn: number;
  /** How far the rock is pushed down into what it stands on, in metres. */
  sink: number;
}

/** Height of the rock at x, z in the tank, in metres. */
export type HeightAt = (x: number, z: number) => number;

/** The pose of a colony on the ground: where its foot is and how it is turned. */
export interface Seat {
  at: THREE.Vector3;
  turn: THREE.Euler;
}

/** Metres from the ball round a rock at which its full model takes over from the light one. */
const FULL_MODEL_WITHIN = 0.7;

/** How high the sand drifts against the rocks, in metres. */
const ROCK_DRIFT = 0.0062;

/**
 * Finds the surface by ray, so everything rests on what is really there: the given meshes, as they
 * are now.
 */
function surfaceProbe(meshes: THREE.Mesh[], size: TankSize) {
  const ray = new THREE.Raycaster();
  ray.layers.enableAll();

  /** Median height and mean slope over a small patch: one ray would fall into a pore. */
  const ground = (x: number, z: number, spread = 0.012) => {
    const points: THREE.Vector3[] = [];
    const normal = new THREE.Vector3();
    // One ray in the middle, eight in a ring round it.
    for (let i = 0; i < 9; i++) {
      const radius = i ? spread : 0;
      const angle = (i * Math.PI) / 4;
      ray.set(
        new THREE.Vector3(x + Math.cos(angle) * radius, size.water, z + Math.sin(angle) * radius),
        new THREE.Vector3(0, -1, 0),
      );
      const hit = ray.intersectObjects(meshes, false)[0];
      if (hit) {
        points.push(hit.point);
        normal.add(hit.face!.normal.clone().transformDirection(hit.object.matrixWorld));
      }
    }
    if (!points.length) return { y: SAND_DEPTH, normal: new THREE.Vector3(0, 1, 0) };
    const heights = points.map((point) => point.y).sort((a, b) => a - b);
    return { y: heights[heights.length >> 1], normal: normal.normalize() };
  };

  /**
   * Rock height at a point for something lying on the ledge at height `y`: looks down from just
   * above, so an arch overhead does not count.
   */
  const under =
    (y: number): HeightAt =>
    (x, z) => {
      ray.set(new THREE.Vector3(x, y + 0.022, z), new THREE.Vector3(0, -1, 0));
      return ray.intersectObjects(meshes, false)[0]?.point.y ?? y - 0.05;
    };

  /** Pose for a colony: seated on the ground, leaning partly with it. */
  const seat = (x: number, z: number, turn: number, lean: number, sink: number): Seat => {
    const floor = ground(x, z);
    const up = new THREE.Vector3(0, 1, 0);
    const axis = up.clone().lerp(floor.normal, lean).normalize();
    const rotation = new THREE.Quaternion()
      .setFromUnitVectors(up, axis)
      .multiply(new THREE.Quaternion().setFromAxisAngle(up, turn));
    return {
      at: new THREE.Vector3(x, floor.y, z).addScaledVector(axis, -sink),
      turn: new THREE.Euler().setFromQuaternion(rotation),
    };
  };

  return { ground, under, seat };
}

type SurfaceProbe = ReturnType<typeof surfaceProbe>;

/** A tiling height picture of fine grain, for the surface of the rocks. */
async function loadGrainPicture() {
  const grain = await loadPicture('assets/sand/sand-height.jpg');
  grain.wrapS = THREE.RepeatWrapping;
  grain.wrapT = THREE.RepeatWrapping;
  grain.anisotropy = 8;
  return grain;
}

/** The balls that stand in for a rock, in its own space. */
async function loadRockBalls() {
  const info: { pieces: { id: string; spheres: Ball[] }[] } = await (
    await fetchFile('assets/rock/rock.json')
  ).json();
  return (id: number) => {
    const rock = info.pieces.find((piece) => piece.id === `rock-${id}`);
    if (!rock) throw new Error(`assets/rock/rock.json has no rock-${id}`);
    return rock.spheres;
  };
}

/** A rock in its two versions, lowered onto what is below it. */
function placeRock(
  { x, z, turn, sink }: RockPlace,
  { close, mid, whenFull }: Pair,
  lights: ReefLights,
  grain: THREE.Texture,
  surface: SurfaceProbe,
) {
  const near = new THREE.Mesh(close.geometry, rockMaterial(close, lights, grain));
  const far = new THREE.Mesh(mid.geometry, rockMaterial(mid, lights, null));
  const model = twoModels({ near, far, whenFull, within: FULL_MODEL_WITHIN });
  const floor = surface.ground(x, z, 0.05);
  model.object.position.set(x, floor.y - sink, z);
  model.object.rotation.y = turn;
  model.object.updateMatrixWorld(true);
  return { model, far };
}

/**
 * Builds rock and sand. In the result, `seat` and `under` find the surface for whatever is placed next,
 * and `solids` are the rocks as balls for the fish to steer round.
 */
export async function buildReef({ size, lights, renderer }: TankContext, places: readonly RockPlace[]) {
  const object = new THREE.Group();
  const sand = await buildSand(size);
  const bed: THREE.Mesh[] = [...sand.beds, ...sand.grains];
  object.add(...bed);
  const ground: THREE.Mesh[] = [...sand.beds];
  const surface = surfaceProbe(ground, size);
  const solids: Ball[] = [];

  const grain = await loadGrainPicture();
  const ballsOf = await loadRockBalls();
  const pairs = await Promise.all(
    places.map(({ id, x, z }) =>
      loadPair(`assets/rock/rock-${id}`, renderer, [new THREE.Vector3(x, 0.15, z)]),
    ),
  );
  const rocks = places.map((place, i) => {
    const { model, far } = placeRock(place, pairs[i], lights, grain, surface);
    object.add(model.object);
    ground.push(far); // the next rock may lie on this one
    solids.push(...toTank(model.object, ballsOf(place.id)));
    return model;
  });

  /** Gathers sand, up to `high` metres, and chips of rock round things that stand in it. */
  const bank = (bodies: readonly THREE.Object3D[], high: number) => {
    const chips = heapSand(sand, size, bodies, high);
    bed.push(...chips);
    if (chips.length) object.add(...chips);
  };
  const rockObjects = rocks.map((rock) => rock.object);
  bank(rockObjects, ROCK_DRIFT);

  return {
    object,
    solids,
    seat: surface.seat,
    under: surface.under,
    bank,
    rocks: rockObjects,
    /** Everything that lies on the floor: the sand, then loose grains, then the chips that `bank` adds. */
    bed: bed as readonly THREE.Mesh[],
    seenFrom(camera: THREE.PerspectiveCamera) {
      for (const rock of rocks) rock.seenFrom(camera);
    },
  };
}

export type Reef = Awaited<ReturnType<typeof buildReef>>;
