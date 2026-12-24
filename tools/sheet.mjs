// Puts pictures side by side, to compare them.
//   node tools/sheet.mjs out.png a.png b.png ... [--columns 2]
//        any pictures of the same size
//   node tools/sheet.mjs --views wide,s1@30 [--tank nano] [--q "t=3"] [--out artifacts/modes] [--port 5340]
//        takes them itself: each view in every light of src/render/lights.ts  (needs npm run dev)
//        --views takes what shoot.mjs takes, and --q is added to the URL. It freezes the tank at 3 s
//        unless you say otherwise.
// The finished sheet is 2560 pixels wide.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { option, pictureName } from './browser.mjs';
import { requireFfmpeg, tile } from './ffmpeg.mjs';
import { LIGHTS } from './lights.mjs';

const LIGHT_IDS = Object.keys(LIGHTS);
const WIDTH = 2560;

/** What to add to the page's address for this light. */
function addressFor(light) {
  const address = new URLSearchParams({ t: 3 });
  for (const [name, value] of new URLSearchParams(option('q', ''))) address.set(name, value);
  const tank = option('tank', '');
  if (tank) address.set('tank', tank);
  address.set('light', light);
  return address.toString();
}

/** Takes stills of these views in one light with shoot.mjs. Returns the folder they are in. */
function shootIn(light, views, out) {
  const folder = `${out}-${light}`;
  const shoot = fileURLToPath(new URL('shoot.mjs', import.meta.url));
  const options = ['--views', views, '--size', '1280x720', '--out', folder, '--port', option('port', '5340')];
  const { status } = spawnSync(process.execPath, [shoot, ...options, '--q', addressFor(light)], {
    stdio: 'inherit',
  });
  if (status !== 0) process.exit(1);
  return folder;
}

requireFfmpeg('sheet');
const views = option('views', '');
if (views) {
  const out = option('out', 'artifacts/modes');
  const folders = LIGHT_IDS.map((light) => shootIn(light, views, out));
  for (const view of views.split(',')) {
    const name = pictureName(view);
    const pictures = folders.map((folder) => `${folder}/${name}.png`);
    tile(pictures, `${out}-${name}.png`, { columns: LIGHT_IDS.length, width: WIDTH });
  }
} else {
  const words = process.argv.slice(2);
  const firstOption = words.findIndex((word) => word.startsWith('--'));
  const [out, ...pictures] = firstOption < 0 ? words : words.slice(0, firstOption);
  if (!pictures.length) {
    console.error('sheet: name the file to write, then the pictures to put in it');
    process.exit(1);
  }
  tile(pictures, out, { columns: Number(option('columns', 2)), width: WIDTH });
}
