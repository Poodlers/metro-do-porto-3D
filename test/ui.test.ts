import { expect, it } from 'vitest';
import { lateShort, mood } from '../src/client/ui.ts';

it('sums up a delay in a few characters', () => {
  expect([120, 186, 40, 20, -20, -90, 3900].map(lateShort)).toEqual(['+2 min', '+3 min', '+1 min', 'On time', 'On time', '\u22122 min', '+1 h 5 min']);
});

it('gives delays that read the same the same colour', () => {
  expect([-90, 20, 40, 180, 200, 215, 300].map(mood)).toEqual(['good', 'good', 'fair', 'fair', 'fair', 'bad', 'bad']);
});
