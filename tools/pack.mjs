// Makes the finished build small enough to send: node tools/pack.mjs [dist folder]      (npm run build does this by itself)
// Shapes: meshopt. Whole numbers and colours are kept exactly; positions and uvs to 1 part in 65,000, normals to about 0.03 degrees.
// Pictures: AVIF at their full size. Finished pictures are kept in artifacts/pack-cache, so only new ones take time.
// public/ is never touched: the dev server and the tests use the original files.
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, extname, join } from 'node:path';
import { promisify } from 'node:util';
import { MeshoptEncoder as Enc } from 'meshoptimizer';
const run = promisify(execFile),
  root = join(process.argv[2] ?? 'dist', 'assets'),
  cache = 'artifacts/pack-cache';
const FF =
    process.env.FFMPEG ??
    join(homedir(), 'ffmpeg'),
  RECIPE = 'v2',
  CRF = 12;
if (!existsSync(FF)) {
  console.error(`pack: no ffmpeg at ${FF}; set FFMPEG=/path/to/ffmpeg`);
  process.exit(1);
}
mkdirSync(cache, { recursive: true });
await Enc.ready;
const walk = (d) =>
  readdirSync(d, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)],
  );
const pad4 = (b) => (b.length % 4 ? Buffer.concat([b, Buffer.alloc(4 - (b.length % 4))]) : b);

// --- pictures (8-bit: Chrome rounds 10-bit ones down, which shifts every colour and tilts every normal a little)
let busy = 0;
const line = [];
const turn = async (f) => {
  if (busy >= 5) await new Promise((r) => line.push(r));
  busy++;
  try {
    return await f();
  } finally {
    busy--;
    line.shift()?.();
  }
};
const chroma = (b) => {
  // JPEGs that store colour at half size keep doing so; everything else keeps full colour
  if (b[0] === 0x89) return '444';
  for (let i = 2; ;) {
    const m = b[i + 1],
      n = b.readUInt16BE(i + 2);
    if (m === 0xc0 || m === 0xc1 || m === 0xc2) return b[i + 11] === 0x22 ? '420' : '444';
    i += 2 + n;
  }
};
async function picture(b) {
  const out = join(
    cache,
    `${createHash('sha256')
      .update(RECIPE + CRF)
      .update(b)
      .digest('hex')
      .slice(0, 24)}.avif`,
  );
  if (!existsSync(out))
    await turn(async () => {
      const src = `${out}.src`,
        tmp = `${out}.part.avif`;
      writeFileSync(src, b);
      await run('nice', [
        '-n',
        '15',
        FF,
        '-y',
        '-v',
        'error',
        '-i',
        src,
        '-vf',
        `scale=out_range=pc:out_color_matrix=bt601:flags=accurate_rnd+full_chroma_int+full_chroma_inp,format=yuv${chroma(b)}p`,
        '-c:v',
        'libaom-av1',
        '-still-picture',
        '1',
        '-crf',
        String(CRF),
        '-b:v',
        '0',
        '-cpu-used',
        '5',
        '-row-mt',
        '1',
        '-threads',
        '3',
        '-color_range',
        'pc',
        '-colorspace',
        'smpte170m',
        '-color_primaries',
        'bt709',
        '-color_trc',
        'iec61966-2-1',
        tmp,
      ]);
      renameSync(tmp, out);
      rmSync(src);
    });
  const a = readFileSync(out);
  return a.length < b.length * 0.95 ? a : null;
}

// --- shapes
const PARTS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 },
  BYTES = { 5121: 1, 5123: 2, 5125: 4, 5126: 4 },
  BITS = { POSITION: 17, TEXCOORD_0: 17, NORMAL: 12, TANGENT: 12 };
