// Every use of three.js's private renderer parts. Written for three.js 0.187.0.
//
// Private parts may change with any release. Each function here checks that what it needs is still
// there, so an update of three.js fails with a clear message and not with a wrong picture.
//
// Four overrides live elsewhere, beside the code they belong to. Check them after an update too:
//   lens-blur.ts           replaces the second pass inside the depth of field node
//   scene/shell.ts         flatMirror() wraps the drawing and the camera of a reflector node
//   stage.ts               adds the tour's switches to the cache key of every material
//   glass.ts               InTank() and TankVelocityNode move what is seen through the glass
import type * as THREE from 'three/webgpu';

const WRITTEN_FOR = '0.187.0';

/** The private member at `path`, such as '_nodes.nodeFrame'. Throws if this three.js has none. */
function privatePart(renderer: THREE.WebGPURenderer, path: string) {
  let part: any = renderer;
  for (const name of path.split('.')) part = part?.[name];
  if (part === undefined || part === null)
    throw new Error(`three.js has no renderer.${path}; three-private.ts was written for ${WRITTEN_FOR}`);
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
  const getForRender = privatePart(renderer, '_pipelines.getForRender');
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
