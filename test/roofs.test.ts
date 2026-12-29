import { expect, it } from 'vitest';
import { Roofs } from '../src/client/roofs.ts';
import { Path } from '../src/shared/geo.ts';
import type { Day, LonLat } from '../src/shared/types.ts';

const square = (x: number): LonLat[] => [[x, 41.1499], [x + 0.0004, 41.1499], [x + 0.0004, 41.1501], [x, 41.1501], [x, 41.1499]];
const building = (id: number, ...xs: number[]) => ({ id, properties: { render_height: 5 }, geometry: { type: 'MultiPolygon', coordinates: xs.map((x) => [square(x)]) } });

it('finds buildings a route passes through on the surface, but not those above its tunnel', async () => {
  const pts: LonLat[] = [[-8.61, 41.15], [-8.6, 41.15]];
  const day = { shapes: [{ pts, tunnels: [[400, 900]] }] } as unknown as Day;
  const roofs = new Roofs(day, [new Path(pts)]);
  await roofs.prepare();
  let loaded = [building(1, -8.609, -8.5), building(2, -8.602)];
  const map = { querySourceFeatures: () => loaded } as never;
  expect(roofs.scan(map)).toBe(true);
  expect([...roofs.ids]).toEqual([1]);
  // Its neighbour, which the data joined to it, stays an ordinary building.
  expect(roofs.buildings.map((b) => b.properties.roof)).toEqual([true, false]);
  expect(roofs.scan(map)).toBe(false);
  loaded = [...loaded, building(3, -8.608)];
  expect(roofs.scan(map)).toBe(true);
  expect([...roofs.ids]).toEqual([1, 3]);
});