async function model(file) {
  const b = readFileSync(file),
    jl = b.readUInt32LE(12),
    g = JSON.parse(b.subarray(20, 20 + jl)),
    bin = 28 + jl,
    views = g.bufferViews ?? [],
    raw = views.map((v) => b.subarray(bin + (v.byteOffset ?? 0), bin + (v.byteOffset ?? 0) + v.byteLength)),
    made = new Map(),
    used = new Map();
  for (const a of g.accessors ?? []) used.set(a.bufferView, (used.get(a.bufferView) ?? 0) + 1);
  const times = new Map();
  for (const m of g.meshes)
    for (const p of m.primitives)
      for (const i of [p.indices, ...Object.values(p.attributes)]) times.set(i, (times.get(i) ?? 0) + 1);
  for (const m of g.meshes)
    for (const p of m.primitives) {
      const all = [p.indices, ...Object.values(p.attributes)],
        A = g.accessors;
      if (
        p.indices === undefined ||
        (p.mode ?? 4) !== 4 ||
        p.targets ||
        all.some(
          (i) =>
            times.get(i) > 1 ||
            used.get(A[i].bufferView) > 1 ||
            A[i].sparse ||
            A[i].byteOffset ||
            views[A[i].bufferView].byteStride,
        )
      ) {
        console.warn('pack: left alone', file);
        continue;
      }
      const ia = A[p.indices],
        wide = BYTES[ia.componentType],
        src = raw[ia.bufferView],
        idx = new Uint32Array(ia.count);
      for (let i = 0; i < ia.count; i++)
        idx[i] = wide === 4 ? src.readUInt32LE(i * 4) : src.readUInt16LE(i * 2);
      const inUse = new Uint8Array(A[Object.values(p.attributes)[0]].count);
      for (const i of idx) inUse[i] = 1; // a vertex no triangle uses can lie past the end of the remap list, and would land on vertex 0
      const [remap, count] = Enc.reorderMesh(idx, true, true),
        ib = wide === 4 ? idx : Uint16Array.from(idx);
      made.set(ia.bufferView, {
        data: Enc.encodeIndexBuffer(new Uint8Array(ib.buffer), ia.count, wide),
        count: ia.count,
        stride: wide,
        mode: 'TRIANGLES',
      });
      for (const [name, i] of Object.entries(p.attributes)) {
        const a = A[i],
          stride = PARTS[a.type] * BYTES[a.componentType],
          from = raw[a.bufferView],
          to = new Uint8Array(count * stride);
        if (stride % 4) throw new Error(`${file}: ${name} stride ${stride}`);
        for (let k = 0; k < a.count; k++)
          if (inUse[k]) to.set(from.subarray(k * stride, (k + 1) * stride), remap[k] * stride);
        const bits = a.componentType === 5126 && BITS[name],
          ready = bits
            ? Enc.encodeFilterExp(
                new Float32Array(to.buffer),
                count,
                stride,
                bits,
                name === 'POSITION' ? 'SharedComponent' : 'Separate',
              )
            : to;
        made.set(a.bufferView, {
          data: Enc.encodeVertexBuffer(ready, count, stride),
          count,
          stride,
          mode: 'ATTRIBUTES',
          ...(bits ? { filter: 'EXPONENTIAL' } : {}),
        });
        a.count = count;
      }
    }
  // Only the fish use their roughness and shade pictures; nothing else in src/ reads them, so they are not sent.
  if (basename(dirname(file)) !== 'fish') {
    for (const m of g.materials ?? []) {
      delete m.pbrMetallicRoughness?.metallicRoughnessTexture;
      delete m.occlusionTexture;
    }
    const slots = (g.materials ?? []).flatMap((m) =>
        [m.pbrMetallicRoughness?.baseColorTexture, m.normalTexture, m.emissiveTexture].filter(Boolean),
      ),
      keepT = [...new Set(slots.map((s) => s.index))],
      keepI = [...new Set(keepT.map((i) => g.textures[i].source))];
    (g.images ?? []).forEach((im, i) => {
      if (keepI.includes(i)) return;
      if (im.uri) spent.add(join(dirname(file), im.uri));
      else raw[im.bufferView] = Buffer.alloc(4);
    });
    for (const s of slots) s.index = keepT.indexOf(s.index);
    if (g.textures) {
      g.textures = keepT.map((i) => ({ ...g.textures[i], source: keepI.indexOf(g.textures[i].source) }));
      g.images = keepI.map((i) => g.images[i]);
      if (!keepT.length) {
        delete g.textures;
        delete g.images;
      }
    }
  }
  const pics = new Map(),
    ext = new Set(g.extensionsUsed ?? []);
  await Promise.all(
    (g.images ?? []).map(async (im, i) => {
      if (im.uri) {
        const p = join(dirname(file), im.uri),
          a = await picture(readFileSync(p));
        if (a) {
          const name = im.uri.replace(/\.\w+$/, '.avif');
          writeFileSync(join(dirname(file), name), a);
          spent.add(p);
          im.uri = name;
          im.mimeType = 'image/avif';
          pics.set(i, null);
        }
      } else if (raw[im.bufferView].length > 20000) {
        const a = await picture(raw[im.bufferView]);
        if (a) {
          pics.set(i, a);
          im.mimeType = 'image/avif';
          made.set(im.bufferView, { image: a });
        }
      }
    }),
  );
  for (const t of g.textures ?? [])
    if (pics.has(t.source)) {
      t.extensions = { ...t.extensions, EXT_texture_avif: { source: t.source } };
      delete t.source;
      ext.add('EXT_texture_avif');
    }
  const out = [];
  let at = 0,
    plain = 0;
  const put = (d) => {
    const o = at,
      x = pad4(Buffer.from(d.buffer, d.byteOffset, d.byteLength));
    out.push(x);
    at += x.length;
    return o;
  };
  views.forEach((v, i) => {
    const m = made.get(i);
    if (!m || m.image) {
      const d = m?.image ?? raw[i];
      v.byteOffset = put(d);
      v.byteLength = d.length;
      return;
    }
    const o = put(m.data);
    v.buffer = 1;
    v.byteOffset = plain;
    v.byteLength = m.count * m.stride;
    if (m.mode === 'ATTRIBUTES') v.byteStride = m.stride;
    plain += Math.ceil(v.byteLength / 4) * 4;
    v.extensions = {
      EXT_meshopt_compression: {
        buffer: 0,
        byteOffset: o,
        byteLength: m.data.length,
        byteStride: m.stride,
        count: m.count,
        mode: m.mode,
        ...(m.filter ? { filter: m.filter } : {}),
      },
    };
  });
  g.buffers = [{ byteLength: at }];
  if (plain) {
    g.buffers.push({ byteLength: plain, extensions: { EXT_meshopt_compression: { fallback: true } } });
    ext.add('EXT_meshopt_compression');
  }
  if (ext.size) {
    g.extensionsUsed = [...ext];
    g.extensionsRequired = [...new Set([...(g.extensionsRequired ?? []), ...ext])];
  }
  let s = Buffer.from(JSON.stringify(g));
  s = Buffer.concat([s, Buffer.alloc((4 - (s.length % 4)) % 4, 32)]);
  const head = Buffer.alloc(20),
    mid = Buffer.alloc(8);
  head.write('glTF');
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(28 + s.length + at, 8);
  head.writeUInt32LE(s.length, 12);
  head.writeUInt32LE(0x4e4f534a, 16);
  mid.writeUInt32LE(at, 0);
  mid.writeUInt32LE(0x004e4942, 4);
  writeFileSync(file, Buffer.concat([head, s, mid, ...out]));
}

