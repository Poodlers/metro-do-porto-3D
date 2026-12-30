import { expect, test } from 'vitest';
import { deck } from '../src/client/ground.ts';
import { crowd, waving } from '../src/client/tourists.ts';

test('Tourists stand on the pavements of the upper deck, clear of trains, railing and masts', () => {
  const all = crowd();
  expect(all.length).toBeGreaterThan(40);
  expect(all).toEqual(crowd());
  for (const { at: [x, y, z] } of all) {
    const { middle, high } = deck(x);
    expect(z).toBe(high);
    // A train reaches 3.1 m from the middle, and the railing stands at 4.6 m.
    expect(Math.abs(y - middle)).toBeGreaterThan(3.1 + 0.4);
    expect(Math.abs(y - middle)).toBeLessThan(4.6 - 0.4);
    const mast = (x + 500) % 32;
    expect(Math.min(mast, 32 - mast)).toBeGreaterThan(0.7);
  }
});

test('They wave without a jump, and never through their heads', () => {
  for (let s = 0; s < 12; s += 0.01) {
    expect(Math.abs(waving(s + 0.01) - waving(s))).toBeLessThan(0.09);
    expect(waving(s)).toBeGreaterThan(-0.15);
  }
});
