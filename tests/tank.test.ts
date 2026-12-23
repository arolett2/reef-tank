// Where the water ends, and limits written as a distance from the glass.
import { expect, test } from 'vitest';
import { insideTank, roomIn, tidy } from '../src/tank';

const size = { width: 1.2, depth: 0.5, height: 0.6, water: 0.55, glass: 0.012 };

test('inside test respects glass, sand and surface', () => {
  expect(insideTank(size, 0, 0.2, 0.01)).toBe(false);
  expect(insideTank(size, 0, 0.01, -0.2)).toBe(false);
  expect(insideTank(size, 0, 0.56, -0.2)).toBe(false);
  expect(insideTank(size, 0, 0.3, -0.2)).toBe(true);
});

test('limits are round numbers', () => {
  const room = roomIn(size);
  expect(room.side(0.22)).toBe(0.38);
  expect(room.back(0.17)).toBe(-0.33);
  expect(room.below(0.22)).toBe(0.33);
  expect(tidy(0.07 - 0.055)).toBe(0.015);
});

test('a gap larger than the tank still leaves a place in the water', () => {
  const room = roomIn(size);
  expect(room.side(5)).toBe(0);
  expect(room.back(5)).toBe(-0.25);
  expect(insideTank(size, room.side(5), room.below(5), room.back(5))).toBe(true);
});
