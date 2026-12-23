// Plain fish built from the station tables in docs/m0/FISH.md section 2, used only while a species
// has no modelled GLB. Same axes and vertex data as the real ones (docs/ASSETS.md): nose +x, y up,
// and in the vertex colour r fin, g flex, b part / 7, a translucency.
//
// All shapes are given in standard lengths (snout to the root of the tail), as in FISH.md:
//   s  distance behind the snout        v  height above the body axis
import * as THREE from 'three/webgpu';
import type { Kind } from './mind';

/** Height of a fin above the body at places along its base: pairs of s and height. */
type FinProfile = number[][];

interface Shape {
  /** Snout to tail tip, metres. */
  length: number;
  /** Snout to the root of the tail, metres. */
  standardLength: number;
  /** Values of s at which the three body outlines below are given. */
  stations: number[];
  /** From the axis up to the back, down to the belly, and sideways to the flank. */
  top: number[];
  bottom: number[];
  halfWidth: number[];
  dorsal: FinProfile;
  anal: FinProfile;
  tail: { middleLength: number; tipLength: number; span: number };
  /** `tilt`: angle of the fin's base line from horizontal, degrees. */
  pectoral: { s: number; v: number; base: number; length: number; tilt: number };
  pelvic: { s: number; length: number };
  eye: { s: number; v: number; diameter: number };
  /** Of the fins, from root to edge. */
  translucency: [number, number];
  iris: string;
}

const SHAPES: Record<Kind, Shape> = {
  clownfish: {
    length: 0.08,
    standardLength: 0.08 / 1.19,
    stations: [0, 0.02, 0.05, 0.1, 0.15, 0.2, 0.28, 0.36, 0.45, 0.55, 0.65, 0.75, 0.85, 0.92, 1],
    top: [
      0.012, 0.052, 0.095, 0.15, 0.188, 0.215, 0.242, 0.255, 0.254, 0.238, 0.208, 0.168, 0.122, 0.098, 0.092,
    ],
    bottom: [
      0.012, 0.04, 0.068, 0.1, 0.125, 0.145, 0.168, 0.182, 0.186, 0.178, 0.158, 0.13, 0.102, 0.088, 0.084,
    ],
    halfWidth: [
      0.01, 0.03, 0.05, 0.072, 0.088, 0.098, 0.106, 0.107, 0.102, 0.092, 0.077, 0.058, 0.04, 0.029, 0.02,
    ],
    dorsal: [
      [0.27, 0.05],
      [0.36, 0.11],
      [0.6, 0.085],
      [0.8, 0.15],
      [0.9, 0.06],
    ],
    anal: [
      [0.61, 0.05],
      [0.72, 0.15],
      [0.8, 0.14],
      [0.86, 0.05],
    ],
    tail: { middleLength: 0.19, tipLength: 0.15, span: 0.3 },
    pectoral: { s: 0.29, v: -0.02, base: 0.1, length: 0.25, tilt: 60 },
    pelvic: { s: 0.3, length: 0.2 },
    eye: { s: 0.127, v: 0.084, diameter: 0.08 },
    translucency: [0.15, 0.45],
    iris: '#C8602A',
  },
  tang: {
    length: 0.14,
    standardLength: 0.14 / 1.14,
    stations: [0, 0.03, 0.07, 0.12, 0.17, 0.22, 0.3, 0.38, 0.46, 0.54, 0.62, 0.7, 0.78, 0.86, 0.93, 1],
    top: [
      0.014, 0.03, 0.055, 0.118, 0.195, 0.255, 0.302, 0.322, 0.325, 0.312, 0.284, 0.24, 0.18, 0.11, 0.06,
      0.054,
    ],
    bottom: [
      0.014, 0.034, 0.056, 0.09, 0.128, 0.165, 0.212, 0.24, 0.246, 0.238, 0.216, 0.184, 0.14, 0.09, 0.052,
      0.048,
    ],
    halfWidth: [
      0.008, 0.014, 0.022, 0.034, 0.045, 0.054, 0.063, 0.066, 0.064, 0.058, 0.05, 0.04, 0.03, 0.021, 0.015,
      0.012,
    ],
    dorsal: [
      [0.24, 0.04],
      [0.34, 0.15],
      [0.5, 0.18],
      [0.8, 0.17],
      [0.9, 0.11],
      [0.93, 0.04],
    ],
    anal: [
      [0.42, 0.04],
      [0.52, 0.13],
      [0.8, 0.15],
      [0.89, 0.1],
      [0.92, 0.04],
    ],
    tail: { middleLength: 0.14, tipLength: 0.16, span: 0.34 },
    pectoral: { s: 0.27, v: -0.03, base: 0.08, length: 0.24, tilt: 50 },
    pelvic: { s: 0.27, length: 0.18 },
    eye: { s: 0.226, v: 0.167, diameter: 0.075 },
    translucency: [0.2, 0.55],
    iris: '#D9B414',
  },
  chromis: {
    length: 0.062,
    standardLength: 0.062 / 1.28,
    stations: [0, 0.03, 0.07, 0.12, 0.18, 0.25, 0.33, 0.41, 0.5, 0.6, 0.7, 0.8, 0.88, 0.95, 1],
    top: [
      0.01, 0.072, 0.112, 0.15, 0.186, 0.214, 0.233, 0.24, 0.234, 0.208, 0.166, 0.116, 0.082, 0.07, 0.072,
    ],
    bottom: [
      0.012, 0.052, 0.09, 0.138, 0.18, 0.212, 0.232, 0.238, 0.232, 0.204, 0.16, 0.11, 0.078, 0.066, 0.068,
    ],
    halfWidth: [
      0.008, 0.028, 0.046, 0.062, 0.076, 0.085, 0.088, 0.086, 0.079, 0.066, 0.05, 0.034, 0.024, 0.017, 0.013,
    ],
    dorsal: [
      [0.28, 0.04],
      [0.36, 0.1],
      [0.62, 0.1],
      [0.73, 0.15],
      [0.8, 0.05],
    ],
    anal: [
      [0.58, 0.04],
      [0.68, 0.13],
      [0.75, 0.14],
      [0.8, 0.05],
    ],
    tail: { middleLength: 0.14, tipLength: 0.3, span: 0.42 },
    pectoral: { s: 0.27, v: -0.01, base: 0.08, length: 0.26, tilt: 45 },
    pelvic: { s: 0.3, length: 0.22 },
    eye: { s: 0.11, v: 0.035, diameter: 0.085 },
    translucency: [0.45, 0.85],
    iris: '#8FC4DC',
  },
};

