// Plain fish built from the station tables in docs/m0/FISH.md section 2, used only while a species has no modelled GLB.
// Same axes and vertex colours as the real ones (docs/ASSETS.md): nose +x, y up, r fin, g flex, b part / 7, a translucency.
import * as THREE from 'three/webgpu';
import type { Kind } from './mind';

interface Shape {
  TL: number;
  SL: number;
  s: number[];
  top: number[];
  bot: number[];
  hw: number[];
  dorsal: number[][];
  anal: number[][];
  tail: { mid: number; tip: number; span: number };
  pec: { s: number; v: number; base: number; len: number; tilt: number };
  pelvic: { s: number; len: number };
  eye: { s: number; v: number; d: number };
  trans: [number, number];
  iris: string;
}
const SHAPES: Record<Kind, Shape> = {
  clownfish: {
    TL: 0.08,
    SL: 0.08 / 1.19,
    s: [0, 0.02, 0.05, 0.1, 0.15, 0.2, 0.28, 0.36, 0.45, 0.55, 0.65, 0.75, 0.85, 0.92, 1],
    top: [
      0.012, 0.052, 0.095, 0.15, 0.188, 0.215, 0.242, 0.255, 0.254, 0.238, 0.208, 0.168, 0.122, 0.098, 0.092,
    ],
    bot: [
      0.012, 0.04, 0.068, 0.1, 0.125, 0.145, 0.168, 0.182, 0.186, 0.178, 0.158, 0.13, 0.102, 0.088, 0.084,
    ],
    hw: [0.01, 0.03, 0.05, 0.072, 0.088, 0.098, 0.106, 0.107, 0.102, 0.092, 0.077, 0.058, 0.04, 0.029, 0.02],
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
    tail: { mid: 0.19, tip: 0.15, span: 0.3 },
    pec: { s: 0.29, v: -0.02, base: 0.1, len: 0.25, tilt: 60 },
    pelvic: { s: 0.3, len: 0.2 },
    eye: { s: 0.127, v: 0.084, d: 0.08 },
    trans: [0.15, 0.45],
    iris: '#C8602A',
  },
  tang: {
    TL: 0.14,
    SL: 0.14 / 1.14,
    s: [0, 0.03, 0.07, 0.12, 0.17, 0.22, 0.3, 0.38, 0.46, 0.54, 0.62, 0.7, 0.78, 0.86, 0.93, 1],
    top: [
      0.014, 0.03, 0.055, 0.118, 0.195, 0.255, 0.302, 0.322, 0.325, 0.312, 0.284, 0.24, 0.18, 0.11, 0.06,
      0.054,
    ],
    bot: [
      0.014, 0.034, 0.056, 0.09, 0.128, 0.165, 0.212, 0.24, 0.246, 0.238, 0.216, 0.184, 0.14, 0.09, 0.052,
      0.048,
    ],
    hw: [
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
    tail: { mid: 0.14, tip: 0.16, span: 0.34 },
    pec: { s: 0.27, v: -0.03, base: 0.08, len: 0.24, tilt: 50 },
    pelvic: { s: 0.27, len: 0.18 },
    eye: { s: 0.226, v: 0.167, d: 0.075 },
    trans: [0.2, 0.55],
    iris: '#D9B414',
  },
  chromis: {
    TL: 0.062,
    SL: 0.062 / 1.28,
    s: [0, 0.03, 0.07, 0.12, 0.18, 0.25, 0.33, 0.41, 0.5, 0.6, 0.7, 0.8, 0.88, 0.95, 1],
    top: [
      0.01, 0.072, 0.112, 0.15, 0.186, 0.214, 0.233, 0.24, 0.234, 0.208, 0.166, 0.116, 0.082, 0.07, 0.072,
    ],
    bot: [
      0.012, 0.052, 0.09, 0.138, 0.18, 0.212, 0.232, 0.238, 0.232, 0.204, 0.16, 0.11, 0.078, 0.066, 0.068,
    ],
    hw: [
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
    tail: { mid: 0.14, tip: 0.3, span: 0.42 },
    pec: { s: 0.27, v: -0.01, base: 0.08, len: 0.26, tilt: 45 },
    pelvic: { s: 0.3, len: 0.22 },
    eye: { s: 0.11, v: 0.035, d: 0.085 },
    trans: [0.45, 0.85],
    iris: '#8FC4DC',
  },
};
const at = (x: number[], y: number[], q: number) => {
  let i = 0;
  while (i < x.length - 2 && q > x[i + 1]) i++;
  const t = Math.min(Math.max((q - x[i]) / (x[i + 1] - x[i]), 0), 1),
    h = x[i + 1] - x[i],
    m = (k: number) =>
      k <= 0
        ? (y[1] - y[0]) / (x[1] - x[0])
        : k >= x.length - 1
          ? (y[k] - y[k - 1]) / (x[k] - x[k - 1])
          : (y[k + 1] - y[k - 1]) / (x[k + 1] - x[k - 1]);
  return (
    (1 + 2 * t) * (1 - t) ** 2 * y[i] +
    t * (1 - t) ** 2 * h * m(i) +
    t * t * (3 - 2 * t) * y[i + 1] +
    t * t * (t - 1) * h * m(i + 1)
  );
};
const U = (s: number) => s / 1.35,
  V = (y: number) => (y + 0.55) / 1.25;

export function standIn(kind: Kind) {
  const S = SHAPES[kind],
    { SL, TL } = S,
    pos: number[] = [],
    uv: number[] = [],
    col: number[] = [],
    idx: number[] = [],
    X = (s: number) => TL / 2 - s * SL;
  const grid = (
    nu: number,
    nv: number,
    f: (u: number, v: number) => { p: number[]; uv: number[]; c: number[] },
  ) => {
    const o = pos.length / 3;
    for (let i = 0; i <= nu; i++)
      for (let j = 0; j <= nv; j++) {
        const r = f(i / nu, j / nv);
        pos.push(...r.p);
        uv.push(...r.uv);
        col.push(...r.c);
      }
    for (let i = 0; i < nu; i++)
      for (let j = 0; j < nv; j++) {
        const a = o + i * (nv + 1) + j,
          b = a + nv + 1;
        idx.push(a, a + 1, b, b, a + 1, b + 1);
      }
  };
  const outline = (tab: number[], s: number) => {
    const q = tab === S.hw ? s : s;
    return Math.max(at(S.s.map(Math.sqrt), tab, Math.sqrt(q)), 0.002);
  };
  grid(72, 40, (u, v) => {
    const s = (1 - Math.cos(u * Math.PI)) / 2,
      a = v * Math.PI * 2,
      c = Math.cos(a),
      n = Math.sin(a),
      k = (x: number) => Math.sign(x) * Math.abs(x) ** (2 / 2.3),
      e = u === 0 ? 0 : u === 1 ? 0.3 : 1,
      y = k(c) * (c >= 0 ? outline(S.top, s) : outline(S.bot, s)) * e;
    return { p: [X(s), y * SL, k(n) * outline(S.hw, s) * SL * e], uv: [U(s), V(y)], c: [0, 0, 0, 0] };
  });
  const sheet = (id: number, nu: number, nv: number, f: (u: number, v: number) => number[], patch = false) =>
    grid(nu, nv, (u, v) => {
      const p = f(u, v),
        wave = id === 4 || id === 5 ? 0 : 0.006 * Math.sin(u * 9 + id) * v * v;
      return {
        p: [X(p[0]), p[1] * SL, (p[2] + wave) * SL],
        uv: patch ? [0.05 + 0.3 * v, 0.985] : [U(p[0]), V(p[1])],
        c: [1, v, id / 7, S.trans[0] + (S.trans[1] - S.trans[0]) * v ** 0.8 * (0.8 + 0.2 * Math.cos(u * 40))],
      };
    });
  const median = (id: number, prof: number[][], up: number) =>
    sheet(id, 40, 10, (u, v) => {
      const s0 = prof[0][0],
        s1 = prof[prof.length - 1][0],
        s = s0 + (s1 - s0) * u,
        h = Math.max(
          at(
            prof.map((q) => q[0]),
            prof.map((q) => q[1]),
            s,
          ),
          0.01,
        ),
        root = up > 0 ? outline(S.top, s) : outline(S.bot, s);
      return [s + h * v * 0.75, up * (root - 0.012 + h * v), 0];
    });
  median(1, S.dorsal, 1);
  median(2, S.anal, -1);
  sheet(3, 24, 12, (u, v) => {
    const k = u * 2 - 1,
      L =
        S.tail.mid +
        (S.tail.tip - S.tail.mid) * Math.abs(k) ** 1.3 -
        (kind === 'chromis' ? 0 : 0.05 * Math.abs(k) ** 4),
      y0 = (k * (outline(S.top, 1) + outline(S.bot, 1))) / 2;
    return [0.985 + L * v, y0 + ((k * S.tail.span) / 2 - y0) * v, 0];
  });
  const e = S.pec,
    tilt = (e.tilt * Math.PI) / 180,
    hw = at(S.s, S.hw, e.s),
    splay = (36 * Math.PI) / 180,
    pivots: Record<string, number[]> = {};
  for (const side of [-1, 1]) {
    const ax = [Math.cos(tilt), Math.sin(tilt)];
    sheet(
      side < 0 ? 4 : 5,
      16,
      12,
      (u, v) => {
        const k = 1 - 2 * u,
          fan = ((58 * k - 6) * Math.PI) / 180,
          L = e.len * (1 - 0.42 * Math.abs(k - 0.1) ** 2.3) * v,
          b = Math.cos(fan) * L,
          w = Math.sin(fan) * L + k * e.base * 0.36;
        return [
          e.s + b * Math.cos(splay) - ax[0] * w,
          e.v + ax[1] * w,
          side * (hw - 0.006 + b * Math.sin(splay) * (1 - 0.2 * v)),
        ];
      },
      true,
    );
    sheet(6, 8, 10, (u, v) => {
      const a = ((-66 + 40 * u) * Math.PI) / 180,
        L = S.pelvic.len * (0.7 + 0.5 * Math.sin(u * 2.4)) * v;
      return [
        S.pelvic.s + 0.04 * u + Math.cos(a) * L,
        -outline(S.bot, S.pelvic.s) + 0.012 + Math.sin(a) * L,
        side * (0.03 + 0.3 * L),
      ];
    });
    pivots[side < 0 ? 'pectoralL' : 'pectoralR'] = [X(e.s), e.v * SL, side * hw * SL];
    pivots[side < 0 ? 'axisL' : 'axisR'] = [ax[0], ax[1], 0];
  }
  const ez = outline(S.hw, S.eye.s) * (1 - (S.eye.v / outline(S.top, S.eye.s)) ** 2.3) ** (1 / 2.3),
    R = S.eye.d / 2;
  for (const side of [-1, 1])
    grid(20, 10, (u, v) => {
      const a = u * Math.PI * 2,
        r = Math.sin(v * 1.35) * R,
        h = Math.cos(v * 1.35) * R * 0.5;
      return {
        p: [
          X(S.eye.s) + Math.cos(a) * r * SL,
          (S.eye.v + Math.sin(a) * r) * SL,
          side * (ez - R * 0.22 + h) * SL,
        ],
        uv: [0.45 + 0.5 * v, 0.985],
        c: [0, 0, 1, 0],
      };
    });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  g.setIndex(idx);
  g.computeVertexNormals();
  weld(g, 73, 41);
  return {
    geometry: g,
    map: paint(kind, S),
    meta: { length: TL, pivots, eye: [X(S.eye.s), S.eye.v * SL, -(ez - R * 0.3) * SL] },
  };
}
/** The loft's first and last columns are the same line along the back: average their normals. */
function weld(g: THREE.BufferGeometry, rows: number, cols: number) {
  const n = g.getAttribute('normal'),
    v = new THREE.Vector3(),
    w = new THREE.Vector3();
  for (let i = 0; i < rows; i++) {
    const a = i * cols,
      b = a + cols - 1;
    v.fromBufferAttribute(n, a).add(w.fromBufferAttribute(n, b)).normalize();
    n.setXYZ(a, v.x, v.y, v.z);
    n.setXYZ(b, v.x, v.y, v.z);
  }
}

const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)),
  lerp = (a: number[], b: number[], k: number) => a.map((x, i) => x + (b[i] - x) * k),
  sm = (a: number, b: number, x: number) => {
    const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
    return t * t * (3 - 2 * t);
  };
