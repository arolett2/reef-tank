// A strip of frames from the running tank, plus what the fish did meanwhile.
//   node tools/film.mjs [--view wide|s0|s11@20] [--for 24] [--shots 12] [--feed 4]
//                       [--hour evening|moon] [--q "a=b"] [--out artifacts/film]
// --view s11@20 is spot 11 through a 20 degree lens; --for and --feed are seconds; --q is added to
// the URL.
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { collectErrors, ignoreLiveReload, launchBrowser, option, waitForTank } from './browser.mjs';
import { ffmpeg, requireFfmpeg } from './ffmpeg.mjs';

const out = option('out', 'artifacts/film');
const shots = +option('shots', 12);
const seconds = +option('for', 24);
const feedAt = option('feed', null);
const hour = option('hour', null);

/** In the page: go to a named view, or to a spot written as s<number>[@<lens degrees>]. */
function showView(name) {
  const spot = name.match(/^s(\d+)(?:@([\d.]+))?$/);
  const reef = window.__reef;
  if (spot) reef.setSpot(+spot[1], undefined, spot[2] ? +spot[2] : undefined);
  else if (name in reef.tank.views) reef.setView(name);
  else throw new Error(`This tank has no view "${name}".`);
}

/** In the page: from now on, note after every frame how each fish moved. Kept in window.__log. */
function recordFish() {
  const reef = window.__reef;
  const allFish = reef.fish.mind.fish;
  const DEGREES = 57.3; // per radian
  const log = (window.__log = {
    n: 0,
    dt: [],
    per: allFish.map((fish) => ({
      kind: fish.kind,
      TL: +fish.length.toFixed(3), // total length, metres
      dist: 0,
      vmax: 0,
      turn: 0,
      inRock: 0,
      close: 9,
      box: [9, 9, 9, -9, -9, -9], // smallest x y z, largest x y z
      states: {},
    })),
  });
  const distance = (a, b) => Math.hypot(...a.map((v, axis) => v - b[axis]));

  let last = performance.now();
  let before = null;
  const note = (now, i, dt) => {
    const { p, yaw } = now[i];
    const record = log.per[i];
    const state = allFish[i].activity.name;
    record.states[state] = (record.states[state] ?? 0) + 1;
    for (let axis = 0; axis < 3; axis++) {
      record.box[axis] = Math.min(record.box[axis], p[axis]);
      record.box[axis + 3] = Math.max(record.box[axis + 3], p[axis]);
    }
    for (const [x, y, z, radius] of reef.solids)
      record.inRock = Math.max(record.inRock, radius - Math.hypot(p[0] - x, p[1] - y, p[2] - z));
    now.forEach((other, j) => {
      if (j !== i) record.close = Math.min(record.close, distance(other.p, p) / record.TL);
    });
    if (before && dt > 0.004) {
      const moved = distance(p, before[i].p);
      record.dist += moved;
      record.vmax = Math.max(record.vmax, moved / dt / record.TL);
      const turned = yaw - before[i].yaw;
      const shortest = Math.atan2(Math.sin(turned), Math.cos(turned));
      record.turn = Math.max(record.turn, (Math.abs(shortest) / dt) * DEGREES);
    }
  };
  const step = () => {
    const time = performance.now();
    const dt = (time - last) / 1000;
    last = time;
    log.dt.push(dt);
    log.n++;
    const now = allFish.map((fish) => ({ p: [...fish.position], yaw: fish.yaw }));
    now.forEach((_, i) => note(now, i, dt));
    before = now;
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/** In the page: what recordFish() noted, with the frame times summed up. */
function readLog() {
  const log = window.__log;
  log.dt.sort((a, b) => a - b);
  return {
    frames: log.n,
    p50ms: +(log.dt[log.n >> 1] * 1000).toFixed(1),
    p99ms: +(log.dt[Math.floor(log.n * 0.99)] * 1000).toFixed(1),
    solids: window.__reef.solids.length,
    per: log.per,
  };
}

/**
 * Saves the pictures, evenly spread from the start to the end, and feeds the fish on the way if asked
 * to. A single picture is taken at the end.
 */
async function takeShots(page) {
  const start = Date.now();
  /** Waits until this many seconds after the start. */
  const waitUntil = (moment) => page.waitForTimeout(Math.max(0, moment * 1000 - (Date.now() - start)));
  let fed = false;
  for (let i = 0; i < shots; i++) {
    const at = shots === 1 ? seconds : (i / (shots - 1)) * seconds;
    if (feedAt !== null && !fed && at >= +feedAt) {
      fed = true;
      await waitUntil(+feedAt);
      await page.evaluate(() => window.__reef.fish.feed(0, -0.2));
    }
    await waitUntil(at);
    await page.screenshot({ path: `${out}/f${String(i).padStart(2, '0')}.png` });
  }
}

function printLog(log) {
  console.log(`frames ${log.frames} p50 ${log.p50ms} p99 ${log.p99ms} ms, rock+coral balls ${log.solids}`);
  for (const record of log.per)
    console.log(
      record.kind.padEnd(10),
      'TL',
      record.TL,
      'path m',
      record.dist.toFixed(2),
      'top speed TL/s',
      record.vmax.toFixed(1),
      'turn deg/s',
      record.turn.toFixed(0),
      'centre in rock mm',
      (record.inRock * 1000).toFixed(0),
      'nearest fish TL',
      record.close.toFixed(2),
      'box',
      record.box.map((v) => v.toFixed(2)).join(' '),
      JSON.stringify(record.states),
    );
}

/** Puts the pictures into one, three to a row. */
function makeStrip() {
  const input = ['-framerate', '1', '-i', `${out}/f%02d.png`];
  const tile = ['-vf', `tile=3x${Math.ceil(shots / 3)}`, '-frames:v', '1'];
  execFileSync(ffmpeg, ['-loglevel', 'error', '-y', ...input, ...tile, `${out}/strip.png`]);
}

requireFfmpeg('film');
mkdirSync(out, { recursive: true });
const browser = await launchBrowser();
const logs = [];
try {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 1 });
  await ignoreLiveReload(page);
  collectErrors(page, logs);
  await page.goto(`http://127.0.0.1:${option('port', '5340')}/?${option('q', '')}`);
  await waitForTank(page, 5, 60000);
  await page.evaluate(showView, option('view', 'wide'));
  await page.evaluate(recordFish);
  if (hour) await page.getByRole('button', { name: new RegExp(hour, 'i') }).click();
  await takeShots(page);
  printLog(await page.evaluate(readLog));
  makeStrip();
} catch (error) {
  logs.push(String(error));
} finally {
  if (logs.length) console.log([...new Set(logs)].slice(0, 8).join('\n').slice(0, 1500));
  await browser.close();
}
process.exit(logs.length ? 1 : 0);
