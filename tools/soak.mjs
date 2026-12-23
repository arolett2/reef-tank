// Leaves the tank running with a visitor who feeds, changes the light and leans in and out, and watches for leaks, errors, stalls and lost fish.
//   node tools/soak.mjs [--minutes 20] [--size 1280x720]
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
const args = process.argv.slice(2),
  opt = (n, d) => {
    const i = args.indexOf(`--${n}`);
    return i >= 0 ? args[i + 1] : d;
  },
  minutes = Number(opt('minutes', '20')),
  [width, height] = opt('size', '1280x720').split('x').map(Number);
const b = await chromium.launch({
    args: [
      '--enable-unsafe-webgpu',
      '--use-angle=metal',
      '--ignore-gpu-blocklist',
      '--js-flags=--expose-gc',
      '--enable-precise-memory-info',
    ],
  }),
  logs = [],
  rows = [],
  bad = [];
try {
  const p = await b.newPage({ viewport: { width, height } });
  await p.routeWebSocket(/.*/, () => {});
  p.on('pageerror', (e) => logs.push(e.message));
  p.on('console', (m) => m.type() === 'error' && logs.push(m.text()));
  const t0 = Date.now();
  await p.goto('http://127.0.0.1:5340/');
  await p.waitForSelector('#ui', { timeout: 120000 });
  const load = (Date.now() - t0) / 1000;
  await p.evaluate(() => {
    const R = window.__reef;
    R.lost = false;
    R.renderer.backend.device.lost.then((i) => {
      R.lost = i.message || 'lost';
    });
  });
  const wake = async () => {
      await p.mouse.move(600, 300);
      await p.mouse.move(640, 330);
      await p.waitForTimeout(900);
    },
    acts = [
      'Feed',
      'Next',
      'Evening blue',
      'Next',
      'Step back',
      'Moonlight',
      'Next',
      'Feed',
      'Day',
      'Step back',
    ];
  let frames = await p.evaluate(() => window.__reef.frames),
    at = Date.now();
  for (let i = 0; i < minutes * 2; i++) {
    await wake();
    const label = acts[i % acts.length],
      e = p.locator('#ui button', { hasText: label });
    if (await e.isVisible()) await e.click();
    await p.waitForTimeout(Math.max(30000 - (Date.now() - at), 1000));
    const s = await p.evaluate(() => {
      globalThis.gc?.();
      const R = window.__reef,
        f = R.fish.mind.fish,
        out = f.filter((q) => {
          const [x, y, z] = q.p;
          return !(Math.abs(x) < 0.6 && y > 0.03 && y < 0.56 && z < 0 && z > -0.5);
        }).length;
      return {
        frames: R.frames,
        heapMB: +(performance.memory.usedJSHeapSize / 1e6).toFixed(1),
        textures: R.renderer.info.memory.textures,
        geometries: R.renderer.info.memory.geometries,
        out,
        lost: R.lost,
      };
    });
    const now = Date.now();
    rows.push({
      min: +((now - t0) / 60000).toFixed(1),
      did: label,
      fps: +(((s.frames - frames) / (now - at)) * 1000).toFixed(1),
      ...s,
    });
    frames = s.frames;
    at = now;
    console.log(JSON.stringify(rows.at(-1)));
    if (s.out) bad.push(`${s.out} fish outside the tank`);
    if (s.lost) {
      bad.push(`GPU lost: ${s.lost}`);
      break;
    }
  }
  const settled = rows.slice(Math.min(10, rows.length >> 1)),
    a = settled[0],
    z = settled.at(-1);
  if (z.heapMB > a.heapMB * 1.3 + 20) bad.push(`heap grew ${a.heapMB} -> ${z.heapMB} MB`);
  if (z.textures > a.textures + 5) bad.push(`textures grew ${a.textures} -> ${z.textures}`);
  console.log('load s', load);
  mkdirSync('artifacts/gate', { recursive: true });
  writeFileSync('artifacts/gate/soak.json', JSON.stringify({ load, rows, bad, logs }, null, 1));
} catch (e) {
  bad.push(String(e).slice(0, 500));
} finally {
  await b.close();
}
console.log(
  bad.length || logs.length ? `FAIL ${[...bad, ...new Set(logs)].join(' | ').slice(0, 1500)}` : 'PASS',
);
process.exit(bad.length || logs.length ? 1 : 0);
