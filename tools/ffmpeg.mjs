// Where ffmpeg is: $FFMPEG, else the first line of .ffmpeg-path in the repo root (not in git), else
// the PATH. Also what more than one tool does with it.
import { execFileSync, spawnSync } from 'node:child_process';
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

/**
 * Puts pictures of one size into the file `out`, `columns` to a row. The result is `width` pixels wide,
 * or as large as its parts if that is left out.
 */
export function tile(pictures, out, { columns, width }) {
  const rows = Math.ceil(pictures.length / columns);
  const steps = [`concat=n=${pictures.length}`, `tile=${columns}x${rows}`];
  if (width) steps.push(`scale=${width}:-2`);
  const inputs = pictures.flatMap((picture) => ['-i', picture]);
  const result = ['-filter_complex', steps.join(','), '-frames:v', '1', out];
  execFileSync(ffmpeg, ['-loglevel', 'error', '-y', ...inputs, ...result]);
}
