// Where ffmpeg is: $FFMPEG, else the first line of .ffmpeg-path in the repo root (not in git), else
// the PATH. modes.sh, sheet.sh and shrink-glb.py look in the same places in the same order.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const pathFile = fileURLToPath(new URL('../.ffmpeg-path', import.meta.url));
const fromFile = existsSync(pathFile) ? readFileSync(pathFile, 'utf8').split('\n')[0].trim() : '';

export const ffmpeg = process.env.FFMPEG || fromFile || 'ffmpeg';

/** Ends the program with a clear message if ffmpeg cannot be run. */
export function requireFfmpeg(tool) {
  const { error, status } = spawnSync(ffmpeg, ['-version'], { stdio: 'ignore' });
  if (!error && status === 0) return;
  console.error(
    `${tool}: cannot run ffmpeg (${ffmpeg}). Install it, set FFMPEG=/path/to/ffmpeg, ` +
      'or write its path into .ffmpeg-path in the repo root.',
  );
  process.exit(1);
}
