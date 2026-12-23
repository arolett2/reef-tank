// Everything round the reef, put together: mirrors, glass, lamp, the room behind, and the specks in the
// water. Each has a file of its own in this folder.
import * as THREE from 'three/webgpu';
import type { LampSetup } from '../render/water';
import { buildBack, buildGlass } from './glass-box';
import { buildLamp } from './lamp';
import { buildMirrorStandIns, buildMirrors } from './mirrors';
import type { ScenePart, TankContext } from './part';
import { buildRoom } from './room';
import { buildSpecks } from './specks';

/** The pieces that the behind-the-scenes tour moves, hides and labels. */
export interface ShellParts {
  /** The mirrors: the water surface, then the side panes. Empty if the tank was built without them. */
  panes: readonly THREE.Mesh[];
  /** The painted back pane. */
  back: THREE.Mesh;
  /** The wall of the room. */
  wall: THREE.Mesh;
  cabinet: THREE.Mesh;
  /** What is seen of the glass; `topEdge` is one of its `pieces`. */
  glass: { topEdge: THREE.Mesh; pieces: readonly THREE.Mesh[] };
  /** The lamp; its `bar` is one of its `pieces`. */
  lamp: { bar: THREE.Mesh; pieces: readonly THREE.Mesh[] };
}

/** Without `mirrors` you look through the side panes and the water surface into the dark room. */
export function buildShell(
  context: TankContext,
  lampSetup: LampSetup,
  { mirrors }: { mirrors: boolean },
): ScenePart & { parts: ShellParts } {
  const { panes, targets } = mirrors ? buildMirrors(context) : { panes: [], targets: [] };
  const standIns = buildMirrorStandIns(context);
  const back = buildBack(context);
  const { wall, cabinet } = buildRoom(context);
  const glass = buildGlass(context);
  const lamp = buildLamp(context, lampSetup);

  const object = new THREE.Group();
  object.add(...targets, ...panes, ...standIns, back, wall, cabinet);
  object.add(...glass.pieces, ...lamp.pieces, buildSpecks(context));
  return { object, parts: { panes, back, wall, cabinet, glass, lamp } };
}
