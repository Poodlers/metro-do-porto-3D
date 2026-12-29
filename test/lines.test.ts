import { expect, it } from 'vitest';
import { stripes } from '../src/client/lines.ts';
import { Path } from '../src/shared/geo.ts';
import type { Day, LonLat, Pattern } from '../src/shared/types.ts';

it('gives Metro lines that share track a place each, and one alone the middle', () => {
  // Both run west along the same track; line A carries on alone.
  const east: LonLat = [-8.6, 41.15];
  const shapes = [-8.64, -8.62].map((west) => ({ pts: [east, [-8.62, 41.15], ...(west < -8.62 ? [[west, 41.15]] : [])] as LonLat[], tunnels: [] as [number, number][] }));
  const paths = shapes.map((s) => new Path(s.pts));
  const patterns = ['A', 'B'].map((line, shape) => ({ line, name: line, color: line, network: 'metro', model: 'eurotram', shape, stops: [], at: [], visible: [0, paths[shape].length] }) as Pattern);
  const day: Day = { date: '2026-01-01', stops: {}, shapes, patterns, trips: [], notices: [] };
  const drawn = stripes(day, paths, () => true).features.map((f) => [f.properties!.color, f.properties!.slot, f.properties!.sharing]);
  expect(drawn).toEqual([['A', -0.5, 2], ['A', 0, 1], ['B', 0.5, 2]]);
});
