// What counts as a drag, a click, a pinch or a turn of the wheel?
import { beforeEach, expect, test } from 'vitest';
import { trackGestures } from '../src/util/gestures';
import { FakeCanvas } from './fake-canvas';

let canvas: FakeCanvas;
let isListening: boolean;
/** Every gesture that was reported, with its numbers. */
let reported: [gesture: string, ...numbers: number[]][];

beforeEach(() => {
  canvas = new FakeCanvas();
  isListening = true;
  reported = [];
  const report =
    (gesture: string) =>
    (...numbers: number[]) =>
      reported.push([gesture, ...numbers]);
  trackGestures(canvas as unknown as HTMLElement, {
    isListening: () => isListening,
    drag: report('drag'),
    zoom: report('zoom'),
    click: report('click'),
    hover: report('hover'),
  });
});

const finger = (pointerId: number) => ({ pointerId });

test('a press that hardly moves is a click', () => {
  canvas.send('pointerdown', 100, 100);
  canvas.send('pointermove', 102, 101);
  canvas.send('pointerup', 102, 101);
  expect(reported).toEqual([['click', 102, 101]]);
});

test('a press that moves is a drag, and no click', () => {
  canvas.send('pointerdown', 100, 100);
  canvas.send('pointermove', 110, 100);
  canvas.send('pointermove', 113, 96);
  canvas.send('pointerup', 113, 96);
  expect(reported).toEqual([
    ['drag', 10, 0],
    ['drag', 3, -4],
  ]);
});

test('a press that the browser takes away is no click', () => {
  canvas.send('pointerdown', 100, 100);
  canvas.send('pointercancel', 100, 100);
  expect(reported).toEqual([]);
});

test('two fingers moving apart zoom in between them, and do not end in a click', () => {
  canvas.send('pointerdown', 100, 100, finger(1));
  canvas.send('pointerdown', 200, 100, finger(2));
  canvas.send('pointermove', 200, 100, finger(2)); // the first move only measures how far apart they are
  canvas.send('pointermove', 300, 100, finger(2));
  canvas.send('pointerup', 300, 100, finger(2));
  canvas.send('pointerup', 100, 100, finger(1));
  expect(reported).toEqual([['zoom', 0.5, 200, 100]]);
});

test('the wheel zooms, and a pinch on a trackpad does so in larger steps', () => {
  canvas.send('wheel', 5, 6, { deltaY: -10 });
  canvas.send('wheel', 5, 6, { deltaY: -10, ctrlKey: true });
  const [[, wheel, x, y], [, pinch]] = reported;
  expect([x, y]).toEqual([5, 6]);
  expect(wheel).toBeLessThan(1);
  expect(pinch).toBeLessThan(wheel);
});

test('moving without pressing is a hover', () => {
  canvas.send('pointermove', 7, 8);
  expect(reported).toEqual([['hover', 7, 8]]);
});

test('nothing is reported while someone else holds the camera', () => {
  isListening = false;
  canvas.send('pointermove', 1, 1);
  canvas.send('pointerdown', 1, 1);
  canvas.send('pointermove', 50, 50);
  canvas.send('pointerup', 50, 50);
  canvas.send('wheel', 1, 1, { deltaY: 10 });
  expect(reported).toEqual([]);
});
