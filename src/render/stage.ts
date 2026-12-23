/**
 * Switches that take the finished picture apart, for the behind-the-scenes view. The normal tank is
 * built without them, because even a switch that is never touched costs time on every pixel. Opening
 * the tour sets `kit.in` and builds every graphics program again.
 */
import { Node, NodeMaterial } from 'three/webgpu';
import { cameraPosition, float, nodeObject, renderGroup, screenUV, select, uniform } from 'three/tsl';
import type { TankSize } from '../tank';

/** A uniform with one copy for the whole frame, not one for each thing drawn. */
const frameUniform = (value: number) => (uniform(value) as any).setGroup(renderGroup);

/** How much of each layer is in the picture: 1 all, 0 none. */
export const stage = {
  paint: frameUniform(1),
  bump: frameUniform(1),
  shadow: frameUniform(1),
  ripples: frameUniform(1),
  glow: frameUniform(1),
  flesh: frameUniform(1),
  shade: frameUniform(1),
  haze: frameUniform(1),
  bend: frameUniform(1),
  cups: frameUniform(1),
  polyps: frameUniform(1),
  tentacles: frameUniform(1),
  smooth: frameUniform(1),
  lens: frameUniform(1),
  grade: frameUniform(1),
  // extras that are normally absent
  facets: frameUniform(0),
  hint: frameUniform(0),
};
export type Layer = keyof typeof stage;

/**
 * Left of this share of the width everything shows finished, so one picture can hold "before" and "after".
 */
export const split = frameUniform(0);

/** Plain settings read by the CPU side. `light` keeps the far-away models on even close up. */
export const tune = { speed: 1, swim: 1, light: false };

const waterHeight = frameUniform(0);
const halfWidth = frameUniform(0);
/** Tells the switches how large the tank is. Call it once, before the tour can open. */
export function setGlassOutline(size: TankSize) {
  waterHeight.value = size.water;
  halfWidth.value = size.width / 2;
}

// A mirror's own picture is stored left to right. Its camera is the one that stands outside the glass
// outline.
const mirrored = (cameraPosition as any).y
  .greaterThan(waterHeight)
  .or((cameraPosition as any).x.abs().greaterThan(halfWidth));
const finished = select(mirrored, (screenUV as any).x.oneMinus(), (screenUV as any).x).lessThan(split) as any;

/** Strength of a layer that belongs in the finished picture. Fragment stage only. */
export const on = (name: Layer): any => select(finished, float(1), stage[name]);
/** Strength of a layer that does not belong in the finished picture. Fragment stage only. */
export const extra = (name: 'facets' | 'hint'): any => select(finished, float(0), stage[name]);
/** Any value, but 0 on the finished side of the split. Fragment stage only. */
export const onlyHere = (value: any): any => select(finished, float(0), value);
/** The same as `on` for the full-screen steps, which have no camera of their own. */
export const onScreen = (name: Layer): any =>
  select((screenUV as any).x.lessThan(split), float(1), stage[name]);

/** `in` is true once the switches are built into the graphics programs. */
export const kit = { in: false };

/** Stands for one of two nodes; `kit.in` decides which when a graphics program is built. */
class Switched extends (Node as any) {
  constructor(
    type: string,
    public plain: any,
    public live: any,
  ) {
    super(type);
  }
  setup() {
    return kit.in ? (this as any).live : (this as any).plain;
  }
}
/** `plain` in the normal tank, `live` (with its switch) once the tour is open. */
export const swap = (type: string, plain: any, live: any): any =>
  (nodeObject as any)(new Switched(type, plain, live));
/** A value that a switch can fade to zero. */
export const layer = (type: string, value: any, name: Layer): any => swap(type, value, value.mul(on(name)));

// Programs with and without the switches need different cache keys, or three.js would reuse the old ones.
const stockCacheKey = NodeMaterial.prototype.customProgramCacheKey;
NodeMaterial.prototype.customProgramCacheKey = function () {
  return stockCacheKey.call(this) + (kit.in ? '+kit' : '');
};
