// Reads tables of numbers (polyp positions, tentacle chains and the like) made by the asset
// scripts.
import type * as THREE from 'three/webgpu';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { later } from './detail';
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

/** Gives a table by its name. */
export type TableReader = (name: string) => Float32Array;

const readTables =
  (base: string, { layout, packed }: Tables, buffer: ArrayBuffer): TableReader =>
  (name) => {
    const table = layout[name];
    if (!table) throw new Error(`${base}: no "${name}"`);
    if (packed) return packed[name] ? unpack(buffer, packed[name]) : new Float32Array(0);
    const length = table.shape.reduce((product, size) => product * size, 1);
    return new Float32Array(buffer, table.offset, length);
  };

const fetchInfo = async <Info>(base: string): Promise<Info & Tables> =>
  (await fetchFile(`${base}.json`)).json();

async function fetchNumbers(base: string) {
  const [response] = await Promise.all([fetchFile(`${base}.bin`), MeshoptDecoder.ready]);
  return response.arrayBuffer();
}

/**
 * Loads a pair of files, <base>.json and <base>.bin. `Info` is what the .json file holds besides the
 * list of tables. `array(name)` gives one of the tables.
 */
export async function loadBlob<Info>(base: string) {
  const [meta, buffer] = await Promise.all([fetchInfo<Info>(base), fetchNumbers(base)]);
  return { meta, array: readTables(base, meta, buffer) };
}

/**
 * The same for tables that are only needed close up. The numbers in the .bin file are not fetched until
 * `tables` is called, and then they come later, the nearest of `places` first. `rowsIn(name)` tells at once
 * how many rows a table has.
 */
export async function loadBlobLater<Info>(base: string, places: readonly THREE.Vector3[]) {
  const meta = await fetchInfo<Info>(base);
  return {
    meta,
    rowsIn: (name: string) => meta.layout[name].shape[0],
    tables: () => later(`${base}.bin`, places, async () => readTables(base, meta, await fetchNumbers(base))),
  };
}
