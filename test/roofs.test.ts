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
  expect(await roofs.scan(map)).toBe(true);
  expect([...roofs.ids]).toEqual([1]);
  // Its neighbour, which the data joined to it, stays an ordinary building.
  expect(roofs.take().map((b) => b.properties.roof)).toEqual([true, false]);
  expect(roofs.take()).toEqual([]);
  expect(await roofs.scan(map)).toBe(false);
  loaded = [...loaded, building(3, -8.608)];
  expect(await roofs.scan(map)).toBe(true);
  expect([...roofs.ids]).toEqual([1, 3]);
  // Only what is new.
  expect(roofs.take()).toHaveLength(1);
});

it('does not read a building again that it has looked at in the same tile', async () => {
  const pts: LonLat[] = [[-8.61, 41.15], [-8.6, 41.15]];
  const roofs = new Roofs({ shapes: [{ pts, tunnels: [] }] } as unknown as Day, [new Path(pts)]);
  await roofs.prepare();
  let reads = 0;
  const { geometry, ...rest } = building(1, -8.609);
  const inTile = (x: number) => ({ ...rest, tile: { z: 14, x, y: 0 }, get geometry() { reads++; return geometry; } });
  let loaded = [inTile(1)];
  const map = { querySourceFeatures: () => loaded } as never;
  await roofs.scan(map);
  await roofs.scan(map);
  expect(reads).toBe(1);
  loaded = [inTile(1), inTile(2)];
  await roofs.scan(map);
  expect(reads).toBe(2);
});
