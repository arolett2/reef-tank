// Stills and frame times from the running app, in real Chromium on Metal WebGPU.
//   node tools/shoot.mjs [--views wide,corner,s3] [--size 1600x900] [--out artifacts/shots]
//                        [--settle 0.6] [--lead 8] [--bench 8] [--q "a=b"] [--port 5340]
// --views, separated by commas:
//   wide, corner ...           a view the app has a name for
//   s3, s3@14                  spot 3, and spot 3 through a 14 degree lens
//   side11@14                  the same for a fish spot, once that fish swims side-on in the clear
//   eye:x_y_z:tx_ty_tz:fov     any camera position, target and lens
// --lead lets the fish swim that many seconds first, --settle waits before each picture,
// --bench also times frames for that many seconds, --q is added to the URL (t=3 freezes time).
import { mkdirSync, writeFileSync } from 'node:fs';
import {
  UNCAPPED_FLAGS,
  collectErrorsAndWarnings,
  ignoreLiveReload,
  launchBrowser,
  option,
  percentile,
  sizeOption,
  waitForTank,
} from './browser.mjs';

const [width, height] = sizeOption('size', '1600x900');
const out = option('out', 'artifacts/shots');
const benchSeconds = Number(option('bench', '0'));
const settleSeconds = Number(option('settle', '0.6'));
const leadSteps = Math.round(Number(option('lead', '0')) * 60); // the fish move in steps of 1/60 s

/** In the page, with frozen time: let the tentacles make room for the fish where they are now. */
function settleTentacles() {
  const reef = window.__reef;
  const time = Number(new URLSearchParams(location.search).get('t') ?? NaN);
  if (reef.torch && Number.isFinite(time)) reef.torch.warm(reef.renderer, time);
}

/** In the page: show one entry of --views. */
function showView(name) {
  const reef = window.__reef;
  const lens = (degrees) => (degrees ? +degrees : undefined);

  /** Lets the fish swim on until this one is side-on, in the front half and clear of the rocks. */
  const waitForSide = (spotIndex) => {
    const { spots } = reef.lean;
    if (!spots[spotIndex]?.moving) throw new Error(`Spot ${spotIndex} is not a fish.`);
    // the fish come last, in the order in which the simulation knows them
    const fishIndex = spotIndex - spots.findIndex((spot) => spot.moving);
    const { mind } = reef.fish;
    const MAX_STEPS = 60000;
    const pose = {};
    // no ball within 5 cm of the line from the fish towards the viewer
    const isClear = () =>
      reef.solids.every(([x, y, z, radius]) => {
        const t = Math.min(Math.max((z - pose.z) / (0.3 - pose.z), 0), 1);
        const depth = t > 0 && t < 1 ? 0 : z - pose.z;
        return Math.hypot(x - pose.x, y - pose.y, depth) > radius + 0.05;
      });
    for (let step = 0; step < MAX_STEPS; step++) {
      mind.step();
      if (step < 120) continue;
      mind.pose(fishIndex, pose);
      if (Math.abs(Math.cos(pose.yaw)) < 0.96 || Math.abs(pose.pitch) > 0.2 || pose.z < -0.33) continue;
      if (isClear()) return `after ${step} steps`;
    }
    return 'never clear';
  };

  const [kind, eye, target, fov] = name.split(':');
  if (kind === 'eye') {
    const vector = (text) => text.split('_').map(Number);
    reef.setView('wide');
    reef.lean.jump(vector(eye), vector(target), +fov);
    return;
  }
  const side = name.match(/^side(\d+)(?:@([\d.]+))?$/);
  if (side) {
    console.warn(`side${side[1]}: ${waitForSide(+side[1])}`);
    reef.setSpot(+side[1], undefined, lens(side[2]));
    return;
  }
  const spot = name.match(/^s(\d+)(?:@([\d.]+))?$/);
  if (spot) reef.setSpot(+spot[1], undefined, lens(spot[2]));
  else if (name in reef.tank.views) reef.setView(name);
  else throw new Error(`This tank has no view "${name}".`);
}

/**
 * In the page: times finished GPU frames in an off-screen target of the same size. Timing the
 * canvas itself in headless Chromium measures its frame hand-off (~96 ms at 1440p for a 0.4 ms
 * scene), not the rendering.
 */
async function timeFrames(seconds) {
  const { THREE, renderer, renderFrame, pause } = window.__reef;
  const queue = renderer.backend.device.queue;
  const times = [];
  const renderTarget = new THREE.RenderTarget(innerWidth, innerHeight, { type: THREE.HalfFloatType });
  pause(true);
  renderer.setRenderTarget(renderTarget);
  const warm = performance.now() + 1000;
  while (performance.now() < warm) {
    renderFrame(true);
    await queue.onSubmittedWorkDone();
  }
  const end = performance.now() + seconds * 1000;
  let last = performance.now();
  while (performance.now() < end) {
    renderFrame(true);
    await queue.onSubmittedWorkDone();
    const now = performance.now();
    times.push(now - last);
    last = now;
  }
  renderer.setRenderTarget(null);
  renderTarget.dispose();
  pause(false);
  return times.sort((a, b) => a - b);
}

function summarize(sorted) {
  return {
    frames: sorted.length,
    meanFps: +((1000 * sorted.length) / sorted.reduce((a, b) => a + b, 0)).toFixed(1),
    p50: percentile(sorted, 0.5),
    p95: percentile(sorted, 0.95),
    max: percentile(sorted, 1),
  };
}

mkdirSync(out, { recursive: true });
const browser = await launchBrowser(benchSeconds ? UNCAPPED_FLAGS : []);
const logs = [];
let failed = false;
try {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  await ignoreLiveReload(page);
  collectErrorsAndWarnings(page, logs);
  await page.goto(`http://127.0.0.1:${option('port', '5340')}/?${option('q', '')}`);
  await waitForTank(page, 5, 45000);
  await page.evaluate((steps) => {
    for (let i = 0; i < steps; i++) window.__reef.fish.mind.step();
  }, leadSteps);
  await page.waitForTimeout(150);
  await page.evaluate(settleTentacles);
  for (const view of option('views', 'wide').split(',')) {
    const file = `${out}/${view.replaceAll(':', '+')}`; // not every system allows a colon in a file name
    await page.evaluate(showView, view);
    await page.waitForTimeout(settleSeconds * 1000);
    await page.screenshot({ path: `${file}.png` });
    if (benchSeconds) {
      const result = summarize(await page.evaluate(timeFrames, benchSeconds));
      console.log(view, `${width}x${height}`, JSON.stringify(result));
      writeFileSync(`${file}.bench.json`, JSON.stringify({ view, width, height, ...result }));
    }
  }
} catch (error) {
  failed = true;
  console.error(String(error));
} finally {
  if (logs.length)
    console.log(`--- ${logs.length} console messages\n${[...new Set(logs)].slice(0, 20).join('\n')}`);
  await browser.close();
}
process.exit(failed || logs.some((l) => l.startsWith('[pageerror]') || l.startsWith('[error]')) ? 1 : 0);
