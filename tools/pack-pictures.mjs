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
/** A stand-in is seen for a few seconds, from across the room: a quarter as wide, but not below 512 pixels. */
const STAND_IN = { crf: 34, scale: "'min(iw,max(512,iw/4))':-2" };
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
function encodeAvif(source, target, chroma, { crf, scale: size }) {
  const scale =
    (size ? `scale=${size}:flags=area,` : '') +
    'scale=out_range=pc:out_color_matrix=bt601:flags=accurate_rnd+full_chroma_int+full_chroma_inp';
  const codec = ['-c:v', 'libaom-av1', '-still-picture', '1', '-crf', String(crf), '-b:v', '0'];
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

/** The picture as AVIF, from the cache if it is there. `look` holds the quality `crf` and perhaps a `scale`. */
async function toAvif(image, look) {
  const key = createHash('sha256')
    .update(PICTURE_RECIPE.recipe + look.crf + (look.scale ?? ''))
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
      await encodeAvif(source, unfinished, chromaFormat(image), look);
      renameSync(unfinished, cached);
      rmSync(source);
    });
  return readFileSync(cached);
}

/** The picture as AVIF; null if that saves less than 5%. */
export async function packPicture(image) {
  const avif = await toAvif(image, { crf: PICTURE_RECIPE.crf });
  return avif.length < image.length * 0.95 ? avif : null;
}

/** A small version of the picture as AVIF, to show until the full one is there. */
export const packStandIn = (image) => toAvif(image, STAND_IN);
