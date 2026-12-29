import { expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { EVERY, Rings, SOUNDS } from '../src/client/horn.ts';

const heard = (rings: Rings, from: number, to: number, tram: string | null) => {
  let n = 0;
  for (let t = from; t < to; t += 100) if (rings.due(t, tram)) n++;
  return n;
};

it('rings soon after a tram is followed, then every half minute', () => {
  const rings = new Rings();
  expect(heard(rings, 0, 1_900, 'a')).toBe(0);
  expect(heard(rings, 1_900, 2_200, 'a')).toBe(1);
  expect(heard(rings, 2_200, 2_200 + 3 * EVERY, 'a')).toBe(3);
});

it('is silent while no tram is followed up close, and does not ring again at once on coming back', () => {
  const rings = new Rings();
  expect(heard(rings, 0, 5_000, 'a')).toBe(1);
  expect(heard(rings, 5_000, 8_000, null)).toBe(0);
  expect(heard(rings, 8_000, 31_000, 'a')).toBe(0);
  expect(heard(rings, 31_000, 33_000, 'a')).toBe(1);
  expect(heard(rings, 33_000, 36_000, 'b')).toBe(1);
  expect(heard(rings, 36_000, 200_000, null)).toBe(0);
});

it('waits a full half minute after being rung by hand', () => {
  const rings = new Rings();
  expect(heard(rings, 0, 20_000, 'a')).toBe(1);
  rings.byHand(20_000, 'a');
  expect(heard(rings, 20_000, 49_900, 'a')).toBe(0);
  expect(heard(rings, 49_900, 50_200, 'a')).toBe(1);
});

it('has a recording for the Metro, the trams and every CP train, each its own', () => {
  const files = (['tram', 'eurotram', 'cp3400', 'alfa', 'intercidades'] as const).map((m) => SOUNDS[m]!.file);
  expect(new Set(files).size).toBe(5);
  for (const f of files) expect(existsSync(`public/sounds/${f}.mp3`)).toBe(true);
});
