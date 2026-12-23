// Where the tang spends its time, in any tank of src/tanks/index.ts.
//   node tools/fish-track.mjs [steps] [--save] [--tank home] [--port 5340]
// --save also writes the reef's shape to tests/solids/<tank>.json for the fish tests. Run that after
// moving rocks, corals or pumps, and for every new tank. Use the dev server or an unpacked build:
// packing moves the models' corners a little. With an option, give the number of steps first.
import { writeFileSync } from 'node:fs';
import {
  collectErrorsAndWarnings,
  ignoreLiveReload,
  launchBrowser,
  option,
  waitForTank,
} from './browser.mjs';

const given = Number(process.argv[2]);
const steps = Number.isFinite(given) ? given : 30000; // of 1/60 s
const tank = option('tank', 'home');

/**
 * In the page: the balls the fish avoid and the corals with tentacles, rounded to 0.1 mm, and the part of
 * the tank's definition they come from, as JSON.
 */
function reefShape() {
  const { host, otherHosts } = window.__reef.fish.mind.world;
  const { size, rocks, host: hostPlace, corals, equipment } = window.__reef.tank;
  const round = (v) => +v.toFixed(4);
  const crown = ({ at, radius, top }) => ({ at: [...at].map(round), radius: round(radius), top: round(top) });
  return JSON.stringify({
    solids: window.__reef.solids.map((ball) => [...ball].map(round)),
    host: crown(host),
    // left out if there are none
    otherHosts: otherHosts.length ? otherHosts.map(crown) : undefined,
    madeFrom: { size, rocks, host: hostPlace, corals, equipment },
  });
}

/** In the page: run the fish for `steps` steps and describe the tang about 14 times on the way. */
function trackTang(steps) {
  const { fish, solids } = window.__reef;
  const mind = fish.mind;
  const fixed = (values) => values?.map((v) => v.toFixed(3));
  const tang = mind.fish.find(({ kind }) => kind === 'tang');
  if (!tang) return 'There is no tang in this tank.';
  const describe = () => {
    const pose = {};
    mind.pose(tang.id, pose);
    const nearest = solids
      .map(([x, y, z, radius]) => Math.hypot(x - pose.x, y - pose.y, z - pose.z) - radius)
      .sort((a, b) => a - b)[0];
    return [
      `${mind.time.toFixed(0)}s ${tang.activity.name} left ${tang.secondsLeft.toFixed(1)}`,
      `at ${fixed([pose.x, pose.y, pose.z])} yaw ${pose.yaw.toFixed(2)}`,
      `place ${fixed(tang.place)} nook ${fixed(tang.bed.nook)} gap ${nearest.toFixed(3)}`,
      `length ${tang.length.toFixed(3)} radius ${tang.radius.toFixed(3)}`,
    ].join(' ');
  };

  const lines = [`time ${mind.time.toFixed(1)} solids ${solids.length}`];
  for (let i = 0; i < steps; i++) {
    mind.step();
    if (i % Math.ceil(steps / 14) === 0) lines.push(describe());
  }
  return lines.join('\n');
}

const browser = await launchBrowser();
try {
  const page = await browser.newPage({ viewport: { width: 320, height: 180 } });
  const complaints = []; // of the page: an unknown tank, a missing file
  collectErrorsAndWarnings(page, complaints);
  await ignoreLiveReload(page);
  await page.goto(`http://127.0.0.1:${option('port', 5340)}/?t=3&tank=${tank}`);
  await waitForTank(page, 3, 60000);
  for (const complaint of complaints) console.log(complaint);
  if (process.argv.includes('--save')) {
    const file = `tests/solids/${tank}.json`;
    writeFileSync(file, await page.evaluate(reefShape));
    console.log(`saved ${file}`);
  }
  console.log(await page.evaluate(trackTang, steps));
} finally {
  await browser.close();
}
