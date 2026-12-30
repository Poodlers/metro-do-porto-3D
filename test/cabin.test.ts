import { expect, it } from 'vitest';
import { APART, around } from '../src/client/cabin.ts';

const parts = Array.from({ length: 101 }, (_, i) => i / 100);

it('keeps the camera out of his head on the way to his seat, whichever way he walks', () => {
  for (const side of [1, -1] as const)
    for (const onwards of [true, false]) {
      const from: [number, number] = [onwards ? -0.4 : 0.4, side * 0.5];
      const to: [number, number] = [1.5, side * -0.75];
      const way = parts.map((p) => around(from, to, p, side, onwards));
      for (const at of way) expect(Math.hypot(...at)).toBeGreaterThanOrEqual(APART - 1e-9);
      expect(way.at(-1)![0]).toBeCloseTo(to[0]);
      expect(way.at(-1)![1]).toBeCloseTo(to[1]);
      // Without a leap on the way.
      way.slice(1).forEach((at, i) => expect(Math.hypot(at[0] - way[i][0], at[1] - way[i][1])).toBeLessThan(0.1));
    }
});

it('gets ahead of him across the aisle, not through the wall beside him', () => {
  for (const side of [1, -1] as const) {
    const [, y] = around([-0.4, side * 0.5], [1.5, side * -0.75], 0.6, side, true);
    expect(y * side).toBeLessThan(0);
  }
});
