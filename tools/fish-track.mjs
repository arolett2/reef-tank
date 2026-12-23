// Where the tang spends its time: node tools/fish-track.mjs [steps]. With --save it also writes the reef's shape for tests/fish.test.ts;
// run that after moving rocks or corals.
import { writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
const b = await chromium.launch({
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist'],
});
try {
  const p = await b.newPage({ viewport: { width: 320, height: 180 } });
  await p.routeWebSocket(/.*/, () => {});
  await p.goto('http://127.0.0.1:5340/?t=3');
  await p.waitForFunction(() => window.__reef?.full && window.__reef.frames > 3, null, { timeout: 60000 });
  if (process.argv.includes('--save')) {
    writeFileSync(
      'tests/reef-solids.json',
      await p.evaluate(() => {
        const w = window.__reef.fish.mind.world,
          r = (v) => +v.toFixed(4);
        return JSON.stringify({
          solids: window.__reef.solids.map((b) => [...b].map(r)),
          host: { at: [...w.host.at].map(r), radius: r(w.host.radius), top: r(w.host.top) },
        });
      }),
    );
    console.log('saved');
  }
  console.log(
    await p.evaluate(
      (n) => {
        const R = window.__reef,
          M = R.fish.mind,
          out = [`time ${M.time.toFixed(1)} solids ${R.solids.length}`];
        for (let k = 0; k < n; k++) {
          M.step();
          if (k % Math.floor(n / 14) === 0) {
            const f = M.fish.find((f) => f.kind === 'tang'),
              P = {};
            M.pose(f.id, P);
            const near = R.solids
              .map(([x, y, z, r]) => Math.hypot(x - P.x, y - P.y, z - P.z) - r)
              .sort((a, b) => a - b)[0];
            out.push(
              `${M.time.toFixed(0)}s ${f.state} left ${f.left?.toFixed(1)} at ${[P.x, P.y, P.z].map((v) => v.toFixed(3))} yaw ${P.yaw.toFixed(2)} spot ${f.spot?.map((v) => v.toFixed(3))} nook ${f.nook?.map((v) => v.toFixed(3))} gap ${near.toFixed(3)} TL ${f.TL.toFixed(3)} girth ${(f.S.girth * f.TL).toFixed(3)}`,
            );
          }
        }
        return out.join('\n');
      },
      +(process.argv[2] ?? 30000),
    ),
  );
} finally {
  await b.close();
}
