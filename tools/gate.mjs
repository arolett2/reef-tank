// The plan's performance gate: a scripted wide -> lean in -> slide -> back move, with every simulation step running.
//   node tools/gate.mjs [--size 2560x1440] [--seconds 16] [--headed] [--q "off=ao"]
// Default: time from submit to GPU done for each frame of the move, drawn off-screen (headless hand-off is not a real display).
// --headed: opens a visible window and reports the intervals a person would see.
import { writeFileSync, mkdirSync } from 'node:fs';
import { chromium } from '@playwright/test';
const args = process.argv.slice(2),
  opt = (n, d) => {
    const i = args.indexOf(`--${n}`);
    return i >= 0 ? args[i + 1] : d;
  },
  headed = args.includes('--headed');
const [width, height] = opt('size', '2560x1440').split('x').map(Number),
  seconds = Number(opt('seconds', '16'));
const browser = await chromium.launch({
  headless: !headed,
  args: [
    '--enable-unsafe-webgpu',
    '--use-angle=metal',
    '--ignore-gpu-blocklist',
    `--window-size=${width},${height + 90}`,
    ...(headed ? [] : ['--disable-frame-rate-limit', '--disable-gpu-vsync']),
  ],
});
const logs = [];
let bad = false;
try {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  await page.routeWebSocket(/.*/, () => {}); // swallow live reloads: someone may be editing while we measure
  page.on('console', (m) => m.type() === 'error' && logs.push(m.text()));
  page.on('pageerror', (e) => logs.push(e.message));
  await page.goto(`http://127.0.0.1:${opt('port', '5340')}/?${opt('q', '')}`);
  await page.waitForFunction(() => window.__reef?.full && window.__reef.frames > 5, null, { timeout: 90000 });
  await page.waitForTimeout(1500);
  const r = await page.evaluate(
    async ({ seconds, headed }) => {
      const R = window.__reef,
        { THREE, renderer, lean, renderFrame, pause } = R,
        q = renderer.backend.device.queue,
        out = [],
        spots = lean.spots.slice(0, 3);
      const keys = [
        [0, () => lean.home()],
        [0.12, () => lean.focus(spots[0])],
        [0.4, () => lean.focus(spots[1 % spots.length])],
        [0.66, () => lean.focus(spots[2 % spots.length])],
        [0.88, () => lean.home()],
      ];
      let k = 0;
      const act = (t) => {
        while (k < keys.length && t >= keys[k][0]) keys[k++][1]();
      };
      if (headed) {
        let last = performance.now();
        const t0 = last;
        await new Promise((done) => {
          const f = (n) => {
            out.push({ t: (n - t0) / 1000 / seconds, ms: n - last });
            last = n;
            act((n - t0) / 1000 / seconds);
            n - t0 < seconds * 1000 ? requestAnimationFrame(f) : done();
          };
          requestAnimationFrame(f);
        });
        out.splice(0, 3);
      } else {
        const rt = new THREE.RenderTarget(innerWidth, innerHeight, { type: THREE.HalfFloatType });
        pause(true);
        renderer.setRenderTarget(rt);
        // One simulation step per frame at a true 60 Hz clock, so animation costs what it costs in use.
        const t0 = performance.now();
        let due = t0;
        const N = seconds * 60;
        for (let i = 0; i < N; i++) {
          act(i / N);
          const a = performance.now();
          renderFrame(true);
          const cpu = performance.now() - a;
          await q.onSubmittedWorkDone();
          out.push({ t: i / N, ms: performance.now() - a, cpu });
          due += 1000 / 60;
          const w = due - performance.now();
          if (w > 1) await new Promise((r) => setTimeout(r, w - 1));
          else if (w < -200) due = performance.now();
        }
        renderer.setRenderTarget(null);
        rt.dispose();
        pause(false);
      }
      const st = (a) => {
        a = [...a].sort((x, y) => x - y);
        const at = (p) => +a[Math.min(a.length - 1, Math.ceil(p * a.length) - 1)].toFixed(2);
        return { n: a.length, p50: at(0.5), p95: at(0.95), p99: at(0.99), max: at(1) };
      };
      const part = (a, b) => st(out.filter((o) => o.t >= a && o.t < b).map((o) => o.ms));
      return {
        all: st(out.map((o) => o.ms)),
        cpu: headed ? undefined : st(out.map((o) => o.cpu)),
        wide: part(0, 0.12),
        first: part(0.2, 0.4),
        second: part(0.48, 0.66),
        third: part(0.74, 0.88),
        spikes: out
          .filter((o) => o.ms > 40)
          .slice(0, 12)
          .map((o) => `${o.t.toFixed(3)}: ${o.ms.toFixed(0)} ms (cpu ${(o.cpu ?? 0).toFixed(0)})`),
        triangles: renderer.info.render.triangles,
        calls: renderer.info.render.drawCalls,
      };
    },
    { seconds, headed },
  );
  const res = { mode: headed ? 'visible window' : 'submit to GPU done', width, height, seconds, ...r };
  console.log(JSON.stringify(res, null, 1));
  mkdirSync('artifacts/gate', { recursive: true });
  writeFileSync(`artifacts/gate/${headed ? 'window' : 'gpu'}.json`, JSON.stringify(res, null, 1));
} catch (e) {
  bad = true;
  console.error(String(e));
} finally {
  if (logs.length) console.log([...new Set(logs)].slice(0, 6).join('\n').slice(0, 1500));
  await browser.close();
}
process.exit(bad || logs.length ? 1 : 0);
