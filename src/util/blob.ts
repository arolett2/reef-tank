// Reads tables of numbers (polyp positions, tentacle chains and the like) made by the asset
// scripts.
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

/**
 * Where each table lies in the file, as written by the asset scripts: byte offset and dimensions.
 */
type Layout = Record<string, { offset: number; shape: number[] }>;
/**
 * The same for a file compressed by tools/pack.mjs: byte range, and the count and byte size of its
 * items.
 */
type Packed = Record<string, { at: number; size: number; count: number; stride: number; filter?: string }>;

const fetchOk = async (url: string) => {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  return response;
};

/**
 * Loads a <name>.json + <name>.bin pair written by the asset scripts. `array(name)` gives one of
 * its tables.
 */
export async function loadBlob<M extends { layout: Layout; packed?: Packed }>(base: string) {
  const [meta, buffer] = await Promise.all([
    fetchOk(`${base}.json`).then((response) => response.json() as Promise<M>),
    fetchOk(`${base}.bin`).then((response) => response.arrayBuffer()),
  ]);
  await MeshoptDecoder.ready;
  const array = (name: string) => {
    const plain = meta.layout[name];
    const packed = meta.packed?.[name];
    if (!plain) throw new Error(`${base}: no "${name}"`);
    if (packed) {
      const bytes = new Uint8Array(packed.count * packed.stride);
      MeshoptDecoder.decodeGltfBuffer(
        bytes,
        packed.count,
        packed.stride,
        new Uint8Array(buffer, packed.at, packed.size),
        'ATTRIBUTES',
        packed.filter ?? 'NONE',
      );
      return new Float32Array(bytes.buffer);
    }
    // In a packed file, a table without an entry is an empty one.
    if (meta.packed) return new Float32Array(0);
    return new Float32Array(
      buffer,
      plain.offset,
      plain.shape.reduce((a, b) => a * b, 1),
    );
  };
  return { meta, array };
}
