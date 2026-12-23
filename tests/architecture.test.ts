// Do imports still go one way? docs/ARCHITECTURE.md draws the rows; this test reads every import in
// src, `import type` included, and names each one that breaks a rule.
import { describe, expect, test } from 'vitest';

const sources = import.meta.glob('../src/**/*.ts', { query: '?raw', import: 'default', eager: true });

/**
 * Folders and files by row, the highest first. A folder's name stands for everything in it. main.ts
 * starts the app, so it stands above app/ here.
 */
const ROWS = [
  ['main.ts'],
  ['app', 'dev'],
  ['backstage'],
  ['tanks'],
  ['coral', 'fish', 'controls.ts'],
  ['scene'],
  ['render', 'life-flow.ts'],
  ['tank.ts', 'util'],
];

interface Import {
  /** Paths inside src, such as 'fish/mind.ts'. */
  from: string;
  to: string;
  /** True for `import type`: nothing of the other file runs. */
  typeOnly: boolean;
}

/** The path that `target`, as written in the file `from`, leads to. */
function resolve(from: string, target: string) {
  const parts = from.split('/').slice(0, -1);
  for (const step of target.split('/')) {
    if (step === '..') parts.pop();
    else if (step !== '.') parts.push(step);
  }
  const path = parts.join('/');
  const file = [path, `${path}.ts`, `${path}/index.ts`].find((name) => `../src/${name}` in sources);
  if (!file) throw new Error(`${from} imports ${target}, which is not in src`);
  return file;
}

/** Every import, export-from and import() of a file. Packages keep the name they are written with. */
function importsOf(from: string, source: string): Import[] {
  const statements = /^(?:import|export)\s+(type\s)?(?:[^'";]*?\sfrom\s+)?'([^']+)'/gm;
  const calls = /\bimport\(\s*'([^']+)'\s*\)/g;
  const found = [
    ...[...source.matchAll(statements)].map(([, type, target]) => ({ target, typeOnly: !!type })),
    ...[...source.matchAll(calls)].map(([, target]) => ({ target, typeOnly: false })),
  ];
  return found.map(({ target, typeOnly }) => ({
    from,
    to: target.startsWith('.') ? resolve(from, target) : target,
    typeOnly,
  }));
}

const files = Object.keys(sources).map((path) => path.replace('../src/', ''));
const imports = files.flatMap((file) => importsOf(file, sources[`../src/${file}`] as string));

const isPackage = ({ to }: Import) => !files.includes(to);
const folderOf = (path: string) => path.split('/')[0];
const rowOf = (path: string) => ROWS.findIndex((row) => row.includes(folderOf(path)));
const show = ({ from, to }: Import) => `${from} imports ${to}`;

/** The simulation: files right in src/fish, and the lives. */
const isSimulation = (path: string) => /^fish\/(lives\/)?[^/]+\.ts$/.test(path);

describe('imports', () => {
  test('are found at all', () => {
    expect(imports.length).toBeGreaterThan(files.length);
    expect(imports.map(show)).toContain('fish/mind.ts imports fish/field.ts');
  });

  test('every file has a row', () => {
    expect(files.filter((file) => rowOf(file) < 0)).toEqual([]);
  });

  test('go down the rows, or stay in the folder', () => {
    const wrong = imports.filter(
      (one) => !isPackage(one) && folderOf(one.from) !== folderOf(one.to) && rowOf(one.to) <= rowOf(one.from),
    );
    expect(wrong.map(show)).toEqual([]);
  });
});

describe('the fish simulation', () => {
  const its = imports.filter(({ from }) => isSimulation(from));

  test('needs neither three.js nor the drawing', () => {
    const wrong = its.filter(({ to }) => /^three(\/|$)/.test(to) || to.startsWith('fish/drawing/'));
    expect(wrong.map(show)).toEqual([]);
  });

  test('knows of species only what they are, not which there are', () => {
    const wrong = its.filter(({ to, typeOnly }) => to.startsWith('fish/species/') && !typeOnly);
    expect(wrong.map(show)).toEqual([]);
  });
});
