// All fish of one species in one draw. The shaders do the moving: per fish and frame the CPU only
// sends the few numbers of pose-rows.ts.
import * as THREE from 'three/webgpu';
import type { ReefLights } from '../../render/water';
import type { Mind } from '../mind';
import type { Pose } from '../pose';
import type { StockGroup } from '../species/species';
import type { FishModel } from './model';
import { poseRows } from './pose-rows';
import { corneaMaterial, skinMaterial } from './skin';
import { passedOn, swimmingPosition } from './swim';

interface Shoal {
  object: THREE.Group;
  /** How many triangles its bodies have together. */
  triangles: number;
  /** Sends every fish's pose of this moment to the graphics card. */
  write(): void;
}

export function buildShoal(
  { kind, species }: StockGroup,
  model: FishModel,
  mind: Mind,
  lights: ReefLights,
): Shoal {
  const members = mind.fish.filter((fish) => fish.kind === kind);
  const { look } = species;
  const rows = poseRows(members.length);
  const passed = passedOn(kind);
  const swimmer = { look, model, rows: rows.node };

  const skin = skinMaterial({ look, maps: model.maps, lights, rows: rows.node, passed });
  skin.positionNode = swimmingPosition(swimmer, model.body, passed);
  const cornea = corneaMaterial();
  cornea.positionNode = swimmingPosition(swimmer, model.cornea, passed);
  const object = new THREE.Group();
  object.add(
    copies(model.body, skin, members.length, { shadow: true }),
    copies(model.cornea, cornea, members.length, { shadow: false }),
  );

  const pose = {} as Pose; // filled anew for every fish
  return {
    object,
    triangles: (model.body.index!.count / 3) * members.length,
    write() {
      members.forEach(({ id, length, tint }, index) => {
        rows.write(index, mind.pose(id, pose), { scale: length / model.measures.length, tint });
      });
    },
  };
}

/** One mesh drawn `count` times. */
function copies(
  shape: THREE.BufferGeometry,
  material: THREE.Material,
  count: number,
  { shadow }: { shadow: boolean },
) {
  const mesh = new THREE.Mesh(shape, material);
  mesh.count = count;
  // the shader moves the fish, so three.js cannot tell from the mesh whether they are in view
  mesh.frustumCulled = false;
  mesh.castShadow = shadow;
  mesh.receiveShadow = shadow;
  return mesh;
}
