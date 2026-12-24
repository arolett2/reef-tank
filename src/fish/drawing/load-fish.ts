// The fish as one part of the tank. src/fish/mind.ts decides where each fish is and how it moves;
// this folder turns those numbers into bent, coloured meshes:
//   model.ts      loads the files of a model
//   shape.ts      how a model marks its fins and eyes, and measures of them
//   pose-rows.ts  sends the pose of every fish to the graphics card
//   swim.ts       vertex stage: beats the fins, turns the eyes, bends the spine
//   skin.ts       fragment stage: colour and shine
//   shoal.ts      all fish of one species in one draw
//   flakes.ts     the food
import * as THREE from 'three/webgpu';
import type { Ball, Frame, Host, ScenePart, Spot, TankContext } from '../../scene/part';
import type { SoftCrown } from '../field';
import { Mind } from '../mind';
import type { Pose } from '../pose';
import type { StockGroup } from '../species/species';
import { buildFlakes } from './flakes';
import { loadModel, type FishModel } from './model';
import { buildShoal } from './shoal';
import { moveGrain } from './skin';

/** The models of the fish by name. Species that share a model share its files. */
type FishModels = ReadonlyMap<string, FishModel>;

/** Loads every model that these fish need. */
export async function loadFishModels(stock: readonly StockGroup[]): Promise<FishModels> {
  const names = [...new Set(stock.map(({ species }) => species.model))];
  return new Map(await Promise.all(names.map(async (name) => [name, await loadModel(name)] as const)));
}

/** What the fish live among, and who they are. */
interface FishWorld {
  models: FishModels;
  current: 1 | -1;
  stock: readonly StockGroup[];
  solids: readonly Ball[];
  /** Every coral with tentacles; the first is the one that some of them live in. */
  hosts: readonly [Host, ...Host[]];
}

/** The fish as the rest of the app sees them. */
export interface FishPart extends ScenePart {
  spots: Spot[];
  mind: Mind;
  /** Moves the fish on, sends their poses to the graphics card and makes room among the tentacles. */
  update(frame: Frame): void;
  /** Drops food on the water at this place. */
  feed(x: number, z: number): void;
  /** 0 day, 1 night. */
  setNight(share: number): void;
  startle(at: THREE.Vector3): void;
  /** How many triangles all fish have together. */
  triangles: number;
}

/** Which life the fish live: the same number gives the same one. */
const SEED = 7;
/** Fish push a coral's tentacles aside from this far outside it, in metres. */
const REACH_ROUND_HOST = 0.12;
/** The fish's clock may differ this much from the tank's before the water is set right, in seconds. */
const CLOCK_SLACK = 0.1;

// Steps of 1/60 s that the fish swim unseen.
const SETTLE_STEPS = 1500; // 25 s, so they are already spread out when the light comes on
const BEDTIME_STEPS = 5400; // 90 s, enough to find their places when the tank opens at night

/** Lets the fish settle, and returns what the tank needs to show and disturb them. */
export function buildFish(
  { size, lights }: TankContext,
  { models, current, stock, solids, hosts }: FishWorld,
): FishPart {
  const [host, ...otherHosts] = hosts.map(crownOf);
  const mind = new Mind({ size, current, stock, solids, host, otherHosts }, SEED);
  const swimUnseen = (steps: number) => {
    for (let i = 0; i < steps; i++) mind.step();
  };
  swimUnseen(SETTLE_STEPS);

  const groups = oneGroupPerSpecies(stock);
  const shoals = groups.map((group) => buildShoal(group, models.get(group.species.model)!, mind, lights));
  const flakes = buildFlakes(mind);
  const object = new THREE.Group();
  object.add(...shoals.map((shoal) => shoal.object), flakes.mesh);
  for (const shoal of shoals) shoal.write();

  let seen = false;
  return {
    object,
    spots: fishSpots(mind),
    mind,
    triangles: shoals.reduce((sum, { triangles }) => sum + triangles, 0),
    update({ time, dt }) {
      seen = true;
      const lead = time - mind.time;
      if (Math.abs(lead - mind.waterLead) > CLOCK_SLACK) mind.waterLead = lead;
      mind.advance(dt);
      moveGrain();
      for (const shoal of shoals) shoal.write();
      flakes.write();
      for (const { at, radius, part } of hosts) part(mind.bodies(at.toArray(), radius + REACH_ROUND_HOST));
    },
    feed: (x, z) => mind.feed(x, z),
    startle: (point) => mind.startle(point.toArray()),
    setNight(share) {
      mind.setNight(share);
      if (!seen && share > 0.5) swimUnseen(BEDTIME_STEPS);
    },
  };
}

/** The coral as the fish know it. */
const crownOf = ({ at, radius, top }: Host): SoftCrown => ({ at: at.toArray(), radius, top });

/** Two groups of one species are drawn together. */
const oneGroupPerSpecies = (stock: readonly StockGroup[]) => [
  ...new Map(stock.map((group) => [group.kind, group])).values(),
];

/** One spot per fish that the camera can lean in on and follow. */
function fishSpots(mind: Mind): Spot[] {
  const pose = {} as Pose;
  return mind.fish.map(({ id, kind, species, position, length }) => {
    const at = new THREE.Vector3(...position);
    return {
      kind,
      name: species.name,
      at,
      radius: length * 0.6,
      close: species.close,
      moving: () => {
        mind.pose(id, pose);
        return at.set(pose.x, pose.y, pose.z);
      },
    };
  });
}
