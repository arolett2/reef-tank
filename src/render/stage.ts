// Switches that take the finished picture apart, for the behind-the-scenes view. The normal tank is built without them,
// because even a switch that is never touched costs time on every pixel. Opening the tour sets `kit.in` and builds every graphics program again.
import { Node, NodeMaterial } from 'three/webgpu';
import { cameraPosition, float, nodeObject, renderGroup, screenUV, select, uniform } from 'three/tsl';
import { TANK } from '../tank';
const u = (v: number) => (uniform(v) as any).setGroup(renderGroup); // one copy for the whole frame, not one for each thing drawn

/** How much of each layer is in the picture: 1 all, 0 none. `facets` and `hint` are extras that are normally absent. */
export const stage = {
  paint: u(1),
  bump: u(1),
  shadow: u(1),
  ripples: u(1),
  glow: u(1),
  flesh: u(1),
  shade: u(1),
  haze: u(1),
  bend: u(1),
  cups: u(1),
  polyps: u(1),
  tentacles: u(1),
  smooth: u(1),
  lens: u(1),
  grade: u(1),
  facets: u(0),
  hint: u(0),
};
export type Layer = keyof typeof stage;
/** Left of this share of the width everything shows finished, so one picture can hold "before" and "after". */
export const split = u(0);
/** Plain settings read by the CPU side. `light` keeps the far-away models on even close up. */
export const tune = { speed: 1, swim: 1, light: false };

// A mirror's own picture is stored left to right. Its camera is the one that stands outside the glass outline.
const mirrored = (cameraPosition as any).y
  .greaterThan(TANK.water)
  .or((cameraPosition as any).x.abs().greaterThan(TANK.width / 2));
const finished = select(mirrored, (screenUV as any).x.oneMinus(), (screenUV as any).x).lessThan(split) as any;
/** Fragment stage only. `on`: a layer that belongs in the finished picture. `extra`: one that does not. */
export const on = (k: Layer): any => select(finished, float(1), stage[k]);
export const extra = (k: 'facets' | 'hint'): any => select(finished, float(0), stage[k]);
export const onlyHere = (v: any): any => select(finished, float(0), v);
/** The same for the full-screen steps, which have no camera of their own. */
export const onScreen = (k: Layer): any => select((screenUV as any).x.lessThan(split), float(1), stage[k]);

export const kit = { in: false };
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
/** `plain` in the normal tank, `live` (with its switch) once the tour is open. Decided when the graphics program is built. */
export const swap = (type: string, plain: any, live: any): any =>
  (nodeObject as any)(new Switched(type, plain, live));
/** A value that a switch can fade to zero. */
export const layer = (type: string, value: any, k: Layer): any => swap(type, value, value.mul(on(k)));
const key = NodeMaterial.prototype.customProgramCacheKey;
NodeMaterial.prototype.customProgramCacheKey = function () {
  return key.call(this) + (kit.in ? '+kit' : '');
};
