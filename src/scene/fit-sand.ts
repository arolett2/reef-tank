// The sand bed is one model, made for a tank of 1.2 by 0.5 m. This stretches it to fit any other.
import type * as THREE from 'three/webgpu';
import type { TankSize } from '../tank';

/** How much wider and deeper the tank is than the modelled bed: 1 is the same. */
export interface Stretch {
  x: number;
  z: number;
}

/** The stretch from a bed of the modelled width and depth to this tank. */
export const stretchTo = (
  { width, depth }: TankSize,
  [modelWidth, modelDepth]: readonly [number, number],
): Stretch => ({
  x: width / modelWidth,
  z: depth / modelDepth,
});

/**
 * Stretches the bed until it ends at the glass. The picture is stretched against it, so a grain of sand
 * has the same size in every tank. `top` is the surface, `faces` are the upright cuts at the glass. A bed
 * that fits already is left alone, to the last bit.
 */
export function fitSand([top, faces]: readonly THREE.BufferGeometry[], stretch: Stretch) {
  if (stretch.x === 1 && stretch.z === 1) return;
  top.scale(stretch.x, 1, stretch.z); // turns the normals along
  faces.scale(stretch.x, 1, stretch.z);

  // On the surface u runs with x and v with z; v is 1 at the front pane.
  const topUV = top.getAttribute('uv');
  for (let i = 0; i < topUV.count; i++)
    topUV.setXY(i, topUV.getX(i) * stretch.x, 1 + (topUV.getY(i) - 1) * stretch.z);
  // On a cut u runs along the pane and v is the height, which stays. There are two sets of coordinates:
  // for the sand's own picture, and for that of sand pressed against glass.
  const normal = faces.getAttribute('normal');
  const pictures = [faces.getAttribute('uv'), faces.getAttribute('uv1')];
  for (let i = 0; i < normal.count; i++) {
    const onSidePane = Math.abs(normal.getX(i)) > Math.abs(normal.getZ(i));
    const along = onSidePane ? stretch.z : stretch.x;
    for (const uv of pictures) uv.setX(i, uv.getX(i) * along);
  }
}
