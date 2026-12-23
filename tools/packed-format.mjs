// What pack.mjs and pack-check.mjs both have to know: how a GLB file is laid out, which files hold
// tables, and which numbers may lose some accuracy.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

/** glTF's names for the number of components in an element. */
export const COMPONENTS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };

/** Bits kept of each float attribute of a model. Attributes not listed are kept exactly. */
export const ATTRIBUTE_BITS = { POSITION: 17, TEXCOORD_0: 17, NORMAL: 12, TANGENT: 12 };
/** The same for the tables: only where the cups stand is rounded. */
export const TABLE_BITS = { cups: 17 };

/** Bytes before a GLB's JSON: the file's header and the chunk's, and before its binary part. */
const JSON_START = 20;
const CHUNK_HEADER = 8;

/** The JSON of a GLB file, and its binary part. */
export function readGlb(file) {
  const bytes = readFileSync(file);
  const jsonEnd = JSON_START + bytes.readUInt32LE(12);
  return {
    gltf: JSON.parse(bytes.subarray(JSON_START, jsonEnd)),
    bin: bytes.subarray(jsonEnd + CHUNK_HEADER),
  };
}

/** Every file in a folder and the folders inside it. */
export const listFiles = (folder) =>
  readdirSync(folder, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? listFiles(join(folder, entry.name)) : [join(folder, entry.name)],
  );

/** The .bin file that holds the numbers of the tables a .json file describes. */
export const binOf = (jsonFile) => jsonFile.replace(/json$/, 'bin');

/** Those of `files` that describe tables: every .json file with a .bin file beside it. */
export const tablesAmong = (files) =>
  files.filter((file) => file.endsWith('.json') && existsSync(binOf(file)));