/**
 * Smooth curve through the points (xs, ys), read at `x`: a cubic Hermite spline, flat beyond both
 * ends.
 */
const curveAt = (xs: number[], ys: number[], x: number) => {
  let i = 0;
  while (i < xs.length - 2 && x > xs[i + 1]) i++;
  const t = Math.min(Math.max((x - xs[i]) / (xs[i + 1] - xs[i]), 0), 1);
  const width = xs[i + 1] - xs[i];
  const slopeAt = (k: number) => {
    if (k <= 0) return (ys[1] - ys[0]) / (xs[1] - xs[0]);
    if (k >= xs.length - 1) return (ys[k] - ys[k - 1]) / (xs[k] - xs[k - 1]);
    return (ys[k + 1] - ys[k - 1]) / (xs[k + 1] - xs[k - 1]);
  };
  return (
    (1 + 2 * t) * (1 - t) ** 2 * ys[i] +
    t * (1 - t) ** 2 * width * slopeAt(i) +
    t * t * (3 - 2 * t) * ys[i + 1] +
    t * t * (t - 1) * width * slopeAt(i + 1)
  );
};
const profileAt = (profile: number[][], x: number, column = 1) =>
  curveAt(
    profile.map((row) => row[0]),
    profile.map((row) => row[column]),
    x,
  );

/**
 * Half width, or height above or below the axis, at s. Reading by the root of s keeps the snout
 * round.
 */
const outline = (shape: Shape, values: number[], s: number) =>
  Math.max(curveAt(shape.stations.map(Math.sqrt), values, Math.sqrt(s)), 0.002);

// The texture is a side view of the fish, this many standard lengths long and high. The strip above
// STRIP_V, out of reach of any fin, holds plain colours for the pectoral fins and the eyes.
const PICTURE_LENGTH = 1.35;
const PICTURE_HEIGHT = 1.25;
const PICTURE_BOTTOM = 0.55; // how far the picture reaches below the axis
const STRIP_V = 0.66;
const STRIP_ROW = 0.985; // texture coordinate of a row inside the strip
const pictureU = (s: number) => s / PICTURE_LENGTH;
const pictureV = (v: number) => (v + PICTURE_BOTTOM) / PICTURE_HEIGHT;

