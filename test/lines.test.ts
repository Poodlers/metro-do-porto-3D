import { expect, it } from 'vitest';
import { stripes } from '../src/client/lines.ts';
import { distance, Path } from '../src/shared/geo.ts';
import type { Day, LonLat, Pattern, Shape } from '../src/shared/types.ts';

/** A day with these lines, each there and back. */
function metro(lines: Record<string, Shape[]>): { day: Day; paths: Path[] } {
  const shapes = Object.values(lines).flat();
  const paths = shapes.map((s) => new Path(s.pts));
  const patterns = Object.keys(lines).flatMap((l) => [l, l]).map((line, shape) => ({ line, name: line, color: line, network: 'metro', model: 'eurotram', shape, stops: [], at: [], visible: [0, paths[shape].length] }) as Pattern);
  return { day: { date: '2026-01-01', stops: {}, shapes, patterns, trips: [], notices: [] }, paths };
}

it('spreads Metro lines that share track over both tracks, and colours each track of one alone', () => {
  // Both run west along the same tracks, 3.3 m apart; line A carries on alone.
  const [out, home] = [41.15, 41.15003];
  const shapes = [-8.64, -8.62].flatMap((west) => {
    const track = (lat: number): LonLat[] => [-8.6, -8.62, ...(west < -8.62 ? [west] : [])].map((x) => [x, lat]);
    return [track(out), track(home).reverse()].map((pts) => ({ pts, tunnels: [] as [number, number][] }));
  });
  const { day, paths } = metro({ A: shapes.slice(0, 2), B: shapes.slice(2) });
  const drawn = stripes(day, paths, () => true).features;
  expect(drawn.map(({ properties: p }) => [p!.color, p!.slot, p!.sharing, p!.both])).toEqual([['A', -0.5, 2, true], ['A', 0, 1, false], ['B', 0.5, 2, true], ['A', 0, 1, false]]);
  const lat = (i: number) => drawn[i].geometry.coordinates[1][1];
  expect(lat(0)).toBeCloseTo((out + home) / 2, 7);
  expect([lat(1), lat(3)]).toEqual([out, home]);
});

/** Two tracks 3.3 m apart through these places. */
const tracks = (pts: LonLat[]): Shape[] => [pts, pts.map(([x, y]): LonLat => [x, y + 0.00003]).reverse()].map((p) => ({ pts: p, tunnels: [] }));

it('changes the stripes of all lines at the same spot where one of them parts', () => {
  const { day, paths } = metro({ A: tracks([[-8.6, 41.15], [-8.61, 41.15], [-8.62, 41.15]]), B: tracks([[-8.6, 41.15], [-8.61, 41.15], [-8.62, 41.152]]) });
  const drawn = stripes(day, paths, () => true).features;
  const end = (color: string) => drawn.find((f) => f.properties!.color === color && f.properties!.both)!.geometry.coordinates.at(-1)!;
  expect(distance(end('A') as LonLat, end('B') as LonLat)).toBeLessThan(5);
  expect(drawn.filter((f) => f.properties!.sharing === 1)).toHaveLength(4);
});

it('colours a platform that only shorter trips use', () => {
  const { day, paths } = metro({ A: tracks([[-8.6, 41.15], [-8.62, 41.15]]) });
  day.shapes.push({ pts: [[-8.609, 41.1502], [-8.61, 41.15], [-8.62, 41.15]], tunnels: [] });
  paths.push(new Path(day.shapes[2].pts));
  day.patterns.push({ ...day.patterns[0], shape: 2 });
  const drawn = stripes(day, paths, () => true).features;
  expect(drawn).toHaveLength(3);
  expect(drawn[2].geometry.coordinates[0]).toEqual([-8.609, 41.1502]);
  expect(new Path(drawn[2].geometry.coordinates as LonLat[]).length).toBeLessThan(100);
});

it('does not mistake a line that crosses another for one on its track', () => {
  const { day, paths } = metro({ A: tracks([[-8.6, 41.15], [-8.62, 41.15]]), B: tracks([[-8.61, 41.14], [-8.6099, 41.16]]) });
  expect(stripes(day, paths, () => true).features.map((f) => f.properties!.sharing)).toEqual([1, 1, 1, 1]);
});
