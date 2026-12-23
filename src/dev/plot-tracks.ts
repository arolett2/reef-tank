// Draws where the fish went and how fast, for judging their movement: a front view, a view from
// above, and the speed of each fish over time.
import type { ActivityName } from '../fish/activity';
import type { Mind } from '../fish/mind';

/** Steps of the simulation in a second. */
export const STEPS_PER_SECOND = 60;

/** One fish at one moment: place, forward speed in body lengths per second, and what it is doing. */
export interface Sample {
  place: readonly number[];
  speed: number;
  activity: ActivityName;
}

interface PlotOptions {
  /** How much of the tracks to show, counted back from their end. */
  seconds: number;
  /** Numbers of the fish to show; all if left out. */
  only?: number[];
}

/** Line colour of each fish; they repeat when there are more fish. */
const COLOURS = [
  '#ff7a2f',
  '#ffb37a',
  '#ffe14a',
  '#4fe0c0',
  '#58b8f0',
  '#7fd6a0',
  '#9a9cff',
  '#e07fd0',
  '#6fd3ff',
  '#b5f06a',
];
const TEXT_COLOUR = '#c7d0d8';

// Layout, in pixels.
const PICTURE = { width: 1800, height: 1500 };
/** The two views share this column. */
const VIEW = { left: 30, frontTop: 30, aboveTop: 460, width: 840, height: 390 };
/** The speed charts, one below the other. */
const CHARTS = { left: 930, top: 60, width: 830, height: 1400 };
/** Speed at the top of a chart, in body lengths per second. */
const FULL_SPEED = 3;

/** The picture as a PNG data URL. `tracks` holds one list for every fish. */
export function plotTracks(tracks: readonly Sample[][], mind: Mind, { seconds, only }: PlotOptions): string {
  const canvas = document.createElement('canvas');
  canvas.width = PICTURE.width;
  canvas.height = PICTURE.height;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#0c1116';
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.font = '16px system-ui';
  g.lineWidth = 1.4;

  const samples = Math.round(seconds * STEPS_PER_SECOND);
  const shown = only ?? tracks.map((_, id) => id);
  const views = layOutViews(mind);
  drawTank(g, views, mind);
  shown.forEach((id, row) => {
    const track = tracks[id].slice(-samples);
    const colour = COLOURS[id % COLOURS.length];
    drawPath(g, views, track, colour);
    const height = CHARTS.height / shown.length;
    const chart = { base: CHARTS.top + height * (row + 0.9), height, samples };
    drawSpeed(g, chart, track, colour, `${id} ${mind.fish[id].kind}`);
  });

  g.fillStyle = TEXT_COLOUR;
  g.fillText('front view', VIEW.left + 10, VIEW.frontTop - 6);
  g.fillText('from above', VIEW.left + 10, VIEW.aboveTop - 6);
  const title = `forward speed, body lengths/s, full height ${FULL_SPEED}, last ${seconds} s`;
  g.fillText(title, CHARTS.left, VIEW.frontTop - 6);
  return canvas.toDataURL('image/png');
}

/** Where places in the tank lie in the two views. */
interface Views {
  /** Pixels per metre. */
  scale: number;
  x(x: number): number;
  frontY(y: number): number;
  aboveY(z: number): number;
}

/** Fits the tank into the space for the two views. */
function layOutViews({ world: { size } }: Mind): Views {
  const { width, water, depth } = size;
  const scale = Math.min(VIEW.width / width, VIEW.height / Math.max(water, depth));
  return {
    scale,
    x: (x) => VIEW.left + (x + width / 2) * scale,
    frontY: (y) => VIEW.frontTop + (water - y) * scale,
    aboveY: (z) => VIEW.aboveTop + (z + depth) * scale,
  };
}

/** The glass, the rocks, and the host coral from above. */
function drawTank(g: CanvasRenderingContext2D, views: Views, { world }: Mind) {
  const { size, host, solids } = world;
  const { scale } = views;
  const disc = (x: number, y: number, radius: number) => {
    g.beginPath();
    g.arc(x, y, radius * scale, 0, Math.PI * 2);
    g.fill();
  };
  g.strokeStyle = '#38424c';
  g.strokeRect(VIEW.left, VIEW.frontTop, size.width * scale, size.water * scale);
  g.strokeRect(VIEW.left, VIEW.aboveTop, size.width * scale, size.depth * scale);
  g.fillStyle = '#232b33';
  for (const [x, y, z, radius] of solids) {
    disc(views.x(x), views.frontY(y), radius);
    disc(views.x(x), views.aboveY(z), radius);
  }
  g.fillStyle = '#5a4634';
  disc(views.x(host.at[0]), views.aboveY(host.at[2]), host.radius);
}

/** One fish's way through both views. */
function drawPath(g: CanvasRenderingContext2D, views: Views, track: readonly Sample[], colour: string) {
  g.strokeStyle = colour;
  drawLine(
    g,
    track.map(({ place }) => [views.x(place[0]), views.frontY(place[1])]),
  );
  drawLine(
    g,
    track.map(({ place }) => [views.x(place[0]), views.aboveY(place[2])]),
  );
}

interface Chart {
  /** y of speed 0. */
  base: number;
  height: number;
  /** How many samples fill the width. */
  samples: number;
}

/** One fish's speed over time, with what it was doing written where that changes. */
function drawSpeed(
  g: CanvasRenderingContext2D,
  { base, height, samples }: Chart,
  track: readonly Sample[],
  colour: string,
  name: string,
) {
  const timeX = (sample: number) => CHARTS.left + (sample / samples) * CHARTS.width;
  const speedY = (speed: number) => base - Math.min(speed / FULL_SPEED, 1) * height * 0.8;
  g.strokeStyle = '#2a333b';
  drawLine(g, [
    [CHARTS.left, base],
    [CHARTS.left + CHARTS.width, base],
  ]);
  g.strokeStyle = colour;
  drawLine(
    g,
    track.map(({ speed }, i) => [timeX(i), speedY(speed)]),
  );

  g.save();
  g.fillStyle = TEXT_COLOUR;
  g.fillText(name, CHARTS.left, base - height * 0.72);
  g.globalAlpha = 0.6;
  g.font = '10px system-ui';
  track.forEach(({ activity }, i) => {
    if (activity !== track[i - 1]?.activity) g.fillText(activity, timeX(i), base + 11);
  });
  g.restore();
}

function drawLine(g: CanvasRenderingContext2D, points: readonly [x: number, y: number][]) {
  g.beginPath();
  for (const [x, y] of points) g.lineTo(x, y); // the first one only sets the start
  g.stroke();
}
