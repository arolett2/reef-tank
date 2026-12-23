// Does the water's clock say how far everything moved since the last picture?
import { expect, test } from 'vitest';
import { flow, moveFlowTo } from '../src/life-flow';

test('the clock keeps the time of the last frame', () => {
  moveFlowTo(3);
  moveFlowTo(3.5);
  expect([flow.previousTime.value, flow.time.value]).toEqual([3, 3.5]);
});

test('nothing seems to move while time stands still', () => {
  moveFlowTo(4);
  moveFlowTo(4);
  expect(flow.previousTime.value).toBe(flow.time.value);
});
