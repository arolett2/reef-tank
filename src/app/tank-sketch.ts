// The sketch a visitor sees while a tank loads: its glass, sand and lamps, and water that rises as the files
// arrive. It is drawn from the tank's definition through the opening camera, so it fits every tank, and
// the real one appears in the same place.
import { LAMP_HEIGHT, SAND_DEPTH, type TankSize, type Vec3, type View } from '../tank';
import type { TankDefinition } from '../tanks/definition';

const minus = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const unit = (a: Vec3): Vec3 => {
  const length = Math.hypot(...a);
  return [a[0] / length, a[1] / length, a[2] / length];
};

/**
 * Where the camera of a view sees a point: x to the right and y down from the middle of the window, in
 * halves of its height.
 */
export function projection({ eye, target, fov }: View) {
  const ahead = unit(minus(target, eye));
  const right = unit(cross(ahead, [0, 1, 0]));
  const up = cross(right, ahead);
  const zoom = 1 / Math.tan((fov * Math.PI) / 360);
  return (point: Vec3): [number, number] => {
    const away = minus(point, eye);
    const scale = zoom / dot(away, ahead);
    return [dot(away, right) * scale, -dot(away, up) * scale];
  };
}

type Project = ReturnType<typeof projection>;

/** A closed outline through these points, as an SVG path. */
const outline = (project: Project, points: Vec3[]) =>
  `M${points.map((point) => project(point).map((v) => v.toFixed(4))).join('L')}Z`;

/** A level sheet from pane to pane. */
const sheet = ({ width, depth }: TankSize, y: number): Vec3[] => [
  [-width / 2, y, 0],
  [width / 2, y, 0],
  [width / 2, y, -depth],
  [-width / 2, y, -depth],
];

/** An upright sheet from side to side, `z` behind the front pane. */
const upright = ({ width }: TankSize, z: number, from: number, to: number): Vec3[] => [
  [-width / 2, from, z],
  [width / 2, from, z],
  [width / 2, to, z],
  [-width / 2, to, z],
];

/** The outlines of the water when it has risen to this share of its full height. */
export function waterOutlines(size: TankSize, project: Project, share: number) {
  const level = SAND_DEPTH + (size.water - SAND_DEPTH) * share;
  return {
    body: outline(project, upright(size, 0, SAND_DEPTH, level)),
    surface: outline(project, sheet(size, level)),
  };
}

const shades = (id: string, from: string, to: string) =>
  `<linearGradient id="${id}" x2="0" y2="1"><stop stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient>`;

function draw({ size, lamp }: TankDefinition, project: Project) {
  const { height, depth } = size;
  const water = waterOutlines(size, project, 0);
  const path = (points: Vec3[], look: string) => `<path d="${outline(project, points)}" ${look}/>`;
  const lampAt = (x: number) => project([x, size.water + LAMP_HEIGHT, -depth / 2]);
  const lamps = lamp.xs.map((x) => {
    const [cx, cy] = lampAt(x);
    return `<ellipse cx="${cx}" cy="${cy}" rx="0.05" ry="0.012" fill="#dfeaff"/>`;
  });
  return `<svg viewBox="-1 -1 2 2" aria-hidden="true">
    <defs>${shades('water', '#0b2f68', '#061c42')}${shades('sand', '#33415f', '#55648a')}</defs>
    ${path(upright(size, 0, 0, height), 'fill="#070c16"')}
    ${path(upright(size, -depth, 0, height), 'fill="#0a1222"')}
    <path id="sketch-water" d="${water.body}" fill="url(#water)"/>
    ${path(sheet(size, SAND_DEPTH), 'fill="url(#sand)"')}
    ${path(upright(size, 0, 0, SAND_DEPTH), 'fill="#465475"')}
    <path id="sketch-surface" d="${water.surface}" fill="#5f9be0" fill-opacity="0.2"/>
    ${path(upright(size, 0, 0, height), 'fill="none" stroke="#16305c" stroke-width="0.012"')}
    ${lamps.join('')}
  </svg>`;
}

/** Lets the water rise to this share of its full height. Null while there is no sketch. */
let fill: ((share: number) => void) | null = null;

/** Draws the empty tank under the text on the page. */
export function showSketch(tank: TankDefinition) {
  const project = projection(tank.views.wide);
  const page = document.createElement('div');
  page.id = 'sketch';
  page.innerHTML = draw(tank, project);
  document.getElementById('msg')!.before(page);
  const body = page.querySelector('#sketch-water')!;
  const surface = page.querySelector('#sketch-surface')!;
  fill = (share) => {
    const water = waterOutlines(tank.size, project, share);
    body.setAttribute('d', water.body);
    surface.setAttribute('d', water.surface);
  };
}

export const fillSketch = (share: number) => fill?.(share);

/** Uncovers the tank, and removes the sketch. */
export function fadeSketch() {
  if (!fill) return;
  fill = null;
  const page = document.getElementById('sketch')!;
  page.classList.add('gone');
  page.addEventListener('transitionend', ({ target }) => target === page && page.remove());
}
