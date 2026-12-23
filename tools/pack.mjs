// Makes the finished build small enough to send. `npm run build` does this by itself.
//   node tools/pack.mjs [dist folder]
// Shapes: meshopt. Whole numbers and colours are kept exactly; positions and uvs to 1 part in
// 65,000, normals to about 0.03 degrees.
// Pictures: AVIF at their full size. Finished pictures are kept in artifacts/pack-cache, so only
// new ones take time. Needs an ffmpeg with libaom-av1 (see ffmpeg.mjs).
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
import { basename, dirname, extname, join } from 'node:path';
import { promisify } from 'node:util';
import { MeshoptEncoder } from 'meshoptimizer';
import { ffmpeg, requireFfmpeg } from './ffmpeg.mjs';

const run = promisify(execFile);
const root = join(process.argv[2] ?? 'dist', 'assets');
const cache = 'artifacts/pack-cache';

/** Part of every cached picture's name: change it when the ffmpeg arguments change. */
const RECIPE = 'v2';
/** AVIF quality: 0 is lossless, 63 is worst. */
const CRF = 12;
/** ffmpeg processes at once, each with 3 threads. */
const MAX_ENCODERS = 5;
/** Pictures inside a GLB smaller than this many bytes stay as they are. */
const MIN_PICTURE_BYTES = 20000;

// glTF's numbers for types, and the two chunk names of a GLB file
const COMPONENTS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const COMPONENT_BYTES = { 5121: 1, 5123: 2, 5125: 4, 5126: 4 };
const FLOAT = 5126;
const TRIANGLES = 4;
const CHUNK_JSON = 0x4e4f534a;
const CHUNK_BIN = 0x004e4942;

/** Bits kept of each float attribute. Attributes not listed are kept exactly. */
const MANTISSA_BITS = { POSITION: 17, TEXCOORD_0: 17, NORMAL: 12, TANGENT: 12 };

/** Files the packed build no longer needs, deleted at the end. */
const obsolete = new Set();

const listFiles = (folder) =>
  readdirSync(folder, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? listFiles(join(folder, entry.name)) : [join(folder, entry.name)],
  );

/** Fills up with zeros to a multiple of 4 bytes. */
const pad4 = (bytes) =>
  bytes.length % 4 ? Buffer.concat([bytes, Buffer.alloc(4 - (bytes.length % 4))]) : bytes;

const addOne = (counts, key) => counts.set(key, (counts.get(key) ?? 0) + 1);

