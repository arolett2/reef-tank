// Unpacks every model and table of the finished build and compares it with its original.
//   node tools/pack-check.mjs [dist folder]
// Of each mesh some 4,000 triangles are compared, of each table every number. Prints the largest error of
// each vertex attribute and table; for normals and tangents that is an angle in degrees. Fails if triangles
// are missing, if a number is further off than its kept bits allow (see packed-format.mjs), or if one that
// should be exact is not.
import { existsSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import {
  ATTRIBUTE_BITS,
  binOf,
  COMPONENTS,
  DIRECTIONS,
  listFiles,
  readGlb,
  tablesAmong,
  TABLE_BITS,
} from './packed-format.mjs';

const originals = 'public/assets';
const packedRoot = join(process.argv[2] ?? 'dist', 'assets');

/** glTF's numbers for types. */
const SHORT = 5122;
const ARRAY_TYPES = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };

/**
 * Triangles are looked up by their centre, in cells of this many per unit (0.1 mm for positions).
 */
const CELLS_PER_UNIT = 1e4;
/** Corners further apart than this do not match. */
const MAX_CORNER_ERROR = 5e-5;
/** Directions may turn by this many degrees. */
const MAX_TURN = 0.06;
/** At most about this many triangles are checked in each mesh, evenly spread. */
const SAMPLES = 4000;
/** Texture coordinates count this much against metres when corners are compared. */
const UV_WEIGHT = 0.2;

await MeshoptDecoder.ready;

/** What is wrong with the packed build. */
const problems = [];

/**
 * How far a rounded number may be off: half a step of the last bit kept. The packer finds the size of that
 * step from `scale`, the number itself or the largest one that shares its exponent, rounded up to a power
 * of two; one of the bits holds the sign.
 */
const allowedError = (scale, bits) => (bits ? Math.abs(scale) * 2 ** (1 - bits) : 0);

/**
 * Opens a GLB, packed or not. `get(i)` returns accessor i as a flat array and its components per
 * vertex.
 */
