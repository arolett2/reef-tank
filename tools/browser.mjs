// What the browser tools share: Chromium with WebGPU, waiting for the tank, collecting messages,
// and options.
import { chromium } from '@playwright/test';

/** Real WebGPU on Metal, also without a window. */
const WEBGPU_FLAGS = ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist'];

/** Lets frames follow each other as fast as the GPU allows. */
export const UNCAPPED_FLAGS = ['--disable-frame-rate-limit', '--disable-gpu-vsync'];

/**
 * Starts Chromium. `flags` are extra command-line flags, `options` any other Playwright launch
 * options.
 */
export const launchBrowser = (flags = [], options = {}) =>
  chromium.launch({ ...options, args: [...WEBGPU_FLAGS, ...flags] });

/**
 * Waits until every model is in place and more than `minFrames` frames have been drawn. Fails if a file
 * did not arrive: the tank then runs with a simple model, and what a tool sees or times would be wrong.
 */
export async function waitForTank(page, minFrames, timeout) {
  await page.waitForFunction(
    (count) => {
      const reef = window.__reef;
      return (reef?.full || reef?.missing) && reef.frames > count;
    },
    minFrames,
    { timeout },
  );
  const missing = await page.evaluate(() => window.__reef.missing ?? []);
  if (missing.length) throw new Error(`Close-up detail did not arrive: ${missing.join(', ')}`);
}

/**
 * Goes to one of the tank's views, by name, or to a spot: s3 is spot 3, and s3@14 is spot 3 through a
 * 14 degree lens. Fails if the tank has no such view or spot.
 */
export async function showView(page, name) {
  const [, spot, lens] = name.match(/^s(\d+)(?:@([\d.]+))?$/) ?? [];
  await page.evaluate(
    ([name, spot, lens]) => {
      const { tank, lean, setView, setSpot } = window.__reef;
      const isThere = spot === undefined ? name in tank.views : spot in lean.spots;
      if (!isThere) throw new Error(`This tank has no view "${name}".`);
      if (spot === undefined) setView(name);
      else setSpot(spot, undefined, lens);
    },
    [name, spot && Number(spot), lens && Number(lens)],
  );
}

/** The file name for a picture of this view, without its ending. Not every system allows a colon in it. */
export const pictureName = (view) => view.replaceAll(':', '+');

/** Waits for the buttons, which appear when the loading screen is gone. */
export const waitForControls = (page, timeout) => page.waitForSelector('#ui', { timeout });

/** Swallows the dev server's live reloads: someone may be editing while a tool measures. */
export const ignoreLiveReload = (page) => page.routeWebSocket(/.*/, () => {});

/** Adds the page's errors to `logs`. */
export function collectErrors(page, logs) {
  page.on('pageerror', (error) => logs.push(error.message));
  page.on('console', (message) => message.type() === 'error' && logs.push(message.text()));
}

/** Adds the page's errors and warnings to `logs`, each marked with its kind. */
export function collectErrorsAndWarnings(page, logs) {
  page.on('console', (message) => {
    if (['error', 'warning'].includes(message.type())) logs.push(`[${message.type()}] ${message.text()}`);
  });
  page.on('pageerror', (error) => logs.push(`[pageerror] ${error.message}`));
}

/** The value after `--name` on the command line, or `fallback`. */
export function option(name, fallback) {
  const at = process.argv.indexOf(`--${name}`, 2);
  return at >= 0 ? process.argv[at + 1] : fallback;
}

/** An option written as WIDTHxHEIGHT, as two numbers. */
export const sizeOption = (name, fallback) => option(name, fallback).split('x').map(Number);

/** The value below which a share `p` (0 to 1) of an ascending list lies, to two decimals. */
export const percentile = (sorted, p) =>
  +sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)].toFixed(2);