// --- pictures (8-bit: Chrome rounds 10-bit ones down, which shifts every colour and tilts every
// normal a little)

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
function encodeAvif(source, target, chroma) {
  const scale =
    'scale=out_range=pc:out_color_matrix=bt601:flags=accurate_rnd+full_chroma_int+full_chroma_inp';
  const codec = ['-c:v', 'libaom-av1', '-still-picture', '1', '-crf', String(CRF), '-b:v', '0'];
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

/** The picture as AVIF, from the cache if it is there; null if that saves less than 5%. */
async function packPicture(image) {
  const key = createHash('sha256')
    .update(RECIPE + CRF)
    .update(image)
    .digest('hex')
    .slice(0, 24);
  const cached = join(cache, `${key}.avif`);
  if (!existsSync(cached))
    await takeTurn(async () => {
      const source = `${cached}.src`;
      const unfinished = `${cached}.part.avif`;
      writeFileSync(source, image);
      await encodeAvif(source, unfinished, chromaFormat(image));
      renameSync(unfinished, cached);
      rmSync(source);
    });
  const avif = readFileSync(cached);
  return avif.length < image.length * 0.95 ? avif : null;
}

// --- shapes

/** A GLB's JSON, its buffer views, and the bytes of each view. */
function readGlb(file) {
  const bytes = readFileSync(file);
  const jsonLength = bytes.readUInt32LE(12);
  const gltf = JSON.parse(bytes.subarray(20, 20 + jsonLength));
  const binStart = 28 + jsonLength;
  const views = gltf.bufferViews ?? [];
  const viewBytes = views.map((view) => {
    const start = binStart + (view.byteOffset ?? 0);
    return bytes.subarray(start, start + view.byteLength);
  });
  return { gltf, views, viewBytes };
}

/** All accessors a primitive reads: its indices, then its attributes. */
const accessorsOf = (primitive) => [primitive.indices, ...Object.values(primitive.attributes)];

/**
 * Packs one primitive's indices and attributes into `packed`, and drops the vertices no triangle
 * uses.
 */
function packPrimitive(file, primitive, accessors, viewBytes, packed) {
  const indexAccessor = accessors[primitive.indices];
  const indexCount = indexAccessor.count;
  const indexBytes = COMPONENT_BYTES[indexAccessor.componentType];
  const source = viewBytes[indexAccessor.bufferView];
  const indices = new Uint32Array(indexCount);
  for (let i = 0; i < indexCount; i++)
    indices[i] = indexBytes === 4 ? source.readUInt32LE(i * 4) : source.readUInt16LE(i * 2);

  // a vertex no triangle uses can lie past the end of the remap list, and would land on vertex 0
  const inUse = new Uint8Array(accessors[Object.values(primitive.attributes)[0]].count);
  for (const i of indices) inUse[i] = 1;

  const [remap, count] = MeshoptEncoder.reorderMesh(indices, true, true); // also rewrites `indices`
  const reordered = indexBytes === 4 ? indices : Uint16Array.from(indices);
  packed.set(indexAccessor.bufferView, {
    data: MeshoptEncoder.encodeIndexBuffer(new Uint8Array(reordered.buffer), indexCount, indexBytes),
    count: indexCount,
    stride: indexBytes,
    mode: 'TRIANGLES',
  });

  for (const [name, index] of Object.entries(primitive.attributes)) {
    const accessor = accessors[index];
    const stride = COMPONENTS[accessor.type] * COMPONENT_BYTES[accessor.componentType];
    if (stride % 4) throw new Error(`${file}: ${name} stride ${stride}`);
    const from = viewBytes[accessor.bufferView];
    const to = new Uint8Array(count * stride);
    for (let i = 0; i < accessor.count; i++)
      if (inUse[i]) to.set(from.subarray(i * stride, (i + 1) * stride), remap[i] * stride);

    const bits = accessor.componentType === FLOAT && MANTISSA_BITS[name];
    const exponents = name === 'POSITION' ? 'SharedComponent' : 'Separate';
    const values = bits
      ? MeshoptEncoder.encodeFilterExp(new Float32Array(to.buffer), count, stride, bits, exponents)
      : to;
    packed.set(accessor.bufferView, {
      data: MeshoptEncoder.encodeVertexBuffer(values, count, stride),
      count,
      stride,
      mode: 'ATTRIBUTES',
      ...(bits ? { filter: 'EXPONENTIAL' } : {}),
    });
    accessor.count = count;
  }
}

/** Packs every plain triangle mesh. Anything shared, sparse or interleaved is left as it is. */
function packShapes(file, gltf, views, viewBytes, packed) {
  const accessors = gltf.accessors ?? [];
  const primitives = gltf.meshes.flatMap((mesh) => mesh.primitives);
  const viewUses = new Map();
  for (const accessor of accessors) addOne(viewUses, accessor.bufferView);
  const accessorUses = new Map();
  for (const primitive of primitives) for (const index of accessorsOf(primitive)) addOne(accessorUses, index);

  const isUnusual = (index) => {
    const accessor = accessors[index];
    return (
      accessorUses.get(index) > 1 ||
      viewUses.get(accessor.bufferView) > 1 ||
      accessor.sparse ||
      accessor.byteOffset ||
      views[accessor.bufferView].byteStride
    );
  };
  for (const primitive of primitives) {
    if (
      primitive.indices === undefined ||
      (primitive.mode ?? TRIANGLES) !== TRIANGLES ||
      primitive.targets ||
      accessorsOf(primitive).some(isUnusual)
    )
      console.warn('pack: left alone', file);
    else packPrimitive(file, primitive, accessors, viewBytes, packed);
  }
}

/** Removes the roughness and shade pictures, and every picture no material uses any more. */
function dropUnusedPictures(file, gltf, viewBytes) {
  const materials = gltf.materials ?? [];
  for (const material of materials) {
    delete material.pbrMetallicRoughness?.metallicRoughnessTexture;
    delete material.occlusionTexture;
  }
  const slots = materials.flatMap((material) =>
    [
      material.pbrMetallicRoughness?.baseColorTexture,
      material.normalTexture,
      material.emissiveTexture,
    ].filter(Boolean),
  );
  const keptTextures = [...new Set(slots.map((slot) => slot.index))];
  const keptImages = [...new Set(keptTextures.map((index) => gltf.textures[index].source))];
  (gltf.images ?? []).forEach((image, i) => {
    if (keptImages.includes(i)) return;
    if (image.uri) obsolete.add(join(dirname(file), image.uri));
    else viewBytes[image.bufferView] = Buffer.alloc(4); // the view stays, so that no number changes
  });
  for (const slot of slots) slot.index = keptTextures.indexOf(slot.index);
  if (!gltf.textures) return;
  gltf.textures = keptTextures.map((index) => {
    const texture = gltf.textures[index];
    return { ...texture, source: keptImages.indexOf(texture.source) };
  });
  gltf.images = keptImages.map((index) => gltf.images[index]);
  if (!keptTextures.length) {
    delete gltf.textures;
    delete gltf.images;
  }
}

/** Turns the model's pictures into AVIF, both those in files beside it and those inside it. */
async function packPictures(file, gltf, viewBytes, packed, extensions) {
  const converted = new Set();
  await Promise.all(
    (gltf.images ?? []).map(async (image, i) => {
      if (image.uri) {
        const path = join(dirname(file), image.uri);
        const avif = await packPicture(readFileSync(path));
        if (!avif) return;
        const name = image.uri.replace(/\.\w+$/, '.avif');
        writeFileSync(join(dirname(file), name), avif);
        obsolete.add(path);
        image.uri = name;
        image.mimeType = 'image/avif';
        converted.add(i);
      } else if (viewBytes[image.bufferView].length > MIN_PICTURE_BYTES) {
        const avif = await packPicture(viewBytes[image.bufferView]);
        if (!avif) return;
        converted.add(i);
        image.mimeType = 'image/avif';
        packed.set(image.bufferView, { image: avif });
      }
    }),
  );
  for (const texture of gltf.textures ?? [])
    if (converted.has(texture.source)) {
      texture.extensions = { ...texture.extensions, EXT_texture_avif: { source: texture.source } };
      delete texture.source;
      extensions.add('EXT_texture_avif');
    }
}

/**
 * Lays all views out one after another and points the JSON at them. Returns the pieces and their
 * total length. Unpacked data belongs in a second buffer that exists only as a size (meshopt's
 * "fallback" buffer).
 */
function layOutViews(gltf, views, viewBytes, packed, extensions) {
  const chunks = [];
  let length = 0;
  let unpackedLength = 0;
  const append = (data) => {
    const start = length;
    const chunk = pad4(Buffer.from(data.buffer, data.byteOffset, data.byteLength));
    chunks.push(chunk);
    length += chunk.length;
    return start;
  };
  views.forEach((view, i) => {
    const shape = packed.get(i);
    if (!shape || shape.image) {
      const data = shape?.image ?? viewBytes[i];
      view.byteOffset = append(data);
      view.byteLength = data.length;
      return;
    }
    const start = append(shape.data);
    view.buffer = 1;
    view.byteOffset = unpackedLength;
    view.byteLength = shape.count * shape.stride;
    if (shape.mode === 'ATTRIBUTES') view.byteStride = shape.stride;
    unpackedLength += Math.ceil(view.byteLength / 4) * 4;
    view.extensions = {
      EXT_meshopt_compression: {
        buffer: 0,
        byteOffset: start,
        byteLength: shape.data.length,
        byteStride: shape.stride,
        count: shape.count,
        mode: shape.mode,
        ...(shape.filter ? { filter: shape.filter } : {}),
      },
    };
  });
  gltf.buffers = [{ byteLength: length }];
  if (unpackedLength) {
    gltf.buffers.push({
      byteLength: unpackedLength,
      extensions: { EXT_meshopt_compression: { fallback: true } },
    });
    extensions.add('EXT_meshopt_compression');
  }
  return { chunks, length };
}

function writeGlb(file, gltf, chunks, binLength) {
  const text = Buffer.from(JSON.stringify(gltf));
  const json = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, ' ')]);
  const header = Buffer.alloc(20);
  header.write('glTF');
  header.writeUInt32LE(2, 4); // version
  header.writeUInt32LE(28 + json.length + binLength, 8);
  header.writeUInt32LE(json.length, 12);
  header.writeUInt32LE(CHUNK_JSON, 16);
  const binHeader = Buffer.alloc(8);
  binHeader.writeUInt32LE(binLength, 0);
  binHeader.writeUInt32LE(CHUNK_BIN, 4);
  writeFileSync(file, Buffer.concat([header, json, binHeader, ...chunks]));
}

