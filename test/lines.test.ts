import { expect, it } from 'vitest';
import { stripes } from '../src/client/lines.ts';
import { Path } from '../src/shared/geo.ts';
import type { Day, LonLat, Pattern } from '../src/shared/types.ts';

it('spreads Metro lines that share track over both tracks, and colours each track of one alone', () => {
  // Both run west along the same tracks, 3.3 m apart; line A carries on alone.
  const [out, home] = [41.15, 41.15003];
  const shapes = [-8.64, -8.62].flatMap((west) => {
    const track = (lat: number): LonLat[] => [-8.6, -8.62, ...(west < -8.62 ? [west] : [])].map((x) => [x, lat]);
    return [track(out), track(home).reverse()].map((pts) => ({ pts, tunnels: [] as [number, number][] }));
  });
  const paths = shapes.map((s) => new Path(s.pts));
  const patterns = ['A', 'A', 'B', 'B'].map((line, shape) => ({ line, name: line, color: line, network: 'metro', model: 'eurotram', shape, stops: [], at: [], visible: [0, paths[shape].length] }) as Pattern);
  const day: Day = { date: '2026-01-01', stops: {}, shapes, patterns, trips: [], notices: [] };
  const drawn = stripes(day, paths, () => true).features;
  expect(drawn.map(({ properties: p }) => [p!.color, p!.slot, p!.sharing, p!.both])).toEqual([['A', -0.5, 2, true], ['A', 0, 1, false], ['B', 0.5, 2, true], ['A', 0, 1, false]]);
  const lat = (i: number) => drawn[i].geometry.coordinates[1][1];
  expect(lat(0)).toBeCloseTo((out + home) / 2, 7);
  expect([lat(1), lat(3)]).toEqual([out, home]);
});
