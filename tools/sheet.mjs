// Puts pictures side by side, to compare them.
//   node tools/sheet.mjs out.png a.png b.png ... [--columns 2]
//        any pictures of the same size
//   node tools/sheet.mjs --views wide,corner [--out artifacts/modes] [--port 5340]
//        takes them itself: each view by day, in the evening and in moonlight  (needs npm run dev)
// The finished sheet is 2560 pixels wide.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { option } from './browser.mjs';
import { requireFfmpeg, tile } from './ffmpeg.mjs';

const HOURS = ['day', 'evening', 'moon'];
const WIDTH = 2560;

/** Takes stills of these views at one hour with shoot.mjs. Returns the folder they are in. */
function shootAt(hour, views, out) {
  const folder = `${out}-${hour}`;
  const shoot = fileURLToPath(new URL('shoot.mjs', import.meta.url));
  const options = ['--views', views, '--size', '1280x720', '--out', folder, '--port', option('port', '5340')];
  const { status } = spawnSync(process.execPath, [shoot, ...options, '--q', `t=3&light=${hour}`], {
    stdio: 'inherit',
  });
  if (status !== 0) process.exit(1);
  return folder;
}

requireFfmpeg('sheet');
const views = option('views', '');
if (views) {
  const out = option('out', 'artifacts/modes');
  const folders = HOURS.map((hour) => shootAt(hour, views, out));
  for (const view of views.split(',')) {
    const pictures = folders.map((folder) => `${folder}/${view}.png`);
    tile(pictures, `${out}-${view}.png`, { columns: HOURS.length, width: WIDTH });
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
