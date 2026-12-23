// The performance gate: a scripted wide -> lean in -> slide -> back move, with every simulation
// step running.
//   node tools/gate.mjs [--size 2560x1440] [--seconds 16] [--limit 20] [--headed]
//                       [--q "off=ao"] [--port 5340]
// Ends with exit code 1 if 95% of the frames are not done within --limit milliseconds.
// Default: time from submit to GPU done for each frame of the move, drawn off-screen (headless
// hand-off is not a real display).
// --headed: opens a visible window and reports the intervals a person would see.
import { mkdirSync, writeFileSync } from 'node:fs';
import {
  UNCAPPED_FLAGS,
  collectErrors,
  ignoreLiveReload,
  launchBrowser,
  option,
  percentile,
  sizeOption,
  waitForTank,
} from './browser.mjs';

const headed = process.argv.includes('--headed');
const [width, height] = sizeOption('size', '2560x1440');
const seconds = Number(option('seconds', '16'));
const limit = Number(option('limit', '20')); // milliseconds
const SPIKE_MS = 40;

/**
 * In the page: sets up window.__move(t), which starts each part of the camera move when its time
 * comes.
 */
function prepareMove() {
  const { lean } = window.__reef;
  const spots = lean.spots.slice(0, 3);
  // times are shares of the whole move
  const keys = [
    [0, () => lean.home()],
    [0.12, () => lean.focus(spots[0])],
    [0.4, () => lean.focus(spots[1 % spots.length])],
    [0.66, () => lean.focus(spots[2 % spots.length])],
    [0.88, () => lean.home()],
  ];
  let next = 0;
  window.__move = (t) => {
    while (next < keys.length && t >= keys[next][0]) keys[next++][1]();
  };
}

/** In the page: the intervals between the frames the browser shows. */
async function timeWindow(seconds) {
  const { renderer } = window.__reef;
  const out = [];
  const start = performance.now();
  let last = start;
  await new Promise((done) => {
    const frame = (now) => {
      const t = (now - start) / 1000 / seconds;
      out.push({ t, ms: now - last });
      last = now;
      window.__move(t);
      if (now - start < seconds * 1000) requestAnimationFrame(frame);
      else done();
    };
    requestAnimationFrame(frame);
  });
  out.splice(0, 3);
  const { triangles, drawCalls } = renderer.info.render;
  return { frames: out, triangles, calls: drawCalls };
}

/**
 * In the page: how long each frame takes until the GPU has finished it, drawn into an off-screen
 * target.
 */
async function timeGpu(seconds) {
  const { THREE, renderer, renderFrame, pause } = window.__reef;
  const q = renderer.backend.device.queue;
  const out = [];
  const target = new THREE.RenderTarget(innerWidth, innerHeight, { type: THREE.HalfFloatType });
  pause(true);
  renderer.setRenderTarget(target);
  // One simulation step per frame at a true 60 Hz clock, so animation costs what it costs in use.
  let due = performance.now();
  const N = seconds * 60;
  for (let i = 0; i < N; i++) {
    window.__move(i / N);
    const a = performance.now();
    renderFrame(true);
    const cpu = performance.now() - a;
    await q.onSubmittedWorkDone();
    out.push({ t: i / N, ms: performance.now() - a, cpu });
    due += 1000 / 60;
    const wait = due - performance.now();
    if (wait > 1) await new Promise((resolve) => setTimeout(resolve, wait - 1));
    else if (wait < -200) due = performance.now(); // too far behind to catch up
  }
  renderer.setRenderTarget(null);
  target.dispose();
  pause(false);
  const { triangles, drawCalls } = renderer.info.render;
  return { frames: out, triangles, calls: drawCalls };
}

function stats(times) {
  const sorted = [...times].sort((x, y) => x - y);
  const at = (p) => percentile(sorted, p);
  return { n: sorted.length, p50: at(0.5), p95: at(0.95), p99: at(0.99), max: at(1) };
}

function summarize({ frames, triangles, calls }) {
  const between = (from, to) =>
    stats(frames.filter((frame) => frame.t >= from && frame.t < to).map((frame) => frame.ms));
  return {
    all: stats(frames.map((frame) => frame.ms)),
    cpu: headed ? undefined : stats(frames.map((frame) => frame.cpu)),
    // while the camera rests: at the wide view, then at each of the three corals
    wide: between(0, 0.12),
    first: between(0.2, 0.4),
    second: between(0.48, 0.66),
    third: between(0.74, 0.88),
    spikes: frames
      .filter((frame) => frame.ms > SPIKE_MS)
      .slice(0, 12)
      .map(({ t, ms, cpu }) => `${t.toFixed(3)}: ${ms.toFixed(0)} ms (cpu ${(cpu ?? 0).toFixed(0)})`),
    triangles,
    calls,
  };
}

const WINDOW_BARS = 90; // pixels the window needs above the page
const browser = await launchBrowser(
  [`--window-size=${width},${height + WINDOW_BARS}`, ...(headed ? [] : UNCAPPED_FLAGS)],
  { headless: !headed },
);
const logs = [];
let failed = false;
try {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  await ignoreLiveReload(page);
  collectErrors(page, logs);
  await page.goto(`http://127.0.0.1:${option('port', '5340')}/?${option('q', '')}`);
  await waitForTank(page, 5, 90000);
  await page.waitForTimeout(1500);
  await page.evaluate(prepareMove);
  const measured = await page.evaluate(headed ? timeWindow : timeGpu, seconds);
  const mode = headed ? 'visible window' : 'submit to GPU done';
  const summary = summarize(measured);
  const result = JSON.stringify({ mode, width, height, seconds, limit, ...summary }, null, 1);
  console.log(result);
  mkdirSync('artifacts/gate', { recursive: true });
  writeFileSync(`artifacts/gate/${headed ? 'window' : 'gpu'}.json`, result);
  const { p95 } = summary.all;
  failed = !(p95 <= limit); // also when the limit is not a number
  console.log(
    `${failed ? 'FAIL' : 'PASS'}: 95% of the frames took up to ${p95} ms, the limit is ${limit} ms`,
  );
} catch (error) {
  failed = true;
  console.error(String(error));
} finally {
  if (logs.length) console.log([...new Set(logs)].slice(0, 6).join('\n').slice(0, 1500));
  await browser.close();
}
process.exit(failed || logs.length ? 1 : 0);
