// Reads tables of numbers (polyp positions, tentacle chains and the like) made by the asset
// scripts.
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { fetchFile } from './fetch-file';

/** Where a table lies in the .bin file, as written by the asset scripts: byte offset and dimensions. */
interface Table {
  offset: number;
  shape: number[];
}

/** The same in a file compressed by tools/pack.mjs: byte range, and the count and byte size of its items. */
interface PackedTable {
  at: number;
  size: number;
  count: number;
  stride: number;
  filter?: string;
}

/** What every .json file beside a .bin file says about it. */
interface Tables {
  layout: Record<string, Table>;
  /** Only in compressed files. It has no entry for an empty table. */
  packed?: Record<string, PackedTable>;
}

function unpack(buffer: ArrayBuffer, { at, size, count, stride, filter = 'NONE' }: PackedTable) {
  const bytes = new Uint8Array(count * stride);
  const source = new Uint8Array(buffer, at, size);
  MeshoptDecoder.decodeGltfBuffer(bytes, count, stride, source, 'ATTRIBUTES', filter);
  return new Float32Array(bytes.buffer);
}

/**
 * Loads a pair of files, <base>.json and <base>.bin. `Info` is what the .json file holds besides the
 * list of tables. `array(name)` gives one of the tables.
 */
export async function loadBlob<Info>(base: string) {
  const [meta, buffer] = await Promise.all([
    fetchFile(`${base}.json`).then((response) => response.json() as Promise<Info & Tables>),
    fetchFile(`${base}.bin`).then((response) => response.arrayBuffer()),
  ]);
  await MeshoptDecoder.ready;
  const array = (name: string) => {
    const table = meta.layout[name];
    if (!table) throw new Error(`${base}: no "${name}"`);
    if (meta.packed) {
      const packed = meta.packed[name];
      return packed ? unpack(buffer, packed) : new Float32Array(0);
    }
    const length = table.shape.reduce((product, size) => product * size, 1);
    return new Float32Array(buffer, table.offset, length);
  };
  return { meta, array };
}
