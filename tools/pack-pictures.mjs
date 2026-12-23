// Turns the pictures of the finished build into AVIF, for pack.mjs. Finished ones are kept in
// artifacts/pack-cache, so only new ones take time. They have 8 bits per colour: Chrome rounds 10-bit ones
// down, which shifts every colour and tilts every normal a little.
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { ffmpeg } from './ffmpeg.mjs';

const run = promisify(execFile);
const cache = 'artifacts/pack-cache';

/**
 * Part of every cached picture's name. `recipe`: change it when the ffmpeg arguments change. `crf`: the
 * AVIF quality, from 0, lossless, to 63, the worst.
 */
export const PICTURE_RECIPE = { recipe: 'v2', crf: 12 };
/** ffmpeg processes at once, each with 3 threads. */
const MAX_ENCODERS = 5;

let encoding = 0;
const waiting = [];

/** Runs `task` once fewer than MAX_ENCODERS others are running. */
async function takeTurn(task) {
  if (encoding >= MAX_ENCODERS) await new Promise((resolve) => waiting.push(resolve));
  encoding++;
  try {
    return await task();
  } finally {
    encoding--;
    waiting.shift()?.();
  }
}

/** JPEGs that store colour at half size keep doing so; everything else keeps full colour. */
function chromaFormat(image) {
  if (image[0] === 0x89) return '444'; // PNG
  // walk the JPEG's segments to its frame header (SOF0 to SOF2)
  for (let i = 2; ;) {
    const marker = image[i + 1];
    const length = image.readUInt16BE(i + 2);
    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) return image[i + 11] === 0x22 ? '420' : '444';
    i += 2 + length;
  }
}

/**
 * Runs ffmpeg at low priority to turn `source` into an AVIF still with sRGB colours in full range.
 */
function encodeAvif(source, target, chroma) {
  const scale =
    'scale=out_range=pc:out_color_matrix=bt601:flags=accurate_rnd+full_chroma_int+full_chroma_inp';
  const codec = [
    '-c:v',
    'libaom-av1',
    '-still-picture',
    '1',
    '-crf',
    String(PICTURE_RECIPE.crf),
    '-b:v',
    '0',
  ];
  const effort = ['-cpu-used', '5', '-row-mt', '1', '-threads', '3'];
  const colour = ['-color_range', 'pc', '-colorspace', 'smpte170m'];
  const primaries = ['-color_primaries', 'bt709', '-color_trc', 'iec61966-2-1'];
  return run('nice', [
    ...['-n', '15', ffmpeg, '-y', '-v', 'error', '-i', source],
    ...['-vf', `${scale},format=yuv${chroma}p`],
    ...codec,
    ...effort,
    ...colour,
    ...primaries,
    target,
  ]);
}

/** The picture as AVIF, from the cache if it is there; null if that saves less than 5%. */
export async function packPicture(image) {
  const key = createHash('sha256')
    .update(PICTURE_RECIPE.recipe + PICTURE_RECIPE.crf)
    .update(image)
    .digest('hex')
    .slice(0, 24);
  const cached = join(cache, `${key}.avif`);
  mkdirSync(cache, { recursive: true });
  if (!existsSync(cached))
    await takeTurn(async () => {
      const source = `${cached}.src`;
      const unfinished = `${cached}.part.avif`;
      writeFileSync(source, image);
      await encodeAvif(source, unfinished, chromaFormat(image));
      renameSync(unfinished, cached);
      rmSync(source);
    });
  const avif = readFileSync(cached);
  return avif.length < image.length * 0.95 ? avif : null;
}
