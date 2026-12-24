// Tools that can be tried without a browser: serving a folder, and fetching the source files.
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';

const toolPath = (name) => fileURLToPath(new URL(`../tools/${name}`, import.meta.url));

describe('share.mjs', () => {
  let server;
  afterEach(() => server.kill());

  /** Serves a folder of the repo on any free port. Returns its address. */
  const share = (folder) =>
    new Promise((resolve, reject) => {
      server = spawn(process.execPath, [toolPath('share.mjs'), '0', folder]);
      server.on('error', reject);
      server.stdout.on('data', (text) => resolve(String(text).match(/http:\S+/)[0]));
    });

  test.each(['docs/explainer', 'docs/explainer/'])(
    'serves the folder "%s", and nothing beside it',
    async (folder) => {
      const address = await share(folder);
      expect((await fetch(`${address}/index.html`)).status).toBe(200);
      expect((await fetch(`${address}/`)).status).toBe(200);
      // a browser ignores a style sheet that is sent as anything else
      expect((await fetch(`${address}/style.css`)).headers.get('content-type')).toMatch('text/css');
      expect((await fetch(`${address}/..%2fARCHITECTURE.md`)).status).toBe(404);
    },
  );
});

describe('fetch.py', () => {
  const NAME = 'scan.bin';
  const CONTENT = 'the scan as it was first fetched';
  const OTHER = CONTENT.replace('first', 'later'); // as long, so only the checksum can tell
  const checksumOf = (text) => createHash('sha256').update(text).digest('hex');

  // The tool finds its lists beside itself, so a copy in a folder of its own leaves the real ones alone.
  let folder;
  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'fetch-'));
    for (const part of ['tools', 'assets', 'server']) mkdirSync(join(folder, part));
    copyFileSync(toolPath('fetch.py'), join(folder, 'tools/fetch.py'));
    const url = pathToFileURL(join(folder, 'server', NAME)).href;
    writeFileSync(join(folder, 'assets/downloads.json'), JSON.stringify([{ url, bytes: CONTENT.length }]));
  });
  afterEach(() => rmSync(folder, { recursive: true }));

  const cached = () => join(folder, 'assets/src-cache', NAME);
  const lockFile = () => join(folder, 'assets/downloads.lock.json');
  const recordChecksum = () => writeFileSync(lockFile(), JSON.stringify({ [NAME]: checksumOf(CONTENT) }));
  /** Runs the tool while the server offers this text as the file. */
  const fetchFrom = (served) => {
    writeFileSync(join(folder, 'server', NAME), served);
    return spawnSync('python3', [join(folder, 'tools/fetch.py')], { encoding: 'utf8' });
  };

  test('keeps a file whose checksum is right', () => {
    recordChecksum();
    const { status, stdout } = fetchFrom(CONTENT);
    expect(status).toBe(0);
    expect(stdout).toContain('all verified');
    expect(readFileSync(cached(), 'utf8')).toBe(CONTENT);
  });

  test('gives a changed file no name, so that nothing is built from it', () => {
    recordChecksum();
    const { status, stderr } = fetchFrom(OTHER);
    expect(status).not.toBe(0);
    expect(stderr).toContain(`${NAME}: checksum changed`);
    expect(existsSync(cached())).toBe(false);
  });

  test('stops at a changed file that is there already', () => {
    recordChecksum();
    mkdirSync(join(folder, 'assets/src-cache'));
    writeFileSync(cached(), OTHER);
    const { status, stderr } = fetchFrom(CONTENT);
    expect(status).not.toBe(0);
    expect(stderr).toContain(`${NAME}: checksum changed`);
  });

  test('says which file it could not check, and records its checksum', () => {
    const { status, stdout } = fetchFrom(CONTENT);
    expect(status).toBe(0);
    expect(stdout).toMatch(/scan\.bin {2}new, not checked/);
    expect(stdout).not.toContain('all verified');
    expect(JSON.parse(readFileSync(lockFile(), 'utf8'))).toEqual({ [NAME]: checksumOf(CONTENT) });
  });
});
