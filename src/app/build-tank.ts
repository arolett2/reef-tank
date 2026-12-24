// Builds everything in the scene from a tank's definition.
import * as THREE from 'three/webgpu';
import { loadCorals, plantCorals } from '../coral/plant';
import type { Colony } from '../coral/species/species';
import { buildFish, loadFishModels, type FishPart } from '../fish/drawing/load-fish';
import { stockFor } from '../fish/species';
import { flow, night } from '../life-flow';
import { VIEWER } from '../render/layers';
import { LIGHTS } from '../render/lights';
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

function createCamera() {
  const camera = new THREE.PerspectiveCamera(38, 1, 0.02, 4);
  camera.layers.enable(VIEWER);
  return camera;
}

/**
 * All files are asked for at once, so that a visitor waits as short as the connection allows. The parts are
 * then built one after another: corals stand on the finished rock, and fish steer round everything.
 */
export async function buildTank(renderer: THREE.WebGPURenderer, options: Options): Promise<Tank> {
  const { tank: definition, off, light, stillAt } = options;
  const lights = new ReefLights(definition.size, definition.lamp);
  lights.setMix(LIGHTS[light].setting);
  night.value = LIGHTS[light].night;
  setGlassOutline(definition.size);
  flow.time.value = stillAt ?? 0;
  flow.current.value = definition.current;
  const context: TankContext = { size: definition.size, renderer, lights, startTime: flow.time.value };

  const shell = buildShell(context, definition.lamp, { mirrors: !off.has('mirrors') });
  const coralPlaces = [definition.host, ...definition.corals];
  const stock = stockFor(definition.fish);
  const [reef, coralModels, hardware, fishModels] = await Promise.all([
    buildReef(context, definition.rocks),
    loadCorals(context, coralPlaces),
    buildHardware(context, definition.equipment),
    off.has('fish') ? null : loadFishModels(stock),
  ]);
  const planted = await plantCorals(coralModels, reef, coralPlaces);
  const [host, ...corals] = planted.colonies;
  if (!host.host)
    throw new Error(`Fish cannot live in the host coral of this tank: ${definition.host.species}.`);
  const solids = [...reef.solids, ...planted.solids, ...hardware.solids];
  const fish =
    fishModels &&
    buildFish(context, {
      models: fishModels,
      current: definition.current,
      stock,
      solids,
      hosts: [host.host, ...corals.flatMap((coral) => coral.host ?? [])],
    });
  fish?.setNight(LIGHTS[light].night);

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
