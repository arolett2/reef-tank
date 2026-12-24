// Leaves the tank running with a visitor who feeds, changes the light and leans in and out, and
// watches for leaks, errors, stalls, missing buttons and lost fish.
//   node tools/soak.mjs [--minutes 20] [--size 1280x720] [--q "tank=nano"] [--port 5340]
import { mkdirSync, writeFileSync } from 'node:fs';
import {
  collectErrors,
  ignoreLiveReload,
  launchBrowser,
  option,
  sizeOption,
  waitForControls,
  waitForTank,
} from './browser.mjs';
import { LIGHTS } from './lights.mjs';

const minutes = Number(option('minutes', '20'));
const [width, height] = sizeOption('size', '1280x720');
const TURN_MS = 30000; // one button press and one measurement each half minute
/**
 * Fewer frames a second than this, over a whole turn, count as a stall. It is far below what gate.mjs
 * asks for, because this computer may be busy with other work.
 */
const SLOWEST_FPS = 5;
/** What the visitor presses, in turn: a round of feeding and looking in every light. */
const BUTTONS = Object.values(LIGHTS).flatMap(({ label }) => [label, 'Feed', 'Next', 'Step back']);

/** In the page: remember if the browser takes the GPU away. */
function watchDevice() {
  const reef = window.__reef;
  reef.lost = false;
  reef.renderer.backend.device.lost.then((info) => {
    reef.lost = info.message || 'lost';
  });
}

/**
 * In the page: memory after a garbage collection, frames so far, and fish that are not in the tank.
 */
function measure() {
  globalThis.gc?.();
  const reef = window.__reef;
  const { width, depth, water } = reef.tank.size;
  const LOWEST_SAND = 0.03; // metres above the floor
  const isBetweenPanes = ([x, , z]) => Math.abs(x) < width / 2 && z < 0 && z > -depth;
  const isInWater = ([, y]) => y > LOWEST_SAND && y < water;
  const inTank = (place) => isBetweenPanes(place) && isInWater(place);
  return {
    frames: reef.frames,
    heapMB: +(performance.memory.usedJSHeapSize / 1e6).toFixed(1),
    textures: reef.renderer.info.memory.textures,
    geometries: reef.renderer.info.memory.geometries,
    out: reef.fish.mind.fish.filter((fish) => !inTank(fish.position)).length,
    lost: reef.lost,
  };
}

/** Moves the mouse, so that the buttons show, and presses one. Returns false if it is not there. */
async function press(page, label) {
  await page.mouse.move(600, 300);
  await page.mouse.move(640, 330);
  await page.waitForTimeout(900);
  const button = page.locator('#ui').getByRole('button', { name: label, exact: true });
  if (!(await button.isVisible())) return false;
  await button.click();
  return true;
}

const browser = await launchBrowser(['--js-flags=--expose-gc', '--enable-precise-memory-info']);
const logs = [];
const rows = [];
const bad = [];

async function soak(page, startTime) {
  let frames = await page.evaluate(() => window.__reef.frames);
  let measuredAt = Date.now();
  for (let i = 0; i < (minutes * 60000) / TURN_MS; i++) {
    const label = BUTTONS[i % BUTTONS.length];
    if (!(await press(page, label))) bad.push(`no button "${label}"`);
    await page.waitForTimeout(Math.max(TURN_MS - (Date.now() - measuredAt), 1000));
    const state = await page.evaluate(measure);
    const now = Date.now();
    const min = +((now - startTime) / 60000).toFixed(1);
    const fps = +(((state.frames - frames) / (now - measuredAt)) * 1000).toFixed(1);
    rows.push({ min, did: label, fps, ...state });
    frames = state.frames;
    measuredAt = now;
    console.log(JSON.stringify(rows.at(-1)));
    if (fps < SLOWEST_FPS) bad.push(`stalled: ${fps} frames a second after ${min} minutes`);
    if (state.out) bad.push(`${state.out} fish outside the tank`);
    if (state.lost) {
      bad.push(`GPU lost: ${state.lost}`);
      break;
    }
  }
}

/**
 * Compares the end with a point after every button has been pressed once (or halfway in a short
 * run).
 */
function checkGrowth() {
  const settled = rows.slice(Math.min(BUTTONS.length, rows.length >> 1));
  const first = settled[0];
  const last = settled.at(-1);
  if (last.heapMB > first.heapMB * 1.3 + 20) bad.push(`heap grew ${first.heapMB} -> ${last.heapMB} MB`);
  if (last.textures > first.textures + 5) bad.push(`textures grew ${first.textures} -> ${last.textures}`);
}

try {
  const page = await browser.newPage({ viewport: { width, height } });
  await ignoreLiveReload(page);
  collectErrors(page, logs);
  const startTime = Date.now();
  await page.goto(`http://127.0.0.1:${option('port', '5340')}/?${option('q', '')}`);
  await waitForControls(page, 120000);
  const load = (Date.now() - startTime) / 1000;
  await waitForTank(page, 5, 60000);
  await page.evaluate(watchDevice);
  await soak(page, startTime);
  checkGrowth();
  console.log('load s', load);
  mkdirSync('artifacts/gate', { recursive: true });
  writeFileSync('artifacts/gate/soak.json', JSON.stringify({ load, rows, bad, logs }, null, 1));
} catch (error) {
  bad.push(String(error).slice(0, 500));
} finally {
  await browser.close();
}
const failed = bad.length || logs.length;
console.log(failed ? `FAIL ${[...bad, ...new Set(logs)].join(' | ').slice(0, 1500)}` : 'PASS');
process.exit(failed ? 1 : 0);
