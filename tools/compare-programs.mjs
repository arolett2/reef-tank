// Does a change alter the normal tank's graphics programs? Compares their text between two builds.
// Serve both first:
//   node tools/share.mjs 5348 <old folder>
//   node tools/share.mjs 5346 <new folder>
//   node tools/compare-programs.mjs [--old 5348] [--new 5346]
// Programs found in only one build are written to artifacts/only-old.txt and
// artifacts/only-new.txt. Ends with exit code 1 if there are any, not counting names that differ only
// in three.js's running numbers.
import { mkdirSync, writeFileSync } from 'node:fs';
import { launchBrowser, option, waitForTank } from './browser.mjs';

const OLD_PORT = option('old', 5348);
const NEW_PORT = option('new', 5346);

const browser = await launchBrowser();

/** Loads the tank and returns the text of every shader module it makes, in order. */
async function shaderCode(port) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', (error) => console.log(port, 'PAGE', error.message.slice(0, 300)));
  page.on('console', (message) => {
    if (message.type() === 'error') console.log(port, message.text().slice(0, 300));
  });
  await page.addInitScript(() => {
    window.code = [];
    const createShaderModule = GPUDevice.prototype.createShaderModule;
    GPUDevice.prototype.createShaderModule = function (descriptor) {
      window.code.push(descriptor.code);
      return createShaderModule.call(this, descriptor);
    };
  });
  await page.goto(`http://127.0.0.1:${port}/`);
  await waitForTank(page, 30, 45000);
  const code = await page.evaluate(() => window.code);
  await page.close();
  return code;
}

/**
 * Removes the running numbers three.js puts in names, which shift when anything is created earlier.
 */
const withoutNumbering = (code) =>
  code
    .replace(
      /(node(Uniform|Var|Varying|Const|Buffer|Attribute)|NodeBuffer_|bufferAttribute|object|render|fn|_)\d+\w*/g,
      '$1#',
    )
    .replace(/\s+/g, ' ');

/**
 * Prints how two lists of programs differ and returns what is only in the old and only in the new
 * one.
 */
function compare(oldCode, newCode, name) {
  const oldPrograms = new Set(oldCode);
  const newPrograms = new Set(newCode);
  const onlyOld = [...oldPrograms].filter((code) => !newPrograms.has(code));
  const onlyNew = [...newPrograms].filter((code) => !oldPrograms.has(code));
  console.log(
    name,
    '| old',
    oldPrograms.size,
    'new',
    newPrograms.size,
    'different programs | only in old',
    onlyOld.length,
    'only in new',
    onlyNew.length,
  );
  return [onlyOld, onlyNew];
}

const oldCode = await shaderCode(OLD_PORT);
const newCode = await shaderCode(NEW_PORT);
compare(oldCode, newCode, 'exact text');
const [onlyOld, onlyNew] = compare(
  oldCode.map(withoutNumbering),
  newCode.map(withoutNumbering),
  'ignoring numbering',
);
mkdirSync('artifacts', { recursive: true });
writeFileSync('artifacts/only-old.txt', onlyOld.join('\n=====\n'));
writeFileSync('artifacts/only-new.txt', onlyNew.join('\n=====\n'));
await browser.close();
process.exitCode = onlyOld.length + onlyNew.length ? 1 : 0;
