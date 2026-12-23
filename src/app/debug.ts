// `window.__reef`: the running tank, for the console, the scripts in tools/ and the exercises of
// the explainer.
import * as THREE from 'three/webgpu';
import type { LeanIn } from '../controls';
import type { Colony } from '../coral/species/species';
import type { TorchColony } from '../coral/torch';
import { flow } from '../life-flow';
import type { Reef } from '../scene/aquascape';
import type { Tank } from './build-tank';
import type { Loop } from './loop';
import type { Tour } from './panels';
import type { Post, Views } from './views';

interface ReefDebug
  extends
    Pick<Tank, 'reef' | 'fish' | 'solids' | 'lights' | 'renderer' | 'scene' | 'camera'>,
    Pick<Views, 'setView' | 'setSpot'>,
    Pick<Loop, 'renderFrame' | 'pause'> {
  THREE: typeof THREE;
  /** What the tank was built from. */
  tank: Tank['definition'];
  /** The visitor's camera. Its `spots` are the host, the other corals, then the fish. */
  lean: LeanIn;
  /** The reef, then the corals without the host. */
  corals: readonly (Reef | Colony)[];
  /** The host. A torch coral also offers its tentacles, and `warm` to run them up to a moment. */
  torch: Colony & Partial<Pick<TorchColony, 'mesh' | 'warm'>>;
  /** The moving water: its clock, and its strength (1 is normal). */
  flow: typeof flow;
  post: Post;
  /** The behind-the-scenes tour. */
  backstage: Tour;
  /** How many frames have been drawn. */
  readonly frames: number;
  /** Files with close-up detail that did not arrive; null while some are still on their way. */
  missing: readonly string[] | null;
  /** True once all close-up detail has arrived. */
  readonly full: boolean;
}

declare global {
  interface Window {
    __reef?: ReefDebug;
  }
}

/** Fills `window.__reef` and returns it. */
export function exposeDebug(tank: Tank, post: Post, views: Views, loop: Loop, tour: Tour): ReefDebug {
  const { definition, reef, fish, solids, host, corals, lights, renderer, scene, camera } = tank;
  const { lean, setView, setSpot } = views;
  const { renderFrame, pause } = loop;
  window.__reef = {
    THREE,
    tank: definition,
    reef,
    fish,
    solids,
    lean,
    corals: [reef, ...corals],
    torch: host,
    flow,
    lights,
    post,
    renderer,
    scene,
    camera,
    setView,
    setSpot,
    renderFrame,
    pause,
    backstage: tour,
    get frames() {
      return loop.frames();
    },
    missing: null,
    get full() {
      return this.missing?.length === 0;
    },
  };
  return window.__reef;
}
