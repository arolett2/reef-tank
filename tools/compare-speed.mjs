// Is a new build slower? Times two builds in alternating turns, so other work on the computer hits
// both. The old one runs twice: the ratio between its two runs shows the noise.
// Serve both first:
//   node tools/share.mjs 5348 <old folder>
//   node tools/share.mjs 5346 <new folder>
//   node tools/compare-speed.mjs [--old 5348] [--new 5346] [--seconds 62]
import { UNCAPPED_FLAGS, launchBrowser, option, waitForTank } from './browser.mjs';

const OLD_PORT = option('old', 5348);
const NEW_PORT = option('new', 5346);
const RUN_MS = Number(option('seconds', 62)) * 1000; // loading included
const CALM = 0.06; // a round is calm if the two old runs differ by less than this share
const FAST_MS = 24; // and fast if the old build took less than this

const browser = await launchBrowser(UNCAPPED_FLAGS);
const builds = [
  { name: 'old', port: OLD_PORT },
  { name: 'new', port: NEW_PORT },
  { name: 'old again', port: OLD_PORT },
];

/** In the page: stop the normal loop and draw one coral close up, off-screen. */
function prepare() {
  const reef = window.__reef;
  reef.pause(true);
  window.rt = new reef.THREE.RenderTarget(innerWidth, innerHeight, { type: reef.THREE.HalfFloatType });
  reef.renderer.setRenderTarget(window.rt);
  reef.setSpot(1, 0.3, 30);
}

/**
 * In the page: draw six frames, skip the first two, and return the second fastest of the rest in
 * ms.
 */
async function timeFrames() {
  const reef = window.__reef;
  const queue = reef.renderer.backend.device.queue;
  const times = [];
  for (let i = 0; i < 6; i++) {
    const start = performance.now();
    reef.renderFrame(true);
    await queue.onSubmittedWorkDone();
    if (i > 1) times.push(performance.now() - start);
  }
  return times.sort((x, y) => x - y)[1];
}

const startTime = Date.now();
for (const build of builds) {
  build.page = await browser.newPage({ viewport: { width: 2560, height: 1440 } });
  build.times = [];
  await build.page.goto(`http://127.0.0.1:${build.port}/`);
  await waitForTank(build.page, 5, 40000);
  await build.page.evaluate(prepare);
}

while (Date.now() - startTime < RUN_MS) {
  const round = builds[0].times.length;
  for (let turn = 0; turn < 3; turn++) {
    const build = builds[(turn + round) % 3]; // a different build goes first in each round
    build.times.push(await build.page.evaluate(timeFrames));
  }
}

const ascending = (values) => [...values].sort((x, y) => x - y);
const median = (values) => ascending(values)[Math.floor(values.length / 2)];
const [oldTimes, newTimes, againTimes] = builds.map((build) => build.times);

function report(name, rounds) {
  if (!rounds.length) return;
  console.log(
    name.padEnd(12),
    'rounds',
    rounds.length,
    '| old',
    median(rounds.map((i) => (oldTimes[i] + againTimes[i]) / 2)).toFixed(1),
    'ms | new / old',
    median(rounds.map((i) => (2 * newTimes[i]) / (oldTimes[i] + againTimes[i]))).toFixed(3),
    '| old again / old',
    median(rounds.map((i) => againTimes[i] / oldTimes[i])).toFixed(3),
  );
}

const all = oldTimes.map((_, i) => i);
const calm = all.filter((i) => Math.abs(oldTimes[i] / againTimes[i] - 1) < CALM);
const calmAndFast = calm.filter((i) => oldTimes[i] < FAST_MS);
report('all', all);
report('calm', calm);
report('calm + fast', calmAndFast);
for (const { name, times } of builds)
  console.log(name, 'fastest tenth', ascending(times)[Math.floor(times.length / 10)].toFixed(1));
console.log('seconds', (Date.now() - startTime) / 1000);
await browser.close();
