// Stills and frame times from the running app, in real Chromium on Metal WebGPU.
//   node tools/shoot.mjs [--views wide,corner,s3,s3@14 (spot 3, lens 14 degrees),side11@14 (fish spot 11, once it swims side-on in the clear),eye:x_y_z:tx_ty_tz:fov] [--size 2560x1440] [--out artifacts/shots] [--bench 8] [--q "a=b"] [--port 5340] [--lead 8]
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
const args = process.argv.slice(2);
const opt = (n, d) => {
  const i = args.indexOf(`--${n}`);
  return i >= 0 ? args[i + 1] : d;
};
const [width, height] = opt('size', '1600x900').split('x').map(Number);
const out = opt('out', 'artifacts/shots');
mkdirSync(out, { recursive: true });
const bench = Number(opt('bench', '0'));
const browser = await chromium.launch({
  args: [
    '--enable-unsafe-webgpu',
    '--use-angle=metal',
    '--ignore-gpu-blocklist',
    ...(bench ? ['--disable-frame-rate-limit', '--disable-gpu-vsync'] : []),
  ],
});
const logs = [];
let failed = false;
try {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  await page.routeWebSocket(/.*/, () => {}); // swallow live reloads: someone may be editing while we measure
  page.on(
    'console',
    (m) => ['error', 'warning'].includes(m.type()) && logs.push(`[${m.type()}] ${m.text()}`),
  );
  page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
  await page.goto(`http://127.0.0.1:${opt('port', '5340')}/?${opt('q', '')}`);
  await page.waitForFunction(() => window.__reef?.full && window.__reef.frames > 5, null, { timeout: 45000 });
  await page.evaluate(
    (n) => {
      for (let i = 0; i < n; i++) window.__reef.fish.mind.step();
    },
    Math.round(Number(opt('lead', '0')) * 60),
  ); // --lead 8: let the fish swim 8 s first
  await page.waitForTimeout(150);
  await page.evaluate(() => {
    const R = window.__reef,
      t = Number(new URLSearchParams(location.search).get('t') ?? NaN);
    if (R.torch && Number.isFinite(t)) R.torch.warm(R.renderer, t);
  }); // frozen time: let the tentacles make room for the fish where they are now
  for (const v of opt('views', 'wide').split(',')) {
    await page.evaluate((n) => {
      const e = n.split(':');
      if (e[0] === 'eye') {
        const R = window.__reef,
          V = (t) => t.split('_').map(Number);
        R.setView('wide');
        R.lean.jump(V(e[1]), V(e[2]), +e[3]);
        return;
      }
      const f = n.match(/^side(\d+)(?:@([\d.]+))?$/);
      if (f) {
        // let the fish swim on until this one is side-on, in the front half and clear of the rocks
        const R = window.__reef,
          M = R.fish.mind,
          i = +f[1] - 9,
          P = {};
        let k = 0;
        for (; k < 60000; k++) {
          M.step();
          if (k < 120) continue;
          M.pose(i, P);
          if (Math.abs(Math.cos(P.yaw)) < 0.96 || Math.abs(P.pitch) > 0.2 || P.z < -0.33) continue;
          const clear = R.solids.every(([x, y, z, r]) => {
            const t = Math.min(Math.max((z - P.z) / (0.3 - P.z), 0), 1);
            return Math.hypot(x - P.x, y - P.y, t > 0 && t < 1 ? 0 : z - P.z) > r + 0.05;
          });
          if (clear) break;
        }
        console.warn(k < 60000 ? `side${f[1]}: after ${k} steps` : `side${f[1]}: never clear`);
        R.setSpot(+f[1], undefined, f[2] ? +f[2] : undefined);
        return;
      }
      const m = n.match(/^s(\d+)(?:@([\d.]+))?$/);
      m ? window.__reef.setSpot(+m[1], undefined, m[2] ? +m[2] : undefined) : window.__reef.setView(n);
    }, v);
    await page.waitForTimeout(Number(opt('settle', '0.6')) * 1000);
    await page.screenshot({ path: `${out}/${v.replaceAll(':', '+')}.png` });
    if (bench) {
      // Times finished GPU frames in an off-screen target of the same size. Timing the canvas itself in headless
      // Chromium measures its frame hand-off (~96 ms at 1440p for a 0.4 ms scene), not the rendering.
      const r = await page.evaluate(async (s) => {
        const { THREE, renderer, renderFrame, pause } = window.__reef,
          q = renderer.backend.device.queue,
          dt = [];
        const rt = new THREE.RenderTarget(innerWidth, innerHeight, { type: THREE.HalfFloatType });
        pause(true);
        renderer.setRenderTarget(rt);
        const warm = performance.now() + 1000;
        while (performance.now() < warm) {
          renderFrame(true);
          await q.onSubmittedWorkDone();
        }
        const end = performance.now() + s * 1000;
        let last = performance.now();
        while (performance.now() < end) {
          renderFrame(true);
          await q.onSubmittedWorkDone();
          const n = performance.now();
          dt.push(n - last);
          last = n;
        }
        renderer.setRenderTarget(null);
        rt.dispose();
        pause(false);
        dt.sort((a, b) => a - b);
        const at = (p) => +dt[Math.min(dt.length - 1, Math.ceil(p * dt.length) - 1)].toFixed(2);
        return {
          frames: dt.length,
          meanFps: +((1000 * dt.length) / dt.reduce((a, b) => a + b, 0)).toFixed(1),
          p50: at(0.5),
          p95: at(0.95),
          max: at(1),
        };
      }, bench);
      console.log(v, `${width}x${height}`, JSON.stringify(r));
      writeFileSync(`${out}/${v}.bench.json`, JSON.stringify({ view: v, width, height, ...r }));
    }
  }
} catch (e) {
  failed = true;
  console.error(String(e));
} finally {
  if (logs.length)
    console.log(`--- ${logs.length} console messages\n${[...new Set(logs)].slice(0, 20).join('\n')}`);
  await browser.close();
}
process.exit(failed || logs.some((l) => l.startsWith('[pageerror]') || l.startsWith('[error]')) ? 1 : 0);
