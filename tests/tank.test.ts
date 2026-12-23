import { expect, test } from 'vitest';
import { TANK, VIEWS, insideTank } from '../src/tank';

test('every view looks from the air side into the water', () => {
  for (const view of Object.values(VIEWS)) {
    expect(view.eye[2]).toBeGreaterThan(TANK.glass);
    expect(insideTank(...(view.target as unknown as [number, number, number]))).toBe(true);
  }
});

test('inside test respects glass, sand and surface', () => {
  expect(insideTank(0, 0.2, 0.01)).toBe(false);
  expect(insideTank(0, 0.01, -0.2)).toBe(false);
  expect(insideTank(0, 0.56, -0.2)).toBe(false);
  expect(insideTank(0, 0.3, -0.2)).toBe(true);
});
