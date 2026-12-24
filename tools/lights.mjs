// The lights of the tank, read from the source, so that the tools know every light in the list.
import { fileURLToPath } from 'node:url';
import { runnerImport } from 'vite';

const { module } = await runnerImport('/src/render/lights.ts', {
  root: fileURLToPath(new URL('..', import.meta.url)),
  configFile: false,
  logLevel: 'error',
});

/** The list in src/render/lights.ts, by key. */
export const { LIGHTS } = module;
