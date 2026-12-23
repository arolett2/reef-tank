/** How many drawn pixels to use per point of window. Full close-ups cost about 16 ms at 2560 x 1440 on the owner's Mac, and twice that at 4K,
 *  so a bigger window is drawn with that many pixels and stretched. `?sharp` and fixed-time stills (`?t=`) draw every pixel. */
const MOST = 2560 * 1440,
  params = new URLSearchParams(location.search),
  every = params.has('sharp') || params.has('t');
export const density = () =>
  every
    ? devicePixelRatio
    : Math.min(devicePixelRatio, Math.sqrt(MOST / Math.max(innerWidth * innerHeight, 1)));
