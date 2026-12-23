/** How many pixels are drawn for each CSS pixel of the window. */

/**
 * The most pixels drawn per frame. Full close-ups cost about 16 ms at 2560 x 1440 on the Mac this was
 * tuned on, and twice that at 4K, so a bigger window is drawn with this many pixels and stretched.
 */
const MAX_PIXELS = 2560 * 1440;

let everyPixel = false;

/** Lifts the limit, for stills where time does not count. Call it before the first picture. */
export function drawEveryPixel(on: boolean) {
  everyPixel = on;
}

/** Pixel ratio for the renderer at the present window size. */
export const density = () =>
  everyPixel
    ? devicePixelRatio
    : Math.min(devicePixelRatio, Math.sqrt(MAX_PIXELS / Math.max(innerWidth * innerHeight, 1)));
