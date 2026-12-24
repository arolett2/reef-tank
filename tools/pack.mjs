// Makes the finished build small enough to send. `npm run build` does this by itself.
//   node tools/pack.mjs [dist folder]
// Shapes: meshopt. Whole numbers and colours are kept exactly, positions and uvs to 1 part in 65,000,
// normals and tangents to 0.06 degrees.
// Pictures: AVIF at their full size (see pack-pictures.mjs). Needs an ffmpeg with libaom-av1 (see
// ffmpeg.mjs).
// public/ is never touched: the dev server and the tests use the original files.
import { existsSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, join } from 'node:path';
import { MeshoptEncoder } from 'meshoptimizer';
import { requireFfmpeg } from './ffmpeg.mjs';
import { packPicture, packStandIn, PICTURE_RECIPE } from './pack-pictures.mjs';
import {
  ATTRIBUTE_BITS,
  binOf,
  COMPONENTS,
  DIRECTION_BITS,
  DIRECTIONS,
  listFiles,
  readGlb,
  tablesAmong,
  TABLE_BITS,
} from './packed-format.mjs';

const root = join(process.argv[2] ?? 'dist', 'assets');

/** Pictures inside a GLB smaller than this many bytes stay as they are. */
const MIN_PICTURE_BYTES = 20000;
/** From this size on, a visitor who waits for the first picture gets a stand-in. */
const MIN_AWAITED_BYTES = 40000;

// glTF's numbers for types, and the two chunk names of a GLB file
const COMPONENT_BYTES = { 5121: 1, 5123: 2, 5125: 4, 5126: 4 };
const SHORT = 5122;
const FLOAT = 5126;
const TRIANGLES = 4;
const CHUNK_JSON = 0x4e4f534a;
const CHUNK_BIN = 0x004e4942;

/**
 * Folders whose models are sent with their roughness and shade pictures. Nothing in src/ reads those of
 * other models: corals, rock, sand and equipment get their roughness from the shader.
 */
const FOLDERS_WITH_ROUGHNESS = ['fish'];

/** Files the packed build no longer needs, deleted at the end. */
const obsolete = new Set();

/** Fills up with zeros to a multiple of 4 bytes. */
const pad4 = (bytes) =>
  bytes.length % 4 ? Buffer.concat([bytes, Buffer.alloc(4 - (bytes.length % 4))]) : bytes;

const addOne = (counts, key) => counts.set(key, (counts.get(key) ?? 0) + 1);

// --- shapes

/** The bytes of each buffer view. */
const bytesOfViews = (views, bin) =>
  views.map(({ byteOffset = 0, byteLength }) => bin.subarray(byteOffset, byteOffset + byteLength));

/** All accessors a primitive reads: its indices, then its attributes. */
const accessorsOf = (primitive) => [primitive.indices, ...Object.values(primitive.attributes)];

/**
 * Rounds floats to `bits` bits. The positions of a mesh share one exponent for each axis, so that corners
 * which meet still meet afterwards. For an exact 0 meshopt would choose the exponent of 1, and round the
 * whole axis to 0.01 mm: a number that is as good as 0 stands in for it.
 */
function roundFloats(floats, name, count, stride, bits) {
  if (name !== 'POSITION') return MeshoptEncoder.encodeFilterExp(floats, count, stride, bits, 'Separate');
  const withoutZeros = floats.map((value) => value || 1e-30);
  return MeshoptEncoder.encodeFilterExp(withoutZeros, count, stride, bits, 'SharedComponent');
}

/**
 * Rounds directions of length 1 to DIRECTION_BITS. When unpacked, each is four 16-bit numbers, in which
 * 32767 stands for 1; the fourth of a normal means nothing.
 */
function roundDirections(floats, count) {
  const components = floats.length / count;
  const fours = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) fours.set(floats.subarray(i * components, (i + 1) * components), i * 4);
  return MeshoptEncoder.encodeFilterOct(fours, count, 8, DIRECTION_BITS);
}

/**
 * Packs one primitive's indices and attributes into `packed`, and drops the vertices no triangle
 * uses.
 */
function packPrimitive(file, primitive, accessors, viewBytes, packed, extensions) {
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

    accessor.count = count;
    if (DIRECTIONS.includes(name)) {
      if (accessor.componentType !== FLOAT) throw new Error(`${file}: ${name} is not made of floats`);
      packed.set(accessor.bufferView, {
        data: MeshoptEncoder.encodeVertexBuffer(
          roundDirections(new Float32Array(to.buffer), count),
          count,
          8,
        ),
        count,
        stride: 8,
        mode: 'ATTRIBUTES',
        filter: 'OCTAHEDRAL',
      });
      Object.assign(accessor, { componentType: SHORT, normalized: true });
      extensions.add('KHR_mesh_quantization');
      continue;
    }
    const bits = accessor.componentType === FLOAT && ATTRIBUTE_BITS[name];
    const values = bits ? roundFloats(new Float32Array(to.buffer), name, count, stride, bits) : to;
    packed.set(accessor.bufferView, {
      data: MeshoptEncoder.encodeVertexBuffer(values, count, stride),
      count,
      stride,
      mode: 'ATTRIBUTES',
      ...(bits ? { filter: 'EXPONENTIAL' } : {}),
    });
  }
}

