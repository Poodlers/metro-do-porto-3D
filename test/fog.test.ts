import { expect, it } from 'vitest';
import { clarity, sight } from '../src/client/fog.ts';

it('hides what is far away at street level, and lifts when zooming out', () => {
  expect([sight(18), sight(16), sight(15)]).toEqual([3000, 3000, 6000]);
  expect(sight(11)).toBeGreaterThan(60000);
  expect([0, 2200, 3000, 9000].map((away) => clarity(away, 17))).toEqual([1, 1, 0, 0]);
  expect(clarity(2600, 17)).toBeGreaterThan(clarity(2900, 17));
  expect(clarity(9000, 13)).toBe(1);
});
