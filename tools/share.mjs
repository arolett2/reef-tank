// Serves the finished build (dist/) to this computer only. To open it on other devices, put a proxy
// of your own in front, such as `tailscale serve`.
//   node tools/share.mjs [port, default 5345, or 0 for any free one] [folder in the repo, default dist]
import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';
import { pipeline } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { brotliCompressSync, constants } from 'node:zlib';

const port = Number(process.argv[2] ?? 5345);
const repo = fileURLToPath(new URL('..', import.meta.url));
// resolve() also takes off a slash at the end of the folder's name
const root = resolve(repo, process.argv[3] ?? 'dist');

const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.txt': 'text/plain; charset=utf-8',
  '.glb': 'model/gltf-binary',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.avif': 'image/avif',
};

const compressed = new Map(); // text only: models and pictures are packed already

/** The file, compressed with Brotli. Kept until the file changes. */
async function brotli(file, etag) {
  const known = compressed.get(file);
  if (known?.etag === etag) return known.data;
  const data = brotliCompressSync(await readFile(file), {
    params: { [constants.BROTLI_PARAM_QUALITY]: 9 },
  });
  compressed.set(file, { etag, data });
  return data;
}

async function answer(request, response) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return response.writeHead(405).end();
  const path = decodeURIComponent(new URL(request.url, 'http://x').pathname);
  const file = join(root, path.endsWith('/') ? `${path}index.html` : path);
  if (!file.startsWith(root + sep)) return response.writeHead(404).end();
  const info = await stat(file);
  if (!info.isFile()) return response.writeHead(404).end();

  const etag = `"${info.size.toString(36)}-${Math.trunc(info.mtimeMs).toString(36)}"`;
  const headers = {
    'content-type': CONTENT_TYPES[extname(file)] ?? 'application/octet-stream',
    'cache-control': 'no-cache',
    etag,
  };
  if (request.headers['if-none-match'] === etag) return response.writeHead(304, headers).end();

  const headOnly = request.method === 'HEAD';
  if (/\.(html|css|js|json|txt)$/.test(file) && /\bbr\b/.test(request.headers['accept-encoding'] ?? '')) {
    const data = await brotli(file, etag);
    response.writeHead(200, {
      ...headers,
      'content-encoding': 'br',
      vary: 'accept-encoding',
      'content-length': data.length,
    });
    return response.end(headOnly ? undefined : data);
  }
  response.writeHead(200, { ...headers, 'content-length': info.size });
  if (headOnly) return response.end();
  // pipeline() also closes the file when the visitor leaves halfway
  pipeline(createReadStream(file), response, () => {});
}

const server = createServer(async (request, response) => {
  try {
    await answer(request, response);
  } catch {
    // no such file, or a path that cannot be decoded
    if (!response.headersSent) response.writeHead(404);
    response.end();
  }
});
server.listen(port, '127.0.0.1', () => {
  console.log(`sharing ${root} on http://127.0.0.1:${server.address().port}`);
});