const SUPERELLIPSE = 2.3; // exponent of the body's cross-section; 2 would be an ellipse
const BODY_COLUMNS = 72; // snout to tail
const BODY_ROWS = 40; // once round the body
const radians = (degrees: number) => (degrees * Math.PI) / 180;

interface GridPoint {
  position: number[];
  uv: number[];
  /** The vertex data described at the top of this file. */
  color: number[];
}

/** Collects grids of vertices into one indexed mesh. */
class MeshBuilder {
  private positions: number[] = [];
  private uvs: number[] = [];
  private colors: number[] = [];
  private indices: number[] = [];

  /** Adds a sheet of columns x rows quads; `point` gives each vertex for u and v from 0 to 1. */
  grid(columns: number, rows: number, point: (u: number, v: number) => GridPoint) {
    const first = this.positions.length / 3;
    for (let i = 0; i <= columns; i++)
      for (let j = 0; j <= rows; j++) {
        const { position, uv, color } = point(i / columns, j / rows);
        this.positions.push(...position);
        this.uvs.push(...uv);
        this.colors.push(...color);
      }
    for (let i = 0; i < columns; i++)
      for (let j = 0; j < rows; j++) {
        const a = first + i * (rows + 1) + j;
        const b = a + rows + 1;
        this.indices.push(a, a + 1, b, b, a + 1, b + 1);
      }
  }

  build() {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 4));
    geometry.setIndex(this.indices);
    geometry.computeVertexNormals();
    return geometry;
  }
}

/** Metres from the middle of the fish, for a place s behind the snout. */
const xOf = (shape: Shape, s: number) => shape.length / 2 - s * shape.standardLength;

function addBody(mesh: MeshBuilder, shape: Shape) {
  const { standardLength } = shape;
  const round = (x: number) => Math.sign(x) * Math.abs(x) ** (2 / SUPERELLIPSE);
  mesh.grid(BODY_COLUMNS, BODY_ROWS, (u, v) => {
    const s = (1 - Math.cos(u * Math.PI)) / 2; // columns crowd together at both ends
    const angle = v * Math.PI * 2;
    const up = Math.cos(angle);
    const out = Math.sin(angle);
    const taper = u === 0 ? 0 : u === 1 ? 0.3 : 1; // closes the snout, nearly closes the tail root
    const y = round(up) * (up >= 0 ? outline(shape, shape.top, s) : outline(shape, shape.bottom, s)) * taper;
    return {
      position: [
        xOf(shape, s),
        y * standardLength,
        round(out) * outline(shape, shape.halfWidth, s) * standardLength * taper,
      ],
      uv: [pictureU(s), pictureV(y)],
      color: [0, 0, 0, 0],
    };
  });
}

/**
 * Adds one fin, its part id as in docs/ASSETS.md. `point` gives s, v and the sideways place; its u
 * runs along the base and its v from root to edge. `plain` colours the fin from the strip instead
 * of the side view.
 */
function addFin(
  mesh: MeshBuilder,
  shape: Shape,
  id: number,
  columns: number,
  rows: number,
  point: (u: number, v: number) => number[],
  plain = false,
) {
  const { standardLength, translucency } = shape;
  mesh.grid(columns, rows, (u, v) => {
    const [s, height, sideways] = point(u, v);
    const wave = id === 4 || id === 5 ? 0 : 0.006 * Math.sin(u * 9 + id) * v * v;
    return {
      position: [xOf(shape, s), height * standardLength, (sideways + wave) * standardLength],
      uv: plain ? [0.05 + 0.3 * v, STRIP_ROW] : [pictureU(s), pictureV(height)],
      color: [
        1,
        v,
        id / 7,
        translucency[0] + (translucency[1] - translucency[0]) * v ** 0.8 * (0.8 + 0.2 * Math.cos(u * 40)),
      ],
    };
  });
}

/**
 * Dorsal (`up` 1) or anal fin (`up` -1): stands on the outline, rooted a little inside it, and
 * leans back.
 */
function addMedianFin(mesh: MeshBuilder, shape: Shape, id: number, profile: FinProfile, up: number) {
  addFin(mesh, shape, id, 40, 10, (u, v) => {
    const start = profile[0][0];
    const end = profile[profile.length - 1][0];
    const s = start + (end - start) * u;
    const height = Math.max(profileAt(profile, s), 0.01);
    const root = up > 0 ? outline(shape, shape.top, s) : outline(shape, shape.bottom, s);
    return [s + height * v * 0.75, up * (root - 0.012 + height * v), 0];
  });
}

