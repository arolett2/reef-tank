// Start here. The page reads its options, builds the tank, prepares the graphics programs behind
// the loading screen, and then keeps the tank running. Every step has its own file in src/app.
import { buildTank } from './app/build-tank';
import { exposeDebug } from './app/debug';
import { countFiles, showMessage } from './app/loading-message';
import { buildLoop } from './app/loop';
import { readOptions } from './app/options';
import { buildPanels } from './app/panels';
import { buildPreparation } from './app/prepare';
import { createRenderer, fitWindow } from './app/renderer';
import { buildViews } from './app/views';
import { drawEveryPixel } from './render/density';
import { buildPipeline } from './render/pipeline';
import { bringDetail } from './util/detail';

async function start() {
  const options = readOptions(location.search);
  drawEveryPixel(options.everyPixel);

  countFiles();
  const renderer = await createRenderer(options);
  const tank = await buildTank(renderer, options);
  const { scene, camera, lights } = tank;

  const post = buildPipeline(renderer, scene, camera, options.off, lights.eye, lights.atlasTexture);
  const views = buildViews(tank, post, options);
  const { lean } = views;
  const makeRoom = fitWindow(renderer, camera);
  const loop = buildLoop(tank, post, views, options);

  const prepare = buildPreparation(tank, post, views);
  await prepare('Getting the light ready… (longer on the first visit)');

  // After the preparation, so the hint is on screen when there is something to look at.
  const tour = buildPanels({ tank, post, lean, loop, options, prepare, makeRoom });
  loop.join(tour);
  const debug = exposeDebug(tank, post, views, loop, tour);

  // Close-up detail follows once the tank is on screen; a picture for a tool waits for it.
  const bringAll = async () => {
    await bringDetail(lean.target);
    debug.full = true;
  };
  if (options.posed) await bringAll();
  loop.pause(false);
  if (!options.posed) await bringAll();
}

start().catch((error: Error) => {
  console.error(error);
  showMessage(error.message);
});
