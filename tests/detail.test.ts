// Close-up models that are fetched after the tank is on screen: in which order, and what happens when
// one does not arrive.
import * as THREE from 'three/webgpu';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { bringDetail, later } from '../src/util/detail';

const EYE = new THREE.Vector3(0, 0, 0);
const at = (...distances: number[]) => distances.map((x) => new THREE.Vector3(x, 0, 0));

/** The tank is on screen already. */
const SHOWN = Promise.resolve();

/** What happened, in order. */
let events: string[] = [];

/** Puts off a model that notes when it is fetched and put in place. Its first tries may fail. */
function putOff(url: string, places: THREE.Vector3[] | null, failures = 0) {
  later(url, places, async () => {
    events.push(`fetch ${url}`);
    if (failures-- > 0) throw new Error('no network');
    return url;
  }).whenHere((value) => events.push(`place ${value}`));
}

const fetched = () => events.filter((event) => event.startsWith('fetch')).map((event) => event.slice(6));
const placed = () => events.filter((event) => event.startsWith('place')).map((event) => event.slice(6));

beforeEach(() => {
  events = [];
  vi.stubGlobal('requestAnimationFrame', (call: () => void) => setTimeout(call));
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

test('the nearest model comes first', async () => {
  putOff('far', at(3));
  putOff('near', at(1));
  putOff('middle', at(2));
  expect(await bringDetail(EYE, SHOWN)).toEqual([]);
  expect(fetched()).toEqual(['near', 'middle', 'far']);
  expect(placed()).toHaveLength(3);
});

test('a model that stands in many places counts from the nearest of them', async () => {
  putOff('one', at(2));
  putOff('many', at(5, 1, 4));
  await bringDetail(EYE, SHOWN);
  expect(fetched()).toEqual(['many', 'one']);
});

test('places may be added until the download starts', async () => {
  const places = at(5);
  putOff('grows', places);
  putOff('stays', at(2));
  places.push(...at(1));
  await bringDetail(EYE, SHOWN);
  expect(fetched()).toEqual(['grows', 'stays']);
});

test('a download that fails is tried once more', async () => {
  putOff('shaky', at(1), 1);
  expect(await bringDetail(EYE, SHOWN)).toEqual([]);
  expect(events).toEqual(['fetch shaky', 'fetch shaky', 'place shaky']);
});

test('one that fails twice is named, and does not stop the rest', async () => {
  putOff('broken', at(1), 2);
  for (const url of ['a', 'b', 'c', 'd']) putOff(url, at(2));
  expect(await bringDetail(EYE, SHOWN)).toEqual(['broken']);
  expect(fetched().filter((url) => url === 'broken')).toHaveLength(2);
  expect(placed().sort()).toEqual(['a', 'b', 'c', 'd']);
  expect(console.warn).toHaveBeenCalledOnce();
});

test('one that cannot be put in place does not stop the rest either', async () => {
  later('odd', at(1), async () => {}).whenHere(() => {
    throw new Error('no memory');
  });
  putOff('fine', at(2));
  expect(await bringDetail(EYE, SHOWN)).toEqual(['odd']);
  expect(placed()).toEqual(['fine']);
});

test('what the opening view shows is fetched before the tank is on screen, and nothing else is', async () => {
  let show = () => {};
  const onScreen = new Promise<void>((resolve) => {
    show = resolve;
  });
  putOff('close-up', at(1));
  putOff('sand', null);
  putOff('fish', null);
  const done = bringDetail(EYE, onScreen);
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(events).toEqual(['fetch sand', 'fetch fish']);
  show();
  expect(await done).toEqual([]);
  expect(placed()).toEqual(['sand', 'fish', 'close-up']);
});

test('whoever asks after it has arrived is answered at once', async () => {
  const arriving = later('early', at(1), async () => 5);
  await bringDetail(EYE, SHOWN);
  const use = vi.fn();
  arriving.whenHere(use);
  expect(use).toHaveBeenCalledWith(5);
});
