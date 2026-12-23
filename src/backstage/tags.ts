// Name tags that follow things on screen: the pieces of the set, or what each fish is doing.
import * as THREE from 'three/webgpu';
import { apparentDepth } from '../render/glass';
import { stage } from '../render/stage';
import { positionOf } from '../scene/hardware';
import { SAND_DEPTH } from '../tank';
import { el } from '../util/dom';
import { DOING } from './words';
import type { World } from './world';

/** Height of one row of tags in pixels: a tag that would cover another moves up by this much. */
const ROW = 25;

interface TagOptions {
  /** The thing stands in the water, so its tag goes where bent light makes it appear. */
  inWater?: boolean;
  /** The thing is a card drawn only from its front side: no tag when seen from behind. */
  frontOnly?: boolean;
  /** Text that changes, asked for on every frame. */
  say?: () => string;
}
interface Tag extends TagOptions {
  element: HTMLElement;
  at: () => THREE.Vector3;
  /** Width in pixels, measured when first needed and again when the text changes. */
  width?: number;
}
/** Where a tag has already been drawn in this frame. */
interface Taken {
  x: number;
  y: number;
  half: number;
}

export function buildTags(w: World) {
  const root = el('div');
  root.id = 'tags';
  let live: Tag[] = [];

  const clear = () => {
    live = [];
    root.replaceChildren();
  };
  /** `at` returns a fresh vector, which drawing the tag is free to change. */
  const add = (text: string, at: () => THREE.Vector3, options: TagOptions = {}) => {
    const element = el('span', '', text);
    root.append(element);
    live.push({ element, at, ...options });
  };

  /** Move a point to where bent light makes it appear from the front of the glass. */
  const bend = (point: THREE.Vector3) => {
    const eye = w.camera.position;
    const across = Math.hypot(point.x - eye.x, point.y - eye.y);
    const apparent = -apparentDepth(-point.z, across, Math.max(eye.z, 1e-3)).z;
    point.z += (apparent - point.z) * stage.bend.value;
  };

  const refreshText = (tag: Tag) => {
    const words = tag.say?.();
    if (words !== undefined && tag.element.textContent !== words) {
      tag.element.textContent = words;
      tag.width = 0;
    }
  };

  /** The first free height at or above `y`, or null when there is none within `maxRows` rows. */
  const findRoom = (taken: Taken[], x: number, y: number, half: number, maxRows: number) => {
    for (let row = 0; ; row++) {
      const hit = taken.find((o) => Math.abs(o.x - x) < o.half + half && Math.abs(o.y - y) < ROW);
      if (!hit) return y;
      if (row === maxRows) return null;
      y = hit.y - ROW;
    }
  };

  /** `seatView`: the eye is in front of the glass, not on the tour's camera outside the tank. */
  const draw = (seatView: boolean) => {
    const { camera } = w;
    const width = w.canvas.clientWidth;
    const height = w.canvas.clientHeight;
    const maxRows = width < 600 ? 1 : 3;
    const taken: Taken[] = [];
    for (const tag of live) {
      const point = tag.at();
      if (tag.inWater && point.z < 0 && seatView) bend(point);
      refreshText(tag);
      const fromBehind = tag.frontOnly && camera.position.z < point.z;
      point.project(camera);
      const seen = !fromBehind && point.z < 1 && Math.abs(point.x) < 1 && Math.abs(point.y) < 1;
      tag.element.style.opacity = seen ? '1' : '0';
      if (!seen) continue;
      const middle = ((point.x + 1) / 2) * width;
      const half = (tag.width ||= tag.element.offsetWidth) / 2 + 2;
      const x = Math.min(Math.max(middle, half), width - half);
      const y = findRoom(taken, x, ((1 - point.y) / 2) * height, half, maxRows);
      if (y === null) {
        // no room: better no label than one far from its fish
        tag.element.style.opacity = '0';
        continue;
      }
      taken.push({ x, y, half });
      tag.element.style.transform = `translate(-50%,-100%) translate(${x}px,${y}px)`;
    }
  };
  return { root, clear, add, draw };
}
type Tags = ReturnType<typeof buildTags>;

/** The position of an object, plus an offset in metres. */
const beside =
  (object: THREE.Object3D, x = 0, y = 0, z = 0) =>
  () =>
    object.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(x, y, z));

/**
 * Name the pieces of the set. Each tag hangs on its piece and travels with it. Distances from the middle
 * of a pane are written as distances from its edge, so that they fit every tank.
 */
export function labelSet(tags: Tags, w: World, seat: THREE.Vector3) {
  const { shell, reef, tank, hardware } = w;
  const side = tank.size.width / 2;
  tags.clear();
  tags.add('Your eye', () => seat.clone());
  tags.add('Lamp', beside(shell.lamp.bar, tank.lamp.bar / 2 - 0.19, 0.03));
  tags.add('Painted back', beside(shell.back, side - 0.18, 0.1), { frontOnly: true });
  tags.add('Room wall: one flat card', beside(shell.wall, -side - 0.15, 0.25), { frontOnly: true });
  tags.add('Cabinet: an empty box', beside(shell.cabinet, side / 3, 0.2, tank.size.depth / 2 + 0.03));
  const rock = reef.rocks[1];
  if (rock) tags.add('Rock', beside(rock, 0.1, 0.06, 0.09));
  tags.add('Sand', beside(reef.bed[0], side - 0.14, SAND_DEPTH + 0.005, -0.05));
  const coral = w.corals[0];
  if (coral) tags.add('Coral', beside(coral.object, 0, 0.11));
  const pump = tank.equipment.find(({ model }) => model === 'wavemaker');
  if (pump) {
    const [x, y, z] = positionOf(tank.size, pump);
    tags.add('Pump', beside(hardware, x, y + 0.07, z));
  }
  tags.add('Glass edges', beside(shell.glass.topEdge, 0.15 - side));
}

/** Say above each fish what it is doing. */
export function labelMoods(tags: Tags, fish: World['fish']) {
  tags.clear();
  fish?.mind.fish.forEach((one, i) => {
    const above = () =>
      fish.spots[i].moving!()
        .clone()
        .add(new THREE.Vector3(0, one.length * 0.42, 0));
    tags.add('', above, { inWater: true, say: () => DOING[one.activity.name] });
  });
}
