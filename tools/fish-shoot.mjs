// Strips, stills and plots from fish.html, stepped in tank time so spacing is exact.
//   node tools/fish-shoot.mjs --out DIR [--run wide|close|plot|feed|night] [--fish 0] [--reach 0.13] [--n 8] [--gap 0.25] [--skip 5] [--size 1600x900] [--q "a=b"] [--seconds 60] [--until state] [--startle i] [--above 1]
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
const args = process.argv.slice(2),
  opt = (n, d) => {
    const i = args.indexOf(`--${n}`);
    return i >= 0 ? args[i + 1] : d;
  };
const [width, height] = opt('size', '1600x900').split('x').map(Number),
  out = opt('out', 'artifacts/fish'),
  run = opt('run', 'wide'),
  n = +opt('n', '8'),
  gap = +opt('gap', '0.25'),
  skip = +opt('skip', '5'),
  fish = +opt('fish', '0'),
  tag = opt('tag', run + (run === 'close' ? fish : ''));
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({
    args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist'],
  }),
  logs = [];
let bad = false;
try {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  page.on(
    'console',
    (m) => ['error', 'warning'].includes(m.type()) && logs.push(`[${m.type()}] ${m.text()}`),
  );
  page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
  await page.goto(`http://127.0.0.1:5340/fish.html?still=1&${opt('q', '')}`);
  await page.waitForFunction(() => window.__fish, null, { timeout: 90000 });
  if (run === 'plot') {
    await page.evaluate((s) => {
      for (let i = 0; i < s * 60; i++) window.__fish.frame(1 / 60, false);
    }, +opt('seconds', '60'));
    const only = opt('only', '');
    writeFileSync(
      `${out}/${tag}.png`,
      Buffer.from(
        (
          await page.evaluate(
            ([s, o]) => window.__fish.plot(s, o),
            [+opt('seconds', '60'), only ? only.split(',').map(Number) : undefined],
          )
        ).split(',')[1],
        'base64',
      ),
    );
  } else {
    const go = (s, draw) =>
      page.evaluate(
        async ([s, draw]) => {
          const F = window.__fish,
            k = Math.round(s * 60);
          for (let i = 0; i < k; i++) {
            F.frame(1 / 60, draw || i >= k - 12);
            if (i % 6 === 5) await new Promise((r) => requestAnimationFrame(r));
          }
        },
        [s, draw],
      );
    if (run === 'close')
      await page.evaluate(([i, r]) => window.__fish.setClose(i, r), [fish, +opt('reach', '0.13')]);
    const want = opt('until', '');
    if (want)
      await page.evaluate(
        ([i, w]) => {
          const F = window.__fish;
          for (let k = 0; k < 20000 && F.fish.mind.fish[i].state !== w; k++) F.frame(1 / 60, false);
        },
        [fish, want],
      );
    await go(skip, false);
    if (run === 'feed') await page.evaluate(() => window.__fish.fish.feed(0.2, -0.2));
    if (opt('startle', ''))
      await page.evaluate(
        (i) => window.__fish.fish.startle(window.__fish.fish.spots[i].moving()),
        +opt('startle', '3'),
      );
    // --above 1: show the fish from above by rolling it on its side in place, to judge bend and wave
    if (opt('above', ''))
      await page.evaluate((i) => {
        const m = window.__fish.fish.mind,
          was = m.pose.bind(m);
        m.pose = (k, P) => {
          was(k, P);
          if (k === i)
            Object.assign(P, { x: 0, y: 0.3, z: -0.12, yaw: P.yaw * 0, pitch: 0, roll: Math.PI / 2 });
          else P.y = -5;
          return P;
        };
      }, fish);
    const shots = [];
    for (let i = 0; i < n; i++) {
      await go(gap, true);
      await page.evaluate(() => document.querySelectorAll('vite-error-overlay').forEach((e) => e.remove()));
      const b = await page.screenshot();
      shots.push(b.toString('base64'));
      if (opt('full', '') || n === 1) writeFileSync(`${out}/${tag}-${i}.png`, b);
    }
    if (n > 1) {
      const cols = +opt('cols', '4'),
        w = +opt('cell', '480');
      writeFileSync(
        `${out}/${tag}.png`,
        Buffer.from(
          (
            await page.evaluate(
              async ([shots, cols, w, h]) => {
                const c = document.createElement('canvas');
                c.width = cols * w;
                c.height = Math.ceil(shots.length / cols) * h;
                const g = c.getContext('2d');
                for (let i = 0; i < shots.length; i++) {
                  const im = new Image();
                  im.src = 'data:image/png;base64,' + shots[i];
                  await im.decode();
                  g.drawImage(im, (i % cols) * w, Math.floor(i / cols) * h, w, h);
                }
                return c.toDataURL('image/png');
              },
              [shots, cols, w, Math.round((w * height) / width)],
            )
          ).split(',')[1],
          'base64',
        ),
      );
    }
  }
  console.log(
    JSON.stringify(
      await page.evaluate(() => ({
        standIns: window.__fish.fish.standIns,
        triangles: window.__fish.fish.triangles,
        states: window.__fish.fish.mind.fish.map((f) => f.state),
      })),
    ),
  );
} catch (e) {
  bad = true;
  console.error(String(e));
} finally {
  if (logs.length) console.log([...new Set(logs)].slice(0, 12).join('\n').slice(0, 5000));
  await browser.close();
}
process.exit(bad || logs.some((l) => /^\[(pageerror|error)/.test(l)) ? 1 : 0);
