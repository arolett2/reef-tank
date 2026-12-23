// What the address can ask for, and what happens when it asks for something that does not exist.
import * as THREE from 'three/webgpu';
import { beforeEach, expect, test, vi } from 'vitest';
import { readOptions } from '../src/app/options';
import { homeReef } from '../src/tanks/home-reef';
import { nano } from '../src/tanks/nano';

const usual = {
  tank: homeReef,
  light: homeReef.start,
  view: null,
  stillAt: null,
  off: new Set(),
  toneMapping: THREE.AgXToneMapping,
  exposure: 1.35,
  everyPixel: false,
  posed: false,
};

const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
beforeEach(() => {
  warn.mockClear();
});

test('an address without options opens the usual tank', () => {
  expect(readOptions('')).toEqual(usual);
  expect(warn).not.toHaveBeenCalled();
});

test('every option is read', () => {
  const search = '?tank=nano&light=moon&view=wide&t=3&off=fish,ao&tone=aces&ev=0.8';
  expect(readOptions(search)).toEqual({
    tank: nano,
    light: 'moon',
    view: 'wide',
    stillAt: 3,
    off: new Set(['fish', 'ao']),
    toneMapping: THREE.ACESFilmicToneMapping,
    exposure: 0.8,
    everyPixel: true,
    posed: true,
  });
  expect(warn).not.toHaveBeenCalled();
});

test.each([
  ['a view', '?view=corner', { view: 'corner', posed: true }],
  ['a still at the very start', '?t=0', { stillAt: 0, posed: true, everyPixel: true }],
  ['every pixel', '?sharp', { everyPixel: true }],
  ['an empty list of things to leave out', '?off=', {}],
])('%s changes only what it is about', (_, search, change) => {
  expect(readOptions(search)).toEqual({ ...usual, ...change });
  expect(warn).not.toHaveBeenCalled();
});

test.each([
  ['tank', 'x'],
  ['light', 'night'],
  ['view', 'x'],
  ['tone', 'x'],
  ['off', 'x'],
  ['t', 'abc'],
  ['t', ''],
  ['ev', 'abc'],
  ['ev', 'Infinity'],
  // A name that every object has is not in the list either.
  ['tank', 'constructor'],
  ['view', 'toString'],
])('%s=%s is ignored with one warning', (option, value) => {
  expect(readOptions(`?${option}=${value}`)).toEqual(usual);
  expect(warn).toHaveBeenCalledOnce();
  expect(warn.mock.calls[0][0]).toContain(`${option}=${value}`);
});

test('an unknown name does not spoil the rest of the list', () => {
  expect(readOptions('?off=ao,x,fish').off).toEqual(new Set(['ao', 'fish']));
  expect(warn).toHaveBeenCalledOnce();
});

test('views are those of the chosen tank', () => {
  expect(readOptions('?tank=nano&view=corner').view).toBeNull();
  expect(warn).toHaveBeenCalledOnce();
});
