// The equipment in the water: plain things that make it somebody's tank. The models lie in
// assets/hardware; docs/ASSETS.md says what they must hold.
import * as THREE from 'three/webgpu';
import { attribute, float, mix, smoothstep, varying, vec3 } from 'three/tsl';
import { living } from '../render/living-material';
import type { ShaderNode } from '../render/tsl';
import type { TankSize, Vec3 } from '../tank';
import { loadPieces } from '../util/glb';
import type { Ball, Frame, TankContext } from './part';
import { toTank } from './two-models';

/** What is particular about one kind of equipment. */
interface EquipmentKind {
  /** Colour of its plastic in linear light, as red, green and blue; black if left out. */
  colour?: Vec3;
  /**
   * Balls that stand in for it, in the space of its model, so that fish steer round it. What lies flat on
   * the pane needs none.
   */
  solids?: readonly Ball[];
}

/**
 * The list of equipment. To add a piece, put assets/hardware/<key>.glb in public/ and its key here. Meshes
 * whose name contains "propeller" turn about the z axis of their model.
 */
export const EQUIPMENT = {
  wavemaker: {
    solids: [
      [0, 0, 0.012, 0.026], // the magnet on the glass
      [0, 0, 0.04, 0.03], // the ball mount
      [0, 0, 0.072, 0.042], // the motor and its propeller
    ],
  },
  nozzle: {
    solids: [
      [0.005, 0.005, 0.05, 0.022], // the arm
      [0.0125, -0.04, 0.078, 0.028], // the mouth
    ],
  },
  weir: {},
  probe: {},
} satisfies Record<string, EquipmentKind>;

/** Key of a piece in the list. */
type EquipmentId = keyof typeof EQUIPMENT;

type Wall = 'left' | 'right' | 'back';

/** One piece of equipment, fixed to a pane. */
export interface EquipmentPlace {
  model: EquipmentId;
  wall: Wall;
  /** Where along the pane: x on the back pane, z on a side pane. Metres. */
  along: number;
  /** Height above the tank floor, in metres. */
  height: number;
}

/** The models are made for the back pane; for a side pane they turn to face the other side. */
const TURN: Record<Wall, number> = { left: Math.PI / 2, right: -Math.PI / 2, back: 0 };

const PROPELLER_SPEED = 21; // radians per second

const BLACK: Vec3 = [0.022, 0.023, 0.026];

/** Plastic with a purple crust where it is overgrown (green channel of the baked mask). */
function plasticMaterial(colour: Vec3) {
  const mask: ShaderNode = varying(attribute('mask', 'vec4'), 'vHwMask');
  const grown = smoothstep(0.6, 0.85, mask.g);
  return living({
    color: mix(vec3(...colour), vec3(0.085, 0.03, 0.052), grown),
    roughness: mix(float(0.38), float(0.9), grown),
    ao: mask.r,
    wrap: 0.05,
  });
}

/** The parts of one model and what they are made of. A model without vertex colours would be drawn black. */
async function loadModel(id: EquipmentId) {
  const url = `assets/hardware/${id}.glb`;
  const pieces = await loadPieces(url);
  for (const { name, geometry } of pieces) {
    if (!geometry.hasAttribute('mask'))
      throw new Error(`${url}: the mesh "${name}" has no vertex colours (COLOR_0); see docs/ASSETS.md`);
  }
  const { colour = BLACK }: EquipmentKind = EQUIPMENT[id];
  return { pieces, material: plasticMaterial(colour) };
}

/** Where a piece of equipment is fixed to its pane. */
export const positionOf = ({ width, depth }: TankSize, { wall, along, height }: EquipmentPlace): Vec3 => {
  if (wall === 'back') return [along, height, -depth];
  return [wall === 'left' ? -width / 2 : width / 2, height, along];
};

/** Loads each model once and hangs it everywhere the tank asks for it. */
export async function buildHardware({ size }: TankContext, equipment: readonly EquipmentPlace[]) {
  const ids = [...new Set(equipment.map((place) => place.model))];
  const models = new Map(await Promise.all(ids.map(async (id) => [id, await loadModel(id)] as const)));

  const object = new THREE.Group();
  const propellers: THREE.Object3D[] = [];
  const solids: Ball[] = [];
  for (const place of equipment) {
    const { pieces, material } = models.get(place.model)!;
    const holder = new THREE.Group();
    holder.position.set(...positionOf(size, place));
    holder.rotation.y = TURN[place.wall];
    for (const { name, geometry } of pieces) {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      holder.add(mesh);
      if (/propeller/i.test(name)) propellers.push(mesh);
    }
    object.add(holder);
    const { solids: balls = [] }: EquipmentKind = EQUIPMENT[place.model];
    solids.push(...toTank(holder, balls));
  }

  return {
    object,
    solids,
    update({ dt }: Frame) {
      for (const propeller of propellers) propeller.rotation.z += dt * PROPELLER_SPEED;
    },
  };
}
