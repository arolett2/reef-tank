// Does a fish take the best of the places it thinks of?
import { expect, test } from 'vitest';
import { bestOf } from '../src/fish/choose';

/** Proposes these one after the other. */
const inTurn = (values: (number | null)[]) => {
  let next = 0;
  return () => values[next++];
};
const itself = (value: number) => value;

test('the best proposal wins, and the first of two equals', () => {
  expect(bestOf(4, inTurn([1, 3, null, 2]), itself)).toBe(3);
  const places = [{ score: 1 }, { score: 1 }];
  expect(
    bestOf(
      2,
      () => places.shift()!,
      ({ score }) => score,
    ),
  ).toEqual({ score: 1 });
  expect(bestOf(2, inTurn([null, null]), itself)).toBeNull();
});

test('the last test is only asked about a new best', () => {
  const asked: number[] = [];
  const isEven = (value: number) => {
    asked.push(value);
    return value % 2 === 0;
  };
  expect(bestOf(5, inTurn([2, 1, 5, 4, 3]), itself, isEven)).toBe(4);
  expect(asked).toEqual([2, 5, 4]);
});
