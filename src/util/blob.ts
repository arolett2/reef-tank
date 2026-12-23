import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
type Layout = Record<string, { offset: number; shape: number[] }>;
type Packed = Record<string, { at: number; size: number; count: number; stride: number; filter?: string }>;
/** Loads a <name>.json + <name>.bin pair written by the asset scripts. */
export async function loadBlob<M extends { layout: Layout; packed?: Packed }>(base: string) {
  const get = async (u: string) => {
    const r = await fetch(u);
    if (!r.ok) throw new Error(`${u}: ${r.status}`);
    return r;
  };
  const [meta, buf] = await Promise.all([
    get(`${base}.json`).then((r) => r.json() as Promise<M>),
    get(`${base}.bin`).then((r) => r.arrayBuffer()),
  ]);
  await MeshoptDecoder.ready;
  const array = (name: string) => {
    const l = meta.layout[name],
      k = meta.packed?.[name];
    if (!l) throw new Error(`${base}: no "${name}"`);
    if (k) {
      const out = new Uint8Array(k.count * k.stride);
      MeshoptDecoder.decodeGltfBuffer(
        out,
        k.count,
        k.stride,
        new Uint8Array(buf, k.at, k.size),
        'ATTRIBUTES',
        k.filter ?? 'NONE',
      );
      return new Float32Array(out.buffer);
    } // made by tools/pack.mjs
    if (meta.packed) return new Float32Array(0);
    return new Float32Array(
      buf,
      l.offset,
      l.shape.reduce((a, b) => a * b, 1),
    );
  };
  return { meta, array };
}
