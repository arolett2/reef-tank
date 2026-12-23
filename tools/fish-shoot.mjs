// Strips, stills and plots from fish.html, the fish's test page, stepped in tank time so spacing is
// exact.
//   node tools/fish-shoot.mjs [--run wide|close|plot|feed|night] [--out artifacts/fish]
//                             [--tag name] [--size 1600x900] [--q "a=b"] [--port 5340]
// Pictures:  --n 8 of them, --gap 0.25 s apart, after --skip 5 s; --cols 4 to a row,
//            --cell 480 pixels wide;
//            --full 1 also saves each one by itself
// Close-ups: --run close --fish 0 --reach 0.13 (camera distance from the glass, metres)
// Moments:   --until <activity> runs on until --fish is doing that, such as graze;
//            --startle i frightens the fish at fish i;
//            --above 1 shows --fish from above
// Plots:     --run plot --seconds 60 [--only 0,2]
import { mkdirSync, writeFileSync } from 'node:fs';
import { collectErrorsAndWarnings, launchBrowser, option, sizeOption } from './browser.mjs';

const [width, height] = sizeOption('size', '1600x900');
const out = option('out', 'artifacts/fish');
const run = option('run', 'wide');
const count = +option('n', '8');
const gap = +option('gap', '0.25');
const skip = +option('skip', '5');
const fish = +option('fish', '0');
const tag = option('tag', run + (run === 'close' ? fish : ''));

/** Saves what a canvas's toDataURL() returned. */
const saveDataUrl = (path, url) => writeFileSync(path, Buffer.from(url.split(',')[1], 'base64'));

/**
 * Runs the tank for `seconds` of its own time. Only the last 12 steps are drawn, or all with
 * `draw`.
 */
const advance = (page, seconds, draw) =>
  page.evaluate(
    async ([seconds, draw]) => {
      const steps = Math.round(seconds * 60);
      for (let i = 0; i < steps; i++) {
        window.__fish.frame(1 / 60, draw || i >= steps - 12);
        if (i % 6 === 5) await new Promise((resolve) => requestAnimationFrame(resolve));
      }
    },
    [seconds, draw],
  );

/**
 * In the page: run on, without drawing, until the fish is doing this (or 20,000 steps have
 * passed).
 */
function runUntil([index, activity]) {
  const test = window.__fish;
  for (let i = 0; i < 20000 && test.fish.mind.fish[index].activity.name !== activity; i++)
    test.frame(1 / 60, false);
}

/**
 * In the page: show the fish from above by rolling it on its side in place, to judge bend and wave.
 */
function showFromAbove(index) {
  const mind = window.__fish.fish.mind;
  const originalPose = mind.pose.bind(mind);
  mind.pose = (i, pose) => {
    originalPose(i, pose);
    if (i === index) Object.assign(pose, { x: 0, y: 0.3, z: -0.12, yaw: 0, pitch: 0, roll: Math.PI / 2 });
    else pose.y = -5; // the others out of sight
    return pose;
  };
}

/** In the page: one picture of all the shots (PNG, base64), as a data URL. */
async function tile([shots, columns, cellWidth, cellHeight]) {
  const canvas = document.createElement('canvas');
  canvas.width = columns * cellWidth;
  canvas.height = Math.ceil(shots.length / columns) * cellHeight;
  const context = canvas.getContext('2d');
  for (let i = 0; i < shots.length; i++) {
    const image = new Image();
    image.src = 'data:image/png;base64,' + shots[i];
    await image.decode();
    const x = (i % columns) * cellWidth;
    const y = Math.floor(i / columns) * cellHeight;
    context.drawImage(image, x, y, cellWidth, cellHeight);
  }
  return canvas.toDataURL('image/png');
}

async function plot(page) {
  const seconds = +option('seconds', '60');
  const only = option('only', '');
  await page.evaluate((s) => {
    for (let i = 0; i < s * 60; i++) window.__fish.frame(1 / 60, false);
  }, seconds);
  const url = await page.evaluate(
    ([s, fishIndices]) => window.__fish.plot(s, fishIndices),
    [seconds, only ? only.split(',').map(Number) : undefined],
  );
  saveDataUrl(`${out}/${tag}.png`, url);
}

/** Brings the tank to the moment the options ask for. */
async function setScene(page) {
  if (run === 'close')
    await page.evaluate(([i, reach]) => window.__fish.setClose(i, reach), [fish, +option('reach', '0.13')]);
  const activity = option('until', '');
  if (activity) await page.evaluate(runUntil, [fish, activity]);
  await advance(page, skip, false);
  if (run === 'feed') await page.evaluate(() => window.__fish.fish.feed(0.2, -0.2));
  if (option('startle', ''))
    await page.evaluate(
      (i) => window.__fish.fish.startle(window.__fish.fish.spots[i].moving()),
      +option('startle', '3'),
    );
  if (option('above', '')) await page.evaluate(showFromAbove, fish);
}

async function takeShots(page) {
  const shots = [];
  for (let i = 0; i < count; i++) {
    await advance(page, gap, true);
    await page.evaluate(() => document.querySelectorAll('vite-error-overlay').forEach((e) => e.remove()));
    const png = await page.screenshot();
    shots.push(png.toString('base64'));
    if (option('full', '') || count === 1) writeFileSync(`${out}/${tag}-${i}.png`, png);
  }
  if (count > 1) {
    const columns = +option('cols', '4');
    const cellWidth = +option('cell', '480');
    const cellHeight = Math.round((cellWidth * height) / width);
    saveDataUrl(`${out}/${tag}.png`, await page.evaluate(tile, [shots, columns, cellWidth, cellHeight]));
  }
}

mkdirSync(out, { recursive: true });
const browser = await launchBrowser();
const logs = [];
let failed = false;
try {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  collectErrorsAndWarnings(page, logs);
  await page.goto(`http://127.0.0.1:${option('port', '5340')}/fish.html?still=1&${option('q', '')}`);
  await page.waitForFunction(() => window.__fish, null, { timeout: 90000 });
  if (run === 'plot') await plot(page);
  else {
    await setScene(page);
    await takeShots(page);
  }
  const summary = await page.evaluate(() => ({
    triangles: window.__fish.fish.triangles,
    activities: window.__fish.fish.mind.fish.map((fish) => fish.activity.name),
  }));
  console.log(JSON.stringify(summary));
} catch (error) {
  failed = true;
  console.error(String(error));
} finally {
  if (logs.length) console.log([...new Set(logs)].slice(0, 12).join('\n').slice(0, 5000));
  await browser.close();
}
process.exit(failed || logs.some((l) => /^\[(pageerror|error)/.test(l)) ? 1 : 0);