const noise = (x: number, y: number) => {
  const h = (i: number, j: number) => {
      const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
      return s - Math.floor(s);
    },
    i = Math.floor(x),
    j = Math.floor(y),
    u = sm(0, 1, x - i),
    v = sm(0, 1, y - j);
  return (
    (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v - 0.5
  );
};
const BARS: [number, number, number][][] = [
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
function paint(kind: Kind, S: Shape) {
  const W = 1024,
    H = 768,
    d = new Uint8Array(W * H * 4);
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      const s = (i / W) * 1.35,
        v = (j / H) * 1.25 - 0.55,
        u = i / W;
      let c: number[];
      const body = Math.min(Math.max(s, 0), 1),
        top = at(S.s, S.top, body),
        bot = at(S.s, S.bot, body),
        fin = Math.max(sm(0, 0.02, v - top), sm(0, 0.02, -v - bot), sm(1, 1.03, s)),
        h = v > 0 ? v / top : v / bot,
        n = noise(s * 9, v * 9) + 0.5 * noise(s * 40, v * 40);
      if (kind === 'clownfish') {
        c = lerp(lerp(hex('#E8641A'), hex('#C94A12'), sm(0.4, 1, h)), hex('#F59A3C'), sm(-0.3, -1, h));
        c = lerp(c, hex('#F0893A'), sm(0.09, 0.02, s));
        c = lerp(c, hex('#F07A1E'), fin * 0.8);
        for (const b of BARS) {
          const a =
              at(
                b.map((q) => q[0]),
                b.map((q) => q[1]),
                v,
              ) +
              n * 0.006,
            e =
              at(
                b.map((q) => q[0]),
                b.map((q) => q[2]),
                v,
              ) +
              n * 0.006,
            q = Math.min(s - a, e - s);
          c = lerp(c, hex('#0E0C0C'), sm(-0.014, -0.01, q));
          c = lerp(c, hex('#F2F1EA'), sm(-0.002, 0.002, q));
        }
        if (s > 1.06) c = lerp(c, hex('#0E0C0C'), sm(1.13, 1.145, s + Math.abs(v) * 0.25));
      } else if (kind === 'tang') {
        c = lerp(lerp(hex('#F7D417'), hex('#EDC20C'), sm(0.3, 1, h)), hex('#FBE044'), sm(-0.2, -1, h));
        c = lerp(c, hex('#E9BE12'), sm(0.16, 0.04, s));
        c = lerp(c, hex('#F9DA2A'), fin);
        c = lerp(c, hex('#F7F6EF'), sm(0.028, 0.02, Math.abs(s - 0.955)) * sm(0.008, 0.004, Math.abs(v)));
      } else {
        c = lerp(lerp(hex('#7FCFC0'), hex('#5FB99A'), sm(0.2, 0.9, h)), hex('#CFE9E4'), sm(-0.3, -0.9, h));
        c = lerp(
          c,
          hex('#4FA8F0'),
          0.6 * sm(0.24, 0.18, s) * sm(0.006, 0.002, Math.abs(((v + s * 0.2 + 1) % 0.05) - 0.025)),
        );
        c = lerp(c, hex('#A9DDD6'), fin * 0.7);
      }
      if (v > 0.66)
        c =
          u < 0.4
            ? hex(kind === 'clownfish' ? '#F07A1E' : kind === 'tang' ? '#F9DA2A' : '#B5E3DC')
            : u < 0.7
              ? [6, 6, 8]
              : u < 0.73
                ? hex('#D8B45A')
                : u < 0.9
                  ? hex(S.iris)
                  : [14, 14, 16];
      else
        c = c.map(
          (x) =>
            x *
            (1 +
              n * 0.1 -
              0.16 * sm(0.012, 0, Math.abs(s - 0.26 + v * v * 3)) * (1 - fin) * (Math.abs(v) < 0.12 ? 1 : 0)),
        );
      const o = (j * W + i) * 4;
      for (let k = 0; k < 3; k++) d[o + k] = Math.min(Math.max(c[k], 0), 255);
      d[o + 3] = 255;
    }
  const t = new THREE.DataTexture(d, W, H);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}
