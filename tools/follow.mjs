// Follows a fish the way a visitor does (the app's own focus) and takes pictures in live motion.
//   node tools/follow.mjs [--spot 11] [--for 12] [--shots 6] [--size 1280x720]
//                         [--out artifacts/follow]
import { mkdirSync } from 'node:fs';
import { ignoreLiveReload, launchBrowser, option, sizeOption, waitForControls } from './browser.mjs';

const spot = +option('spot', 11);
const seconds = +option('for', 12);
const shots = +option('shots', 6);
const out = option('out', 'artifacts/follow');
const [width, height] = sizeOption('size', '1280x720');

/** In the page: how far the camera's aim is from the fish, and where both are. */
function describeAim(index) {
  const { lean, frames } = window.__reef;
  const spot = lean.spots[index];
  const at = (spot.moving ? spot.moving() : spot.at).clone();
  const metres = (vector) => vector.toArray().map((v) => v.toFixed(2));
  return (
    `fish ${metres(at)} aim off ${lean.target.distanceTo(at).toFixed(3)} m, ` +
    `eye ${metres(lean.eye)}, following ${!!lean.following}, frames ${frames}`
  );
}

mkdirSync(out, { recursive: true });
const browser = await launchBrowser();
let failed = false;
try {
  const page = await browser.newPage({ viewport: { width, height } });
  await ignoreLiveReload(page);
  page.on('pageerror', (error) => {
    failed = true;
    console.log(error.message);
  });
  await page.goto(`http://127.0.0.1:${option('port', '5340')}/`);
  await waitForControls(page, 90000);
  await page.evaluate((index) => window.__reef.lean.focus(window.__reef.lean.spots[index]), spot);
  await page.waitForTimeout(2500);
  for (let i = 0; i < shots; i++) {
    await page.waitForTimeout((seconds * 1000) / shots);
    await page.screenshot({ path: `${out}/f${i}.png` });
    console.log(await page.evaluate(describeAim, spot));
  }
} finally {
  await browser.close();
}
process.exit(failed ? 1 : 0);
