// Tables of numbers, as the asset scripts write them and as tools/pack.mjs compresses them.
import { MeshoptEncoder } from 'meshoptimizer';
import * as THREE from 'three/webgpu';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { loadBlob, loadBlobLater } from '../src/util/blob';
import { bringDetail } from '../src/util/detail';

const ROWS = new Float32Array([1, 2, 3, 4, 5, 6, 7, 8]);

/** Serves one pair of files as assets/thing.json and assets/thing.bin. */
function serve(info: object, bytes: Uint8Array<ArrayBuffer>) {
  const files: Record<string, () => Response> = {
    'assets/thing.json': () => Response.json(info),
    'assets/thing.bin': () => new Response(bytes),
  };
  vi.stubGlobal('fetch', async (url: string) => files[url]?.() ?? new Response(null, { status: 404 }));
}
beforeEach(() => {
  vi.stubGlobal('requestAnimationFrame', (call: () => void) => setTimeout(call));
});
afterEach(() => {
  vi.unstubAllGlobals();
});

test('a plain table is read from its place in the file', async () => {
  serve(
    { size: 5, layout: { first: { offset: 0, shape: [1, 2] }, second: { offset: 8, shape: [3, 2] } } },
    new Uint8Array(ROWS.buffer),
  );
  const { meta, array } = await loadBlob<{ size: number }>('assets/thing');
  expect(meta.size).toBe(5);
  expect([...array('first')]).toEqual([1, 2]);
  expect([...array('second')]).toEqual([3, 4, 5, 6, 7, 8]);
});

test('a packed table is unpacked, and an empty one has no entry', async () => {
  await MeshoptEncoder.ready;
  const packed = MeshoptEncoder.encodeGltfBuffer(new Uint8Array(ROWS.buffer), 2, 16, 'ATTRIBUTES');
  const inFile = new Uint8Array(4 + packed.length); // four bytes of something else come first
  inFile.set(packed, 4);
  serve(
    {
      layout: { rows: { offset: 0, shape: [2, 4] }, none: { offset: 32, shape: [0, 4] } },
      packed: { rows: { at: 4, size: packed.length, count: 2, stride: 16 } },
    },
    inFile,
  );
  const { array } = await loadBlob('assets/thing');
  expect([...array('rows')]).toEqual([...ROWS]);
  expect(array('none')).toHaveLength(0);
});

test('an empty table in a plain file is empty too', async () => {
  serve({ layout: { none: { offset: 0, shape: [0, 8] } } }, new Uint8Array(0));
  const { array } = await loadBlob('assets/thing');
  expect(array('none')).toHaveLength(0);
});

test('a table or file that is not there is named', async () => {
  serve({ layout: {} }, new Uint8Array(0));
  const { array } = await loadBlob('assets/thing');
  expect(() => array('polyps')).toThrow('assets/thing: no "polyps"');
  await expect(loadBlob('assets/other')).rejects.toThrow('assets/other');
});

test('tables for later say how long they are at once, and fetch their numbers only when asked', async () => {
  serve({ layout: { rows: { offset: 0, shape: [2, 4] } } }, new Uint8Array(ROWS.buffer));
  const asked = vi.fn(fetch);
  vi.stubGlobal('fetch', asked);
  const { rowsIn, tables } = await loadBlobLater('assets/thing', []);
  expect(rowsIn('rows')).toBe(2);
  const use = vi.fn();
  tables().whenHere((table) => use([...table('rows')]));
  expect(asked).toHaveBeenCalledTimes(1);
  expect(await bringDetail(new THREE.Vector3(), Promise.resolve())).toEqual([]);
  expect(use).toHaveBeenCalledWith([...ROWS]);
});
