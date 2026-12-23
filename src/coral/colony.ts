/**
 * What stony and soft corals share: the files in a coral's folder, and one colony standing in its place in
 * the tank.
 */
import * as THREE from 'three/webgpu';
import type { LivingMaterial } from '../render/living-material';
import type { Seat } from '../scene/aquascape';
import type { Ball } from '../scene/part';
import { toTank, twoModels } from '../scene/two-models';
import { loadBlob } from '../util/blob';
import { loadPair, type Pair } from '../util/glb';
import { oncePerName } from '../util/once-per-name';

/** Within this many metres of a coral's surface the detailed model is drawn. */
const CLOSE_UP = 0.75;

/** The part of a coral's .json file used here. */
interface ColonyMeta {
  /** Balls that stand in for the coral, in its own space. */
  spheres: Ball[];
}

/** The files in one folder. */
interface ColonyFiles {
  model: Pair;
  spheres: Ball[];
  /** Gives one of the tables of numbers that belong to the model. */
  table(name: string): Float32Array;
  /** Where colonies made from them stand, so that the nearest coral gets its full model first. */
  places: THREE.Vector3[];
}

/** The materials of the full and of the light model. */
interface ColonyMaterials {
  near: LivingMaterial;
  far: LivingMaterial;
}

/** Loads assets/<folder>: the light model now, the full one later. Species of one folder share it all. */
export const loadColonyFiles = oncePerName(readColonyFiles);

async function readColonyFiles(folder: string, renderer: THREE.WebGPURenderer): Promise<ColonyFiles> {
  const base = `assets/${folder}/${folder}`;
  const places: THREE.Vector3[] = [];
  const [model, { meta, array }] = await Promise.all([
    loadPair(base, renderer, places),
    loadBlob<ColonyMeta>(base),
  ]);
  return { model, spheres: meta.spheres, table: array, places };
}

/**
 * Stands one colony in its seat. All colonies of a species wear the same shape, unless `fit` returns
 * one made for this place; it is called for the light model now and for the full one when it arrives.
 */
export function standColony(
  { model, spheres, places }: ColonyFiles,
  materials: ColonyMaterials,
  { at, turn }: Seat,
  scale: number,
  fit = (shape: THREE.BufferGeometry) => shape,
) {
  const light = fit(model.mid.geometry);
  const standing = twoModels({
    near: new THREE.Mesh(light, materials.near),
    far: new THREE.Mesh(light, materials.far),
    whenFull: (use) => model.whenFull((full) => use(fit(full))),
    within: CLOSE_UP,
  });
  const { object, seenFrom } = standing;
  object.position.copy(at);
  object.rotation.copy(turn);
  object.scale.setScalar(scale);
  places.push(object.position);
  return {
    object,
    centre: standing.centre,
    radius: standing.radius,
    solids: toTank(object, spheres, scale),
    /** Chooses the model for this camera, and says whether it is the full one. */
    seenFrom,
  };
}
