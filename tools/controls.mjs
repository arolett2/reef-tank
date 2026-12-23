// Uses the tank as a visitor would (real mouse, wheel and keys) and checks that each control does its job.
import { chromium } from '@playwright/test';
const b = await chromium.launch({
    args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist'],
  }),
  bad = [],
  logs = [];
const ok = (name, pass, info = '') => {
  console.log(pass ? 'ok  ' : 'FAIL', name, info);
  if (!pass) bad.push(name);
};
try {
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  await p.routeWebSocket(/.*/, () => {});
  p.on('pageerror', (e) => logs.push(e.message));
  p.on('console', (m) => m.type() === 'error' && logs.push(m.text()));
  await p.goto('http://127.0.0.1:5340/');
  await p.waitForSelector('#ui', { timeout: 90000 });
  const say = () => p.textContent('#ui .say'),
    st = () =>
      p.evaluate(() => {
        const R = window.__reef;
        return {
          z: R.lean.eye.z,
          x: R.lean.eye.x,
          now: { ...R.lights.now },
          ramp: !!R.lights.ramp,
          frames: R.frames,
        };
      });
  ok('hint shown after loading', (await say()).startsWith('Scroll'));
  const f0 = (await st()).frames;
  await p.waitForTimeout(2000);
  console.log('     fps', ((await st()).frames - f0) / 2);
  const s0 = await st();
  await p.mouse.move(640, 360);
  await p.mouse.wheel(0, -900);
  await p.waitForTimeout(2500);
  const s1 = await st();
  ok('wheel leans in', s1.z < s0.z - 0.05, `${s0.z.toFixed(2)} -> ${s1.z.toFixed(2)}`);
  await p.mouse.down();
  await p.mouse.move(400, 360, { steps: 8 });
  await p.mouse.up();
  await p.waitForTimeout(1500);
  const s2 = await st();
  ok('drag slides along the glass', Math.abs(s2.x - s1.x) > 0.02, `${s1.x.toFixed(2)} -> ${s2.x.toFixed(2)}`);
  await p.keyboard.press('Escape');
  await p.waitForTimeout(4000);
  const s3 = await st();
  ok('Escape steps back', Math.abs(s3.z - s0.z) < 0.1, s3.z.toFixed(2));
  for (const n of [0, 1]) {
    await p.click('text=Next');
    await p.waitForTimeout(600);
    ok(`Next names spot ${n + 1}`, !!(await say()), await say());
  }
  await p.click('text=Step back');
  await p.waitForTimeout(500);
  ok('Step back clears the name', !(await say()));
  for (const [label, level] of [
    ['Evening blue', 0.75],
    ['Moonlight', null],
    ['Day', 1],
  ]) {
    await p.mouse.move(640, 300);
    await p.mouse.move(640, 320);
    await p.waitForTimeout(900);
    await p.click(`text=${label}`);
    await p.waitForTimeout(8000);
    const s = await st();
    ok(
      `${label} fade ends in 8 s`,
      !s.ramp && (level === null || Math.abs(s.now.level - level) < 0.01),
      `level ${s.now.level}`,
    );
  }
  await p.waitForTimeout(7000);
  ok(
    'buttons fade when idle',
    await p.evaluate(() => document.querySelector('#ui').classList.contains('quiet')),
  );
} catch (e) {
  bad.push(String(e));
  console.error(String(e).slice(0, 600));
} finally {
  await b.close();
}
if (logs.length) console.log([...new Set(logs)].join('\n').slice(0, 1200));
process.exit(bad.length || logs.length ? 1 : 0);
