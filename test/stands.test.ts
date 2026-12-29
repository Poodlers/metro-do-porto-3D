import { expect, it } from 'vitest';
import { standsOf } from '../src/shared/stands.ts';
import { distance, Path } from '../src/shared/geo.ts';
import type { Day, LonLat, Network, Pattern } from '../src/shared/types.ts';

const line = (lat: number): LonLat[] => [[-8.62, lat], [-8.61, lat], [-8.60, lat]];
const pattern = (shape: number, network: Network, stop: string): Pattern => ({ line: 'x', name: 'x', color: '#000000', network, model: 'eurotram', shape, stops: [stop], at: [838], visible: [0, 1676] });
// Two Metro tracks 6 m apart, and a bus stop.
const tracks = [line(41.15), line(41.150054)];
const day: Day = {
  date: '2026-12-29', notices: [], trips: [], shapes: tracks.map((pts) => ({ pts, tunnels: [] })),
  stops: { m: { id: 'm', name: 'M', network: 'metro', at: [-8.61, 41.150027] }, b: { id: 'b', name: 'B', network: 'stcp', at: [-8.61, 41.1501] } },
  patterns: [pattern(0, 'metro', 'm'), pattern(1, 'metro', 'm'), pattern(0, 'stcp', 'b')],
};
const paths = tracks.map((pts) => new Path(pts));

it('puts the sign of a station beside its tracks, not on them', () => {
  const { at } = standsOf(day, paths).get('m')!;
  for (const p of paths) expect(p.project(at).off).toBeGreaterThan(3.5);
  expect(distance(at, day.stops.m.at)).toBeLessThan(20);
});

it('leaves the sign of a bus stop where the stop is', () => {
  expect(standsOf(day, paths).get('b')!.at).toEqual([-8.61, 41.1501]);
});
