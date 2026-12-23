// Builds everything in the scene from a tank's definition.
import * as THREE from 'three/webgpu';
import { plantCorals } from '../coral/plant';
import type { Colony } from '../coral/species/species';
import { loadFish, type FishPart } from '../fish/drawing/load-fish';
import { stockFor } from '../fish/species';
import { flow, night } from '../life-flow';
import { VIEWER } from '../render/layers';
import { MIXES, type Hour } from '../render/reef-light';
import { setGlassOutline } from '../render/stage';
import { ReefLights } from '../render/water';
import { buildReef, type Reef } from '../scene/aquascape';
import { buildHardware } from '../scene/hardware';
import type { Ball, ScenePart, Spot, TankContext } from '../scene/part';
import { buildShell, type ShellParts } from '../scene/shell';
import { waterVeil } from '../scene/water-veil';
import type { TankDefinition } from '../tanks/definition';
import type { Options } from './options';

/** A running tank: its parts, and those of them that the camera, the buttons or the tour need by name. */
export interface Tank {
  definition: TankDefinition;
  renderer: THREE.WebGPURenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  lights: ReefLights;
  /** Everything in the scene except the light, in the order it is updated. */
  parts: readonly ScenePart[];
  /** What a visitor can lean in on: the host, the other corals, then the fish. */
  spots: readonly Spot[];
  /** What the fish steer round. */
  solids: readonly Ball[];
  shell: ScenePart & { parts: ShellParts };
  reef: Reef;
  /** The coral that fish live in; it is not among `corals`. */
  host: Colony;
  corals: readonly Colony[];
  /** Null when the address leaves them out. */
  fish: FishPart | null;
  hardware: ScenePart;
}

/** How much of a night an hour is for everything alive in the tank: 0 is day, 1 is night. */
export const nightAt = (hour: Hour) => (hour === 'moon' ? 1 : 0);

function createCamera() {
  const camera = new THREE.PerspectiveCamera(38, 1, 0.02, 4);
  camera.layers.enable(VIEWER);
  return camera;
}

/** The parts wait for each other: corals stand on the finished rock, and fish steer round everything. */
export async function buildTank(renderer: THREE.WebGPURenderer, options: Options): Promise<Tank> {
  const { tank: definition, off, light, stillAt } = options;
  const lights = new ReefLights(definition.size, definition.lamp);
  lights.setMix(MIXES[light]);
  night.value = nightAt(light);
  setGlassOutline(definition.size);
  flow.time.value = stillAt ?? 0;
  flow.current.value = definition.current;
  const context: TankContext = { size: definition.size, renderer, lights, startTime: flow.time.value };

  const shell = buildShell(context, definition.lamp, { mirrors: !off.has('mirrors') });
  const reef = await buildReef(context, definition.rocks);
  const planted = await plantCorals(context, reef, [definition.host, ...definition.corals]);
  const [host, ...corals] = planted.colonies;
  if (!host.host)
    throw new Error(`Fish cannot live in the host coral of this tank: ${definition.host.species}.`);
  const hardware = await buildHardware(context, definition.equipment);
  const solids = [...reef.solids, ...planted.solids, ...hardware.solids];
  const fish = off.has('fish')
    ? null
    : await loadFish(context, {
        current: definition.current,
        stock: stockFor(definition.fish),
        solids,
        hosts: [host.host, ...corals.flatMap((coral) => coral.host ?? [])],
      });
  fish?.setNight(nightAt(light));

  // Fish come before corals: they push tentacles aside in the same frame.
  const parts: ScenePart[] = [shell, reef, ...(fish ? [fish] : []), planted, hardware];
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x01030a);
  if (!off.has('veil')) scene.fogNode = waterVeil(context);
  scene.add(lights.group, ...parts.map((part) => part.object));
  const spots = [...planted.spots, ...(fish?.spots ?? [])];
  const camera = createCamera();
  return {
    definition,
    renderer,
    scene,
    camera,
    lights,
    parts,
    spots,
    solids,
    shell,
    reef,
    host,
    corals,
    fish,
    hardware,
  };
}
