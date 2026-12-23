// Serves the finished build (dist/) to this Mac only.
//   node tools/share.mjs [port]
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../dist', import.meta.url)), port = Number(process.argv[2] ?? 5345);
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.glb': 'model/gltf-binary', '.jpg': 'image/jpeg', '.png': 'image/png' };
createServer(async (q, r) => {
  try {
    if (q.method !== 'GET' && q.method !== 'HEAD') return r.writeHead(405).end();
    const path = decodeURIComponent(new URL(q.url, 'http://x').pathname), file = join(root, path.endsWith('/') ? `${path}index.html` : path);
    if (!file.startsWith(root + sep)) return r.writeHead(404).end();
    const s = await stat(file); if (!s.isFile()) return r.writeHead(404).end();
    const tag = `"${s.size.toString(36)}-${Math.trunc(s.mtimeMs).toString(36)}"`, head = { 'content-type': types[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-cache', etag: tag };
    if (q.headers['if-none-match'] === tag) return r.writeHead(304, head).end();
    r.writeHead(200, { ...head, 'content-length': s.size }); if (q.method === 'HEAD') return r.end();
    createReadStream(file).on('error', () => r.destroy()).pipe(r);
  } catch { if (!r.headersSent) r.writeHead(404); r.end(); }
}).listen(port, '127.0.0.1', () => console.log(`sharing ${root} on http://127.0.0.1:${port}`));