async function packModel(file) {
  const { gltf, views, viewBytes } = readGlb(file);
  const packed = new Map(); // buffer view number -> its packed shape or picture
  const extensions = new Set(gltf.extensionsUsed ?? []);
  packShapes(file, gltf, views, viewBytes, packed);
  // Only the fish use their roughness and shade pictures; nothing else in src/ reads them, so they
  // are not sent.
  if (basename(dirname(file)) !== 'fish') dropUnusedPictures(file, gltf, viewBytes);
  await packPictures(file, gltf, viewBytes, packed, extensions);
  const { chunks, length } = layOutViews(gltf, views, viewBytes, packed, extensions);
  if (extensions.size) {
    gltf.extensionsUsed = [...extensions];
    gltf.extensionsRequired = [...new Set([...(gltf.extensionsRequired ?? []), ...extensions])];
  }
  writeGlb(file, gltf, chunks, length);
}

// --- tables

/**
 * Packs <name>.json + <name>.bin tables of floats. Cup placements are rounded to 1 part in 65,000,
 * everything else is kept exactly.
 */
function packTable(jsonFile) {
  const binFile = jsonFile.replace(/json$/, 'bin');
  const meta = JSON.parse(readFileSync(jsonFile));
  const bytes = readFileSync(binFile);
  const chunks = [];
  let at = 0;
  meta.packed = {};
  for (const [name, { shape, offset }] of Object.entries(meta.layout)) {
    const floats = shape.reduce((product, n) => product * n, 1);
    if (!floats) continue;
    const rowBytes = shape.slice(1).reduce((product, n) => product * n, 4);
    const stride = rowBytes <= 256 ? rowBytes : 16; // 256 is the widest meshopt can pack
    const count = (floats * 4) / stride;
    const data = new Uint8Array(bytes.subarray(offset, offset + floats * 4));
    const rounded = name === 'cups';
    const values = rounded
      ? MeshoptEncoder.encodeFilterExp(new Float32Array(data.buffer), count, stride, 17, 'Separate')
      : data;
    const encoded = MeshoptEncoder.encodeVertexBuffer(values, count, stride);
    meta.packed[name] = {
      at,
      size: encoded.length,
      count,
      stride,
      ...(rounded ? { filter: 'EXPONENTIAL' } : {}),
    };
    const chunk = pad4(Buffer.from(encoded));
    chunks.push(chunk);
    at += chunk.length;
  }
  writeFileSync(binFile, Buffer.concat(chunks));
  writeFileSync(jsonFile, JSON.stringify(meta));
}

