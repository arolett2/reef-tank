// The room the tank stands in: a wall behind it and the cabinet under it. Both are dark: nearly
// all the light there is comes from the lamp and the tank.
import * as THREE from 'three/webgpu';
import { exp, hash, length, positionWorld, uv, vec2, vec3 } from 'three/tsl';
import { VIEWER } from '../render/layers';
import { Fn } from '../render/tsl';
import { tidy, type TankSize } from '../tank';
import type { TankContext } from './part';
import { dryMaterial, pieceAt, roomLight } from './shell-piece';

/** The lamp's light on the wall behind the tank is brightest this far above the water, in metres. */
const GLOW_ABOVE_WATER = 0.25;

/** Height at which the lamp's light on the wall behind the tank is brightest. */
const glowHeight = ({ water }: TankSize) => tidy(water + GLOW_ABOVE_WATER);

/** A wall behind the tank, large enough to fill the view. */
export const wallBehind = (size: TankSize, material: THREE.Material) =>
  pieceAt([0, glowHeight(size), -size.depth - 0.12], new THREE.PlaneGeometry(7, 4), material);

/** The wall as the visitor sees it. */
function buildWall({ size, lights }: TankContext) {
  const material = dryMaterial();
  // Light leaking from the lamp and the tank onto the wall behind, with a little grain.
  material.colorNode = Fn(() => {
    const fromLamp = length(positionWorld.xy.sub(vec2(0, glowHeight(size))).mul(vec2(0.62, 1)));
    const glow = exp(fromLamp.mul(-3.1)).mul(0.1).add(0.0035);
    return lights.glowRGB
      .mul(vec3(0.82, 0.78, 0.74))
      .mul(glow)
      .mul(
        hash(uv().mul(4096).floor().dot(vec2(1, 4096)))
          .mul(0.03)
          .add(0.985),
      );
  })();
  const wall = wallBehind(size, material);
  wall.layers.set(VIEWER); // the mirrors have a stand-in for it
  return wall;
}

function buildCabinet({ size, lights }: TankContext) {
  const { width, depth, glass } = size;
  const material = dryMaterial();
  const nearTank = exp(positionWorld.y.mul(5)); // 1 at the top, fading on the way down
  material.colorNode = lights.glowRGB
    .mul(vec3(0.6, 0.5, 0.42))
    .mul(nearTank.mul(0.016).add(0.0025))
    .add(roomLight.mul(nearTank.mul(0.4)));
  const box = new THREE.BoxGeometry(width + 0.05, 0.8, depth + 0.06);
  return pieceAt([0, -0.4 - glass, -depth / 2], box, material);
}

/** The wall and the cabinet. */
export const buildRoom = (context: TankContext) => ({
  wall: buildWall(context),
  cabinet: buildCabinet(context),
});
