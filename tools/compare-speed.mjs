// Is a new build slower? Times two builds in alternating turns, so other work on the Mac hits both. The old one runs twice: that ratio shows the noise.
// Serve both first:  node tools/share.mjs 5348 <old folder>   node tools/share.mjs 5346 <new folder>
import { chromium } from '@playwright/test';
const b = await chromium.launch({
  args: [
    '--enable-unsafe-webgpu',
    '--use-angle=metal',
    '--ignore-gpu-blocklist',
    '--disable-frame-rate-limit',
    '--disable-gpu-vsync',
  ],
});
const S = [
    ['old', 5348, ''],
    ['new', 5346, ''],
    ['old again', 5348, ''],
  ],
  t0 = Date.now();
for (const s of S) {
  const p = (s.p = await b.newPage({ viewport: { width: 2560, height: 1440 } }));
  s.o = [];
  s.m = [];
  await p.goto(`http://127.0.0.1:${s[1]}/?cut=${s[2]}`);
  await p.waitForFunction(() => window.__reef?.full && window.__reef.frames > 5, null, { timeout: 40000 });
  await p.evaluate(() => {
    const R = window.__reef;
    R.pause(true);
    window.rt = new R.THREE.RenderTarget(innerWidth, innerHeight, { type: R.THREE.HalfFloatType });
    R.renderer.setRenderTarget(window.rt);
    R.setSpot(1, 0.3, 30);
  });
}
const med = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
while (Date.now() - t0 < 62000) {
  const k = S[0].m.length;
  for (let j = 0; j < 3; j++) {
    const s = S[(j + k) % 3];
    s.m.push(
      await s.p.evaluate(async () => {
        const R = window.__reef,
          q = R.renderer.backend.device.queue,
          o = [];
        for (let i = 0; i < 6; i++) {
          const a = performance.now();
          R.renderFrame(true);
          await q.onSubmittedWorkDone();
          if (i > 1) o.push(performance.now() - a);
        }
        return o.sort((x, y) => x - y)[1];
      }),
    );
  }
}
const [A, N, B] = S.map((s) => s.m),
  all = A.map((_, i) => i),
  calm = all.filter((i) => Math.abs(A[i] / B[i] - 1) < 0.06);
const rep = (n, ix) =>
  ix.length &&
  console.log(
    n.padEnd(12),
    'rounds',
    ix.length,
    '| old',
    med(ix.map((i) => (A[i] + B[i]) / 2)).toFixed(1),
    'ms | new / old',
    med(ix.map((i) => (2 * N[i]) / (A[i] + B[i]))).toFixed(3),
    '| old again / old',
    med(ix.map((i) => B[i] / A[i])).toFixed(3),
  );
rep('all', all);
rep('calm', calm);
rep(
  'calm + fast',
  calm.filter((i) => A[i] < 24),
);
for (const s of S)
  console.log(s[0], 'fastest tenth', [...s.m].sort((x, y) => x - y)[Math.floor(s.m.length / 10)].toFixed(1));
console.log('seconds', (Date.now() - t0) / 1000);
await b.close();
