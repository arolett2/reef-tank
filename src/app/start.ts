// Builds the tank, prepares the graphics programs behind the loading screen, and then keeps the tank
// running. Every step has its own file in this folder.
import { buildTank } from './build-tank';
import { exposeDebug } from './debug';
import { showDownloads } from './loading-message';
import { buildLoop } from './loop';
import { readOptions } from './options';
import { buildPanels } from './panels';
import { buildPreparation } from './prepare';
import { createRenderer, fitWindow } from './renderer';
import { buildViews } from './views';
import { drawEveryPixel } from '../render/density';
import { buildPipeline } from '../render/pipeline';
import { bringDetail } from '../util/detail';

export async function start() {
  const options = readOptions(location.search);
  drawEveryPixel(options.everyPixel);

  showDownloads();
  const renderer = await createRenderer(options);
  const tank = await buildTank(renderer, options);
  const { scene, camera, lights } = tank;

  const post = buildPipeline(renderer, scene, camera, options.off, lights.eye, lights.atlasTexture);
  const views = buildViews(tank, post, options);
  const { lean } = views;
  const makeRoom = fitWindow(renderer, camera);
  const loop = buildLoop(tank, post, views, options);

  const prepare = buildPreparation(tank, post, views);
  const prepared = prepare('Getting the light ready…');
  const detail = bringDetail(lean.target, prepared);
  await prepared;

  // After the preparation, so the hint is on screen when there is something to look at.
  const tour = buildPanels({ tank, post, lean, loop, options, prepare, makeRoom });
  loop.join(tour);
  const debug = exposeDebug(tank, post, views, loop, tour);

  // A visitor sees the tank now, and close-up detail as it arrives; a picture for a tool waits for all.
  if (options.posed) debug.missing = await detail;
  loop.pause(false);
  debug.missing = await detail;
}
