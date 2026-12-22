type Layout = Record<string, { offset: number; shape: number[] }>;
/** Loads a <name>.json + <name>.bin pair written by the asset scripts. */
export async function loadBlob<M extends { layout: Layout }>(base: string) {
  const get = async (u: string) => { const r = await fetch(u); if (!r.ok) throw new Error(`${u}: ${r.status}`); return r; };
  const [meta, buf] = await Promise.all([get(`${base}.json`).then((r) => r.json() as Promise<M>), get(`${base}.bin`).then((r) => r.arrayBuffer())]);
  const array = (name: string) => { const l = meta.layout[name]; if (!l) throw new Error(`${base}: no "${name}"`); return new Float32Array(buf, l.offset, l.shape.reduce((a, b) => a * b, 1)); };
  return { meta, array };
}
