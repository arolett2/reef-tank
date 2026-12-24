// Does every build carry the licences of the code it contains? public/third-party-licences.txt holds
// them, and this test compares it with the packages that are installed.
import { expect, test } from 'vitest';
import earcut from 'three/src/extras/lib/earcut.js?raw';
import meshoptimizer from '../node_modules/meshoptimizer/LICENSE.md?raw';
import three from '../node_modules/three/LICENSE?raw';
import materialX from '../node_modules/three/src/nodes/materialx/DISCLAIMER.md?raw';
import vite from '../node_modules/vite/LICENSE.md?raw';
import packageFile from '../package.json';
import notices from '../public/third-party-licences.txt?raw';

/** Vite's file goes on with the licences of its own tools, none of which reach the browser. */
const viteItself = vite.slice(
  vite.indexOf('MIT License'),
  vite.indexOf('# Licenses of bundled dependencies'),
);

test.each([
  ['three.js', three],
  ['meshoptimizer', meshoptimizer],
  ['MaterialX', materialX],
  ['Vite', viteItself],
])('the licence of %s is there, word for word', (_, licence) => {
  expect(licence).toContain('Copyright');
  expect(notices).toContain(licence.trim());
});

test('the version of Earcut inside three.js is the one that is named', () => {
  const version = earcut.match(/mapbox\/earcut\/tree\/v([\d.]+)/)?.[1];
  expect(notices).toContain(`Earcut ${version}, inside three.js`);
});

test('three.js is the only package the page is built from', () => {
  // Another one needs its licence in the file, and a line in the first test
  expect(Object.keys(packageFile.dependencies)).toEqual(['three']);
});
