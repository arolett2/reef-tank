// Does a change alter the normal tank's graphics programs? Compares their text between two builds, on ports 5348 (old) and 5346 (new).
import { chromium } from '@playwright/test';
import { writeFileSync } from 'node:fs';
const b = await chromium.launch({
    args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist'],
  }),
  D = 'artifacts/';
const get = async (port) => {
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  p.on('pageerror', (e) => console.log(port, 'PAGE', e.message.slice(0, 300)));
  p.on('console', (m) => m.type() === 'error' && console.log(port, m.text().slice(0, 300)));
  await p.addInitScript(() => {
    window.code = [];
    const f = GPUDevice.prototype.createShaderModule;
    GPUDevice.prototype.createShaderModule = function (d) {
      window.code.push(d.code);
      return f.call(this, d);
    };
  });
  await p.goto(`http://127.0.0.1:${port}/`);
  await p.waitForFunction(() => window.__reef?.full && window.__reef.frames > 30, null, { timeout: 45000 });
  const c = await p.evaluate(() => window.code);
  await p.close();
  return c;
};
const [o, n] = [await get(5348), await get(5346)],
  tidy = (s) =>
    s
      .replace(
        /(node(Uniform|Var|Varying|Const|Buffer|Attribute)|NodeBuffer_|bufferAttribute|object|render|_)\d+\w*/g,
        '$1#',
      )
      .replace(/\s+/g, ' ');
const count = (a) => {
    const m = new Map();
    for (const x of a) m.set(x, (m.get(x) ?? 0) + 1);
    return m;
  },
  cmp = (a, c, name) => {
    const A = count(a),
      C = count(c),
      only = (X, Y) => [...X.keys()].filter((k) => !Y.has(k));
    const x = only(A, C),
      y = only(C, A);
    console.log(
      name,
      '| old',
      A.size,
      'new',
      C.size,
      'different programs | only in old',
      x.length,
      'only in new',
      y.length,
    );
    return [x, y];
  };
cmp(o, n, 'exact text');
const [x, y] = cmp(o.map(tidy), n.map(tidy), 'ignoring numbering');
writeFileSync(D + 'only-old.txt', x.join('\n=====\n'));
writeFileSync(D + 'only-new.txt', y.join('\n=====\n'));
await b.close();
