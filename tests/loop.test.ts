// What becomes of the page when the browser takes the graphics card away.
import { beforeEach, expect, test, vi } from 'vitest';
import type { Tank } from '../src/app/build-tank';
import type { Options } from '../src/app/options';
import type { Post, Views } from '../src/app/views';

// The loop needs one small function of this file, not all the models and materials that come with it.
vi.mock('../src/app/build-tank', () => ({ nightAt: () => 0 }));

/** The line of text in the middle of the page. */
const line = { textContent: '' };

/** As much of a running tank as the loop touches, and what the loop asked the renderer for. */
async function run() {
  const { buildLoop } = await import('../src/app/loop');
  let loseDevice = () => {};
  const lost = new Promise<void>((resolve) => {
    loseDevice = resolve;
  });
  const setAnimationLoop = vi.fn();
  const renderer = { setAnimationLoop, backend: { device: { lost } } };
  const lights = { step: () => {}, update: () => {} };
  const tank = { renderer, lights, parts: [] } as unknown as Tank;
  const post = { render: () => {} } as unknown as Post;
  const views = { isHeld: () => true } as unknown as Views;
  const loop = buildLoop(tank, post, views, { stillAt: null } as Options);
  const lose = async () => {
    loseDevice();
    await lost;
  };
  return { loop, lose, setAnimationLoop };
}

beforeEach(() => {
  vi.resetModules(); // the text of a lost device stays for good, so every test needs a new page
  line.textContent = '';
  vi.stubGlobal('document', { getElementById: () => line });
  return () => vi.unstubAllGlobals();
});

test('a lost graphics card stops the loop and is told on the page', async () => {
  const { loop, lose, setAnimationLoop } = await run();
  loop.pause(false);
  expect(setAnimationLoop).toHaveBeenLastCalledWith(expect.any(Function));
  await lose();
  expect(setAnimationLoop).toHaveBeenLastCalledWith(null);
  expect(line.textContent).toMatch(/graphics card stopped/);
});

test('neither the loading screen nor the tour starts it again', async () => {
  const { loop, lose, setAnimationLoop } = await run();
  const { showMessage } = await import('../src/app/loading-message');
  await lose();
  showMessage('Getting the light ready…');
  loop.pause(false);
  expect(setAnimationLoop).toHaveBeenLastCalledWith(null);
  loop.renderFrame();
  loop.renderFrame(); // the second frame clears the line
  expect(line.textContent).toMatch(/graphics card stopped/);
});

test('otherwise the line is cleared once there is a picture', async () => {
  const { loop } = await run();
  line.textContent = 'Getting the light ready…';
  loop.renderFrame();
  loop.renderFrame();
  expect(line.textContent).toBe('');
});
