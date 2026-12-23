// Unpacks every model and table of the finished build and compares it with its original.
//   node tools/pack-check.mjs [dist folder]
// Prints the largest error of each vertex attribute and table; fails if triangles are missing.
import { readFileSync, readdirSync } from 'node:fs';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const dist = process.argv[2] ?? 'dist';

// glTF's names and numbers for types
const COMPONENTS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const ARRAY_TYPES = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };

/**
 * Triangles are looked up by their centre, in cells of this many per unit (0.1 mm for positions).
 */
const CELLS_PER_UNIT = 1e4;
/** Corners further apart than this do not match. */
const MAX_CORNER_ERROR = 5e-5;
/** At most about this many triangles are checked in each mesh, evenly spread. */
const SAMPLES = 4000;
/** Texture coordinates count this much against metres when corners are compared. */
const UV_WEIGHT = 0.2;

await MeshoptDecoder.ready;

/**
 * Reads a GLB, packed or not. `get(i)` returns accessor i as a flat array and its components per
 * vertex.
 */
function readGlb(file) {
  const bytes = readFileSync(file);
  const jsonLength = bytes.readUInt32LE(12);
  const gltf = JSON.parse(bytes.subarray(20, 20 + jsonLength));
  const bin = bytes.subarray(28 + jsonLength);
  const viewData = (view) => {
    const packed = view.extensions?.EXT_meshopt_compression;
    const { byteOffset = 0, byteLength } = packed ?? view;
    const source = bin.subarray(byteOffset, byteOffset + byteLength);
    if (!packed) return Uint8Array.from(source);
    const { count, byteStride, mode, filter = 'NONE' } = packed;
    const data = new Uint8Array(count * byteStride);
    MeshoptDecoder.decodeGltfBuffer(data, count, byteStride, source, mode, filter);
    return data;
  };
  const get = (index) => {
    const accessor = gltf.accessors[index];
    const components = COMPONENTS[accessor.type];
    const ArrayType = ARRAY_TYPES[accessor.componentType];
    const data = viewData(gltf.bufferViews[accessor.bufferView]);
    return { components, values: new ArrayType(data.buffer, 0, accessor.count * components) };
  };
  return { gltf, get };
}

/** One primitive's indices and attributes, with ways to look at its triangles. */
function readMesh(glb, primitive, names) {
  const indices = glb.get(primitive.indices).values;
  const attributes = names.map((name) => glb.get(primitive.attributes[name]));
  const position = attributes[names.indexOf('POSITION')].values;
  const uv = attributes[names.indexOf('TEXCOORD_0')]?.values;
  /** Position and, if there is one, uv of a triangle's corner. */
  const corner = (triangle, c) => {
    const i = indices[triangle * 3 + c];
    const uvPart = uv ? [uv[i * 2] * UV_WEIGHT, uv[i * 2 + 1] * UV_WEIGHT] : [];
    return [position[i * 3], position[i * 3 + 1], position[i * 3 + 2], ...uvPart];
  };
  const centre = (triangle) => {
    const sum = [0, 0, 0, 0, 0];
    for (let c = 0; c < 3; c++)
      corner(triangle, c).forEach((v, axis) => {
        sum[axis] += v / 3;
      });
    return sum;
  };
  return { indices, attributes, corner, centre, triangles: indices.length / 3 };
}

/** The cells a point may have moved to: its own and any whose border is within 0.3 of a cell. */
function cellsNear(point) {
  const cells = new Set();
  for (let combination = 0; combination < 3 ** 5; combination++) {
    let rest = combination;
    const cell = point.map((v) => {
      const side = (rest % 3) - 1; // -1, 0 or 1 along this axis
      rest = (rest / 3) | 0;
      return Math.round(v * CELLS_PER_UNIT + side * 0.3);
    });
    cells.add(cell.join());
  }
  return cells;
}

/** Finds the original of a packed triangle, whatever corner it starts at. */
function findOriginal(original, packed, triangle, grid) {
  const best = { triangle: -1, rotation: 0, error: 1e9 };
  for (const cell of cellsNear(packed.centre(triangle)))
    for (const candidate of grid.get(cell) ?? [])
      for (let rotation = 0; rotation < 3; rotation++) {
        let error = 0;
        for (let c = 0; c < 3; c++) {
          const a = original.corner(candidate, c);
          const b = packed.corner(triangle, (c + rotation) % 3);
          a.forEach((v, axis) => {
            error = Math.max(error, Math.abs(v - b[axis]));
          });
        }
        if (error < best.error) Object.assign(best, { triangle: candidate, rotation, error });
      }
  return best.triangle < 0 || best.error > MAX_CORNER_ERROR ? null : best;
}

const worst = {}; // attribute name -> [largest error, file]
let files = 0;
let tris = 0;
let bad = 0;

