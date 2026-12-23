// Unpacks every model and table of the finished build and compares it with its original: node tools/pack-check.mjs [dist folder]
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { MeshoptDecoder as D } from 'three/addons/libs/meshopt_decoder.module.js';
await D.ready;
const dist = process.argv[2] ?? 'dist',
  C = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 },
  T = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const read = (f) => {
  const b = readFileSync(f),
    n = b.readUInt32LE(12),
    g = JSON.parse(b.subarray(20, 20 + n)),
    bin = b.subarray(28 + n);
  return {
    g,
    get: (i) => {
      const a = g.accessors[i],
        v = g.bufferViews[a.bufferView],
        e = v.extensions?.EXT_meshopt_compression,
        c = C[a.type],
        K = T[a.componentType];
      let u;
      if (e) {
        u = new Uint8Array(e.count * e.byteStride);
        D.decodeGltfBuffer(
          u,
          e.count,
          e.byteStride,
          bin.subarray(e.byteOffset, e.byteOffset + e.byteLength),
          e.mode,
          e.filter ?? 'NONE',
        );
      } else u = Uint8Array.from(bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength));
      return { c, a: new K(u.buffer, 0, a.count * c) };
    },
  };
};
const worst = {};
let files = 0,
  tris = 0,
  bad = 0;
for (const d of readdirSync('public/assets'))
  for (const f of readdirSync(`public/assets/${d}`)) {
    if (!f.endsWith('.glb')) continue;
    files++;
    const o = read(`public/assets/${d}/${f}`),
      p = read(`${dist}/assets/${d}/${f}`);
    o.g.meshes.forEach((m, mi) =>
      m.primitives.forEach((pr, pi) => {
        const q = p.g.meshes[mi].primitives[pi],
          I = o.get(pr.indices).a,
          J = p.get(q.indices).a;
        if (I.length !== J.length) {
          bad++;
          console.log('index count', f);
          return;
        }
        tris += I.length / 3;
        const names = Object.keys(pr.attributes),
          A = names.map((n) => o.get(pr.attributes[n])),
          B = names.map((n) => p.get(q.attributes[n])),
          P = names.indexOf('POSITION');
        // Match triangles by their rounded uv+position corners, in any order and any rotation.
        const size = 1e4,
          key = (S, i) => {
            const x = S[P].a,
              k = i * 3,
              u = S[names.indexOf('TEXCOORD_0')];
            return [x[k], x[k + 1], x[k + 2], ...(u ? [u.a[i * 2] * 0.2, u.a[i * 2 + 1] * 0.2] : [])];
          };
        const cen = (S, X, t) => {
            const v = [0, 0, 0, 0, 0];
            for (let c = 0; c < 3; c++)
              key(S, X[t * 3 + c]).forEach((q, i) => {
                v[i] += q / 3;
              });
            return v;
          },
          grid = new Map(),
          h = (v) => v.map((q) => Math.round(q * size)).join();
        for (let t = 0; t < I.length / 3; t++) {
          const k = h(cen(A, I, t));
          (grid.get(k) ?? grid.set(k, []).get(k)).push(t);
        }
        const step = Math.max(1, Math.floor(J.length / 3 / 4000));
        let miss = 0,
          seen = 0;
        for (let t = 0; t < J.length / 3; t += step) {
          seen++;
          const v = cen(B, J, t);
          let best = -1,
            bd = 1e9,
            br = 0;
          const cells = new Set();
          for (let m = 0; m < 243; m++) {
            let r = m;
            cells.add(
              v
                .map((q) => {
                  const s = (r % 3) - 1;
                  r = (r / 3) | 0;
                  return Math.round(q * size + s * 0.3);
                })
                .join(),
            );
          }
          for (const k of cells)
            for (const s of grid.get(k) ?? [])
              for (let r = 0; r < 3; r++) {
                let e = 0;
                for (let c = 0; c < 3; c++) {
                  const a = key(A, I[s * 3 + c]),
                    b = key(B, J[t * 3 + ((c + r) % 3)]);
                  a.forEach((x, i) => {
                    e = Math.max(e, Math.abs(x - b[i]));
                  });
                }
                if (e < bd) {
                  bd = e;
                  best = s;
                  br = r;
                }
              }
          if (best < 0 || bd > 5e-5) {
            miss++;
            continue;
          }
          names.forEach((n, ni) => {
            const a = A[ni],
              b = B[ni];
            for (let c = 0; c < 3; c++)
              for (let e = 0; e < a.c; e++) {
                const x = Math.abs(a.a[I[best * 3 + c] * a.c + e] - b.a[J[t * 3 + ((c + br) % 3)] * a.c + e]);
                if (!(x <= (worst[n]?.[0] ?? -1))) worst[n] = [x, f];
              }
          });
        }
        if (miss) {
          bad++;
          console.log(f, 'unmatched triangles', miss, 'of', seen);
        }
      }),
    );
  }
for (const [d, f] of [
  ['hyacinthus', 'cups'],
  ['secale', 'cups'],
  ['torch', 'torch'],
  ['hyacinthus', 'hyacinthus'],
  ['pavona', 'pavona'],
  ['zoanthid', 'zoanthid'],
]) {
  const o = JSON.parse(readFileSync(`public/assets/${d}/${f}.json`)),
    p = JSON.parse(readFileSync(`${dist}/assets/${d}/${f}.json`)),
    ob = readFileSync(`public/assets/${d}/${f}.bin`),
    pb = readFileSync(`${dist}/assets/${d}/${f}.bin`);
  for (const [n, l] of Object.entries(o.layout)) {
    const N = l.shape.reduce((a, b) => a * b, 1),
      a = new Float32Array(Uint8Array.from(ob.subarray(l.offset, l.offset + N * 4)).buffer),
      k = p.packed[n],
      u = new Uint8Array(k.count * k.stride);
    D.decodeGltfBuffer(
      u,
      k.count,
      k.stride,
      pb.subarray(k.at, k.at + k.size),
      'ATTRIBUTES',
      k.filter ?? 'NONE',
    );
    const b = new Float32Array(u.buffer),
      W = l.shape.at(-1),
      w = Array(W).fill(0);
    let frac = 0;
    for (let i = 0; i < N; i++) {
      w[i % W] = Math.max(w[i % W], Math.abs(a[i] - b[i]));
      if (Number.isInteger(a[i]) && a[i] !== b[i]) frac++;
    }
    console.log(d, f, n, 'worst error', Math.max(...w).toExponential(1), 'whole numbers changed', frac);
  }
}
console.log({ files, tris, bad });
for (const [n, [e, f]] of Object.entries(worst))
  console.log(n.padEnd(11), 'worst error', e.toExponential(2), 'in', f);
process.exit(bad ? 1 : 0);