function openGlb(file) {
  const { gltf, bin } = readGlb(file);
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
    if (accessor.componentType === SHORT) {
      const shorts = new Int16Array(data.buffer); // four for each vertex, also where only three count
      const values = new Float32Array(accessor.count * components);
      for (let i = 0; i < accessor.count; i++)
        for (let k = 0; k < components; k++) values[i * components + k] = shorts[i * 4 + k] / 32767;
      return { components, values };
    }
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

/** Angle between two directions, in degrees. Counts as half a turn if the fourth numbers differ in sign. */
function turnBetween([ax, ay, az, aw = 1], [bx, by, bz, bw = 1]) {
  if (aw * bw <= 0) return 180;
  const cross = Math.hypot(ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx);
  return (Math.atan2(cross, ax * bx + ay * by + az * bz) * 180) / Math.PI;
}

/** Largest error of each attribute over all models, and the file it is in. */
const worst = {};

/** The largest size of each component of an attribute, over all vertices. */
function largestOf({ components, values }) {
  const largest = Array(components).fill(0);
  values.forEach((value, i) => {
    largest[i % components] = Math.max(largest[i % components], Math.abs(value));
  });
  return largest;
}

/**
 * Compares one attribute of a packed triangle with its original, and returns how many of its numbers are
 * too far off. NaN is.
 */
function compareCorners(file, name, original, packed, corners) {
  const { components, values, largest } = original;
  worst[name] ??= { error: 0, file };
  let wrong = 0;
  if (DIRECTIONS.includes(name)) {
    const at = (list, i) => list.subarray(i * components, (i + 1) * components);
    for (const [from, to] of corners) {
      const error = turnBetween(at(values, from), at(packed.values, to));
      if (!(error <= MAX_TURN)) wrong++;
      if (!(error <= worst[name].error)) worst[name] = { error, file };
    }
    return wrong;
  }
  for (const [from, to] of corners)
    for (let k = 0; k < components; k++) {
      const value = values[from * components + k];
      const error = Math.abs(value - packed.values[to * components + k]);
      // The packer gives all positions of a mesh one exponent for each axis, anything else its own.
      const scale = name === 'POSITION' ? largest[k] : value;
      if (!(error <= allowedError(scale, ATTRIBUTE_BITS[name]))) wrong++;
      if (!(error <= worst[name].error)) worst[name] = { error, file };
    }
  return wrong;
}

/** The triangles of a mesh by the cell their centre is in. */
function gridOf(mesh) {
  const grid = new Map();
  for (let triangle = 0; triangle < mesh.triangles; triangle++) {
    const cell = mesh
      .centre(triangle)
      .map((v) => Math.round(v * CELLS_PER_UNIT))
      .join();
    if (!grid.has(cell)) grid.set(cell, []);
    grid.get(cell).push(triangle);
  }
  return grid;
}

/**
 * Compares a mesh with its original and returns its number of triangles. Packing reorders triangles and
 * vertices, so each packed triangle is first matched with its original.
 */
function comparePrimitive(file, originalGlb, packedGlb, originalPrimitive, packedPrimitive) {
  const names = Object.keys(originalPrimitive.attributes);
  const original = readMesh(originalGlb, originalPrimitive, names);
  const packed = readMesh(packedGlb, packedPrimitive, names);
  if (original.triangles !== packed.triangles) {
    problems.push(`${file}: ${packed.triangles} triangles instead of ${original.triangles}`);
    return original.triangles;
  }
  for (const attribute of original.attributes) attribute.largest = largestOf(attribute);

  const grid = gridOf(original);
  const step = Math.max(1, Math.floor(packed.triangles / SAMPLES));
  const wrong = Object.fromEntries(names.map((name) => [name, 0]));
  let missing = 0;
  for (let triangle = 0; triangle < packed.triangles; triangle += step) {
    const match = findOriginal(original, packed, triangle, grid);
    if (!match) {
      missing++;
      continue;
    }
    const corners = [0, 1, 2].map((c) => [
      original.indices[match.triangle * 3 + c],
      packed.indices[triangle * 3 + ((c + match.rotation) % 3)],
    ]);
    names.forEach((name, n) => {
      wrong[name] += compareCorners(file, name, original.attributes[n], packed.attributes[n], corners);
    });
  }
  if (missing) problems.push(`${file}: ${missing} triangles have no original`);
  for (const name of names)
    if (wrong[name]) problems.push(`${file}: ${wrong[name]} numbers of ${name} are too far off`);
  return original.triangles;
}

/** Compares a model with its original and returns its number of triangles. */
function compareModel(file) {
  const original = openGlb(join(originals, file));
  const packed = openGlb(join(packedRoot, file));
  let triangles = 0;
  original.gltf.meshes.forEach((mesh, m) =>
    mesh.primitives.forEach((primitive, p) => {
      triangles += comparePrimitive(file, original, packed, primitive, packed.gltf.meshes[m].primitives[p]);
    }),
  );
  return triangles;
}

/** One of the tables of a packed file, or null if it is not there. */
function unpackTable({ meta, bytes }, name) {
  const table = meta.packed?.[name];
  if (!table) return null;
  const { at, size, count, stride, filter = 'NONE' } = table;
  const data = new Uint8Array(count * stride);
  MeshoptDecoder.decodeGltfBuffer(data, count, stride, bytes.subarray(at, at + size), 'ATTRIBUTES', filter);
  return new Float32Array(data.buffer);
}

/** Compares the tables a .json file describes with their originals, and prints the largest error of each. */
function compareTables(file) {
  const read = (root) => ({
    meta: JSON.parse(readFileSync(join(root, file))),
    bytes: readFileSync(binOf(join(root, file))),
  });
  const original = read(originals);
  const packed = read(packedRoot);
  for (const [name, { shape, offset }] of Object.entries(original.meta.layout)) {
    const length = shape.reduce((product, size) => product * size, 1);
    if (!length) continue; // an empty table is not sent
    const values = new Float32Array(
      Uint8Array.from(original.bytes.subarray(offset, offset + length * 4)).buffer,
    );
    const unpacked = unpackTable(packed, name);
    if (unpacked?.length !== length) {
      problems.push(`${file}: "${name}" has ${unpacked?.length ?? 0} numbers instead of ${length}`);
      continue;
    }
    let largestError = 0;
    let wrong = 0;
    values.forEach((value, i) => {
      const error = Math.abs(value - unpacked[i]);
      // Whole numbers of this size fit into the bits kept: they pick a model or hold two values in one.
      const bits = Number.isInteger(value) ? 0 : TABLE_BITS[name];
      if (!(error <= allowedError(value, bits))) wrong++;
      if (!(error <= largestError)) largestError = error;
    });
    if (wrong) problems.push(`${file}: ${wrong} numbers of "${name}" are too far off`);
    console.log(`${file} ${name}: ${length} numbers, worst error ${largestError.toExponential(1)}`);
  }
}

/** Those of `files` for which every file in `needed(file)` is in the packed build; the others are problems. */
const present = (files, needed) =>
  files.filter((file) => {
    const lost = needed(file).filter((name) => !existsSync(join(packedRoot, name)));
    problems.push(...lost.map((name) => `${name} is missing`));
    return !lost.length;
  });

const files = listFiles(originals);
const inAssets = (file) => relative(originals, file);
const models = files.filter((file) => file.endsWith('.glb')).map(inAssets);
const tables = tablesAmong(files).map(inAssets);
present(tables, (file) => [file, binOf(file)]).forEach(compareTables);
const triangles = present(models, (file) => [file]).reduce((sum, file) => sum + compareModel(file), 0);

for (const [name, { error, file }] of Object.entries(worst))
  console.log(`${name.padEnd(11)} worst error ${error.toExponential(2)} in ${file}`);
console.log(`${models.length} models with ${triangles} triangles, ${tables.length} files of tables`);
for (const problem of problems) console.error(problem);
console.log(problems.length ? `${problems.length} problems` : 'all as the originals');
process.exitCode = problems.length ? 1 : 0;