/** <name>.json + <name>.bin tables of floats. Cup placements are rounded to 1 part in 65,000, everything else is kept exactly. */
function table(file) {
  const bin = file.replace(/json$/, 'bin'),
    meta = JSON.parse(readFileSync(file)),
    b = readFileSync(bin),
    out = [];
  let at = 0;
  meta.packed = {};
  for (const [name, l] of Object.entries(meta.layout)) {
    const floats = l.shape.reduce((a, x) => a * x, 1),
      wide = l.shape.slice(1).reduce((a, x) => a * x, 4),
      stride = wide <= 256 ? wide : 16,
      count = (floats * 4) / stride;
    if (!floats) continue;
    const d = new Uint8Array(b.subarray(l.offset, l.offset + floats * 4)),
      round = name === 'cups',
      e = Enc.encodeVertexBuffer(
        round ? Enc.encodeFilterExp(new Float32Array(d.buffer), count, stride, 17, 'Separate') : d,
        count,
        stride,
      );
    meta.packed[name] = { at, size: e.length, count, stride, ...(round ? { filter: 'EXPONENTIAL' } : {}) };
    const x = pad4(Buffer.from(e));
    out.push(x);
    at += x.length;
  }
  writeFileSync(bin, Buffer.concat(out));
  writeFileSync(file, JSON.stringify(meta));
}

const files = walk(root),
  size = (l) => l.reduce((a, f) => a + statSync(f).size, 0) / 1e6,
  before = size(files),
  spent = new Set(),
  t0 = Date.now();
const done = join(root, 'packed.json');
if (existsSync(done)) {
  console.log('pack: already packed');
  process.exit(0);
}
if (files.some((f) => extname(f) === '.avif')) {
  console.error('pack: this folder was only partly packed; run npm run build again');
  process.exit(1);
}
await Promise.all(files.filter((f) => f.endsWith('.glb')).map(model));
for (const f of files) if (f.endsWith('.json') && existsSync(f.replace(/json$/, 'bin'))) table(f);
for (const f of spent) rmSync(f);
writeFileSync(done, JSON.stringify({ recipe: RECIPE, crf: CRF }));
const after = walk(root),
  late = after.filter(
    (f) => existsSync(f.replace(/\.glb$/, '-mid.glb')) && f.endsWith('.glb') && !dirname(f).endsWith('fish'),
  );
console.log(
  `pack: ${before.toFixed(0)} MB -> ${size(after).toFixed(1)} MB in ${((Date.now() - t0) / 1000).toFixed(0)} s; ${size(late).toFixed(1)} MB of it is close-up detail (${late.map((f) => basename(f, '.glb')).join(', ')})`,
);
