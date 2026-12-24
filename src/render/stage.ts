/**
 * Switches that take the finished picture apart, for the behind-the-scenes view. The normal tank is
 * built without them, because even a switch that is never touched costs time on every pixel. Opening
 * the tour sets `kit.in` and builds every graphics program again.
 */
import { Node, NodeMaterial } from 'three/webgpu';
import { cameraPosition, float, nodeObject, renderGroup, screenUV, select, uniform } from 'three/tsl';
import type { TankSize } from '../tank';
import type { ShaderNode } from './tsl';

/** A uniform with one copy for the whole frame, not one for each thing drawn. */
const frameUniform = (value: number) => (uniform(value) as ShaderNode).setGroup(renderGroup);

/**
 * Every layer the tour can take away or add, with its strength in the finished picture: 1 all of it,
 * 0 none. The last ones are extras that only the tour shows.
 */
export const LAYERS = {
  paint: 1,
  bump: 1,
  shadow: 1,
  ripples: 1,
  glow: 1,
  flesh: 1,
  shade: 1,
  haze: 1,
  bend: 1,
  cups: 1,
  polyps: 1,
  tentacles: 1,
  smooth: 1,
  lens: 1,
  grade: 1,
  facets: 0,
  hint: 0,
};
export type Layer = keyof typeof LAYERS;
export const LAYER_NAMES = Object.keys(LAYERS) as Layer[];

/** How much of each layer is in the picture right now, as uniforms the shaders read. */
export const stage = Object.fromEntries(
  LAYER_NAMES.map((name) => [name, frameUniform(LAYERS[name])]),
) as Record<Layer, ShaderNode>;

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

const eye = cameraPosition as ShaderNode;
const screenX: ShaderNode = (screenUV as ShaderNode).x;
// A mirror's own picture is stored left to right. Its camera is the one that stands outside the glass
// outline.
const mirrored = eye.y.greaterThan(waterHeight).or(eye.x.abs().greaterThan(halfWidth));
const finished = select(mirrored, screenX.oneMinus(), screenX).lessThan(split) as ShaderNode;

/** Strength of a layer that belongs in the finished picture. Fragment stage only. */
export const on = (name: Layer): ShaderNode => select(finished, float(1), stage[name]);
/** Strength of a layer that does not belong in the finished picture. Fragment stage only. */
export const extra = (name: 'facets' | 'hint'): ShaderNode => select(finished, float(0), stage[name]);
/** Any value, but 0 on the finished side of the split. Fragment stage only. */
export const onlyHere = (value: ShaderNode): ShaderNode => select(finished, float(0), value);
/** The same as `on` for the full-screen steps, which have no camera of their own. */
export const onScreen = (name: Layer): ShaderNode => select(screenX.lessThan(split), float(1), stage[name]);

/** `in` is true once the switches are built into the graphics programs. */
export const kit = { in: false };

/** Stands for one of two nodes; `kit.in` decides which when a graphics program is built. */
class Switched extends Node {
  constructor(
    type: string,
    public plain: ShaderNode,
    public live: ShaderNode,
  ) {
    super(type);
  }
  override setup() {
    return kit.in ? this.live : this.plain;
  }
}
/** `plain` in the normal tank, `live` (with its switch) once the tour is open. */
export const swap = (type: string, plain: ShaderNode, live: ShaderNode): ShaderNode =>
  (nodeObject as ShaderNode)(new Switched(type, plain, live));
/** A value that a switch can fade to zero. */
export const layer = (type: string, value: ShaderNode, name: Layer): ShaderNode =>
  swap(type, value, value.mul(on(name)));

// Programs with and without the switches need different cache keys, or three.js would reuse the old ones.
const stockCacheKey = NodeMaterial.prototype.customProgramCacheKey;
NodeMaterial.prototype.customProgramCacheKey = function () {
  return stockCacheKey.call(this) + (kit.in ? '+kit' : '');
};
