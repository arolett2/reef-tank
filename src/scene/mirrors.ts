// The water surface from below and the two side panes, which act as mirrors. Beyond 48 degrees
// water-to-air is a perfect mirror, and every sight line through the front pane is beyond it.
//
// Each mirror is drawn by a camera of its own, placed on the far side of it. It sees the layers EVERYONE
// and MIRRORS, so it gets light models, and stand-ins for what it cannot or should not show.
import * as THREE from 'three/webgpu';
import { positionWorld, reflector, smoothstep, varying, vec2, vec3 } from 'three/tsl';
import { InTank } from '../render/glass';
import { EVERYONE, MIRRORS, VIEWER } from '../render/layers';
import { createLighting, privatePart } from '../render/three-private';
import type { ShaderNode } from '../render/tsl';
import { surface } from '../render/water';
import type { TankContext } from './part';
import { wallBehind } from './room';
import { SIDES, dryMaterial, pieceAt } from './shell-piece';

/** What a mirror's camera sees, as a set of layers. */
const MIRROR_LAYERS = (1 << EVERYONE) | (1 << MIRRORS);

const TankBasicMaterial = InTank(THREE.MeshBasicNodeMaterial);

/**
 * A flat mirror. Its `target` belongs in the scene, where the mirror stands and turned to face the water;
 * `picture` is what is seen in it.
 */
function flatMirror() {
  const picture: ShaderNode = reflector({ resolutionScale: 0.5, bounces: false, samples: 4 });
  const inner = picture.reflector;
  // The mirror is drawn from inside the first pass, which has lighting switched off; without this it would
  // be black.
  const draw = privatePart(inner, 'updateBefore').bind(inner);
  const lit = createLighting({ enabled: true });
  inner.updateBefore = (frame: { renderer: THREE.WebGPURenderer }) => {
    const { renderer } = frame;
    const before = renderer.lighting;
    renderer.lighting = lit;
    try {
      return draw(frame);
    } finally {
      renderer.lighting = before;
    }
  };
  const makeCamera = privatePart(inner, 'getVirtualCamera').bind(inner);
  inner.getVirtualCamera = (viewer: THREE.Camera) => {
    const camera = makeCamera(viewer);
    camera.layers.mask = MIRROR_LAYERS;
    return camera;
  };
  return { target: picture.target as THREE.Object3D, picture };
}

/** Shows a mirror's picture. The picture already holds the whole path through the water. */
function mirrorMaterial(colour: ShaderNode) {
  const material = new TankBasicMaterial({ side: THREE.DoubleSide });
  material.fog = false;
  material.colorNode = colour;
  return material;
}

/** The water surface from below. */
function buildSurface({ size: { width, depth, water } }: TankContext) {
  const { target, picture } = flatMirror();
  target.position.set(0, water, -depth / 2);
  target.rotation.x = Math.PI / 2;
  const wave: ShaderNode = varying(surface(positionWorld.xz)); // height and the two slopes
  picture.uvNode = picture.uvNode.add(vec2(wave.y, wave.z.negate()).mul(0.55));
  const pane = pieceAt(
    [0, water, -depth / 2],
    new THREE.PlaneGeometry(width, depth, 160, 72).rotateX(Math.PI / 2),
    mirrorMaterial(picture.rgb.mul(0.96)),
  );
  pane.layers.set(VIEWER);
  return { pane, target };
}

/** One side pane; `side` is -1 for the left and 1 for the right. */
function buildSidePane({ size: { width, depth, water } }: TankContext, side: number) {
  const { target, picture } = flatMirror();
  target.position.set((side * width) / 2, 0, -depth / 2);
  target.rotation.y = (-side * Math.PI) / 2;
  const pane = pieceAt(
    [(side * width) / 2, water / 2, -depth / 2],
    new THREE.PlaneGeometry(depth, water, 40, 24).rotateY((-side * Math.PI) / 2),
    mirrorMaterial(picture.rgb.mul(vec3(0.88, 0.91, 0.9))),
  );
  pane.layers.set(VIEWER);
  return { pane, target };
}

/** The three mirrors: their panes, and the targets that say where they stand. */
export function buildMirrors(context: TankContext) {
  const mirrors = [buildSurface(context), ...SIDES.map((side) => buildSidePane(context, side))];
  return {
    panes: mirrors.map(({ pane }) => pane),
    targets: mirrors.map(({ target }) => target),
  };
}

/** Plain panes that only the mirrors see, in place of what they cannot see or should not show. */
export function buildMirrorStandIns({ size, lights }: TankContext) {
  const { width, depth, water } = size;
  // The side mirrors cannot see the mirrored surface; without this they would look out through it at the
  // room wall.
  const dimSurface = new TankBasicMaterial();
  const wave: ShaderNode = varying(surface(positionWorld.xz));
  dimSurface.colorNode = lights.glowRGB.mul(vec3(0.007, 0.012, 0.021)).mul(wave.y.mul(6).add(1).max(0.2));
  const lid = pieceAt(
    [0, water - 0.0005, -depth / 2],
    new THREE.PlaneGeometry(width, depth, 40, 20).rotateX(Math.PI / 2),
    dimSurface,
  );

  // Nor can the mirrors see each other: a plain blue pane stands in at each side, or the rippled surface
  // would mirror the brown room beyond.
  const blue = new TankBasicMaterial();
  blue.colorNode = lights.glowRGB
    .mul(vec3(0.006, 0.011, 0.02))
    .mul(smoothstep(0, water, positionWorld.y).mul(0.8).add(0.5));
  const sidePanes = SIDES.map((side) =>
    pieceAt(
      [side * (width / 2 + 0.0005), water / 2, -depth / 2],
      new THREE.PlaneGeometry(depth, water, 20, 12).rotateY((-side * Math.PI) / 2),
      blue,
    ),
  );

  // Near the edges the waves bend the view past the top of the panes, onto the wall behind the tank. In
  // the mirrors a wall in the colour of the lit back pane takes its place, or brown flecks would dot the
  // surface. It stands outside the water, so its colour already holds the blue veil.
  const backdropMaterial = dryMaterial();
  backdropMaterial.colorNode = lights.glowRGB.mul(vec3(0.012, 0.018, 0.028));
  const backdrop = wallBehind(size, backdropMaterial);

  const standIns = [lid, ...sidePanes, backdrop];
  for (const standIn of standIns) standIn.layers.set(MIRRORS);
  return standIns;
}