function addTail(mesh: MeshBuilder, shape: Shape, kind: Kind) {
  const { tail, top, bottom } = shape;
  addFin(mesh, shape, 3, 24, 12, (u, v) => {
    const k = u * 2 - 1; // -1 at the lower tip, 1 at the upper
    // the last term rounds the corners, which a forked tail does not have
    const length =
      tail.middleLength +
      (tail.tipLength - tail.middleLength) * Math.abs(k) ** 1.3 -
      (kind === 'chromis' ? 0 : 0.05 * Math.abs(k) ** 4);
    const root = (k * (outline(shape, top, 1) + outline(shape, bottom, 1))) / 2;
    return [0.985 + length * v, root + ((k * tail.span) / 2 - root) * v, 0];
  });
}

/**
 * Pectoral and pelvic fins. Returns the joints and hinge lines of the pectorals, for the swimming
 * shader.
 */
function addPairedFins(mesh: MeshBuilder, shape: Shape) {
  const { standardLength, pectoral, pelvic } = shape;
  const tilt = radians(pectoral.tilt);
  const halfWidth = curveAt(shape.stations, shape.halfWidth, pectoral.s);
  const splay = radians(36); // how far the resting pectorals stand out from the flank
  const pivots: Record<string, number[]> = {};
  for (const side of [-1, 1]) {
    const hinge = [Math.cos(tilt), Math.sin(tilt)];
    const pectoralPoint = (u: number, v: number) => {
      const k = 1 - 2 * u;
      const fan = radians(58 * k - 6);
      const ray = pectoral.length * (1 - 0.42 * Math.abs(k - 0.1) ** 2.3) * v;
      const back = Math.cos(fan) * ray;
      const across = Math.sin(fan) * ray + k * pectoral.base * 0.36;
      return [
        pectoral.s + back * Math.cos(splay) - hinge[0] * across,
        pectoral.v + hinge[1] * across,
        side * (halfWidth - 0.006 + back * Math.sin(splay) * (1 - 0.2 * v)),
      ];
    };
    addFin(mesh, shape, side < 0 ? 4 : 5, 16, 12, pectoralPoint, true);
    addFin(mesh, shape, 6, 8, 10, (u, v) => {
      const angle = radians(-66 + 40 * u);
      const ray = pelvic.length * (0.7 + 0.5 * Math.sin(u * 2.4)) * v;
      return [
        pelvic.s + 0.04 * u + Math.cos(angle) * ray,
        -outline(shape, shape.bottom, pelvic.s) + 0.012 + Math.sin(angle) * ray,
        side * (0.03 + 0.3 * ray),
      ];
    });
    pivots[side < 0 ? 'pectoralL' : 'pectoralR'] = [
      xOf(shape, pectoral.s),
      pectoral.v * standardLength,
      side * halfWidth * standardLength,
    ];
    pivots[side < 0 ? 'axisL' : 'axisR'] = [hinge[0], hinge[1], 0];
  }
  return pivots;
}

/** Two shallow domes on the flanks. Returns the centre of the left eye. */
function addEyes(mesh: MeshBuilder, shape: Shape) {
  const { standardLength, eye } = shape;
  // half width of the body at the height of the eye
  const flank =
    outline(shape, shape.halfWidth, eye.s) *
    (1 - (eye.v / outline(shape, shape.top, eye.s)) ** SUPERELLIPSE) ** (1 / SUPERELLIPSE);
  const radius = eye.diameter / 2;
  for (const side of [-1, 1])
    mesh.grid(20, 10, (u, v) => {
      const angle = u * Math.PI * 2;
      const r = Math.sin(v * 1.35) * radius;
      const bulge = Math.cos(v * 1.35) * radius * 0.5;
      return {
        position: [
          xOf(shape, eye.s) + Math.cos(angle) * r * standardLength,
          (eye.v + Math.sin(angle) * r) * standardLength,
          side * (flank - radius * 0.22 + bulge) * standardLength,
        ],
        uv: [0.45 + 0.5 * v, STRIP_ROW],
        color: [0, 0, 1, 0],
      };
    });
  return [xOf(shape, eye.s), eye.v * standardLength, -(flank - radius * 0.3) * standardLength];
}

