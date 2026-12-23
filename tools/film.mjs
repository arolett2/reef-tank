// A strip of frames from the running tank, plus what the fish did meanwhile.
//   node tools/film.mjs --view wide|s0|s11@20 [--for 24] [--shots 12] [--feed 4] [--hour evening|moon] [--q "a=b"] [--out artifacts/film]
import { mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { homedir } from 'node:os';
import { chromium } from '@playwright/test';
const args = process.argv.slice(2),
  opt = (n, d) => {
    const i = args.indexOf(`--${n}`);
    return i >= 0 ? args[i + 1] : d;
  };
const out = opt('out', 'artifacts/film'),
  shots = +opt('shots', 12),
  secs = +opt('for', 24),
  feed = opt('feed', null),
  hour = opt('hour', null);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({
    args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist'],
  }),
  logs = [];
try {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 1 });
  await page.routeWebSocket(/.*/, () => {});
  page.on('pageerror', (e) => logs.push(e.message));
  page.on('console', (m) => m.type() === 'error' && logs.push(m.text()));
  await page.goto(`http://127.0.0.1:5340/?${opt('q', '')}`);
  await page.waitForFunction(() => window.__reef?.full && window.__reef.frames > 5, null, { timeout: 60000 });
  await page.evaluate(
    (n) => {
      const m = n.match(/^s(\d+)(?:@([\d.]+))?$/);
      m ? window.__reef.setSpot(+m[1], undefined, m[2] ? +m[2] : undefined) : window.__reef.setView(n);
    },
    opt('view', 'wide'),
  );
  await page.evaluate(() => {
    const R = window.__reef,
      F = R.fish.mind.fish,
      S = (window.__log = {
        n: 0,
        dt: [],
        per: F.map((f) => ({
          kind: f.kind,
          TL: +f.TL.toFixed(3),
          dist: 0,
          vmax: 0,
          turn: 0,
          inRock: 0,
          close: 9,
          box: [9, 9, 9, -9, -9, -9],
          states: {},
        })),
      });
    let last = performance.now(),
      was = null;
    const step = () => {
      const t = performance.now(),
        dt = (t - last) / 1000;
      last = t;
      S.dt.push(dt);
      S.n++;
      const now = F.map((f) => ({ p: [...f.p], yaw: f.yaw }));
      now.forEach((q, i) => {
        const o = S.per[i];
        o.states[F[i].state] = (o.states[F[i].state] ?? 0) + 1;
        for (let k = 0; k < 3; k++) {
          o.box[k] = Math.min(o.box[k], q.p[k]);
          o.box[k + 3] = Math.max(o.box[k + 3], q.p[k]);
        }
        for (const [x, y, z, r] of R.solids)
          o.inRock = Math.max(o.inRock, r - Math.hypot(q.p[0] - x, q.p[1] - y, q.p[2] - z));
        now.forEach((w, j) => {
          if (j !== i) o.close = Math.min(o.close, Math.hypot(...w.p.map((v, k) => v - q.p[k])) / o.TL);
        });
        if (was && dt > 0.004) {
          const d = Math.hypot(...q.p.map((v, k) => v - was[i].p[k]));
          o.dist += d;
          o.vmax = Math.max(o.vmax, d / dt / o.TL);
          let a = q.yaw - was[i].yaw;
          a = Math.atan2(Math.sin(a), Math.cos(a));
          o.turn = Math.max(o.turn, (Math.abs(a) / dt) * 57.3);
        }
      });
      was = now;
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
  if (hour) await page.getByRole('button', { name: new RegExp(hour, 'i') }).click();
  const t0 = Date.now();
  let fed = false;
  for (let i = 0; i < shots; i++) {
    const at = (i / (shots - 1)) * secs * 1000;
    if (feed !== null && !fed && at >= +feed * 1000) {
      fed = true;
      await page.evaluate(() => window.__reef.fish.feed(0, -0.2));
    }
    await page.waitForTimeout(Math.max(0, at - (Date.now() - t0)));
    await page.screenshot({ path: `${out}/f${String(i).padStart(2, '0')}.png` });
  }
  const s = await page.evaluate(() => {
    const S = window.__log;
    S.dt.sort((a, b) => a - b);
    return {
      frames: S.n,
      p50ms: +(S.dt[S.n >> 1] * 1000).toFixed(1),
      p99ms: +(S.dt[Math.floor(S.n * 0.99)] * 1000).toFixed(1),
      solids: window.__reef.solids.length,
      per: S.per,
    };
  });
  console.log(`frames ${s.frames} p50 ${s.p50ms} p99 ${s.p99ms} ms, rock+coral balls ${s.solids}`);
  for (const o of s.per)
    console.log(
      o.kind.padEnd(10),
      'TL',
      o.TL,
      'path m',
      o.dist.toFixed(2),
      'top speed TL/s',
      o.vmax.toFixed(1),
      'turn deg/s',
      o.turn.toFixed(0),
      'centre in rock mm',
      (o.inRock * 1000).toFixed(0),
      'nearest fish TL',
      o.close.toFixed(2),
      'box',
      o.box.map((v) => v.toFixed(2)).join(' '),
      JSON.stringify(o.states),
    );
  execFileSync(`ffmpeg`, [
    '-loglevel',
    'error',
    '-y',
    '-framerate',
    '1',
    '-i',
    `${out}/f%02d.png`,
    '-vf',
    `tile=3x${Math.ceil(shots / 3)}`,
    '-frames:v',
    '1',
    `${out}/strip.png`,
  ]);
} catch (e) {
  logs.push(String(e));
} finally {
  if (logs.length) console.log([...new Set(logs)].slice(0, 8).join('\n').slice(0, 1500));
  await browser.close();
}
process.exit(logs.length ? 1 : 0);
