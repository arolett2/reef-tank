// Uses the tank as a visitor would (real mouse, wheel and keys) and checks that each control does
// its job.
//   node tools/controls.mjs [--port 5340]        (needs npm run dev)
import { collectErrors, ignoreLiveReload, launchBrowser, option, waitForControls } from './browser.mjs';
import { LIGHTS } from './lights.mjs';

const browser = await launchBrowser();
const failures = [];
const logs = [];

const check = (name, pass, info = '') => {
  console.log(pass ? 'ok  ' : 'FAIL', name, info);
  if (!pass) failures.push(name);
};

const caption = (page) => page.textContent('#ui .say');

const readState = (page) =>
  page.evaluate(() => {
    const reef = window.__reef;
    return {
      z: reef.lean.eye.z,
      x: reef.lean.eye.x,
      now: { ...reef.lights.now },
      ramp: !!reef.lights.ramp,
      night: reef.fish.mind.night,
      frames: reef.frames,
    };
  });

async function checkCamera(page) {
  const start = await readState(page);
  await page.mouse.move(640, 360);
  await page.mouse.wheel(0, -900);
  await page.waitForTimeout(2500);
  const near = await readState(page);
  check('wheel leans in', near.z < start.z - 0.05, `${start.z.toFixed(2)} -> ${near.z.toFixed(2)}`);

  await page.mouse.down();
  await page.mouse.move(400, 360, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(1500);
  const slid = await readState(page);
  check(
    'drag slides along the glass',
    Math.abs(slid.x - near.x) > 0.02,
    `${near.x.toFixed(2)} -> ${slid.x.toFixed(2)}`,
  );

  await page.keyboard.press('Escape');
  await page.waitForTimeout(4000);
  const back = await readState(page);
  check('Escape steps back', Math.abs(back.z - start.z) < 0.1, back.z.toFixed(2));
}

async function checkSpots(page) {
  for (const spot of [0, 1]) {
    await page.click('text=Next');
    await page.waitForTimeout(600);
    check(`Next names spot ${spot + 1}`, !!(await caption(page)), await caption(page));
  }
  await page.click('text=Step back');
  await page.waitForTimeout(500);
  check('Step back clears the name', !(await caption(page)));
}

async function checkLights(page) {
  // The home reef starts with the first light, so that one comes last.
  const [first, ...others] = Object.values(LIGHTS);
  for (const { label, night, setting } of [...others, first]) {
    // the buttons fade when idle, so move the mouse first
    await page.mouse.move(640, 300);
    await page.mouse.move(640, 320);
    await page.waitForTimeout(900);
    const button = page.getByRole('button', { name: label, exact: true });
    await button.click();
    check(`${label} is the pressed button`, (await button.getAttribute('aria-pressed')) === 'true');
    await page.waitForTimeout(8000);
    const state = await readState(page);
    check(
      `${label} fade ends in 8 s`,
      !state.ramp && Math.abs(state.now.level - setting.level) < 0.01,
      `level ${state.now.level}`,
    );
    check(`${label} tells the fish whether it is night`, state.night === night, `night ${state.night}`);
  }
}

try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await ignoreLiveReload(page);
  collectErrors(page, logs);
  await page.goto(`http://127.0.0.1:${option('port', '5340')}/`);
  await waitForControls(page, 90000);
  check('hint shown after loading', (await caption(page)).startsWith('Scroll'));

  const firstFrame = (await readState(page)).frames;
  await page.waitForTimeout(2000);
  console.log('     fps', ((await readState(page)).frames - firstFrame) / 2);

  await checkCamera(page);
  await checkSpots(page);
  await checkLights(page);

  await page.waitForTimeout(7000);
  check(
    'buttons fade when idle',
    await page.evaluate(() => document.querySelector('#ui').classList.contains('quiet')),
  );
} catch (error) {
  failures.push(String(error));
  console.error(String(error).slice(0, 600));
} finally {
  await browser.close();
}
if (logs.length) console.log([...new Set(logs)].join('\n').slice(0, 1200));
process.exit(failures.length || logs.length ? 1 : 0);
