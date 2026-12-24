import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three/webgpu';
import { bendRay, LeanIn } from '../src/controls';
import { apparentDepth } from '../src/render/glass';
import type { Spot } from '../src/scene/part';
import { TANKS } from '../src/tanks';
import type { TankDefinition } from '../src/tanks/definition';
import { FakeCanvas } from './fake-canvas';

const EYES = [
  [0.1, 0.3, 0.5],
  [-0.4, 0.2, 0.06],
  [0, 0.34, 1.45],
];
const POINTS = [
  [0.35, 0.1, -0.45],
  [-0.2, 0.4, -0.05],
  [0.05, 0.2, -0.2],
];

describe('looking through the glass', () => {
  it('a mouse ray lands on the point that is drawn there', () => {
    for (const [eyeX, eyeY, eyeZ] of EYES)
      for (const [x, y, z] of POINTS) {
        const sideways = Math.hypot(x - eyeX, y - eyeY);
        const drawnDepth = apparentDepth(-z, sideways, eyeZ).z;
        const towards = new THREE.Vector3(x - eyeX, y - eyeY, -drawnDepth - eyeZ).normalize();
        const { origin, dir } = bendRay(new THREE.Vector3(eyeX, eyeY, eyeZ), towards);
        const hit = origin.addScaledVector(dir, z / dir.z);
        expect(Math.hypot(hit.x - x, hit.y - y)).toBeLessThan(2e-4);
      }
  });

  it('things look about a quarter nearer straight on', () =>
    expect(apparentDepth(0.4, 0, 1).z / 0.4).toBeCloseTo(1 / 1.339, 4));
});

function stand({ size, views }: TankDefinition) {
  const canvas = new FakeCanvas();
  const camera = new THREE.PerspectiveCamera(38, canvas.clientWidth / canvas.clientHeight, 0.02, 4);
  const lean = new LeanIn(camera, canvas as unknown as HTMLElement, size, views.wide);
  const { eye, target, fov } = views.wide;
  lean.jump(eye, target, fov);
  let time = 0;
  /** Lets the camera glide for `seconds`, and calls `check` after every frame. */
  const wait = (seconds: number, check = () => {}) => {
    for (let frame = 1; frame <= seconds * 60; frame++) {
      time += 1 / 60;
      lean.update(1 / 60, time);
      check();
    }
  };
  return { canvas, camera, lean, wait };
}

const makeSpot = (more: Partial<Spot>): Spot => ({
  kind: 'any',
  name: 'Something',
  at: new THREE.Vector3(),
  radius: 0.04,
  close: 0.15,
  ...more,
});

describe.each(Object.entries(TANKS))('standing in front of the tank "%s"', (_, tank: TankDefinition) => {
  const { size, views } = tank;
  const home = new THREE.Vector3(...views.wide.eye);

  // The arrow keys are heard by the whole window, which Node does not have.
  let keyboard: EventTarget;
  beforeEach(() => {
    keyboard = new EventTarget();
    vi.stubGlobal('addEventListener', keyboard.addEventListener.bind(keyboard));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  /** Presses a key. Returns false if the page kept it from the browser. */
  const press = (key: string, held = {}) =>
    keyboard.dispatchEvent(Object.assign(new Event('keydown', { cancelable: true }), { key, ...held }));

  it.each(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'])(
    'the eye stays in front of the pane and the look inside, however long %s is held',
    (key) => {
      const { camera, lean, wait } = stand(tank);
      for (let i = 0; i < 200; i++) press(key);
      // Long enough for the slow sway to start and to swing both ways.
      wait(60, () => {
        expect(Math.abs(camera.position.x)).toBeLessThan(size.width / 2);
        expect(camera.position.y).toBeGreaterThan(0);
        expect(camera.position.y).toBeLessThan(size.water);
        expect(camera.position.z).toBeGreaterThan(0);
        expect(Math.abs(lean.target.x)).toBeLessThan(size.width / 2);
        expect(lean.target.y).toBeGreaterThan(0);
        expect(lean.target.y).toBeLessThan(size.water);
        expect(lean.target.z).toBeLessThan(0);
        expect(lean.target.z).toBeGreaterThan(-size.depth);
      });
      expect(lean.eye.distanceTo(home)).toBeGreaterThan(0.1);
    },
  );

  it.each(['ctrlKey', 'altKey', 'metaKey'])('leaves keys pressed with %s to the browser', (held) => {
    const { lean, wait } = stand(tank);
    for (const key of ['+', '=', '-', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Escape']) {
      expect(press(key, { [held]: true }), key).toBe(true);
      wait(1);
      expect(lean.eye.distanceTo(home), key).toBeLessThan(1e-6);
      expect(press(key), `${key} alone`).toBe(false);
      lean.jump(views.wide.eye, views.wide.target, views.wide.fov);
    }
  });

  it('the picture does not jump when a hand comes back after a rest', () => {
    const { camera, canvas, wait } = stand(tank);
    wait(20);
    const before = camera.position.clone();
    canvas.send('wheel', canvas.clientWidth / 2, canvas.clientHeight / 2, { deltaY: 0 });
    wait(1 / 60);
    expect(camera.position.distanceTo(before)).toBeLessThan(0.003);
  });

  it('leaning in stops at the glass, and leaning out stops too', () => {
    const { lean, wait } = stand(tank);
    for (let i = 0; i < 50; i++) lean.lean(0.8);
    wait(5);
    expect(lean.eye.z).toBeCloseTo(0.05, 3);
    for (let i = 0; i < 50; i++) lean.lean(1.25);
    wait(5);
    expect(lean.eye.z).toBeCloseTo(1.9, 3);
  });

  it('a click leans in on the spot under the pointer', () => {
    const { canvas, lean } = stand(tank);
    const middle = makeSpot({ at: new THREE.Vector3(...views.wide.target) });
    lean.spots.push(middle);
    const names: (string | null)[] = [];
    lean.onFocus = (name) => names.push(name);
    const click = (x: number, y: number) => {
      canvas.send('pointerdown', x, y);
      canvas.send('pointerup', x, y);
    };
    click(20, 20);
    expect(names).toEqual([]);
    click(canvas.clientWidth / 2, canvas.clientHeight / 2);
    expect(names).toEqual([middle.name]);
  });

  it('follows a spot that moves, until the visitor steps back', () => {
    const { lean, wait } = stand(tank);
    const fish = new THREE.Vector3(-size.width / 4, size.water / 2, -size.depth / 2);
    const spot = makeSpot({ moving: () => fish });
    lean.focus(spot);
    wait(4, () => {
      fish.x += size.width / 2 / 240;
    });
    wait(4);
    expect(lean.target.distanceTo(fish)).toBeLessThan(0.001);
    expect(lean.eye.z).toBeCloseTo(spot.close, 2);

    press('Escape');
    expect(lean.following).toBeNull();
    wait(5);
    expect(lean.eye.distanceTo(home)).toBeLessThan(0.001);
    expect(lean.target.distanceTo(new THREE.Vector3(...views.wide.target))).toBeLessThan(0.001);
    expect(lean.fov).toBeCloseTo(views.wide.fov, 3);
  });
});