// --- the whole folder

const megabytes = (files) => files.reduce((sum, file) => sum + statSync(file).size, 0) / 1e6;

/**
 * The app loads a model that has a lighter "-mid" version only after the first picture. Fish are
 * the exception.
 */
const isCloseUp = (file) =>
  existsSync(file.replace(/\.glb$/, '-mid.glb')) && file.endsWith('.glb') && !dirname(file).endsWith('fish');

requireFfmpeg('pack');
mkdirSync(cache, { recursive: true });
await MeshoptEncoder.ready;

const files = listFiles(root);
const sizeBefore = megabytes(files);
const startTime = Date.now();
const marker = join(root, 'packed.json');
if (existsSync(marker)) {
  console.log('pack: already packed');
  process.exit(0);
}
if (files.some((file) => extname(file) === '.avif')) {
  console.error('pack: this folder was only partly packed; run npm run build again');
  process.exit(1);
}
await Promise.all(files.filter((file) => file.endsWith('.glb')).map(packModel));
for (const file of files)
  if (file.endsWith('.json') && existsSync(file.replace(/json$/, 'bin'))) packTable(file);
for (const file of obsolete) rmSync(file);
writeFileSync(marker, JSON.stringify({ recipe: RECIPE, crf: CRF }));

const packedFiles = listFiles(root);
const closeUps = packedFiles.filter(isCloseUp);
const names = closeUps.map((file) => basename(file, '.glb')).join(', ');
console.log(
  `pack: ${sizeBefore.toFixed(0)} MB -> ${megabytes(packedFiles).toFixed(1)} MB ` +
    `in ${((Date.now() - startTime) / 1000).toFixed(0)} s; ` +
    `${megabytes(closeUps).toFixed(1)} MB of it is close-up detail (${names})`,
);
