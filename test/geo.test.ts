import { expect, it } from 'vitest';
import { Path } from '../src/shared/geo.ts';
import type { LonLat } from '../src/shared/types.ts';

it('tells whether a path comes near a place, just as measuring it exactly would', () => {
  const winding = new Path(Array.from({ length: 200 }, (_, i): LonLat => [-8.65 + i * 4e-4, 41.15 + Math.sin(i / 9) * 0.004]));
  let near = 0;
  for (let i = 0; i < 2000; i++) {
    const [x, y] = winding.at((winding.length * i) / 2000);
    const p: LonLat = [x + ((i % 13) - 6) * 3e-5, y + ((i % 7) - 3) * 3e-5];
    const exact = winding.project(p).off < 7;
    expect(winding.near(p, 7)).toBe(exact);
    near += +exact;
  }
  expect(near).toBeGreaterThan(200);
  expect(near).toBeLessThan(1800);
});
