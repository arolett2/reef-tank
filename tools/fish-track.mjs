// Where the tang spends its time.
//   node tools/fish-track.mjs [steps] [--save] [--port 5340]
// --save also writes the reef's shape to tests/reef-solids.json for tests/fish.test.ts. Run that
// after moving rocks or corals. With an option, give the number of steps first.
import { writeFileSync } from 'node:fs';
import { ignoreLiveReload, launchBrowser, option, waitForTank } from './browser.mjs';

const steps = +(process.argv[2] ?? 30000); // of 1/60 s

/** In the page: the balls the fish avoid and the clownfish's host, rounded to 0.1 mm, as JSON. */
function reefShape() {
  const { host } = window.__reef.fish.mind.world;
  const round = (v) => +v.toFixed(4);
  return JSON.stringify({
    solids: window.__reef.solids.map((ball) => [...ball].map(round)),
    host: { at: [...host.at].map(round), radius: round(host.radius), top: round(host.top) },
  });
}

/** In the page: run the fish for `steps` steps and describe the tang about 14 times on the way. */
function trackTang(steps) {
  const { fish, solids } = window.__reef;
  const mind = fish.mind;
  const fixed = (values) => values?.map((v) => v.toFixed(3));
  const describe = () => {
    const tang = mind.fish.find((f) => f.kind === 'tang');
    const pose = {};
    mind.pose(tang.id, pose);
    const nearest = solids
      .map(([x, y, z, radius]) => Math.hypot(x - pose.x, y - pose.y, z - pose.z) - radius)
      .sort((a, b) => a - b)[0];
    return [
      `${mind.time.toFixed(0)}s ${tang.state} left ${tang.left?.toFixed(1)}`,
      `at ${fixed([pose.x, pose.y, pose.z])} yaw ${pose.yaw.toFixed(2)}`,
      `spot ${fixed(tang.spot)} nook ${fixed(tang.nook)} gap ${nearest.toFixed(3)}`,
      `TL ${tang.TL.toFixed(3)} girth ${(tang.S.girth * tang.TL).toFixed(3)}`,
    ].join(' ');
  };

  const lines = [`time ${mind.time.toFixed(1)} solids ${solids.length}`];
  for (let i = 0; i < steps; i++) {
    mind.step();
    if (i % Math.floor(steps / 14) === 0) lines.push(describe());
  }
  return lines.join('\n');
}

const browser = await launchBrowser();
try {
  const page = await browser.newPage({ viewport: { width: 320, height: 180 } });
  await ignoreLiveReload(page);
  await page.goto(`http://127.0.0.1:${option('port', 5340)}/?t=3`);
  await waitForTank(page, 3, 60000);
  if (process.argv.includes('--save')) {
    writeFileSync('tests/reef-solids.json', await page.evaluate(reefShape));
    console.log('saved');
  }
  console.log(await page.evaluate(trackTang, steps));
} finally {
  await browser.close();
}
