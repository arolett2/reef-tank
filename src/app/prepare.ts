// Prepares the graphics programs. The first time something is drawn, the browser has to build a
// program for it, and the picture would stop for that.
import { collectPrograms, newFrame } from '../render/three-private';
import type { Tank } from './build-tank';
import { showMessage } from './loading-message';
import type { Post, Views } from './views';

/** Where the eye goes to see a spot: metres in front of the glass and above the spot, and degrees. */
const VISIT = { z: 0.12, above: 0.02, fov: 30 };

/**
 * Shows every close-up once, behind the loading screen, so leaning in never stops to prepare
 * anything. Returns a function that does so with `message` on the screen; the tour uses it again
 * when it changes the graphics programs.
 */
export function buildPreparation(tank: Tank, post: Post, { lean, place }: Views) {
  const { renderer, camera, lights, parts } = tank;

  const draw = () => {
    newFrame(renderer);
    for (const part of parts) part.seenFrom?.(camera);
    lights.update(renderer, 0);
    post.render();
  };
  const visitAll = async () => {
    draw();
    for (const { at } of lean.spots) {
      lean.jump([at.x, at.y + VISIT.above, VISIT.z], at.toArray(), VISIT.fov);
      draw();
      // Lets the page answer between two pictures.
      await new Promise((resolve) => setTimeout(resolve));
    }
  };
  const graphicsCardIsDone = () => {
    const { device } = renderer.backend as unknown as { device: GPUDevice };
    return device.queue.onSubmittedWorkDone();
  };

  // A browser's first visit has to build some 170 programs: 20 s one after another. So the first
  // round only collects them (what is not ready is not drawn), and they are built side by side.
  return async (message: string) => {
    const before = { eye: lean.eye.toArray(), target: lean.target.toArray(), fov: lean.fov };
    const programs = await collectPrograms(renderer, visitAll);
    showMessage(message);
    await Promise.all(programs);
    await visitAll();
    await graphicsCardIsDone();
    place(before);
  };
}