/**
 * A plain fish of this species: mesh, texture, and the measurements a real model has in its .json
 * file.
 */
export function standIn(kind: Kind) {
  const shape = SHAPES[kind];
  const mesh = new MeshBuilder();
  addBody(mesh, shape); // first, because joinSeam() counts on it
  addMedianFin(mesh, shape, 1, shape.dorsal, 1);
  addMedianFin(mesh, shape, 2, shape.anal, -1);
  addTail(mesh, shape, kind);
  const pivots = addPairedFins(mesh, shape);
  const eye = addEyes(mesh, shape);
  const geometry = mesh.build();
  joinSeam(geometry, BODY_COLUMNS + 1, BODY_ROWS + 1);
  return { geometry, map: paint(kind, shape), meta: { length: shape.length, pivots, eye } };
}

/**
 * The body's first and last rows of vertices are the same line along the back: average their
 * normals.
 */
function joinSeam(geometry: THREE.BufferGeometry, columns: number, rows: number) {
  const normals = geometry.getAttribute('normal');
  const sum = new THREE.Vector3();
  const other = new THREE.Vector3();
  for (let i = 0; i < columns; i++) {
    const first = i * rows;
    const last = first + rows - 1;
    sum.fromBufferAttribute(normals, first).add(other.fromBufferAttribute(normals, last)).normalize();
    normals.setXYZ(first, sum.x, sum.y, sum.z);
    normals.setXYZ(last, sum.x, sum.y, sum.z);
  }
}

// ---- the painted side view

type Rgb = number[];
const rgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const blend = (a: Rgb, b: Rgb, k: number): Rgb => a.map((x, i) => x + (b[i] - x) * k);
/** 0 at `a`, 1 at `b`, smooth between; `a` may be the larger one. */
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
};
/** Value noise with cells of size 1, from -0.5 to 0.5. */
const noise = (x: number, y: number) => {
  const corner = (i: number, j: number) => {
    const n = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
    return n - Math.floor(n);
  };
  const i = Math.floor(x);
  const j = Math.floor(y);
  const u = smooth(0, 1, x - i);
  const v = smooth(0, 1, y - j);
  return (
    (corner(i, j) * (1 - u) + corner(i + 1, j) * u) * (1 - v) +
    (corner(i, j + 1) * (1 - u) + corner(i + 1, j + 1) * u) * v -
    0.5
  );
};

/** The clownfish's head, middle and tail bars: rows of height v, front edge s, rear edge s. */
const BARS: [v: number, front: number, rear: number][][] = [
  [
    [-0.1, 0.18, 0.24],
    [0, 0.205, 0.25],
    [0.05, 0.205, 0.265],
    [0.12, 0.157, 0.23],
    [0.17, 0.1, 0.205],
  ],
  [
    [-0.145, 0.54, 0.615],
    [-0.05, 0.52, 0.625],
    [0.025, 0.495, 0.625],
    [0.07, 0.42, 0.615],
    [0.12, 0.46, 0.63],
    [0.19, 0.52, 0.64],
    [0.265, 0.54, 0.65],
  ],
  [
    [-0.09, 0.905, 0.95],
    [-0.05, 0.905, 0.965],
    [0, 0.915, 0.975],
    [0.07, 0.93, 0.99],
    [0.12, 0.915, 1.01],
  ],
];

/** One point of the side view, as the colour rules below see it. */
interface Point {
  s: number;
  v: number;
  /** 0 at the axis, 1 at the back, -1 at the belly. */
  height: number;
  /** 0 on the body, 1 on a fin. */
  fin: number;
  grain: number;
}

function clownfishColour({ s, v, height, fin, grain }: Point): Rgb {
  const flank = blend(rgb('#E8641A'), rgb('#C94A12'), smooth(0.4, 1, height));
  let colour = blend(flank, rgb('#F59A3C'), smooth(-0.3, -1, height));
  colour = blend(colour, rgb('#F0893A'), smooth(0.09, 0.02, s)); // snout
  colour = blend(colour, rgb('#F07A1E'), fin * 0.8);
  for (const bar of BARS) {
    const front = profileAt(bar, v, 1) + grain * 0.006;
    const rear = profileAt(bar, v, 2) + grain * 0.006;
    const inside = Math.min(s - front, rear - s);
    colour = blend(colour, rgb('#0E0C0C'), smooth(-0.014, -0.01, inside)); // black outline
    colour = blend(colour, rgb('#F2F1EA'), smooth(-0.002, 0.002, inside));
  }
  // black edge of the tail
  if (s > 1.06) colour = blend(colour, rgb('#0E0C0C'), smooth(1.13, 1.145, s + Math.abs(v) * 0.25));
  return colour;
}

