// What leans on the insides of three.js, and a list of where else that is done. Written for three.js
// 0.187.0.
//
// Insides may change with any release. `privatePart` checks that what is needed is still there, so an
// update of three.js fails with a clear message and not with a wrong picture. After an update, go through
// this file and through the places below, which belong with other code:
//   scene/mirrors.ts       wraps the drawing and the camera of a reflector node (checked)
//   lens-blur.ts           replaces the second pass inside the depth of field node (checked)
//   glass.ts               InTank() replaces how a material finds its place on the screen (checked), and
//                          sets `positionView` in the builder's context; TankVelocityNode reads the
//                          matrices that the stock velocity node keeps
//   living-material.ts     extends the steps of a node material: colour, normal and lighting model. It
//                          and fish/drawing/skin.ts read what three.js hands a lighting model: each
//                          lamp's light, and `irradiance` and `reflectedLight` in the builder's context
//   stage.ts               adds the tour's switches to the cache key of every material
//   backstage/overlays.ts  Wire replaces the same step of a material as InTank()
//   tools/                 time frames through `renderer.backend.device`, as `gpuDevice` does here
import * as THREE from 'three/webgpu';

const WRITTEN_FOR = '0.187.0';

/** The inner part of `owner` at `path`, such as '_nodes.nodeFrame'. Throws if this three.js has none. */
export function privatePart(owner: object, path: string) {
  let part: any = owner;
  for (const name of path.split('.')) part = part?.[name];
  if (part === undefined || part === null)
    throw new Error(
      `three.js r${THREE.REVISION} has no "${path}" where ${WRITTEN_FOR} had it; see render/three-private.ts`,
    );
  return part;
}

/**
 * Starts a new frame for a picture drawn outside the animation loop. Without it the passes would
 * take the last image for this one's and not draw again.
 */
export function newFrame(renderer: THREE.WebGPURenderer) {
  privatePart(renderer, '_nodes.nodeFrame').update();
}

/**
 * Runs `work`, which draws, and only collects the graphics programs it needs: what is not ready is
 * not drawn. The browser then builds them side by side, not one after another. Returns one promise
 * for each program.
 */
export async function collectPrograms(renderer: THREE.WebGPURenderer, work: () => Promise<void>) {
  const pipelines = privatePart(renderer, '_pipelines');
  const getForRender = privatePart(pipelines, 'getForRender');
  const programs: Promise<unknown>[] = [];
  pipelines.getForRender = function (object: unknown, promises: Promise<unknown>[] | null = null) {
    return getForRender.call(this, object, promises ?? programs);
  };
  try {
    await work();
  } finally {
    delete pipelines.getForRender; // back to the method of the class
  }
  return programs;
}

/** Makes three.js build the program of everything drawn so far again, the next time it is drawn. */
export function rebuildAll(renderer: THREE.WebGPURenderer) {
  for (const drawn of privatePart(renderer, '_objects._renderObjects')) drawn.material.needsUpdate = true;
}

/** The browser's handle on the graphics card. */
export const gpuDevice = (renderer: THREE.WebGPURenderer): GPUDevice =>
  privatePart(renderer, 'backend.device');

/** Lighting for a pass of its own. Switched off, nothing in the pass is lit, which makes it cheap. */
export function createLighting({ enabled }: { enabled: boolean }) {
  const lighting = new THREE.Lighting();
  privatePart(lighting, 'enabled');
  lighting.enabled = enabled;
  return lighting;
}

/**
 * Adds light of our own to one step of a material's lighting model. `add` runs before the stock step and is
 * given the same: for `direct`, once for each lamp, the light and the builder; for `indirectDiffuse`, the
 * light from all around, only the builder.
 */
export function extendLighting(
  model: THREE.LightingModel,
  step: 'direct' | 'indirectDiffuse',
  add: (...given: any[]) => void,
) {
  const stockStep = privatePart(model, step);
  model[step] = function (...given: unknown[]) {
    add(...given);
    stockStep.apply(this, given);
  };
}
