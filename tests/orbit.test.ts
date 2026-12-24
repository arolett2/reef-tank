// Walking round the outside of the tank with the arrow keys.
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import * as THREE from 'three/webgpu';
import { Orbit } from '../src/backstage/orbit';
import { homeReef } from '../src/tanks/home-reef';
import { FakeCanvas } from './fake-canvas';

// The keys are heard by the whole window, which Node does not have.
let keyboard: EventTarget;
beforeEach(() => {
  keyboard = new EventTarget();
  vi.stubGlobal('addEventListener', keyboard.addEventListener.bind(keyboard));
  vi.stubGlobal('HTMLInputElement', class {});
});
afterEach(() => {
  vi.unstubAllGlobals();
});

/** Presses a key. Returns false if the page kept it from the browser. */
const press = (key: string, held = {}) =>
  keyboard.dispatchEvent(Object.assign(new Event('keydown', { cancelable: true }), { key, ...held }));

/** The camera outside the tank, once it has swung to its first place. */
function walkOutside() {
  const camera = new THREE.PerspectiveCamera(38, 16 / 9, 0.02, 4);
  const orbit = new Orbit(camera, new FakeCanvas() as unknown as HTMLElement, homeReef.size);
  const wait = (seconds: number) => {
    for (let frame = 0; frame < seconds * 60; frame++) orbit.update(1 / 60);
  };
  orbit.leaveSeat();
  wait(20);
  return { camera, wait };
}

test.each(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'])('%s moves the camera', (key) => {
  const { camera, wait } = walkOutside();
  const before = camera.position.clone();
  expect(press(key)).toBe(false);
  wait(5);
  expect(camera.position.distanceTo(before)).toBeGreaterThan(0.05);
});

test.each(['ctrlKey', 'altKey', 'metaKey'])('leaves arrow keys pressed with %s to the browser', (held) => {
  const { camera, wait } = walkOutside();
  const before = camera.position.clone();
  expect(press('ArrowLeft', { [held]: true })).toBe(true);
  wait(5);
  expect(camera.position.distanceTo(before)).toBeLessThan(1e-6);
});
