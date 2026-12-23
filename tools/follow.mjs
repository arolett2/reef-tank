// Follow a fish the way a visitor does (the app's own focus), and film the torch in live motion.
//   node tools/follow.mjs [--spot 11] [--for 12] [--shots 6] [--size 1280x720] [--out artifacts/follow]
import { mkdirSync } from 'node:fs';
import { chromium } from '@playwright/test';
const args = process.argv.slice(2),
  opt = (n, d) => {
    const i = args.indexOf(`--${n}`);
    return i >= 0 ? args[i + 1] : d;
  };
const spot = +opt('spot', 11),
  secs = +opt('for', 12),
  shots = +opt('shots', 6),
  out = opt('out', 'artifacts/follow'),
  [width, height] = opt('size', '1280x720').split('x').map(Number);
mkdirSync(out, { recursive: true });
const b = await chromium.launch({
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist'],
});
let bad = 0;
try {
  const p = await b.newPage({ viewport: { width, height } });
  await p.routeWebSocket(/.*/, () => {});
  p.on('pageerror', (e) => {
    bad++;
    console.log(e.message);
  });
  await p.goto('http://127.0.0.1:5340/');
  await p.waitForSelector('#ui', { timeout: 90000 });
  await p.evaluate((i) => window.__reef.lean.focus(window.__reef.lean.spots[i]), spot);
  await p.waitForTimeout(2500);
  for (let i = 0; i < shots; i++) {
    await p.waitForTimeout((secs * 1000) / shots);
    await p.screenshot({ path: `${out}/f${i}.png` });
    console.log(
      await p.evaluate((i) => {
        const R = window.__reef,
          s = R.lean.spots[i],
          at = (s.moving ? s.moving() : s.at).clone(),
          eye = R.lean.eye;
        return `fish ${at.toArray().map((v) => v.toFixed(2))} aim off ${R.lean.target.distanceTo(at).toFixed(3)} m, eye ${eye.toArray().map((v) => v.toFixed(2))}, following ${!!R.lean.following}, frames ${R.frames}`;
      }, spot),
    );
  }
} finally {
  await b.close();
}
process.exit(bad ? 1 : 0);
