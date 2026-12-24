// Prepares the graphics programs. The first time something is drawn, the browser has to build a
// program for it, and the picture would stop for that.
import { CLOSE_FOV, eyeFor } from '../controls';
import { collectPrograms, gpuDevice, newFrame } from '../render/three-private';
import type { Tank } from './build-tank';
import { showMessage, showProgress } from './loading-message';
import type { Post, Views } from './views';

/** How near the eye comes to each spot, in metres in front of the glass. */
const VISIT_FROM = 0.12;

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
      lean.jump(eyeFor(at, VISIT_FROM).toArray(), at.toArray(), CLOSE_FOV);
      draw();
      // Lets the page answer between two pictures.
      await new Promise((resolve) => setTimeout(resolve));
    }
  };

  // A browser's first visit has to build some 170 programs: 20 s one after another. So the first
  // round only collects them (what is not ready is not drawn), and they are built side by side.
  return async (message: string) => {
    const before = { eye: lean.eye.toArray(), target: lean.target.toArray(), fov: lean.fov };
    showMessage(message);
    const programs = await collectPrograms(renderer, visitAll);
    let built = 0;
    const count = () => {
      built++;
      if (message) showProgress(message, built / programs.length);
    };
    await Promise.all(programs.map((program) => program.then(count)));
    await visitAll();
    await gpuDevice(renderer).queue.onSubmittedWorkDone();
    place(before);
  };
}