function tangColour({ s, v, height, fin }: Point): Rgb {
  const flank = blend(rgb('#F7D417'), rgb('#EDC20C'), smooth(0.3, 1, height));
  let colour = blend(flank, rgb('#FBE044'), smooth(-0.2, -1, height));
  colour = blend(colour, rgb('#E9BE12'), smooth(0.16, 0.04, s)); // snout
  colour = blend(colour, rgb('#F9DA2A'), fin);
  // white sheath of the tail spine
  const sheath = smooth(0.028, 0.02, Math.abs(s - 0.955)) * smooth(0.008, 0.004, Math.abs(v));
  return blend(colour, rgb('#F7F6EF'), sheath);
}

function chromisColour({ s, v, height, fin }: Point): Rgb {
  const flank = blend(rgb('#7FCFC0'), rgb('#5FB99A'), smooth(0.2, 0.9, height));
  let colour = blend(flank, rgb('#CFE9E4'), smooth(-0.3, -0.9, height));
  // thin blue lines on the head
  const lines =
    0.6 * smooth(0.24, 0.18, s) * smooth(0.006, 0.002, Math.abs(((v + s * 0.2 + 1) % 0.05) - 0.025));
  colour = blend(colour, rgb('#4FA8F0'), lines);
  return blend(colour, rgb('#A9DDD6'), fin * 0.7);
}

const SKIN = { clownfish: clownfishColour, tang: tangColour, chromis: chromisColour };
const PECTORAL = { clownfish: '#F07A1E', tang: '#F9DA2A', chromis: '#B5E3DC' };

/**
 * The strip above the fish: pectoral fin, then the eye from pupil through gold line and iris to
 * rim.
 */
function stripColour(kind: Kind, shape: Shape, u: number): Rgb {
  if (u < 0.4) return rgb(PECTORAL[kind]);
  if (u < 0.7) return [6, 6, 8];
  if (u < 0.73) return rgb('#D8B45A');
  if (u < 0.9) return rgb(shape.iris);
  return [14, 14, 16];
}

function skinColour(kind: Kind, shape: Shape, s: number, v: number): Rgb {
  const body = Math.min(Math.max(s, 0), 1);
  const top = curveAt(shape.stations, shape.top, body);
  const bottom = curveAt(shape.stations, shape.bottom, body);
  const fin = Math.max(smooth(0, 0.02, v - top), smooth(0, 0.02, -v - bottom), smooth(1, 1.03, s));
  const height = v > 0 ? v / top : v / bottom;
  const grain = noise(s * 9, v * 9) + 0.5 * noise(s * 40, v * 40);
  const colour = SKIN[kind]({ s, v, height, fin, grain });
  // a dark curved line for the edge of the gill cover, and a little unevenness everywhere
  return colour.map(
    (x) =>
      x *
      (1 +
        grain * 0.1 -
        0.16 * smooth(0.012, 0, Math.abs(s - 0.26 + v * v * 3)) * (1 - fin) * (Math.abs(v) < 0.12 ? 1 : 0)),
  );
}

function paint(kind: Kind, shape: Shape) {
  const width = 1024;
  const height = 768;
  const pixels = new Uint8Array(width * height * 4);
  for (let j = 0; j < height; j++)
    for (let i = 0; i < width; i++) {
      const u = i / width;
      const s = u * PICTURE_LENGTH;
      const v = (j / height) * PICTURE_HEIGHT - PICTURE_BOTTOM;
      const colour = v > STRIP_V ? stripColour(kind, shape, u) : skinColour(kind, shape, s, v);
      const at = (j * width + i) * 4;
      for (let k = 0; k < 3; k++) pixels[at + k] = Math.min(Math.max(colour[k], 0), 255);
      pixels[at + 3] = 255;
    }
  const map = new THREE.DataTexture(pixels, width, height);
  map.colorSpace = THREE.SRGBColorSpace;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.anisotropy = 8;
  map.needsUpdate = true;
  return map;
}