/** Packs every plain triangle mesh. Anything shared, sparse or interleaved is left as it is. */
function packShapes(file, gltf, views, viewBytes, packed, extensions) {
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
    else packPrimitive(file, primitive, accessors, viewBytes, packed, extensions);
  }
}

/**
 * Removes the roughness and shade pictures, and every picture no material uses any more. Says so, because
 * a material that asked for one would find nothing.
 */
function dropRoughness(file, gltf, viewBytes) {
  const materials = gltf.materials ?? [];
  let dropped = false;
  for (const material of materials) {
    const { pbrMetallicRoughness: surface, occlusionTexture } = material;
    dropped ||= Boolean(surface?.metallicRoughnessTexture || occlusionTexture);
    delete surface?.metallicRoughnessTexture;
    delete material.occlusionTexture;
  }
  if (dropped) console.log(`pack: ${basename(file)} is sent without its roughness and shade pictures`);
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

const ENDINGS = { 'image/avif': 'avif', 'image/jpeg': 'jpg', 'image/png': 'png' };

/**
 * Turns the model's pictures into AVIF, both those in files beside it and those inside it. A model that a
 * visitor waits for (`isAwaited`) holds only small stand-ins of its larger pictures. The full ones become
 * files beside it, named in `extras.full` of their texture; src/util/glb.ts fetches them later.
 */
async function packPictures(file, gltf, viewBytes, packed, extensions, isAwaited) {
  const views = gltf.bufferViews;
  const textures = gltf.textures ?? [];
  const model = basename(file, '.glb');
  /** Puts a picture inside the model. */
  const embed = (image, data) => {
    if (image.uri) {
      delete image.uri;
      image.bufferView = views.push({ buffer: 0 }) - 1;
      viewBytes.push(data);
    }
    packed.set(image.bufferView, { image: data });
  };
  await Promise.all(
    (gltf.images ?? []).map(async (image, i) => {
      const path = image.uri && join(dirname(file), image.uri);
      const original = path ? readFileSync(path) : viewBytes[image.bufferView];
      if (original.length <= MIN_PICTURE_BYTES) return;
      const avif = await packPicture(original);
      const picture = avif ?? original;
      if (avif) image.mimeType = 'image/avif';
      const own = textures.filter((texture) => texture.source === i);
      const standIn = isAwaited && picture.length > MIN_AWAITED_BYTES ? await packStandIn(original) : null;
      if (standIn) {
        const full = `${model}-full-${i}.${ENDINGS[image.mimeType]}`;
        writeFileSync(join(dirname(file), full), picture);
        for (const texture of own) texture.extras = { ...texture.extras, full };
        image.mimeType = 'image/avif';
      }
      if (path) obsolete.add(path);
      embed(image, standIn ?? picture);
      if (image.mimeType !== 'image/avif') return;
      for (const texture of own) {
        texture.extensions = { ...texture.extensions, EXT_texture_avif: { source: i } };
        delete texture.source;
      }
      extensions.add('EXT_texture_avif');
    }),
  );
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
  const { gltf, bin } = readGlb(file);
  const views = gltf.bufferViews ?? [];
  const viewBytes = bytesOfViews(views, bin);
  const packed = new Map(); // buffer view number -> its packed shape or picture
  const extensions = new Set(gltf.extensionsUsed ?? []);
  packShapes(file, gltf, views, viewBytes, packed, extensions);
  if (!FOLDERS_WITH_ROUGHNESS.includes(basename(dirname(file)))) dropRoughness(file, gltf, viewBytes);
  await packPictures(file, gltf, viewBytes, packed, extensions, !closeUps.has(file));
  const { chunks, length } = layOutViews(gltf, views, viewBytes, packed, extensions);
  if (extensions.size) {
    gltf.extensionsUsed = [...extensions];
    gltf.extensionsRequired = [...new Set([...(gltf.extensionsRequired ?? []), ...extensions])];
  }
  writeGlb(file, gltf, chunks, length);
}

// --- tables

/** Packs the tables of floats that a .json file describes, rounding those in TABLE_BITS. */
function packTables(jsonFile) {
  const binFile = binOf(jsonFile);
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
    const bits = TABLE_BITS[name];
    const values = bits
      ? MeshoptEncoder.encodeFilterExp(new Float32Array(data.buffer), count, stride, bits, 'Separate')
      : data;
    const encoded = MeshoptEncoder.encodeVertexBuffer(values, count, stride);
    meta.packed[name] = {
      at,
      size: encoded.length,
      count,
      stride,
      ...(bits ? { filter: 'EXPONENTIAL' } : {}),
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
const closeUps = new Set(files.filter(isCloseUp));
await Promise.all(files.filter((file) => file.endsWith('.glb')).map(packModel));
tablesAmong(files).forEach(packTables);
for (const file of obsolete) rmSync(file);
writeFileSync(marker, JSON.stringify(PICTURE_RECIPE));

const packedFiles = listFiles(root);
const names = [...closeUps].map((file) => basename(file, '.glb')).join(', ');
console.log(
  `pack: ${sizeBefore.toFixed(0)} MB -> ${megabytes(packedFiles).toFixed(1)} MB ` +
    `in ${((Date.now() - startTime) / 1000).toFixed(0)} s; ` +
    `${megabytes([...closeUps]).toFixed(1)} MB of it is close-up detail (${names})`,
);