/** Notes the largest difference of each attribute between a packed triangle and its original. */
function compareAttributes(file, names, original, packed, triangle, match) {
  names.forEach((name, n) => {
    const { components, values } = original.attributes[n];
    const packedValues = packed.attributes[n].values;
    for (let c = 0; c < 3; c++) {
      const from = original.indices[match.triangle * 3 + c] * components;
      const to = packed.indices[triangle * 3 + ((c + match.rotation) % 3)] * components;
      for (let k = 0; k < components; k++) {
        const error = Math.abs(values[from + k] - packedValues[to + k]);
        // written so that NaN counts as an error too
        if (!(error <= (worst[name]?.[0] ?? -1))) worst[name] = [error, file];
      }
    }
  });
}

/**
 * Packing reorders triangles and vertices, so each packed triangle is first matched with its
 * original.
 */
function comparePrimitive(file, originalGlb, packedGlb, originalPrimitive, packedPrimitive) {
  const names = Object.keys(originalPrimitive.attributes);
  const original = readMesh(originalGlb, originalPrimitive, names);
  const packed = readMesh(packedGlb, packedPrimitive, names);
  if (original.indices.length !== packed.indices.length) {
    bad++;
    console.log('index count', file);
    return;
  }
  tris += original.triangles;

  const grid = new Map();
  for (let t = 0; t < original.triangles; t++) {
    const cell = original
      .centre(t)
      .map((v) => Math.round(v * CELLS_PER_UNIT))
      .join();
    if (!grid.has(cell)) grid.set(cell, []);
    grid.get(cell).push(t);
  }

  const step = Math.max(1, Math.floor(packed.triangles / SAMPLES));
  let missing = 0;
  let checked = 0;
  for (let t = 0; t < packed.triangles; t += step) {
    checked++;
    const match = findOriginal(original, packed, t, grid);
    if (match) compareAttributes(file, names, original, packed, t, match);
    else missing++;
  }
  if (missing) {
    bad++;
    console.log(file, 'unmatched triangles', missing, 'of', checked);
  }
}

function compareModel(folder, file) {
  const original = readGlb(`public/assets/${folder}/${file}`);
  const packed = readGlb(`${dist}/assets/${folder}/${file}`);
  original.gltf.meshes.forEach((mesh, m) =>
    mesh.primitives.forEach((primitive, p) =>
      comparePrimitive(file, original, packed, primitive, packed.gltf.meshes[m].primitives[p]),
    ),
  );
}

/** Compares a <name>.json + <name>.bin table of floats and prints its largest error. */
function compareTable(folder, name) {
  const read = (base) => ({
    meta: JSON.parse(readFileSync(`${base}/${folder}/${name}.json`)),
    bytes: readFileSync(`${base}/${folder}/${name}.bin`),
  });
  const original = read('public/assets');
  const packed = read(`${dist}/assets`);
  for (const [part, { shape, offset }] of Object.entries(original.meta.layout)) {
    const floats = shape.reduce((a, b) => a * b, 1);
    const values = new Float32Array(
      Uint8Array.from(original.bytes.subarray(offset, offset + floats * 4)).buffer,
    );
    const { at, size, count, stride, filter = 'NONE' } = packed.meta.packed[part];
    const data = new Uint8Array(count * stride);
    const source = packed.bytes.subarray(at, at + size);
    MeshoptDecoder.decodeGltfBuffer(data, count, stride, source, 'ATTRIBUTES', filter);
    const unpacked = new Float32Array(data.buffer);

    const columns = shape.at(-1);
    const errors = Array(columns).fill(0);
    let changedIntegers = 0;
    for (let i = 0; i < floats; i++) {
      errors[i % columns] = Math.max(errors[i % columns], Math.abs(values[i] - unpacked[i]));
      if (Number.isInteger(values[i]) && values[i] !== unpacked[i]) changedIntegers++;
    }
    console.log(
      folder,
      name,
      part,
      'worst error',
      Math.max(...errors).toExponential(1),
      'whole numbers changed',
      changedIntegers,
    );
  }
}

for (const folder of readdirSync('public/assets'))
  for (const file of readdirSync(`public/assets/${folder}`))
    if (file.endsWith('.glb')) {
      files++;
      compareModel(folder, file);
    }
for (const [folder, name] of [
  ['hyacinthus', 'cups'],
  ['secale', 'cups'],
  ['torch', 'torch'],
  ['hyacinthus', 'hyacinthus'],
  ['pavona', 'pavona'],
  ['zoanthid', 'zoanthid'],
])
  compareTable(folder, name);

console.log({ files, tris, bad });
for (const [name, [error, file]] of Object.entries(worst))
  console.log(name.padEnd(11), 'worst error', error.toExponential(2), 'in', file);
process.exit(bad ? 1 : 0);
