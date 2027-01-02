import { expect, test } from 'vitest';
import type { LonLat } from '../src/shared/types.ts';
import { faded, hides } from '../src/client/veil.ts';

const metres = (x: number, y: number): LonLat => [-8.61 + x / 83_730, 41.14 + y / 111_195];
/** A house 10 m wide and deep, from 20 to 30 m north of the camera. */
const house = [[metres(-5, 20), metres(5, 20), metres(5, 30), metres(-5, 30), metres(-5, 20)]];
const eye = { at: metres(0, 0), up: 20 };

test('A building hides what is behind it, unless one looks over it', () => {
  const him = { at: metres(0, 40), up: 1 };
  expect(hides(house, 15, eye, him)).toBe(true);
  // At its far side the line of sight is 5.75 m up.
  expect(hides(house, 5, eye, him)).toBe(false);
});

test('A building hides who is inside, but nobody in front of it or beside it', () => {
  expect(hides(house, 15, eye, { at: metres(0, 25), up: 1 })).toBe(true);
  expect(hides(house, 15, eye, { at: metres(0, 15), up: 1 })).toBe(false);
  expect(hides(house, 15, eye, { at: metres(30, 40), up: 1 })).toBe(false);
});

test('A camera inside a building looks out through it', () => {
  expect(hides(house, 15, { at: metres(0, 25), up: 3 }, { at: metres(0, 40), up: 1 })).toBe(true);
});

test('Buildings become see-through bit by bit, and solid again', () => {
  expect(faded(0, true, 0.05)).toBeCloseTo(0.2);
  expect(faded(0.9, true, 0.1)).toBe(1);
  expect(faded(0.1, false, 0.1)).toBe(0);
});
